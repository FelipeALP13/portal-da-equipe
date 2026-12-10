// Chamadas do Portal ao backend do AtendeChat (servidor para servidor). Sem importar nada do Worker: o endereço e o
// segredo vêm do ambiente (nunca do banco nem da tela), e o `fetch` pode ser trocado nos testes.
import { REVOKE_CALL_TIMEOUT_MS, revokeOutcome, shortError, type RevokeOutcome, type RevokeScope } from "./atendechat-revocations.ts";
import { MIN_SHARED_SECRET_LENGTH } from "./atendechat-sso.ts";

export type AtendechatApi = { base: string; secret: string };
export type Fetcher = (input: string, init: RequestInit) => Promise<Response>;

/** Variáveis do ambiente → configuração. `null` se faltar ou se o endereço não for http(s). */
export function atendechatApiFromEnv(values: { PORTAL_SSO_SECRET?: string; ATENDECHAT_API_URL?: string }): AtendechatApi | null {
  const secret = String(values.PORTAL_SSO_SECRET ?? "");
  if (secret.length < MIN_SHARED_SECRET_LENGTH) return null;
  let url: URL;
  try { url = new URL(String(values.ATENDECHAT_API_URL ?? "")); } catch { return null; }
  if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password) return null;
  return { base: url.origin, secret };
}

async function call(api: AtendechatApi, fetcher: Fetcher, path: string, init: { method: "GET" | "POST"; body?: unknown }, timeoutMs: number) {
  const response = await fetcher(`${api.base}${path}`, {
    method: init.method,
    headers: { Authorization: `Bearer ${api.secret}`, Accept: "application/json", ...(init.body === undefined ? {} : { "Content-Type": "application/json" }) },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
    redirect: "manual", // o segredo nunca segue um redirecionamento
    signal: AbortSignal.timeout(timeoutMs),
  });
  let body: unknown = null;
  try { body = await response.json(); } catch { /* corpo vazio ou não JSON */ }
  return { status: response.status, body };
}

/** `POST /portal/revoke`. Erro de rede, tempo esgotado ou resposta estranha: "indisponível" (a pendência fica). */
export async function revokeSessions(api: AtendechatApi | null, input: { userId: number; scope: RevokeScope; requestId?: number }, timeoutMs = REVOKE_CALL_TIMEOUT_MS, fetcher: Fetcher = fetch): Promise<RevokeOutcome> {
  if (!api) return { kind: "config", error: "O Portal não tem o segredo ou o endereço do AtendeChat configurados." };
  try {
    const { status, body } = await call(api, fetcher, "/portal/revoke", { method: "POST", body: { userId: input.userId, scope: input.scope, requestId: input.requestId } }, timeoutMs);
    return revokeOutcome(status, body);
  } catch (error) {
    return { kind: "unavailable", error: shortError(error) };
  }
}

export type AtendechatUser = { id: number; name: string; email: string; profile: string };
export type UsersOutcome = { kind: "ok"; users: AtendechatUser[] } | { kind: "config"; error: string } | { kind: "unavailable"; error: string };

/** `GET /portal/users[?id=N]`: só a empresa de suporte e nunca usuários "super" (o AtendeChat filtra). */
export async function fetchAtendechatUsers(api: AtendechatApi | null, id?: number, timeoutMs = 8000, fetcher: Fetcher = fetch): Promise<UsersOutcome> {
  if (!api) return { kind: "config", error: "O Portal não tem o segredo ou o endereço do AtendeChat configurados." };
  try {
    const { status, body } = await call(api, fetcher, id === undefined ? "/portal/users" : `/portal/users?id=${encodeURIComponent(String(id))}`, { method: "GET" }, timeoutMs);
    if (status === 401 || status === 403 || status === 503) return { kind: "config", error: "O AtendeChat recusou o pedido do Portal (segredo ou empresa sem configurar)." };
    const list = (body as { users?: unknown } | null)?.users;
    if (status !== 200 || !Array.isArray(list)) return { kind: "unavailable", error: `O AtendeChat respondeu com o código ${status}.` };
    const users = list.flatMap((item) => {
      const user = item as Partial<AtendechatUser>;
      return Number.isSafeInteger(user.id) && Number(user.id) > 0 ? [{ id: Number(user.id), name: String(user.name ?? "").slice(0, 120), email: String(user.email ?? "").slice(0, 160), profile: String(user.profile ?? "").slice(0, 30) }] : [];
    });
    return { kind: "ok", users };
  } catch (error) {
    return { kind: "unavailable", error: shortError(error) };
  }
}
