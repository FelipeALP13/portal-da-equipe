// Ponte de mensagens entre o Portal (janela de fora) e a moldura do AtendeChat. Regras puras, testáveis.
// O Portal só manda `portal:sso` e `portal:logout`; a moldura só manda `atd:ready` e `atd:session`.
// Quem recebe confere a origem e a janela de quem mandou; formato, tamanho e campos fora do contrato são ignorados.
export const CONTRACT_VERSION = 1;
export const SSO_CODE_PATTERN = /^[0-9a-f]{64}$/;
/** Tamanho máximo de uma mensagem recebida (soma de nomes e valores) e número máximo de campos. */
export const MAX_MESSAGE_CHARS = 512;
export const MAX_FIELDS = 4;
const MAX_REASON = 60;

export type FrameMessage =
  | { type: "atd:ready" }
  | { type: "atd:dirty"; dirty: boolean }
  | { type: "atd:session"; state: "ready" | "expired" | "error"; reason: string };

export type PortalMessage = { v: 1; type: "portal:sso"; code: string } | { v: 1; type: "portal:logout" };

export const isSsoCode = (value: unknown): value is string => typeof value === "string" && SSO_CODE_PATTERN.test(value);

export const ssoMessage = (code: string): PortalMessage => {
  if (!isSsoCode(code)) throw new Error("código fora do formato");
  return { v: CONTRACT_VERSION, type: "portal:sso", code };
};
export const logoutMessage = (): PortalMessage => ({ v: CONTRACT_VERSION, type: "portal:logout" });

/**
 * Tamanho medido ANTES de usar o conteúdo: no máximo MAX_FIELDS campos próprios, só valores simples (texto, número,
 * verdadeiro/falso), sem descer em objetos ou listas. -1 se passar do limite ou tiver valor que não seja simples.
 */
export function boundedSize(data: unknown): number {
  if (!data || typeof data !== "object") return -1;
  const record = data as Record<string, unknown>;
  let fields = 0;
  let total = 0;
  for (const key in record) {
    if (!Object.prototype.hasOwnProperty.call(record, key)) continue;
    fields += 1;
    if (fields > MAX_FIELDS) return -1;
    const value = record[key];
    if (typeof value === "string") total += key.length + value.length;
    else if (typeof value === "number" || typeof value === "boolean") total += key.length + 8;
    else return -1;
    if (total > MAX_MESSAGE_CHARS) return -1;
  }
  return total;
}

const ALLOWED: Record<string, string[]> = { "atd:ready": ["v", "type"], "atd:session": ["v", "type", "state", "reason"], "atd:dirty": ["v", "type", "dirty"] };

/**
 * Valida uma mensagem da moldura. `event` = { origin, source, data }; `expected` = origem e janela da moldura.
 * Devolve a mensagem limpa ou null (origem, janela, tamanho, campos, tipos e valores conferidos).
 */
export function parseFrameMessage(event: { origin: string; source: unknown; data: unknown } | null, expected: { origin: string; source: unknown }): FrameMessage | null {
  if (!event || !expected.origin || event.origin !== expected.origin || !expected.source || event.source !== expected.source) return null;
  const data = event.data;
  if (!data || typeof data !== "object" || Array.isArray(data)) return null;
  if (boundedSize(data) < 0) return null;
  const record = data as Record<string, unknown>;
  if (record.v !== CONTRACT_VERSION || typeof record.type !== "string" || !(record.type in ALLOWED)) return null;
  if (!Object.keys(record).every((key) => ALLOWED[record.type as string].includes(key))) return null;
  if (record.type === "atd:ready") return { type: "atd:ready" };
  if (record.type === "atd:dirty") return typeof record.dirty === "boolean" ? { type: "atd:dirty", dirty: record.dirty } : null;
  if (record.state !== "ready" && record.state !== "expired" && record.state !== "error") return null;
  if (record.reason !== undefined && (typeof record.reason !== "string" || record.reason.length > MAX_REASON || !/^[A-Za-z0-9_.:\- ]*$/.test(record.reason))) return null;
  return { type: "atd:session", state: record.state, reason: typeof record.reason === "string" ? record.reason : "" };
}
