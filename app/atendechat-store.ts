// Acesso ao banco do AtendeChat no Portal (vínculos, códigos do login único e revogações pendentes).
// SQL escrito à mão por uma razão: os lotes atômicos (capturar o usuário antigo, apagar códigos e mudar o vínculo)
// precisam de INSERT ... SELECT e de RETURNING, e assim os mesmos comandos rodam no D1 e nos testes (node:sqlite).
// Sem importar nada do Worker: quem fala com o D1 é `app/atendechat-server.ts`.
import { ATENDECHAT_SETTINGS, parseAccess, parseTeamIds, type AtendechatConfig } from "./atendechat-link.ts";
import {
  backoffMs, BACKOFF_MAX_MS, KEEP_DONE_DAYS, LEASE_MS, STALL_AGE_MS, STALL_ATTEMPTS, shortError,
  type RevocationReason, type RevokeOutcome, type RevokeScope,
} from "./atendechat-revocations.ts";
import { canIssueSso, type SsoContext } from "./atendechat-sso.ts";

export type SqlStatement = { sql: string; params: unknown[] };
export interface SqlDb {
  all<T = Record<string, unknown>>(sql: string, params?: unknown[]): Promise<T[]>;
  run(sql: string, params?: unknown[]): Promise<{ changes: number }>;
  /** Tudo ou nada. */
  batch(statements: SqlStatement[]): Promise<void>;
}

export const stmt = (sql: string, ...params: unknown[]): SqlStatement => ({ sql, params });
export const iso = (ms: number) => new Date(ms).toISOString();

// ---------- Revogações: pedido dentro de um lote atômico ----------

/**
 * Pedido de revogação do usuário do AtendeChat ligado à pessoa. O usuário é lido do vínculo DENTRO do lote,
 * antes de qualquer mudança, então vale o vínculo de agora mesmo se ele for apagado ou trocado logo depois.
 * `ON CONFLICT DO NOTHING`: já existe pendente para esse usuário (índice único parcial) → o pedido novo é coberto.
 * Escopo "all" sobe uma pendente "sso" para "all" (nunca o contrário).
 */
export function revocationStatements(memberId: number, input: { reason: RevocationReason; scope: RevokeScope; actorName: string; now: number }): SqlStatement[] {
  const at = iso(input.now);
  const list = [stmt(
    `INSERT INTO atendechat_revocations (atendechat_user_id, member_id, member_name, reason, status, scope, attempts, next_attempt_at, requested_by_name, created_at)
     SELECT l.atendechat_user_id, l.member_id, COALESCE(m.name, ''), ?, 'pending', ?, 0, ?, ?, ?
     FROM atendechat_links l JOIN members m ON m.id = l.member_id WHERE l.member_id = ?
     ON CONFLICT DO NOTHING`,
    input.reason, input.scope, at, input.actorName, at, memberId,
  )];
  if (input.scope === "all") {
    list.push(stmt(`UPDATE atendechat_revocations SET scope = 'all' WHERE status = 'pending' AND scope <> 'all' AND atendechat_user_id = (SELECT atendechat_user_id FROM atendechat_links WHERE member_id = ?)`, memberId));
  }
  list.push(stmt(`DELETE FROM atendechat_sso_codes WHERE member_id = ?`, memberId));
  return list;
}

export const unlinkStatements = (memberId: number, actorName: string, now: number): SqlStatement[] => [
  ...revocationStatements(memberId, { reason: "unlinked", scope: "sso", actorName, now }),
  stmt(`DELETE FROM atendechat_links WHERE member_id = ?`, memberId),
];

export const relinkStatements = (memberId: number, user: { id: number; name: string }, actorName: string, now: number): SqlStatement[] => [
  ...revocationStatements(memberId, { reason: "relinked", scope: "sso", actorName, now }),
  stmt(`UPDATE atendechat_links SET atendechat_user_id = ?, atendechat_user_name = ?, linked_by_name = ?, created_at = ? WHERE member_id = ?`, user.id, user.name, actorName, iso(now), memberId),
];

export const linkStatement = (memberId: number, user: { id: number; name: string }, actorName: string, now: number) =>
  stmt(`INSERT INTO atendechat_links (member_id, atendechat_user_id, atendechat_user_name, linked_by_name, created_at) VALUES (?, ?, ?, ?, ?)`, memberId, user.id, user.name, actorName, iso(now));

// ---------- Leituras ----------

export type LinkRow = { memberId: number; atendechatUserId: number; atendechatUserName: string; linkedByName: string; createdAt: string };

export const getLink = async (sql: SqlDb, memberId: number) =>
  (await sql.all<LinkRow>(`SELECT member_id AS memberId, atendechat_user_id AS atendechatUserId, atendechat_user_name AS atendechatUserName, linked_by_name AS linkedByName, created_at AS createdAt FROM atendechat_links WHERE member_id = ?`, [memberId]))[0] ?? null;

export const listLinks = (sql: SqlDb) =>
  sql.all<LinkRow>(`SELECT member_id AS memberId, atendechat_user_id AS atendechatUserId, atendechat_user_name AS atendechatUserName, linked_by_name AS linkedByName, created_at AS createdAt FROM atendechat_links ORDER BY created_at`);

export async function hasPendingRevocation(sql: SqlDb, atendechatUserId: number) {
  return (await sql.all(`SELECT 1 AS x FROM atendechat_revocations WHERE atendechat_user_id = ? AND status = 'pending' LIMIT 1`, [atendechatUserId])).length > 0;
}

export async function readConfig(sql: SqlDb): Promise<AtendechatConfig> {
  const rows = await sql.all<{ key: string; value: string }>(`SELECT key, value FROM app_settings WHERE key IN (?, ?, ?)`, [ATENDECHAT_SETTINGS.url, ATENDECHAT_SETTINGS.access, ATENDECHAT_SETTINGS.teams]);
  const value = (key: string) => rows.find((row) => row.key === key)?.value ?? "";
  return { url: value(ATENDECHAT_SETTINGS.url), access: parseAccess(value(ATENDECHAT_SETTINGS.access)), teamIds: parseTeamIds(value(ATENDECHAT_SETTINGS.teams)) };
}

/** Monta o que `canIssueSso` precisa, direto do banco (sem cache: a decisão é sempre a de agora). */
export async function loadSsoContext(sql: SqlDb, input: { memberId: number; sessionId?: number; expectedAtendechatUserId?: number; now: number }): Promise<SsoContext> {
  const [memberRows, teamRows, config, link, sessionRows] = await Promise.all([
    sql.all<{ active: number; role: string }>(`SELECT active, role FROM members WHERE id = ?`, [input.memberId]),
    sql.all<{ teamId: number }>(`SELECT team_id AS teamId FROM team_members WHERE member_id = ?`, [input.memberId]),
    readConfig(sql),
    getLink(sql, input.memberId),
    input.sessionId === undefined ? Promise.resolve(undefined) : sql.all<{ memberId: number; createdAt: string; expiresAt: string; lastSeenAt: string | null }>(`SELECT member_id AS memberId, created_at AS createdAt, expires_at AS expiresAt, last_seen_at AS lastSeenAt FROM sessions WHERE id = ?`, [input.sessionId]),
  ]);
  const member = memberRows[0];
  return {
    member: member ? { active: Boolean(member.active), role: member.role, teamIds: teamRows.map((row) => row.teamId) } : null,
    config,
    link: link ? { atendechatUserId: link.atendechatUserId } : null,
    pendingRevocation: link ? await hasPendingRevocation(sql, link.atendechatUserId) : false,
    ...(sessionRows === undefined ? {} : { session: sessionRows[0] ?? null }),
    ...(input.expectedAtendechatUserId === undefined ? {} : { expectedAtendechatUserId: input.expectedAtendechatUserId }),
    now: input.now,
  };
}

/** Decisão completa de SSO para uma pessoa (e, se dada, uma sessão do Portal). */
export async function decideSso(sql: SqlDb, input: { memberId: number; sessionId?: number; expectedAtendechatUserId?: number; now: number }) {
  const context = await loadSsoContext(sql, input);
  const decision = canIssueSso(context, input.memberId);
  return { decision, link: context.link };
}

// ---------- Códigos do login único ----------

export const insertCodeStatement = (input: { codeHash: string; memberId: number; sessionId: number; atendechatUserId: number; now: number; expiresAt: string }) =>
  stmt(`INSERT INTO atendechat_sso_codes (code_hash, member_id, session_id, atendechat_user_id, created_at, expires_at) VALUES (?, ?, ?, ?, ?, ?)`, input.codeHash, input.memberId, input.sessionId, input.atendechatUserId, iso(input.now), input.expiresAt);

/** Marca como usado numa única instrução: de dois pedidos simultâneos, só um recebe a linha. */
export async function consumeCode(sql: SqlDb, codeHash: string, now: number) {
  const rows = await sql.all<{ memberId: number; sessionId: number; atendechatUserId: number }>(
    `UPDATE atendechat_sso_codes SET used_at = ? WHERE code_hash = ? AND used_at IS NULL AND expires_at > ? RETURNING member_id AS memberId, session_id AS sessionId, atendechat_user_id AS atendechatUserId`,
    [iso(now), codeHash, iso(now)],
  );
  return rows[0] ?? null;
}

/** Só para a auditoria: por que o código não serviu. */
export async function codeFailure(sql: SqlDb, codeHash: string, now: number): Promise<"unknown" | "used" | "expired"> {
  const [row] = await sql.all<{ usedAt: string | null; expiresAt: string }>(`SELECT used_at AS usedAt, expires_at AS expiresAt FROM atendechat_sso_codes WHERE code_hash = ?`, [codeHash]);
  if (!row) return "unknown";
  if (row.usedAt) return "used";
  return row.expiresAt <= iso(now) ? "expired" : "unknown";
}

/** Códigos vencidos há mais de 10 minutos (usados ou não) são apagados. */
export const deleteOldCodes = (sql: SqlDb, now: number) => sql.run(`DELETE FROM atendechat_sso_codes WHERE expires_at < ?`, [iso(now - 600_000)]);

// ---------- Execução das revogações ----------

export type RevokeClient = { revoke(input: { userId: number; scope: RevokeScope; requestId: number }, timeoutMs: number): Promise<RevokeOutcome> };

export type ProcessResult =
  | { id: number; result: "done" | "gone" }
  | { id: number; result: "failed"; error: string; config: boolean }
  | { id: number; result: "busy" | "missing" };

/**
 * Uma tentativa de entregar a revogação. A reserva (lease) é um UPDATE condicional: de dois pedidos simultâneos,
 * só um vence. `force` (botão "Tentar agora") ignora a espera, mas não uma tentativa que acabou de começar.
 */
export async function processRevocation(sql: SqlDb, client: RevokeClient, id: number, options: { now: number; timeoutMs: number; force?: boolean }): Promise<ProcessResult> {
  const now = iso(options.now);
  const claimed = await sql.all<{ atendechatUserId: number; scope: RevokeScope; attempts: number }>(
    `UPDATE atendechat_revocations SET next_attempt_at = ?, attempts = attempts + 1, last_attempt_at = ?
     WHERE id = ? AND status = 'pending' AND (next_attempt_at <= ? OR (? = 1 AND (last_attempt_at IS NULL OR last_attempt_at <= ?)))
     RETURNING atendechat_user_id AS atendechatUserId, scope, attempts`,
    [iso(options.now + LEASE_MS), now, id, now, options.force ? 1 : 0, iso(options.now - 10_000)],
  );
  const row = claimed[0];
  if (!row) {
    const [exists] = await sql.all<{ status: string }>(`SELECT status FROM atendechat_revocations WHERE id = ?`, [id]);
    return { id, result: exists?.status === "pending" ? "busy" : "missing" };
  }
  let outcome: RevokeOutcome;
  try {
    outcome = await client.revoke({ userId: row.atendechatUserId, scope: row.scope, requestId: id }, options.timeoutMs);
  } catch (error) {
    outcome = { kind: "unavailable", error: shortError(error) };
  }
  if (outcome.kind === "ok" || outcome.kind === "gone") {
    await sql.run(`UPDATE atendechat_revocations SET status = 'done', completed_at = ?, completed_by = 'atendechat', last_error = '' WHERE id = ? AND status = 'pending'`, [now, id]);
    return { id, result: outcome.kind === "gone" ? "gone" : "done" };
  }
  const config = outcome.kind === "config";
  const wait = config ? BACKOFF_MAX_MS : backoffMs(row.attempts);
  await sql.run(`UPDATE atendechat_revocations SET next_attempt_at = ?, last_error = ? WHERE id = ? AND status = 'pending'`, [iso(options.now + wait), shortError(outcome.error), id]);
  return { id, result: "failed", error: outcome.error, config };
}

/** Pendentes que já podem ser tentadas de novo (a espera acabou). */
export const dueRevocationIds = async (sql: SqlDb, now: number, limit: number) =>
  (await sql.all<{ id: number }>(`SELECT id FROM atendechat_revocations WHERE status = 'pending' AND next_attempt_at <= ? ORDER BY next_attempt_at LIMIT ?`, [iso(now), limit])).map((row) => row.id);

export async function retryDueRevocations(sql: SqlDb, client: RevokeClient, options: { now: number; limit: number; timeoutMs: number }) {
  const results: ProcessResult[] = [];
  for (const id of await dueRevocationIds(sql, options.now, options.limit)) results.push(await processRevocation(sql, client, id, options));
  return results;
}

/** Marca como "parada" (uma vez só) e devolve as que viraram paradas agora, para a auditoria. */
export const markStalled = (sql: SqlDb, now: number) =>
  sql.all<{ id: number; atendechatUserId: number; memberName: string; attempts: number; lastError: string }>(
    `UPDATE atendechat_revocations SET stalled_at = ? WHERE status = 'pending' AND stalled_at IS NULL AND (attempts >= ? OR created_at <= ?)
     RETURNING id, atendechat_user_id AS atendechatUserId, member_name AS memberName, attempts, last_error AS lastError`,
    [iso(now), STALL_ATTEMPTS, iso(now - STALL_AGE_MS)],
  );

/** "Marcar como resolvida": o administrador encerrou as sessões pelo próprio AtendeChat. */
export async function resolveManually(sql: SqlDb, id: number, now: number) {
  const { changes } = await sql.run(`UPDATE atendechat_revocations SET status = 'done', completed_at = ?, completed_by = 'manual' WHERE id = ? AND status = 'pending'`, [iso(now), id]);
  return changes === 1;
}

export type RevocationListRow = {
  id: number; atendechatUserId: number; memberName: string; reason: string; status: string; scope: string; attempts: number;
  lastAttemptAt: string | null; nextAttemptAt: string; lastError: string; stalledAt: string | null; requestedByName: string; createdAt: string; completedAt: string | null; completedBy: string | null;
};
const REVOCATION_COLUMNS = `id, atendechat_user_id AS atendechatUserId, member_name AS memberName, reason, status, scope, attempts, last_attempt_at AS lastAttemptAt, next_attempt_at AS nextAttemptAt, last_error AS lastError, stalled_at AS stalledAt, requested_by_name AS requestedByName, created_at AS createdAt, completed_at AS completedAt, completed_by AS completedBy`;

/** Todas as pendentes e as 20 últimas concluídas. Também apaga, aos poucos, as concluídas há mais de 90 dias. */
export async function listRevocations(sql: SqlDb, now: number) {
  await sql.run(`DELETE FROM atendechat_revocations WHERE status = 'done' AND completed_at < ?`, [iso(now - KEEP_DONE_DAYS * 86_400_000)]);
  const [pending, done] = await Promise.all([
    sql.all<RevocationListRow>(`SELECT ${REVOCATION_COLUMNS} FROM atendechat_revocations WHERE status = 'pending' ORDER BY created_at`),
    sql.all<RevocationListRow>(`SELECT ${REVOCATION_COLUMNS} FROM atendechat_revocations WHERE status = 'done' ORDER BY completed_at DESC LIMIT 20`),
  ]);
  return { pending, done };
}
