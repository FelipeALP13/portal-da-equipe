import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "../../../db";
import { clients, kbArticles, kbArticleTeams, kbArticleVersions, teamMembers, teams, tickets } from "../../../db/schema";
import { getSessionMember, type SessionMember } from "../../auth-session";
import { auditDenied } from "../../audit";
import { readableArticles } from "../../kb-access";
import { EMPTY_PAGE_MESSAGE, extractPage, hostOf, isKbVisibility, KB_LIMITS, linkProblem, MIN_PAGE_TEXT } from "../../kb-source";
import { isSafePublicUrl } from "../../link-preview";
import { fileStore, fileStoreOrNull } from "../../file-store";
import { decodeMarkdown, markdownProblem, markdownTitle, MD_LIMITS, TRUNCATED_MD_MESSAGE, isMarkdownName } from "../../kb-markdown";
import { buildPdfBody, PDF_LIMITS, pdfFileName, pdfProblem, SCANNED_PDF_MESSAGE, TRUNCATED_PDF_MESSAGE } from "../../kb-pdf";
import { writeAudit } from "../../audit";
import { hasTrustedOrigin } from "../../request-security";
import { MAX_KB_BODY, MAX_KB_TITLE, parseTags } from "../../knowledge";
import { readJsonBody } from "../../api-input";

type Db = ReturnType<typeof getDb>;

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function failure(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  console.error("knowledge request failed", error);
  if (message.includes("no such table")) return json({ error: "O banco ainda não tem a base de conhecimento. Publique novamente para aplicar as migrações." }, 500);
  return json({ error: "Não foi possível concluir esta operação agora." }, 500);
}

const cleanTitle = (value: unknown) => String(value ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_KB_TITLE);
const cleanBody = (value: unknown, max = MAX_KB_BODY) => String(value ?? "").replace(/\r\n/g, "\n").replace(/\n{4,}/g, "\n\n\n").trim().slice(0, max);

async function optionalId(db: Db, table: typeof clients | typeof teams | typeof tickets, value: unknown) {
  if (value === null || value === undefined || value === "") return null;
  const id = Number(value);
  if (!Number.isInteger(id) || id <= 0) return undefined;
  const [row] = await db.select({ id: table.id }).from(table).where(eq(table.id, id)).limit(1);
  return row ? row.id : undefined;
}

const MAX_PAGE_BYTES = 600 * 1024;
const FETCH_TIMEOUT_MS = 8000;
const USER_AGENT = "Mozilla/5.0 (compatible; PortalDaEquipe-BaseDeConhecimento/1.0)";

type Row = typeof kbArticles.$inferSelect;
type Viewer = { id: number; role: string; teamIds: number[] };

async function viewerOf(db: Db, member: SessionMember): Promise<Viewer> {
  const rows = await db.select({ teamId: teamMembers.teamId }).from(teamMembers).where(eq(teamMembers.memberId, member.id));
  return { id: member.id, role: member.role, teamIds: rows.map((row) => row.teamId) };
}

/** Busca a página seguindo no máximo 3 redirecionamentos, conferindo cada destino (nada de rede interna). */
async function fetchPage(start: string): Promise<{ ok: true; html: string; finalUrl: string } | { ok: false; message: string }> {
  let url = start;
  try {
    for (let hop = 0; hop < 4; hop++) {
      if (!isSafePublicUrl(url)) return { ok: false, message: "Este endereço não pode ser lido: só páginas públicas da internet (http ou https, sem usuário e senha, na porta padrão)." };
      const response = await fetch(url, { redirect: "manual", headers: { "User-Agent": USER_AGENT, Accept: "text/html,application/xhtml+xml,text/plain;q=0.8", "Accept-Language": "pt-BR,pt;q=0.9,en;q=0.6" }, signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) return { ok: false, message: "O site redirecionou sem dizer para onde." };
        url = new URL(location, url).toString();
        continue;
      }
      const problem = linkProblem(response.status, response.headers.get("content-type") ?? "");
      if (problem) return { ok: false, message: problem };
      // Lê só o começo da página: arquivo enorme não trava o servidor.
      const reader = response.body?.getReader();
      const chunks: Uint8Array[] = [];
      let size = 0;
      while (reader && size < MAX_PAGE_BYTES) {
        const { done, value } = await reader.read();
        if (done || !value) break;
        chunks.push(value);
        size += value.length;
      }
      await reader?.cancel().catch(() => undefined);
      const bytes = new Uint8Array(size);
      let at = 0;
      for (const chunk of chunks) { bytes.set(chunk, at); at += chunk.length; }
      const charset = (response.headers.get("content-type") ?? "").match(/charset=([^;\s]+)/i)?.[1] ?? new TextDecoder().decode(bytes.slice(0, 2000)).match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1] ?? "utf-8";
      let html: string;
      try { html = new TextDecoder(charset).decode(bytes); } catch { html = new TextDecoder().decode(bytes); }
      return { ok: true, html, finalUrl: url };
    }
    return { ok: false, message: "O site redirecionou demais." };
  } catch {
    return { ok: false, message: "Não foi possível acessar a página (fora do ar, sem resposta ou demorou demais)." };
  }
}

/** Guarda o estado de antes (para o histórico) e mantém só as últimas versões. */
async function snapshot(db: Db, article: Row, by: string, note: string) {
  await db.insert(kbArticleVersions).values({ articleId: article.id, version: article.version, title: article.title, body: article.body, changedByName: by, note });
  const old = await db.select({ id: kbArticleVersions.id }).from(kbArticleVersions).where(eq(kbArticleVersions.articleId, article.id)).orderBy(desc(kbArticleVersions.version), desc(kbArticleVersions.id)).limit(1000).offset(KB_LIMITS.versions);
  if (old.length) await db.delete(kbArticleVersions).where(inArray(kbArticleVersions.id, old.map((row) => row.id)));
}

/** Lê o link do artigo: marca o resultado (pronto ou não processado) e guarda a versão nova se o texto mudou. */
async function processLink(db: Db, article: Row, by: string, keepTitle: boolean) {
  const now = new Date().toISOString();
  const page = await fetchPage(article.sourceUrl);
  if (!page.ok) {
    const [saved] = await db.update(kbArticles).set({ status: "failed", statusMessage: page.message, updatedAt: now }).where(eq(kbArticles.id, article.id)).returning();
    return { article: saved, ok: false as const, message: page.message };
  }
  const result = extractPage(page.html);
  if (result.text.length < MIN_PAGE_TEXT) {
    const [saved] = await db.update(kbArticles).set({ status: "failed", statusMessage: EMPTY_PAGE_MESSAGE, updatedAt: now }).where(eq(kbArticles.id, article.id)).returning();
    return { article: saved, ok: false as const, message: EMPTY_PAGE_MESSAGE };
  }
  const title = keepTitle ? article.title : (result.title || hostOf(article.sourceUrl) || article.title).slice(0, MAX_KB_TITLE);
  const changed = result.text !== article.body || title !== article.title;
  if (changed && article.body) await snapshot(db, article, by, "Antes de atualizar a página");
  const [saved] = await db.update(kbArticles).set({
    title, body: result.text, status: "ready", statusMessage: result.truncated ? "A página era longa: o texto foi cortado." : "", processedAt: now,
    version: changed && article.body ? article.version + 1 : article.version, ...(changed ? { updatedAt: now, updatedByName: by } : {}),
  }).where(eq(kbArticles.id, article.id)).returning();
  return { article: saved, ok: true as const, message: "" };
}

const normalizeUrl = (value: string) => { try { const url = new URL(value.trim()); url.hash = ""; return url.toString(); } catch { return ""; } };

export async function GET(request: Request) {
  try {
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);
    if (!member.active) return json({ error: "Seu acesso ao sistema está desativado." }, 403);
    const readable = await readableArticles(db, member);
    const params = new URL(request.url).searchParams;
    const fileOf = params.get("file");
    if (fileOf !== null) {
      const [row] = await db.select({ id: kbArticles.id, fileKey: kbArticles.fileKey, fileName: kbArticles.fileName, title: kbArticles.title }).from(kbArticles).where(and(eq(kbArticles.id, Number(fileOf)), readable)).limit(1);
      const object = row?.fileKey ? await fileStoreOrNull()?.get(row.fileKey) : null;
      if (!row || !object) return new Response(null, { status: 404 });
      const download = params.get("download") === "1";
      await writeAudit(db, { actorUserId: member.userId, actorName: member.name, action: "kb_file_downloaded", targetType: "kb_article", targetId: row.id, details: `${row.fileName} (${download ? "baixou" : params.get("view") === "1" ? "viu no leitor" : "abriu"})` }).catch((error) => console.error("audit log failed", error));
      const name = encodeURIComponent(row.fileName || "documento.pdf");
      return new Response(object.body, { headers: { "Content-Type": "application/pdf", "X-Content-Type-Options": "nosniff", "Content-Disposition": `${download ? "attachment" : "inline"}; filename*=UTF-8''${name}`, "Cache-Control": "private, no-store" } });
    }
    const versionsOf = params.get("versions");
    if (versionsOf !== null) {
      const [article] = await db.select({ id: kbArticles.id }).from(kbArticles).where(and(eq(kbArticles.id, Number(versionsOf)), readable)).limit(1);
      if (!article) return json({ error: "Artigo não encontrado." }, 404);
      return json({ versions: await db.select().from(kbArticleVersions).where(eq(kbArticleVersions.articleId, article.id)).orderBy(desc(kbArticleVersions.version), desc(kbArticleVersions.id)) });
    }
    const [articles, clientRows, teamRows, links] = await Promise.all([
      db.select().from(kbArticles).where(readable).orderBy(desc(kbArticles.updatedAt), desc(kbArticles.id)),
      db.select({ id: clients.id, name: clients.name, active: clients.active }).from(clients).orderBy(asc(clients.name)),
      db.select({ id: teams.id, name: teams.name, color: teams.color }).from(teams).orderBy(asc(teams.name)),
      db.select().from(kbArticleTeams),
    ]);
    const isAdmin = member.role === "admin";
    return json({
      articles: articles.map((article) => ({
        ...article, canDelete: isAdmin || article.createdById === member.id, canShare: isAdmin || article.createdById === member.id,
        teamIds: isAdmin || article.createdById === member.id ? links.filter((link) => link.articleId === article.id).map((link) => link.teamId) : [],
      })),
      clients: clientRows,
      teams: teamRows,
      me: { id: member.id, canEdit: member.role !== "viewer", isAdmin },
    });
  } catch (error) {
    return failure(error);
  }
}

/** Categoria, descrição, visibilidade e times: iguais para texto e link. */
async function sharedFields(db: Db, body: Record<string, unknown>) {
  const visibility = isKbVisibility(body.visibility) ? body.visibility : "all";
  const allTeams = new Set((await db.select({ id: teams.id }).from(teams)).map((row) => row.id));
  const teamIds = [...new Set((Array.isArray(body.teamIds) ? body.teamIds : []).map(Number))].filter((id) => allTeams.has(id));
  return { visibility, teamIds, description: String(body.description ?? "").replace(/\s+/g, " ").trim().slice(0, KB_LIMITS.description), category: String(body.category ?? "").replace(/\s+/g, " ").trim().slice(0, KB_LIMITS.category) };
}

const setTeams = async (db: Db, articleId: number, visibility: string, teamIds: number[]) => {
  await db.delete(kbArticleTeams).where(eq(kbArticleTeams.articleId, articleId));
  if (visibility === "teams" && teamIds.length) await db.insert(kbArticleTeams).values(teamIds.map((teamId) => ({ articleId, teamId })));
};

export async function POST(request: Request) {
  try {
    if (!hasTrustedOrigin(request)) return json({ error: "Origem da solicitação não autorizada." }, 403);
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);
    if (!member.active || member.role === "viewer") return json({ error: "Seu perfil pode apenas consultar a base." }, 403);
    const now = new Date().toISOString();
    const audit = (what: string, id: number, details: string) => writeAudit(db, { actorUserId: member.userId, actorName: member.name, action: what, targetType: "kb_article", targetId: id, details }).catch((error) => console.error("audit log failed", error));
    const readable = await readableArticles(db, member);
    /** O artigo, se a pessoa pode lê-lo (artigo restrito de outro time some como se não existisse). */
    const find = async (id: unknown) => (await db.select().from(kbArticles).where(and(eq(kbArticles.id, Number(id)), readable)).limit(1))[0];
    const mayShare = (article: Row) => member.role === "admin" || article.createdById === member.id;

    // PDF: o navegador extrai o texto por página; aqui só se confere e guarda o arquivo.
    if ((request.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      if (Number(request.headers.get("content-length") ?? 0) > PDF_LIMITS.bytes + 600 * 1024) return json({ error: `O PDF pode ter até ${PDF_LIMITS.bytes / 1024 / 1024} MB.` }, 413);
      const form = await request.formData();
      const file = form.get("file");
      if (!(file instanceof File)) return json({ error: "Escolha um arquivo PDF." }, 400);
      const bytes = new Uint8Array(await file.arrayBuffer());

      // Markdown (.md): o texto do arquivo vira o texto do artigo; o arquivo em si não é guardado.
      if (isMarkdownName(file.name)) {
        const mdProblem = markdownProblem({ name: file.name, size: file.size });
        if (mdProblem) return json({ error: mdProblem }, 400);
        const decoded = decodeMarkdown(bytes);
        if ("error" in decoded) return json({ error: decoded.error }, 400);
        const fileName = pdfFileName(file.name.replace(/\.(md|markdown)$/i, "")).replace(/\.pdf$/i, "") + (file.name.match(/\.(md|markdown)$/i)?.[0] ?? ".md");
        const message = decoded.truncated ? TRUNCATED_MD_MESSAGE : "";
        const mdId = Number(form.get("articleId")) || 0;
        if (mdId) {
          const current = await find(mdId);
          if (!current) return json({ error: "Artigo não encontrado." }, 404);
          if (current.sourceType !== "md") return json({ error: "Só artigos de Markdown podem ter o arquivo trocado." }, 400);
          const changed = decoded.text !== current.body;
          if (changed) await snapshot(db, current, member.name, "Antes de trocar o arquivo");
          const [saved] = await db.update(kbArticles).set({ body: decoded.text, fileName, fileSize: file.size, status: "ready", statusMessage: message, processedAt: now, version: changed ? current.version + 1 : current.version, updatedByName: member.name, updatedAt: now }).where(eq(kbArticles.id, current.id)).returning();
          await audit("kb_file_replaced", current.id, fileName);
          return json({ article: saved, processed: true, message });
        }
        const sharedMd = await sharedFields(db, { visibility: form.get("visibility"), teamIds: (() => { try { return JSON.parse(String(form.get("teamIds") ?? "[]")); } catch { return []; } })(), description: form.get("description"), category: form.get("category") });
        if (sharedMd.visibility === "teams" && !sharedMd.teamIds.length) return json({ error: "Escolha pelo menos um time que pode ler, ou deixe para toda a equipe." }, 400);
        const mdClientId = await optionalId(db, clients, form.get("clientId"));
        const mdTeamId = await optionalId(db, teams, form.get("teamId"));
        if (mdClientId === undefined) return json({ error: "Escolha um cliente válido." }, 400);
        if (mdTeamId === undefined) return json({ error: "Escolha um time válido." }, 400);
        const typedTitle = cleanTitle(form.get("title"));
        let mdTitle = (typedTitle || markdownTitle(decoded.text, file.name)).slice(0, MAX_KB_TITLE);
        const [sameTitle] = await db.select({ id: kbArticles.id }).from(kbArticles).where(sql`lower(${kbArticles.title}) = lower(${mdTitle})`).limit(1);
        if (sameTitle && typedTitle) return json({ error: "Já existe um artigo com esse título." }, 409);
        if (sameTitle) mdTitle = `${mdTitle} (${now.slice(0, 10)})`.slice(0, MAX_KB_TITLE);
        const [made] = await db.insert(kbArticles).values({
          title: mdTitle, body: decoded.text, sourceType: "md", status: "ready", statusMessage: message, processedAt: now, fileName, fileSize: file.size,
          clientId: mdClientId, teamId: mdTeamId, tags: parseTags(String(form.get("tags") ?? "")).join(", "), description: sharedMd.description, category: sharedMd.category, visibility: sharedMd.visibility,
          createdById: member.id, createdByName: member.name, updatedByName: member.name, createdAt: now, updatedAt: now,
        }).returning();
        await setTeams(db, made.id, sharedMd.visibility, sharedMd.teamIds);
        await audit("kb_file_uploaded", made.id, `${fileName} (Markdown, ${Math.round(file.size / 1024) || 1} KB)`);
        return json({ article: made, processed: true, message }, 201);
      }

      const problem = pdfProblem({ name: file.name, type: file.type, size: file.size, bytes });
      if (problem) return json({ error: problem }, 400);
      let pages: string[] = [];
      try { const parsed = JSON.parse(String(form.get("pages") ?? "[]")); pages = Array.isArray(parsed) ? parsed.slice(0, PDF_LIMITS.pages).map((page) => String(page ?? "").slice(0, 60000)) : []; } catch { /* sem texto */ }
      const pageCount = Math.min(Math.max(Math.trunc(Number(form.get("pageCount")) || pages.length), pages.length), PDF_LIMITS.pages);
      const built = buildPdfBody(pages);
      const failed = !built.body;
      const message = failed ? SCANNED_PDF_MESSAGE : built.truncated ? TRUNCATED_PDF_MESSAGE : "";
      const fileName = pdfFileName(file.name);
      const key = `kb/${crypto.randomUUID()}.pdf`;
      const store = fileStore("O armazenamento de arquivos ainda não está disponível.");
      const articleId = Number(form.get("articleId")) || 0;

      if (articleId) {
        const current = await find(articleId);
        if (!current) return json({ error: "Artigo não encontrado." }, 404);
        if (current.sourceType !== "pdf") return json({ error: "Só artigos de PDF podem ter o arquivo trocado." }, 400);
        await store.put(key, bytes, "application/pdf");
        if (current.body) await snapshot(db, current, member.name, "Antes de trocar o PDF");
        const [saved] = await db.update(kbArticles).set({ body: built.body, fileKey: key, fileName, fileSize: file.size, pageCount, status: failed ? "failed" : "ready", statusMessage: message, processedAt: now, version: current.body ? current.version + 1 : current.version, updatedByName: member.name, updatedAt: now }).where(eq(kbArticles.id, current.id)).returning();
        if (current.fileKey) await store.delete(current.fileKey).catch(() => undefined);
        await audit("kb_file_replaced", current.id, `${fileName} (${pageCount} páginas)`);
        return json({ article: saved, processed: !failed, message });
      }

      const shared = await sharedFields(db, { visibility: form.get("visibility"), teamIds: (() => { try { return JSON.parse(String(form.get("teamIds") ?? "[]")); } catch { return []; } })(), description: form.get("description"), category: form.get("category") });
      if (shared.visibility === "teams" && !shared.teamIds.length) return json({ error: "Escolha pelo menos um time que pode ler, ou deixe para toda a equipe." }, 400);
      const clientId = await optionalId(db, clients, form.get("clientId"));
      const teamId = await optionalId(db, teams, form.get("teamId"));
      if (clientId === undefined) return json({ error: "Escolha um cliente válido." }, 400);
      if (teamId === undefined) return json({ error: "Escolha um time válido." }, 400);
      let title = cleanTitle(form.get("title")) || fileName.replace(/\.pdf$/i, "").slice(0, MAX_KB_TITLE) || "Documento PDF";
      const typed = Boolean(cleanTitle(form.get("title")));
      const [taken] = await db.select({ id: kbArticles.id }).from(kbArticles).where(sql`lower(${kbArticles.title}) = lower(${title})`).limit(1);
      if (taken && typed) return json({ error: "Já existe um artigo com esse título." }, 409);
      if (taken) title = `${title} (${now.slice(0, 10)})`.slice(0, MAX_KB_TITLE);
      await store.put(key, bytes, "application/pdf");
      const [created] = await db.insert(kbArticles).values({
        title, body: built.body, sourceType: "pdf", status: failed ? "failed" : "ready", statusMessage: message, processedAt: now, fileKey: key, fileName, fileSize: file.size, pageCount,
        clientId, teamId, tags: parseTags(String(form.get("tags") ?? "")).join(", "), description: shared.description, category: shared.category, visibility: shared.visibility,
        createdById: member.id, createdByName: member.name, updatedByName: member.name, createdAt: now, updatedAt: now,
      }).returning();
      await setTeams(db, created.id, shared.visibility, shared.teamIds);
      await audit("kb_file_uploaded", created.id, `${fileName} (${pageCount} páginas, ${Math.round(file.size / 1024)} KB)`);
      return json({ article: created, processed: !failed, message }, 201);
    }

    const body = await readJsonBody(request);
    if (body instanceof Response) return body;
    const action = String(body.action ?? "");

    if (action === "saveArticle") {
      const articleId = Number(body.articleId) || 0;
      const title = cleanTitle(body.title);
      const shared = await sharedFields(db, body);
      const current = articleId ? await find(articleId) : undefined;
      if (articleId && !current) return json({ error: "Artigo não encontrado." }, 404);
      const fixedText = Boolean(current && (current.sourceType === "link" || current.sourceType === "pdf"));
      const text = fixedText ? current!.body : cleanBody(body.body, current?.sourceType === "md" ? MD_LIMITS.text : MAX_KB_BODY);
      if (!title) return json({ error: "Dê um título que descreva o problema." }, 400);
      if (!fixedText && text.length < 10) return json({ error: "Escreva a solução (pelo menos uma frase)." }, 400);
      const clientId = await optionalId(db, clients, body.clientId);
      const teamId = await optionalId(db, teams, body.teamId);
      const ticketId = await optionalId(db, tickets, body.ticketId);
      if (clientId === undefined) return json({ error: "Escolha um cliente válido." }, 400);
      if (teamId === undefined) return json({ error: "Escolha um time válido." }, 400);
      if (ticketId === undefined) return json({ error: "Chamado não encontrado." }, 400);
      if (shared.visibility === "teams" && !shared.teamIds.length) return json({ error: "Escolha pelo menos um time que pode ler, ou deixe para toda a equipe." }, 400);
      if (current && !mayShare(current) && (shared.visibility !== current.visibility)) return json({ error: "Só quem criou o artigo ou um administrador muda quem pode lê-lo." }, 403);
      const [duplicate] = await db.select({ id: kbArticles.id }).from(kbArticles).where(sql`lower(${kbArticles.title}) = lower(${title})`).limit(1);
      if (duplicate && duplicate.id !== articleId) return json({ error: "Já existe um artigo com esse título. Abra-o e complemente." }, 409);
      const values = { title, body: text, clientId, teamId, tags: parseTags(body.tags).join(", "), description: shared.description, category: shared.category, updatedByName: member.name, updatedAt: now };
      if (current) {
        const contentChanged = title !== current.title || text !== current.body;
        if (contentChanged) await snapshot(db, current, member.name, "Antes da edição");
        const keepShare = mayShare(current);
        const [article] = await db.update(kbArticles).set({ ...values, ...(keepShare ? { visibility: shared.visibility } : {}), version: contentChanged ? current.version + 1 : current.version }).where(eq(kbArticles.id, current.id)).returning();
        if (keepShare) await setTeams(db, current.id, shared.visibility, shared.teamIds);
        await audit("kb_article_updated", article.id, article.title);
        return json({ article });
      }
      const [article] = await db.insert(kbArticles).values({ ...values, visibility: shared.visibility, processedAt: now, ticketId, createdById: member.id, createdByName: member.name, createdAt: now }).returning();
      await setTeams(db, article.id, shared.visibility, shared.teamIds);
      await audit("kb_article_created", article.id, article.title);
      return json({ article }, 201);
    }

    // Link: o Portal lê só páginas públicas, uma vez por pedido, e guarda o texto. Não tenta passar de login nem de bloqueio.
    if (action === "saveLink") {
      const url = normalizeUrl(String(body.url ?? ""));
      if (!url || url.length > KB_LIMITS.url) return json({ error: "Informe o endereço completo da página, começando com http:// ou https://." }, 400);
      if (!isSafePublicUrl(url)) return json({ error: "Este endereço não pode ser lido: só páginas públicas da internet (http ou https, sem usuário e senha, na porta padrão)." }, 400);
      const [same] = await db.select({ id: kbArticles.id, title: kbArticles.title }).from(kbArticles).where(eq(kbArticles.sourceUrl, url)).limit(1);
      if (same) return json({ error: "Este link já está cadastrado como artigo. Abra-o e use Atualizar." }, 409);
      const shared = await sharedFields(db, body);
      if (shared.visibility === "teams" && !shared.teamIds.length) return json({ error: "Escolha pelo menos um time que pode ler, ou deixe para toda a equipe." }, 400);
      const clientId = await optionalId(db, clients, body.clientId);
      const teamId = await optionalId(db, teams, body.teamId);
      if (clientId === undefined) return json({ error: "Escolha um cliente válido." }, 400);
      if (teamId === undefined) return json({ error: "Escolha um time válido." }, 400);
      const typed = cleanTitle(body.title);
      let title = typed || hostOf(url) || "Página da internet";
      const [taken] = await db.select({ id: kbArticles.id }).from(kbArticles).where(sql`lower(${kbArticles.title}) = lower(${title})`).limit(1);
      if (taken && typed) return json({ error: "Já existe um artigo com esse título." }, 409);
      if (taken) title = `${title} (${new Date().toISOString().slice(0, 10)})`.slice(0, MAX_KB_TITLE);
      const [created] = await db.insert(kbArticles).values({
        title, body: "", sourceType: "link", sourceUrl: url, status: "processing", clientId, teamId, tags: parseTags(body.tags).join(", "),
        description: shared.description, category: shared.category, visibility: shared.visibility, createdById: member.id, createdByName: member.name, updatedByName: member.name, createdAt: now, updatedAt: now,
      }).returning();
      await setTeams(db, created.id, shared.visibility, shared.teamIds);
      const result = await processLink(db, created, member.name, Boolean(typed));
      await audit("kb_link_processed", created.id, `${hostOf(url)}: ${result.ok ? "pronto" : result.message}`);
      return json({ article: result.article, processed: result.ok, message: result.message }, 201);
    }

    if (action === "reprocess") {
      const article = await find(body.articleId);
      if (!article) return json({ error: "Artigo não encontrado." }, 404);
      if (article.sourceType !== "link") return json({ error: "Só artigos de link podem ser atualizados pela página." }, 400);
      await db.update(kbArticles).set({ status: "processing" }).where(eq(kbArticles.id, article.id));
      // O título que a equipe escolheu fica; só o texto acompanha a página.
      const result = await processLink(db, article, member.name, true);
      await audit("kb_link_processed", article.id, `${hostOf(article.sourceUrl)}: ${result.ok ? "atualizado" : result.message}`);
      return json({ article: result.article, processed: result.ok, message: result.message });
    }

    if (action === "restoreVersion") {
      const article = await find(body.articleId);
      if (!article) return json({ error: "Artigo não encontrado." }, 404);
      const [version] = await db.select().from(kbArticleVersions).where(and(eq(kbArticleVersions.articleId, article.id), eq(kbArticleVersions.id, Number(body.versionId)))).limit(1);
      if (!version) return json({ error: "Versão não encontrada." }, 404);
      await snapshot(db, article, member.name, `Antes de voltar à versão ${version.version}`);
      const [saved] = await db.update(kbArticles).set({ title: version.title, body: version.body, version: article.version + 1, updatedByName: member.name, updatedAt: now }).where(eq(kbArticles.id, article.id)).returning();
      await audit("kb_article_restored", article.id, `${article.title} (versão ${version.version})`);
      return json({ article: saved });
    }

    if (action === "deleteArticle") {
      const articleId = Number(body.articleId);
      const article = await find(articleId);
      if (!article) return json({ error: "Artigo não encontrado." }, 404);
      if (member.role !== "admin" && article.createdById !== member.id) {
        await auditDenied(db, member, `Excluir o artigo ${article.title}`);
        return json({ error: "Só quem escreveu o artigo ou um administrador pode excluir." }, 403);
      }
      await db.delete(kbArticles).where(eq(kbArticles.id, articleId));
      if (article.fileKey) await fileStoreOrNull()?.delete(article.fileKey).catch(() => undefined);
      await audit("kb_article_deleted", articleId, article.title);
      return json({ ok: true });
    }

    return json({ error: "Ação desconhecida." }, 400);
  } catch (error) {
    return failure(error);
  }
}
