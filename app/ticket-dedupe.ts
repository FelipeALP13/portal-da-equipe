// Trava contra chamado duplicado aberto pela IA (MCP). Regra pura, sem banco.
// A rota grava no chamado uma "chave do pedido" (resumo SHA-256 de quem pediu e do que foi pedido) numa coluna com
// índice único: duas chamadas iguais e simultâneas disputam a mesma chave e só uma cria o chamado.

/** Janela em que o MESMO pedido não abre um segundo chamado. Depois disso, a chave é liberada. */
export const DEDUPE_WINDOW_MS = 10 * 60 * 1000;

export type RequestFields = {
  requesterId: number;
  teamId: number | null;
  title: string;
  description: string;
  type: string;
  urgency: string;
  client: string;
};

const line = (value: string) => value.replace(/\s+/g, " ").trim();
const block = (value: string) => value.replace(/\r\n/g, "\n").split("\n").map((row) => row.replace(/\s+$/g, "")).join("\n").trim();
const fold = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR");

/**
 * O mesmo pedido gera sempre a mesma chave: título sem acento, caixa e espaços repetidos; descrição sem espaços nas pontas e
 * sem diferença de quebra de linha; cliente sem espaços repetidos. É a mesma comparação que `abrir_chamado` usa para reconhecer
 * um pedido repetido (`sameRequest`).
 */
export async function ticketRequestKey(fields: RequestFields): Promise<string> {
  const canonical = JSON.stringify([
    fields.requesterId, fields.teamId, fold(line(fields.title)), block(fields.description), fields.type, fields.urgency, line(fields.client),
  ]);
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonical));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Situações em que o chamado ainda "segura" o pedido: repetido dentro da janela, devolve o mesmo. Resolvido e cancelado, não. */
export const DEDUPE_STATUSES = ["open", "in_progress", "waiting"] as const;
export const holdsRequest = (status: string) => (DEDUPE_STATUSES as readonly string[]).includes(status);

/** Chamados criados antes deste instante já não seguram a chave. */
export function dedupeCutoff(now: number): string {
  return new Date(now - DEDUPE_WINDOW_MS).toISOString();
}
