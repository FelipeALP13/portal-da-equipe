// Cola do AtendeChat no Worker: D1 → SqlDb, ambiente → cliente, autenticação do segredo compartilhado e auditoria.
import { env } from "cloudflare:workers";
import { getDb } from "../db";
import { writeAudit } from "./audit";
import { checkRateLimit, rateLimitKey, recordRateLimitFailure } from "./auth-session";
import { atendechatApiFromEnv, fetchAtendechatUsers, revokeSessions, type AtendechatApi } from "./atendechat-client";
import { atendechatFeatureOn, canOpenAtendechat, type AtendechatConfig } from "./atendechat-link";
import { FIRST_ATTEMPT_TIMEOUT_MS, REVOKE_CALL_TIMEOUT_MS, type RevocationReason } from "./atendechat-revocations";
import { sharedSecretMatches } from "./atendechat-sso";
import { getLink, listLinks, loadSsoContext, markStalled, processRevocation, retryDueRevocations, revocationStatements, type ProcessResult, type RevokeClient, type SqlDb, type SqlStatement } from "./atendechat-store";
import { clientIp } from "./request-security";

type D1Like = {
  prepare(sql: string): { bind(...values: unknown[]): { all(): Promise<{ results?: unknown[] }>; run(): Promise<{ meta?: { changes?: number } }> } };
  batch(statements: unknown[]): Promise<unknown>;
};

type Db = ReturnType<typeof getDb>;

export function atendechatSql(): SqlDb {
  const d1 = (env as unknown as { DB: D1Like }).DB;
  if (!d1) throw new Error("O banco D1 não está disponível.");
  return {
    async all<T>(sql: string, params: unknown[] = []) { return ((await d1.prepare(sql).bind(...params).all()).results ?? []) as T[]; },
    async run(sql: string, params: unknown[] = []) { return { changes: Number((await d1.prepare(sql).bind(...params).run()).meta?.changes ?? 0) }; },
    async batch(statements: SqlStatement[]) { await d1.batch(statements.map((item) => d1.prepare(item.sql).bind(...item.params))); },
  };
}

/** Interruptor `ATENDECHAT_ENABLED`: desligado, nada do AtendeChat funciona no Portal. */
export const atendechatFeatureEnabled = (): boolean => atendechatFeatureOn((env as unknown as { ATENDECHAT_ENABLED?: string }).ATENDECHAT_ENABLED);
/** Resposta das rotas do AtendeChat com o interruptor desligado (parece que a rota não existe). Devolve `null` quando pode seguir. */
export const atendechatOff = (): Response | null => (atendechatFeatureEnabled() ? null : Response.json({ error: "Recurso indisponível." }, { status: 404, headers: { "Cache-Control": "no-store" } }));

export const atendechatApi = (): AtendechatApi | null => atendechatApiFromEnv(env as unknown as { PORTAL_SSO_SECRET?: string; ATENDECHAT_API_URL?: string });

export const atendechatRevokeClient = (): RevokeClient => ({ revoke: (input, timeoutMs) => revokeSessions(atendechatApi(), input, timeoutMs) });
export const lookupAtendechatUsers = (id?: number) => fetchAtendechatUsers(atendechatApi(), id);

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Chamadas de servidor para servidor (o AtendeChat chamando o Portal): `Authorization: Bearer <PORTAL_SSO_SECRET>`.
 * Sem segredo configurado, as rotas ficam desligadas (503). Erro de segredo: 401 e, depois de 10 erros em 15 minutos
 * do mesmo endereço, 429. Devolve `null` quando pode seguir.
 */
export async function requireAtendechatServer(request: Request, db: Db): Promise<Response | null> {
  if (!atendechatApi()) return json({ error: "not_configured" }, 503);
  const key = await rateLimitKey("atendechat-server", "secret", clientIp(request));
  if ((await checkRateLimit(key, db)).blocked) return json({ error: "too_many_attempts" }, 429);
  const secret = (env as unknown as { PORTAL_SSO_SECRET?: string }).PORTAL_SSO_SECRET;
  if (!(await sharedSecretMatches(request.headers.get("authorization"), secret))) {
    await recordRateLimitFailure(key, { maxAttempts: 10, windowMinutes: 15, blockMinutes: 15 }, db);
    return json({ error: "unauthorized" }, 401);
  }
  return null;
}

export const auditSafe = (db: Db, entry: Parameters<typeof writeAudit>[1]) => writeAudit(db, entry).catch((error) => console.error("audit log failed", error));

/** Audita as revogações que viraram "paradas" agora (uma só vez cada). */
export async function auditNewlyStalled(db: Db, sql: SqlDb) {
  for (const row of await markStalled(sql, Date.now())) {
    await auditSafe(db, { action: "atendechat_revocation_stalled", targetType: "atendechat_user", targetId: row.atendechatUserId, details: `${row.memberName || "Pessoa removida"} · ${row.attempts} tentativas${row.lastError ? ` · ${row.lastError}` : ""}` });
  }
}

/** Primeira tentativa logo depois do lote (limite curto). */
export async function attemptRevocationNow(db: Db, sql: SqlDb, memberOrUserId: { atendechatUserId: number }) {
  const [row] = await sql.all<{ id: number }>(`SELECT id FROM atendechat_revocations WHERE atendechat_user_id = ? AND status = 'pending'`, [memberOrUserId.atendechatUserId]);
  if (!row) return null;
  const result = await processRevocation(sql, atendechatRevokeClient(), row.id, { now: Date.now(), timeoutMs: FIRST_ATTEMPT_TIMEOUT_MS });
  await auditAttempt(db, sql, [result]);
  return result;
}

/** Novas tentativas das que já podem (a espera acabou). Chamado ao abrir o painel e a cada pedido de SSO. */
export async function retryDue(db: Db, sql: SqlDb, limit = 3, timeoutMs = REVOKE_CALL_TIMEOUT_MS) {
  const results = await retryDueRevocations(sql, atendechatRevokeClient(), { now: Date.now(), limit, timeoutMs });
  await auditAttempt(db, sql, results);
  return results;
}

export async function auditAttempt(db: Db, sql: SqlDb, results: ProcessResult[]) {
  for (const result of results) {
    if (result.result === "done" || result.result === "gone") {
      await auditSafe(db, { action: "atendechat_revoked", targetType: "atendechat_revocation", targetId: result.id, details: result.result === "gone" ? "Usuário não existe mais no AtendeChat" : "Sessões encerradas no AtendeChat" });
    }
  }
  if (results.some((result) => result.result === "failed")) await auditNewlyStalled(db, sql);
}

// ---------- Quando a pessoa perde o direito (desativar, excluir, mudar perfil ou time, tirar o acesso) ----------

type BatchItem = Parameters<Db["batch"]>[0][number];

/**
 * Comando SQL com `?` → item aceito pelo `db.batch` do Drizzle (que só pede `_prepare()`), para entrar no MESMO lote
 * atômico do D1 que a mudança. O `db.run` do Drizzle não serve em lote.
 */
function toBatchItem(statement: SqlStatement): BatchItem {
  const d1 = (env as unknown as { DB: D1Like }).DB;
  const item = {
    _prepare() {
      return { stmt: d1.prepare(statement.sql), getQuery: () => ({ sql: statement.sql, params: statement.params }), mapResult: (result: unknown) => result };
    },
  };
  return item as unknown as BatchItem;
}

export type AccessChange = { active?: boolean; role?: string; teamIds?: readonly number[]; config?: AtendechatConfig };

/**
 * Itens de revogação para colocar ANTES da mudança, no mesmo `db.batch` (tudo ou nada). Vazio quando a pessoa não tem
 * vínculo ou, sem `always`, quando a mudança não tira o acesso dela ao AtendeChat. O usuário do AtendeChat é lido do
 * vínculo dentro do lote, então a revogação sobrevive à exclusão da pessoa.
 */
export async function revocationItems(db: Db, memberId: number, reason: RevocationReason, actorName: string, change: AccessChange = {}, always = false): Promise<BatchItem[]> {
  const sql = atendechatSql();
  if (!(await getLink(sql, memberId))) return [];
  if (!always) {
    const context = await loadSsoContext(sql, { memberId, now: Date.now() });
    if (!context.member) return [];
    const config = change.config ?? context.config;
    const before = context.member.active && canOpenAtendechat(context.config, { role: context.member.role, teamIds: context.member.teamIds });
    const after = (change.active ?? context.member.active) && canOpenAtendechat(config, { role: change.role ?? context.member.role, teamIds: change.teamIds ?? context.member.teamIds });
    if (!(before && !after)) return [];
  }
  return revocationStatements(memberId, { reason, scope: "sso", actorName, now: Date.now() }).map((item) => toBatchItem(item));
}

/** Itens de revogação para várias pessoas de uma vez, cada uma com o estado que ela terá DEPOIS da mudança. */
export async function revocationItemsMany(db: Db, entries: { memberId: number; change: AccessChange }[], reason: RevocationReason, actorName: string): Promise<BatchItem[]> {
  const items: BatchItem[] = [];
  for (const entry of entries) items.push(...(await revocationItems(db, entry.memberId, reason, actorName, entry.change)));
  return items;
}

/** Depois do lote: primeira tentativa para cada pessoa que perdeu o direito. */
export async function afterRevocationMany(db: Db, memberIds: number[], actorName: string, actorUserId: string | null) {
  for (const memberId of memberIds) await afterRevocation(db, memberId, actorName, actorUserId);
}

/** Roda a mudança junto com os itens de revogação (se houver) num lote atômico; devolve o resultado da mudança. */
export async function runWithRevocation<T extends BatchItem>(db: Db, items: BatchItem[], change: T): Promise<Awaited<T>> {
  if (!items.length) return (await change) as Awaited<T>;
  const results = await db.batch([...items, change] as unknown as [BatchItem, ...BatchItem[]]);
  return results[results.length - 1] as Awaited<T>;
}

/** Depois do lote: primeira tentativa de entregar a revogação da pessoa (pode ter sido excluída) e auditoria. */
export async function afterRevocation(db: Db, memberId: number, actorName: string, actorUserId: string | null) {
  const sql = atendechatSql();
  const [row] = await sql.all<{ id: number; atendechatUserId: number }>(`SELECT id, atendechat_user_id AS atendechatUserId FROM atendechat_revocations WHERE member_id = ? AND status = 'pending' ORDER BY id DESC LIMIT 1`, [memberId]);
  if (!row) return;
  await auditSafe(db, { actorUserId, actorName, action: "atendechat_revoked", targetType: "atendechat_user", targetId: row.atendechatUserId, details: "Pedido de encerrar as sessões do Portal no AtendeChat" });
  await attemptRevocationNow(db, sql, { atendechatUserId: row.atendechatUserId });
}

/**
 * Rede de segurança (não é o caminho principal): quem está vinculado, não pode mais abrir o AtendeChat e ainda não tem um
 * pedido de revogação por perda de direito desde o vínculo ganha um. As mudanças de time, perfil, desativação e configuração
 * já gravam a revogação NO MESMO LOTE da mudança (`revocationItemsMany`); esta varredura só recupera o que escapar
 * (por exemplo, uma mudança feita por outro caminho). Roda ao abrir o painel de vínculos.
 */
export async function sweepLostAccess(db: Db, actorName: string, actorUserId: string | null, reason: RevocationReason = "access_removed") {
  const sql = atendechatSql();
  const links = await listLinks(sql);
  const queued: number[] = [];
  for (const link of links) {
    const context = await loadSsoContext(sql, { memberId: link.memberId, now: Date.now() });
    const allowed = Boolean(context.member?.active) && context.member !== null && canOpenAtendechat(context.config, { role: context.member.role, teamIds: context.member.teamIds });
    if (allowed) continue;
    // Só uma revogação POR PERDA DE DIREITO (pendente ou concluída) depois do vínculo cobre esta perda. Um pedido manual,
    // de desvincular ou de trocar não cobre: era a causa de uma perda real passar sem registro.
    const [already] = await sql.all(`SELECT 1 AS x FROM atendechat_revocations WHERE atendechat_user_id = ? AND created_at >= ? AND reason IN ('access_removed', 'member_deactivated', 'member_deleted') LIMIT 1`, [link.atendechatUserId, link.createdAt]);
    if (already) continue;
    await sql.batch(revocationStatements(link.memberId, { reason, scope: "sso", actorName, now: Date.now() }));
    queued.push(link.memberId);
  }
  for (const memberId of queued) await afterRevocation(db, memberId, actorName, actorUserId);
  return queued.length;
}
