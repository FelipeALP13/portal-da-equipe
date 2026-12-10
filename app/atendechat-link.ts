// Entrada do AtendeChat no Portal (H1): endereço configurado, quem vê o item do menu e o resultado do teste de conexão.
// Regras puras (sem banco e sem rede): testáveis. O Portal só abre o AtendeChat em nova aba; o login continua sendo o do AtendeChat.
import { isSafePublicUrl } from "./link-preview.ts";

export const ATENDECHAT_SETTINGS = { url: "atendechat_url", access: "atendechat_access", teams: "atendechat_teams", test: "atendechat_test" } as const;
export const ATENDECHAT_ACCESS = { all: "Toda a equipe", admin: "Só administradores", teams: "Times escolhidos" } as const;
export type AtendechatAccess = keyof typeof ATENDECHAT_ACCESS;
export const MAX_ATENDECHAT_URL = 300;

/**
 * Interruptor do AtendeChat no Portal (variável `ATENDECHAT_ENABLED`). Desligado por padrão: sem a variável, o item Atendimento,
 * o painel de Integrações do AtendeChat e as rotas de login único, vínculos e revogações ficam inertes (404).
 */
export const atendechatFeatureOn = (value: unknown): boolean => String(value ?? "").trim().toLowerCase() === "true";

export const parseAccess = (value: unknown): AtendechatAccess => (value === "admin" || value === "teams" ? value : "all");

/** "3,5,3" → [3, 5]: só números inteiros positivos, sem repetir. */
export function parseTeamIds(value: unknown) {
  const raw = Array.isArray(value) ? value : String(value ?? "").split(",");
  return [...new Set(raw.map((item) => Number(item)).filter((id) => Number.isInteger(id) && id > 0))];
}

/** Endereço aceito: http ou https, sem usuário e senha, sem trecho (#). Devolve o endereço limpo ou o motivo da recusa. */
export function parseAtendechatUrl(value: unknown): { url: string; error?: undefined } | { url?: undefined; error: string } {
  const text = String(value ?? "").trim();
  if (!text) return { error: "Informe o endereço do AtendeChat, como https://atendimento.suaempresa.com.br." };
  if (text.length > MAX_ATENDECHAT_URL) return { error: `O endereço pode ter até ${MAX_ATENDECHAT_URL} letras.` };
  let url: URL;
  try { url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`); } catch { return { error: "Esse endereço não parece válido." }; }
  if (url.protocol !== "https:" && url.protocol !== "http:") return { error: "Use um endereço que comece com https:// (ou http://)." };
  if (url.username || url.password) return { error: "Não coloque usuário e senha no endereço." };
  if (!url.hostname) return { error: "Esse endereço não parece válido." };
  url.hash = "";
  return { url: url.toString() };
}

export type AtendechatConfig = { url: string; access: AtendechatAccess; teamIds: number[] };

/** Quem vê o item Atendimento: precisa de endereço; depois vale a escolha (todos, só administradores ou times). */
export function canOpenAtendechat(config: AtendechatConfig, member: { role: string; teamIds: readonly number[] }) {
  if (!config.url) return false;
  if (config.access === "all") return true;
  if (member.role === "admin") return true;
  if (config.access === "teams") return member.teamIds.some((id) => config.teamIds.includes(id));
  return false;
}

/** O servidor do Portal só alcança endereços públicos na porta padrão; os outros abrem no navegador, mas não têm teste. */
export const canTestFromServer = (url: string) => isSafePublicUrl(url);
export const NOT_TESTABLE_MESSAGE = "O teste feito pelo Portal só alcança endereços públicos na porta padrão. Este endereço (rede interna ou porta diferente) não tem teste: confira abrindo o item Atendimento no menu.";

export type TestResult = { at: string; ok: boolean; status: number | null; ms: number; message: string };

/** Resposta do teste em palavras: 2xx, 3xx e página de login (401/403) mostram que o AtendeChat está no ar. */
export function judgeTest(status: number | null, ms: number, at: string): TestResult {
  if (status === null) return { at, ok: false, status, ms, message: "Não consegui falar com o endereço: fora do ar, demorou demais ou o endereço está errado." };
  if (status < 400 || status === 401 || status === 403) return { at, ok: true, status, ms, message: `O AtendeChat respondeu (código ${status}) em ${ms} ms.` };
  if (status === 404 || status === 410) return { at, ok: false, status, ms, message: `O servidor respondeu, mas esta página não existe (código ${status}). Confira o endereço.` };
  if (status >= 500) return { at, ok: false, status, ms, message: `O AtendeChat respondeu com erro (código ${status}). Pode estar com problema agora.` };
  return { at, ok: false, status, ms, message: `O servidor respondeu com o código ${status}. Confira o endereço.` };
}

export function parseTestResult(value: string | null | undefined): TestResult | null {
  if (!value) return null;
  try {
    const data = JSON.parse(value) as Partial<TestResult>;
    if (typeof data.at !== "string" || typeof data.ok !== "boolean" || typeof data.message !== "string") return null;
    return { at: data.at, ok: data.ok, status: typeof data.status === "number" ? data.status : null, ms: Number(data.ms) || 0, message: data.message };
  } catch { return null; }
}

/** Só o endereço do site (sem caminho nem parâmetros), para registrar na auditoria. */
export function hostLabel(url: string) {
  try { return new URL(url).host; } catch { return ""; }
}
