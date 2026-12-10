// Login único (SSO) do AtendeChat: regras puras (sem banco e sem rede), testáveis.
// O código é gerado e guardado só como resumo; vale 60 segundos e uma vez; nunca vai em URL, log ou armazenamento.
import { canOpenAtendechat, type AtendechatConfig } from "./atendechat-link.ts";
import { checkSession, type SessionTimes } from "./session-policy.ts";

export const SSO_CODE_TTL_MS = 60_000;
export const SSO_CODE_PATTERN = /^[0-9a-f]{64}$/;
/** Segredo servidor-a-servidor: abaixo disto as rotas ficam desligadas. */
export const MIN_SHARED_SECRET_LENGTH = 32;

const toHex = (bytes: Uint8Array) => Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");

/** 32 bytes aleatórios em hexadecimal (64 letras). */
export const newSsoCode = () => toHex(crypto.getRandomValues(new Uint8Array(32)));

export async function hashSsoCode(code: string) {
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(code))));
}

export const isSsoCodeShape = (value: unknown): value is string => typeof value === "string" && SSO_CODE_PATTERN.test(value);

export const ssoCodeExpiry = (now: number) => new Date(now + SSO_CODE_TTL_MS).toISOString();

export type SsoDenial = "not_configured" | "member_inactive" | "no_access" | "no_link" | "pending_revocation" | "session_invalid" | "link_mismatch";

export const SSO_DENIAL_MESSAGES: Record<SsoDenial, string> = {
  not_configured: "O AtendeChat ainda não foi configurado no Portal.",
  member_inactive: "Seu acesso ao Portal está desativado.",
  no_access: "Você não tem acesso ao AtendeChat.",
  no_link: "Sua conta ainda não está ligada a um usuário do AtendeChat. Peça a um administrador.",
  pending_revocation: "As sessões anteriores deste usuário do AtendeChat ainda estão sendo encerradas. Tente de novo em alguns instantes.",
  session_invalid: "Sua sessão no Portal não vale mais. Entre de novo.",
  link_mismatch: "O vínculo com o AtendeChat mudou. Abra o Atendimento de novo.",
};

export type SsoContext = {
  /** Existe e está ativa. */
  member: { active: boolean; role: string; teamIds: readonly number[] } | null;
  config: AtendechatConfig;
  /** Vínculo atual da pessoa (fonte única: o Portal). */
  link: { atendechatUserId: number } | null;
  /** Há revogação pendente para o usuário do AtendeChat do vínculo. */
  pendingRevocation: boolean;
  /** Sessão do Portal conferida agora; omitida quando a chamada já veio com a sessão válida do navegador. */
  session?: (SessionTimes & { memberId: number }) | null;
  /** Para o `exchange` e o `validate`: usuário do AtendeChat que o chamador diz representar. */
  expectedAtendechatUserId?: number;
  now: number;
};

/**
 * Única regra de "pode ter SSO agora?". Roda em três pontos: ao emitir o código, ao trocá-lo e a cada renovação.
 * Recusa: pessoa inativa, sem acesso ao item, sem vínculo, vínculo diferente do esperado, revogação pendente
 * e (quando conferida) sessão do Portal inexistente, vencida ou de outra pessoa.
 */
export function canIssueSso(context: SsoContext, memberId?: number): { ok: true } | { ok: false; reason: SsoDenial } {
  if (!context.config.url) return { ok: false, reason: "not_configured" };
  if (!context.member || !context.member.active) return { ok: false, reason: "member_inactive" };
  if (context.session !== undefined) {
    if (!context.session || (memberId !== undefined && context.session.memberId !== memberId) || !checkSession(context.session, context.now).valid) return { ok: false, reason: "session_invalid" };
  }
  if (!canOpenAtendechat(context.config, { role: context.member.role, teamIds: context.member.teamIds })) return { ok: false, reason: "no_access" };
  if (!context.link) return { ok: false, reason: "no_link" };
  if (context.expectedAtendechatUserId !== undefined && context.expectedAtendechatUserId !== context.link.atendechatUserId) return { ok: false, reason: "link_mismatch" };
  if (context.pendingRevocation) return { ok: false, reason: "pending_revocation" };
  return { ok: true };
}

/** Segredo compartilhado: cabeçalho `Authorization: Bearer <segredo>`; comparação em tempo constante. */
export async function sharedSecretMatches(header: string | null | undefined, secret: string | undefined) {
  if (!secret || secret.length < MIN_SHARED_SECRET_LENGTH) return false;
  const [scheme, given, extra] = String(header ?? "").split(" ");
  if (scheme !== "Bearer" || !given || extra !== undefined) return false;
  const [a, b] = await Promise.all([hashSsoCode(given), hashSsoCode(secret)]);
  let difference = a.length ^ b.length;
  for (let index = 0; index < Math.min(a.length, b.length); index += 1) difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return difference === 0;
}

/** Números inteiros positivos vindos de fora (corpo ou consulta): `null` se não for. */
export function positiveInt(value: unknown): number | null {
  const number = typeof value === "string" && /^\d{1,12}$/.test(value) ? Number(value) : value;
  return typeof number === "number" && Number.isSafeInteger(number) && number > 0 ? number : null;
}
