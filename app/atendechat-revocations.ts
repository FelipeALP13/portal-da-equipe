// Revogações pendentes do AtendeChat: regras puras (espera entre tentativas, quando está "parada", rótulos).
export const REVOKE_SCOPES = ["sso", "all"] as const;
export type RevokeScope = (typeof REVOKE_SCOPES)[number];
export const isRevokeScope = (value: unknown): value is RevokeScope => value === "sso" || value === "all";

export const REVOCATION_REASONS = {
  unlinked: "Vínculo desfeito",
  relinked: "Vínculo trocado",
  member_deactivated: "Pessoa desativada",
  member_deleted: "Pessoa excluída",
  access_removed: "Acesso ao AtendeChat retirado",
  manual: "Pedido de um administrador",
} as const;
export type RevocationReason = keyof typeof REVOCATION_REASONS;
export const isRevocationReason = (value: unknown): value is RevocationReason => typeof value === "string" && value in REVOCATION_REASONS;

/** Reserva de uma tentativa: ninguém mais tenta a mesma revogação durante este tempo. */
export const LEASE_MS = 60_000;
/** Tempo máximo da chamada ao AtendeChat. */
export const REVOKE_CALL_TIMEOUT_MS = 10_000;
/** Primeira tentativa, logo depois do lote: limite menor para não atrasar a resposta. */
export const FIRST_ATTEMPT_TIMEOUT_MS = 4_000;
export const BACKOFF_BASE_MS = 30_000;
export const BACKOFF_MAX_MS = 3_600_000;
/** Depois disto, a revogação é "parada": aparece em Precisa de atenção. */
export const STALL_ATTEMPTS = 8;
export const STALL_AGE_MS = 3_600_000;
export const KEEP_DONE_DAYS = 90;

/** Espera depois da tentativa de número `attempt` (1, 2, 3...): 30 s, 1 min, 2 min... até 1 h, com ±10% de variação. */
export function backoffMs(attempt: number, random: () => number = Math.random) {
  const base = Math.min(BACKOFF_BASE_MS * 2 ** Math.max(0, Math.min(attempt, 30) - 1), BACKOFF_MAX_MS);
  return Math.round(base * (0.9 + random() * 0.2));
}

export type RevocationRow = { status: string; attempts: number; createdAt: string; stalledAt?: string | null };

/** "Parada": ainda pendente e já com 8 tentativas ou 1 hora desde o pedido. */
export function isStalled(row: RevocationRow, now: number) {
  if (row.status !== "pending") return false;
  return row.attempts >= STALL_ATTEMPTS || now - Date.parse(row.createdAt) >= STALL_AGE_MS;
}

export type RevokeOutcome =
  | { kind: "ok" }
  | { kind: "gone" } // usuário inexistente no AtendeChat: nada a encerrar
  | { kind: "config"; error: string } // segredo recusado ou serviço desligado: erro de configuração
  | { kind: "unavailable"; error: string };

/** Resposta do AtendeChat a `POST /portal/revoke` → resultado. Qualquer coisa fora do contrato é "indisponível". */
export function revokeOutcome(status: number, body: unknown): RevokeOutcome {
  if (status === 200 && (body as { ok?: unknown } | null)?.ok === true) return { kind: "ok" };
  if (status === 404) return { kind: "gone" };
  if (status === 401 || status === 403) return { kind: "config", error: "O AtendeChat recusou o segredo compartilhado." };
  if (status === 503) return { kind: "config", error: "As rotas do Portal estão desligadas no AtendeChat (segredo ou empresa sem configurar)." };
  if (status === 400) return { kind: "config", error: "O AtendeChat recusou o pedido (dados inválidos)." };
  return { kind: "unavailable", error: `O AtendeChat respondeu com o código ${status}.` };
}

/** Uma linha de erro curta e sem dados sensíveis para guardar em `last_error`. */
export const shortError = (error: unknown) => String(error instanceof Error ? error.message : error ?? "").replace(/\s+/g, " ").slice(0, 200);
