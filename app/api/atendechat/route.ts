import { and, desc, eq, gt, inArray, isNull, notInArray, sql } from "drizzle-orm";
import { getDb } from "../../../db";
import { appSettings, integrationKeys, teamMembers, teams, tickets } from "../../../db/schema";
import { auditDenied, writeAudit } from "../../audit";
import { checkRateLimit, getSessionMember, rateLimitKey, recordRateLimitFailure } from "../../auth-session";
import { readJsonBody } from "../../api-input";
import { atendechatFeatureEnabled, atendechatOff, afterRevocationMany, atendechatSql, revocationItemsMany } from "../../atendechat-server";
import { env } from "cloudflare:workers";
import { frameOrigin } from "../../atendechat-headers";
import { listLinks } from "../../atendechat-store";
import { hasTrustedOrigin } from "../../request-security";
import { isSafePublicUrl } from "../../link-preview";
import {
  ATENDECHAT_ACCESS, ATENDECHAT_SETTINGS, canOpenAtendechat, canTestFromServer, hostLabel, judgeTest, NOT_TESTABLE_MESSAGE, parseAccess,
  parseAtendechatUrl, parseTeamIds, parseTestResult, type AtendechatConfig,
} from "../../atendechat-link";

/**
 * Entrada do AtendeChat no Portal (H1).
 * GET                       → quem pode ver: { enabled, url }. Administrador recebe também a configuração, o teste e os dados da ponte.
 * POST { action: "save" }   → (administrador) endereço, quem vê e times.
 * POST { action: "test" }   → (administrador) o servidor tenta falar com o endereço (só público, na porta padrão).
 * POST { action: "open" }   → registra na auditoria que a pessoa abriu o AtendeChat pelo menu.
 */
type Db = ReturnType<typeof getDb>;

const TESTS_PER_HOUR = 10;
const USER_AGENT = "PortalDaEquipe/1.0 (teste de conexao)";

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

async function readConfig(db: Db) {
  const rows = await db.select().from(appSettings).where(inArray(appSettings.key, Object.values(ATENDECHAT_SETTINGS)));
  const value = (key: string) => rows.find((row) => row.key === key)?.value ?? "";
  const config: AtendechatConfig = { url: value(ATENDECHAT_SETTINGS.url), access: parseAccess(value(ATENDECHAT_SETTINGS.access)), teamIds: parseTeamIds(value(ATENDECHAT_SETTINGS.teams)) };
  return { config, test: parseTestResult(value(ATENDECHAT_SETTINGS.test)) };
}

/** Ponte que já existe: chaves do agente N1 e chamados que ele abriu. Só leitura. */
async function bridgeData(db: Db) {
  const keys = await db.select({ id: integrationKeys.id, name: integrationKeys.name, prefix: integrationKeys.keyPrefix, teamName: teams.name, lastUsedAt: integrationKeys.lastUsedAt, createdAt: integrationKeys.createdAt })
    .from(integrationKeys).leftJoin(teams, eq(integrationKeys.teamId, teams.id))
    .where(and(eq(integrationKeys.kind, "atendechat"), isNull(integrationKeys.revokedAt))).orderBy(desc(integrationKeys.createdAt));
  const monthAgo = new Date(Date.now() - 30 * 86400000).toISOString();
  const [open] = await db.select({ count: sql<number>`count(*)` }).from(tickets).where(and(eq(tickets.source, "atendechat"), notInArray(tickets.status, ["resolved", "canceled"])));
  const [recent] = await db.select({ count: sql<number>`count(*)`, last: sql<string | null>`max(${tickets.createdAt})` }).from(tickets).where(and(eq(tickets.source, "atendechat"), gt(tickets.createdAt, monthAgo)));
  const lastUse = keys.map((key) => key.lastUsedAt).filter((value): value is string => Boolean(value)).sort().at(-1) ?? null;
  return { keys, lastUse, openTickets: Number(open?.count ?? 0), ticketsLast30Days: Number(recent?.count ?? 0), lastTicketAt: recent?.last ?? null };
}

async function myTeamIds(db: Db, memberId: number) {
  return (await db.select({ teamId: teamMembers.teamId }).from(teamMembers).where(eq(teamMembers.memberId, memberId))).map((row) => row.teamId);
}

/** Tenta chegar ao endereço: até 4 redirecionamentos, cada um conferido como público; 8 segundos no total. */
async function probe(start: string) {
  const began = Date.now();
  let url = start;
  try {
    for (let hop = 0; hop < 4; hop++) {
      if (!isSafePublicUrl(url)) return { status: null as number | null, ms: Date.now() - began, refused: true };
      const response = await fetch(url, { method: "GET", redirect: "manual", headers: { "User-Agent": USER_AGENT, Accept: "text/html,*/*;q=0.5" }, signal: AbortSignal.timeout(8000) });
      await response.body?.cancel().catch(() => undefined);
      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get("location");
        if (!location) return { status: response.status, ms: Date.now() - began, refused: false };
        url = new URL(location, url).toString();
        continue;
      }
      return { status: response.status, ms: Date.now() - began, refused: false };
    }
    return { status: null, ms: Date.now() - began, refused: false };
  } catch {
    return { status: null, ms: Date.now() - began, refused: false };
  }
}

export async function GET() {
  // Interruptor desligado: o Portal responde como se o AtendeChat não existisse (sem item no menu, sem painel).
  if (!atendechatFeatureEnabled()) return json({ enabled: false, featureEnabled: false, url: "", frameOrigin: "" });
  try {
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member?.active) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);
    const { config, test } = await readConfig(db);
    const teamIds = await myTeamIds(db, member.id);
    const enabled = canOpenAtendechat(config, { role: member.role, teamIds });
    // Origem que o ambiente libera para abrir o AtendeChat dentro do Portal (a moldura só abre se for a do endereço salvo).
    const allowedFrameOrigin = frameOrigin((env as unknown as { ATENDECHAT_FRAME_ORIGIN?: string }).ATENDECHAT_FRAME_ORIGIN);
    if (member.role !== "admin") return json({ enabled, url: enabled ? config.url : "", frameOrigin: allowedFrameOrigin });
    const [allTeams, bridge] = await Promise.all([db.select({ id: teams.id, name: teams.name }).from(teams).orderBy(teams.name), bridgeData(db)]);
    return json({ enabled, url: enabled ? config.url : "", frameOrigin: allowedFrameOrigin, admin: { config, accessLabels: ATENDECHAT_ACCESS, teams: allTeams, test, bridge, testable: config.url ? canTestFromServer(config.url) : false } });
  } catch (error) {
    console.error("atendechat settings failed", error);
    return json({ error: "Não foi possível carregar o AtendeChat." }, 500);
  }
}

export async function POST(request: Request) {
  const off = atendechatOff();
  if (off) return off;
  try {
    if (!hasTrustedOrigin(request)) return json({ error: "Origem da solicitação não autorizada." }, 403);
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member?.active) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);
    const body = await readJsonBody(request);
    if (body instanceof Response) return body;
    const action = String(body.action ?? "");
    const now = new Date().toISOString();
    const save = (key: string, value: string) => db.insert(appSettings).values({ key, value, updatedAt: now }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: now } });

    if (action === "open") {
      const { config } = await readConfig(db);
      if (!canOpenAtendechat(config, { role: member.role, teamIds: await myTeamIds(db, member.id) })) return json({ error: "Você não tem acesso ao AtendeChat." }, 403);
      await writeAudit(db, { actorUserId: member.userId, actorName: member.name, action: "atendechat_opened", targetType: "setting", targetId: null, details: hostLabel(config.url) }).catch((error) => console.error("audit log failed", error));
      return json({ ok: true });
    }

    if (action !== "save" && action !== "test") return json({ error: "Ação desconhecida." }, 400);
    if (member.role !== "admin") {
      await auditDenied(db, member, "Configurar o AtendeChat");
      return json({ error: "Só administradores configuram o AtendeChat." }, 403);
    }

    if (action === "save") {
      const parsed = parseAtendechatUrl(body.url);
      if (!parsed.url) return json({ error: parsed.error }, 400);
      const access = parseAccess(body.access);
      const teamIds = parseTeamIds(body.teamIds);
      if (access === "teams") {
        if (!teamIds.length) return json({ error: "Escolha pelo menos um time." }, 400);
        const found = await db.select({ id: teams.id }).from(teams).where(inArray(teams.id, teamIds));
        if (found.length !== teamIds.length) return json({ error: "Um dos times escolhidos não existe mais." }, 400);
      }
      const before = await readConfig(db);
      // AtendeChat: quem está vinculado e deixa de ver o item (acesso mais restrito) tem a revogação gravada no MESMO lote
      // das configurações, com o estado que cada pessoa terá depois da mudança (inclui quem herda o acesso por time).
      const newConfig: AtendechatConfig = { url: parsed.url, access, teamIds: access === "teams" ? teamIds : [] };
      const linked = await listLinks(atendechatSql());
      const lossItems = await revocationItemsMany(db, linked.map((link) => ({ memberId: link.memberId, change: { config: newConfig } })), "access_removed", member.name);
      const steps = [
        save(ATENDECHAT_SETTINGS.url, parsed.url),
        save(ATENDECHAT_SETTINGS.access, access),
        save(ATENDECHAT_SETTINGS.teams, access === "teams" ? teamIds.join(",") : ""),
        // Endereço novo: o resultado do teste antigo não vale mais.
        ...(before.config.url !== parsed.url ? [db.delete(appSettings).where(eq(appSettings.key, ATENDECHAT_SETTINGS.test))] : []),
      ];
      if (lossItems.length) await db.batch([...lossItems, ...steps] as unknown as [(typeof steps)[number], ...(typeof steps)[number][]]);
      else for (const step of steps) await step;
      await writeAudit(db, { actorUserId: member.userId, actorName: member.name, action: "atendechat_config", targetType: "setting", targetId: null, details: `${hostLabel(parsed.url)} · ${ATENDECHAT_ACCESS[access]}` }).catch((error) => console.error("audit log failed", error));
      if (lossItems.length) await afterRevocationMany(db, linked.map((link) => link.memberId), member.name, member.userId);
      return json({ ok: true, url: parsed.url });
    }

    // test
    const { config } = await readConfig(db);
    if (!config.url) return json({ error: "Salve o endereço antes de testar." }, 400);
    if (!canTestFromServer(config.url)) return json({ error: NOT_TESTABLE_MESSAGE, testable: false }, 400);
    const limitKey = await rateLimitKey("atendechat-test", String(member.id), "any");
    if ((await checkRateLimit(limitKey, db)).blocked) return json({ error: `Você já testou ${TESTS_PER_HOUR} vezes na última hora. Tente mais tarde.` }, 429);
    await recordRateLimitFailure(limitKey, { maxAttempts: TESTS_PER_HOUR, windowMinutes: 60, blockMinutes: 30 }, db);
    const result = await probe(config.url);
    const judged = judgeTest(result.status, result.ms, now);
    await save(ATENDECHAT_SETTINGS.test, JSON.stringify(judged));
    await writeAudit(db, { actorUserId: member.userId, actorName: member.name, action: "atendechat_tested", targetType: "setting", targetId: null, details: `${hostLabel(config.url)} · ${judged.ok ? "respondeu" : "não respondeu"}${judged.status ? ` (${judged.status})` : ""}` }).catch((error) => console.error("audit log failed", error));
    return json({ ok: true, test: judged });
  } catch (error) {
    console.error("atendechat request failed", error);
    return json({ error: "Não foi possível concluir esta operação agora." }, 500);
  }
}
