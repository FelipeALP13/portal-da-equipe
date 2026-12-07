// Leitura do que a IA manda nas ferramentas do MCP (regras puras, testadas). Regra de ouro: o que não for
// entendido vira erro claro; nunca é trocado por um valor padrão calado. Sem imports de execução.

const fold = (value: unknown) => String(value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[_\s-]+/g, " ").trim();

/** Palavra (em português ou no valor interno) para o valor do Portal. Vazio: undefined; desconhecida: erro. */
export function word<T extends string | number>(value: unknown, options: Record<string, T>, what: string): T | undefined {
  const wanted = fold(value);
  if (!wanted) return undefined;
  for (const [key, result] of Object.entries(options)) if (fold(key) === wanted) return result;
  throw new Error(`Não entendi ${what} "${String(value)}". Use um destes: ${[...new Set(Object.keys(options))].join(", ")}.`);
}

export const urgencyWords = { critical: "critical", critica: "critical", urgente: "critical", high: "high", alta: "high", normal: "normal", media: "normal", low: "low", baixa: "low" } as const;
export const typeWords = { bug: "bug", erro: "bug", question: "question", duvida: "question", improvement: "improvement", melhoria: "improvement", access: "access", acesso: "access", other: "other", outro: "other" } as const;
export const statusWords = {
  open: "open", aberto: "open", reaberto: "open",
  in_progress: "in_progress", "em atendimento": "in_progress", "em andamento": "in_progress",
  waiting: "waiting", aguardando: "waiting",
  resolved: "resolved", resolvido: "resolved", concluido: "resolved",
  canceled: "canceled", cancelado: "canceled",
} as const;

/** Prazo como AAAA-MM-DD (também aceita DD/MM/AAAA). Vazio: undefined; data impossível: erro. */
export function dayInput(value: unknown): string | undefined {
  const text = String(value ?? "").trim();
  if (!text) return undefined;
  const br = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(text);
  const iso = br ? `${br[3]}-${br[2]}-${br[1]}` : text;
  const time = Date.parse(`${iso}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== iso) {
    throw new Error(`Data inválida: "${text}". Use AAAA-MM-DD.`);
  }
  return iso;
}

/** Número de demanda: 12, "12" ou "DEM-12". Outros códigos são recusados (não se adivinha o número). */
export function demandId(value: unknown): number {
  const match = /^(?:DEM[-\s]?|#)?(\d+)$/i.exec(String(value ?? "").trim());
  if (!match) throw new Error(`"${String(value ?? "")}" não é um código de demanda. Use DEM-123 (ou só o número).`);
  return Number(match[1]);
}

/**
 * Chamado pedido pela IA: número, "CH-12" ou a chave do Jira (ex.: "ABC-34"). A chave do Jira nunca é
 * lida como número do Portal: "ABC-34" não é o CH-34.
 */
export function findTicket<T extends { id: number; externalKey: string | null }>(tickets: readonly T[], value: unknown): T {
  const text = String(value ?? "").trim();
  const own = /^(?:CH[-\s]?|#)?(\d+)$/i.exec(text);
  if (own) {
    const found = tickets.find((ticket) => ticket.id === Number(own[1]));
    if (!found) throw new Error(`Chamado CH-${own[1]} não encontrado.`);
    return found;
  }
  if (!text) throw new Error("Informe o código do chamado (CH-123 ou a chave do Jira).");
  const matches = tickets.filter((ticket) => ticket.externalKey?.toUpperCase() === text.toUpperCase());
  if (matches.length === 1) return matches[0];
  if (matches.length > 1) throw new Error(`Há ${matches.length} chamados com a chave ${text}: ${matches.map((ticket) => `CH-${ticket.id}`).join(", ")}. Informe o código CH.`);
  throw new Error(`Chamado "${text}" não encontrado.`);
}
