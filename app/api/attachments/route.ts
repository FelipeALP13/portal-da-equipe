import { and, asc, count, eq } from "drizzle-orm";
import { fileStore } from "../../file-store";
import { getDb } from "../../../db";
import { attachments, plans, portalReports, taskEvents, tasks, tickets } from "../../../db/schema";
import { isOpenReport, MAX_REPORT_IMAGES, reportImageProblem } from "../../portal-reports";
import { MODULE_OFF_MESSAGE } from "../../modules";
import { loadModules } from "../../modules-store";
import { loadPlanningScope, logPlanEvent } from "../../planning-store";
import { getSessionMember } from "../../auth-session";
import { hasTrustedOrigin } from "../../request-security";
import { writeAudit } from "../../audit";
import { ATTACHMENT_TYPES, MAX_ATTACHMENT_BYTES, MAX_ATTACHMENTS_PER_COMMENT, MAX_ATTACHMENTS_PER_ITEM, attachmentError, cleanFileName, contentDisposition, contentMatches, extensionOf } from "../../attachments";

type Db = ReturnType<typeof getDb>;
type OwnerType = "task" | "ticket" | "task_comment" | "plan" | "portal_report";

/** Documento oficial do planejamento: só PDF, Word (.docx) e Excel (.xlsx), até 10 por plano. */
const PLAN_DOCUMENT_EXTENSIONS = ["pdf", "docx", "xlsx"];
const MAX_PLAN_DOCUMENTS = 10;

/**
 * Arquivos do planejamento não seguem a regra das demandas (qualquer pessoa logada): ver é de administradores e líderes de time, e enviar ou excluir é
 * de administradores, com o módulo ligado. Devolve a resposta de recusa, ou null se pode.
 */
async function planningDocumentsGuard(db: Db, member: { id: number; role: string }, need: "view" | "manage") {
  if (!(await loadModules(db)).planning) return json({ error: MODULE_OFF_MESSAGE }, 403);
  const scope = await loadPlanningScope(db, member);
  if (need === "manage" ? scope.canManageDocuments : scope.canViewDocuments) return null;
  return json({ error: need === "manage" ? "Só administradores enviam ou excluem o documento do planejamento." : "Só administradores e líderes de time abrem os documentos do planejamento." }, 403);
}

/**
 * Print de um relato de problema: só quem relatou e os administradores veem, enviam ou excluem (igual ao próprio relato).
 * Para os demais a resposta é "não encontrado", sem revelar que o arquivo existe. Devolve o relato quando pode.
 */
async function reportFor(db: Db, member: { id: number; role: string }, reportId: number) {
  if (!Number.isInteger(reportId) || reportId <= 0) return null;
  const [report] = await db.select({ createdById: portalReports.createdById, status: portalReports.status }).from(portalReports).where(eq(portalReports.id, reportId)).limit(1);
  return report && (member.role === "admin" || report.createdById === member.id) ? report : null;
}

const notFound = () => json({ error: "Arquivo não encontrado." }, 404);
const viewerRefusal = () => json({ error: "Seu perfil pode apenas visualizar." }, 403);

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

const bucket = () => fileStore();

function failure(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  console.error("attachments request failed", error);
  if (message.includes("no such table")) return json({ error: "O banco ainda não tem os anexos. Publique novamente para aplicar as migrações." }, 500);
  return json({ error: "Não foi possível concluir esta operação agora." }, 500);
}

const ownerTypeOf = (value: unknown): OwnerType | null => (value === "task" || value === "ticket" || value === "task_comment" || value === "plan" || value === "portal_report" ? value : null);

async function ownerExists(db: Db, type: OwnerType, id: number) {
  if (!Number.isInteger(id) || id <= 0) return false;
  const [row] = type === "portal_report"
    ? await db.select({ id: portalReports.id }).from(portalReports).where(eq(portalReports.id, id)).limit(1)
    : type === "task"
    ? await db.select({ id: tasks.id }).from(tasks).where(eq(tasks.id, id)).limit(1)
    : type === "plan"
      ? await db.select({ id: plans.id }).from(plans).where(eq(plans.id, id)).limit(1)
      : type === "task_comment"
      ? await db.select({ id: taskEvents.id }).from(taskEvents).where(and(eq(taskEvents.id, id), eq(taskEvents.kind, "comment"))).limit(1)
      : await db.select({ id: tickets.id }).from(tickets).where(eq(tickets.id, id)).limit(1);
  return Boolean(row);
}

const publicRow = (row: typeof attachments.$inferSelect) => ({ id: row.id, fileName: row.fileName, contentType: row.contentType, size: row.size, uploadedById: row.uploadedById, uploadedByName: row.uploadedByName, createdAt: row.createdAt, url: `/api/attachments?id=${row.id}` });

export async function GET(request: Request) {
  try {
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member?.active) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);
    const params = new URL(request.url).searchParams;

    // Baixar/abrir um arquivo.
    const id = Number(params.get("id"));
    if (id) {
      const [row] = await db.select().from(attachments).where(eq(attachments.id, id)).limit(1);
      if (!row) return json({ error: "Arquivo não encontrado." }, 404);
      if (row.ownerType === "plan") { const refused = await planningDocumentsGuard(db, member, "view"); if (refused) return refused; }
      if (row.ownerType === "portal_report" && !(await reportFor(db, member, row.ownerId))) return notFound();
      // Recusa por padrão: tipo desconhecido ou item que já não existe não abre arquivo, mesmo que tenha sobrado.
      const owner = ownerTypeOf(row.ownerType);
      if (!owner || !(await ownerExists(db, owner, row.ownerId))) return json({ error: "Arquivo não encontrado." }, 404);
      const object = await bucket().get(row.storageKey);
      if (!object) return json({ error: "Arquivo não encontrado." }, 404);
      const type = ATTACHMENT_TYPES[extensionOf(row.fileName)];
      const inline = Boolean(type?.inline) && params.get("download") !== "1";
      return new Response(object.body, {
        headers: {
          "Content-Type": type?.mime ?? "application/octet-stream",
          "Content-Disposition": contentDisposition(row.fileName, inline),
          "X-Content-Type-Options": "nosniff",
          // Mesmo aberto no navegador, o arquivo não roda scripts nem acessa o Portal.
          "Content-Security-Policy": "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; object-src 'self'",
          "Cache-Control": row.ownerType === "plan" || row.ownerType === "portal_report" ? "private, no-store" : "private, max-age=300",
        },
      });
    }

    const ownerType = ownerTypeOf(params.get("ownerType"));
    const ownerId = Number(params.get("ownerId"));
    if (!ownerType || !ownerId) return json({ error: "Informe a demanda ou o chamado." }, 400);
    if (ownerType === "plan") { const refused = await planningDocumentsGuard(db, member, "view"); if (refused) return refused; }
    if (ownerType === "portal_report" && !(await reportFor(db, member, ownerId))) return notFound();
    const rows = await db.select().from(attachments).where(and(eq(attachments.ownerType, ownerType), eq(attachments.ownerId, ownerId))).orderBy(asc(attachments.createdAt), asc(attachments.id));
    return json({ attachments: rows.map(publicRow), canEdit: member.role !== "viewer", meId: member.id, isAdmin: member.role === "admin" });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    if (!hasTrustedOrigin(request)) return json({ error: "Origem da solicitação não autorizada." }, 403);
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member?.active) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);

    // Excluir: quem enviou ou um administrador.
    if ((request.headers.get("content-type") ?? "").includes("application/json")) {
      if (Number(request.headers.get("content-length") ?? 0) > 4096) return json({ error: "Pedido inválido." }, 400);
      const body = await request.json().catch(() => null) as { action?: string; id?: unknown } | null;
      if (!body || body.action !== "delete") return json({ error: "Ação desconhecida." }, 400);
      const [row] = await db.select().from(attachments).where(eq(attachments.id, Number(body.id))).limit(1);
      if (member.role === "viewer" && row?.ownerType !== "portal_report") return viewerRefusal();
      if (!row) return notFound();
      if (row.ownerType === "plan") { const refused = await planningDocumentsGuard(db, member, "manage"); if (refused) return refused; }
      if (row.ownerType === "portal_report") {
        const report = await reportFor(db, member, row.ownerId);
        if (!report) return notFound();
        if (member.role !== "admin" && report.status !== "open") return json({ error: "Relatos em correção ou decididos ficam no histórico." }, 409);
      }
      if (row.uploadedById !== member.id && member.role !== "admin") return json({ error: "Só quem enviou ou um administrador pode excluir o arquivo." }, 403);
      await db.delete(attachments).where(eq(attachments.id, row.id));
      await bucket().delete(row.storageKey).catch((error) => console.error("attachment object delete failed", error));
      if (row.ownerType === "plan") await logPlanEvent(db, { planId: row.ownerId, entityType: "document", entityId: row.id, action: "deleted", summary: `Excluiu o documento “${row.fileName}”`, actor: { id: member.id, name: member.name }, now: new Date().toISOString() });
      await writeAudit(db, { actorUserId: member.userId, actorName: member.name, action: "attachment_deleted", targetType: row.ownerType, targetId: row.ownerId, details: row.fileName }).catch(() => undefined);
      return json({ ok: true });
    }

    // Enviar um arquivo (formulário com ownerType, ownerId e file).
    if (Number(request.headers.get("content-length") ?? 0) > MAX_ATTACHMENT_BYTES + 64 * 1024) return json({ error: `O arquivo passa de ${MAX_ATTACHMENT_BYTES / 1024 / 1024} MB.` }, 413);
    const form = await request.formData();
    const ownerType = ownerTypeOf(form.get("ownerType"));
    const ownerId = Number(form.get("ownerId"));
    const file = form.get("file");
    if (member.role === "viewer" && ownerType !== "portal_report") return viewerRefusal();
    if (ownerType === "portal_report") {
      const report = await reportFor(db, member, ownerId);
      if (!report) return json({ error: "Relato não encontrado." }, 404);
      if (!isOpenReport(report.status)) return json({ error: "Este relato já foi encerrado." }, 409);
    }
    if (!ownerType || !(await ownerExists(db, ownerType, ownerId))) return json({ error: ownerType === "task_comment" ? "Comentário não encontrado." : "Demanda ou chamado não encontrado." }, 404);
    if (ownerType === "plan") {
      const refused = await planningDocumentsGuard(db, member, "manage");
      if (refused) return refused;
      if (!PLAN_DOCUMENT_EXTENSIONS.includes(extensionOf(cleanFileName(file instanceof File ? file.name : "")))) return json({ error: "Para o planejamento, envie PDF, Word (.docx) ou Excel (.xlsx)." }, 400);
    }
    if (ownerType === "task_comment") {
      // Arquivo de comentário: só quem escreveu o comentário (ou um administrador) anexa.
      const [comment] = await db.select({ actorId: taskEvents.actorId }).from(taskEvents).where(eq(taskEvents.id, ownerId)).limit(1);
      if (comment?.actorId !== member.id && member.role !== "admin") return json({ error: "Só quem escreveu o comentário anexa arquivos a ele." }, 403);
    }
    if (!(file instanceof File)) return json({ error: "Escolha um arquivo." }, 400);
    const fileName = cleanFileName(file.name);
    const problem = attachmentError(fileName, file.size);
    if (problem) return json({ error: problem }, 400);
    if (ownerType === "portal_report") {
      const current = await db.select({ size: attachments.size }).from(attachments).where(and(eq(attachments.ownerType, ownerType), eq(attachments.ownerId, ownerId)));
      const limit = reportImageProblem(fileName, file.size, { count: current.length, bytes: current.reduce((sum, item) => sum + item.size, 0) });
      if (limit) return json({ error: limit }, 400);
    }
    const [{ value: existing }] = await db.select({ value: count() }).from(attachments).where(and(eq(attachments.ownerType, ownerType), eq(attachments.ownerId, ownerId)));
    const limit = ownerType === "task_comment" ? MAX_ATTACHMENTS_PER_COMMENT : ownerType === "plan" ? MAX_PLAN_DOCUMENTS : ownerType === "portal_report" ? MAX_REPORT_IMAGES : MAX_ATTACHMENTS_PER_ITEM;
    if (existing >= limit) return json({ error: ownerType === "plan" ? `Limite de ${limit} documentos por plano.` : ownerType === "task_comment" ? `Um comentário aceita até ${limit} arquivos.` : `Limite de ${limit} arquivos por item.` }, 400);
    const bytes = new Uint8Array(await file.arrayBuffer());
    const extension = extensionOf(fileName);
    if (!contentMatches(extension, bytes)) return json({ error: "O conteúdo do arquivo não corresponde ao tipo indicado." }, 400);
    const storageKey = `attachments/${ownerType}/${ownerId}/${crypto.randomUUID()}.${extension}`;
    await bucket().put(storageKey, bytes, ATTACHMENT_TYPES[extension].mime);
    const [row] = await db.insert(attachments).values({ ownerType, ownerId, storageKey, fileName, contentType: ATTACHMENT_TYPES[extension].mime, size: bytes.length, uploadedById: member.id, uploadedByName: member.name }).returning();
    if (ownerType === "plan") await logPlanEvent(db, { planId: ownerId, entityType: "document", entityId: row.id, action: "uploaded", summary: `Enviou o documento “${row.fileName}”`, actor: { id: member.id, name: member.name }, now: new Date().toISOString() });
    return json({ attachment: publicRow(row) }, 201);
  } catch (error) {
    return failure(error);
  }
}
