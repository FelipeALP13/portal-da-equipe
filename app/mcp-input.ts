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

// ---------------------------------------------------------------------------------------------------------------------
// Pessoas, times, clientes e categorias pelo nome ou pelo id (regras puras, testadas).
// Nada é escolhido "por aproximação": nome igual (ou primeiro nome único, no caso de pessoas), senão erro com sugestões.

/** Como chamar o que está sendo procurado nas mensagens de erro. */
export type NameKind = { label: string; fem: boolean };
export const PERSON: NameKind = { label: "pessoa", fem: true };
export const TEAM: NameKind = { label: "time", fem: false };
export const CLIENT: NameKind = { label: "cliente", fem: false };

type Named = { id: number; name: string };
export type NameMatch<T> = { kind: "one"; item: T } | { kind: "many"; items: T[] } | { kind: "none"; similar: T[] };

/** Texto para comparar nomes: sem acento, sem maiúsculas, espaços únicos. */
export const plainName = (value: unknown) => String(value ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR").replace(/\s+/g, " ").trim();

/** Palavras que significam "tirar" (sem responsável, sem time, sem cliente, sem categoria). */
export const NONE_WORDS = new Set(["nenhum", "nenhuma", "ninguem", "sem", "none"]);
export const isNoneWord = (value: unknown) => NONE_WORDS.has(plainName(value));

/**
 * Procura por nome, em etapas: nome inteiro igual; (pessoas) primeiro nome igual, quando é uma palavra só; (times, clientes)
 * nome que começa com o texto. Cada etapa só vale se achar UM. Achou vários: "many". Nunca usa "contém" para escolher:
 * o que contém o texto só aparece como sugestão em "none".
 */
export function matchName<T extends Named>(list: readonly T[], wanted: unknown, options: { firstName?: boolean; prefix?: boolean } = {}): NameMatch<T> {
  const text = plainName(wanted);
  const stages: ((item: T) => boolean)[] = [(item) => plainName(item.name) === text];
  if (options.firstName && text && !text.includes(" ")) stages.push((item) => plainName(item.name).split(" ")[0] === text);
  if (options.prefix && text) stages.push((item) => plainName(item.name).startsWith(text));
  for (const stage of stages) {
    const found = list.filter(stage);
    if (found.length === 1) return { kind: "one", item: found[0] };
    if (found.length > 1) return { kind: "many", items: found };
  }
  return { kind: "none", similar: text.length >= 2 ? list.filter((item) => plainName(item.name).includes(text)).slice(0, 5) : [] };
}

/** Uma pessoa, time ou cliente, por nome ou por id (número, ou texto só com dígitos). Erro claro quando não dá para ter certeza. */
export function resolveRef<T extends Named>(list: readonly T[], value: unknown, kind: NameKind, options: { firstName?: boolean; prefix?: boolean } = {}): T {
  const none = kind.fem ? "nenhuma" : "nenhum";
  if (typeof value !== "string" && typeof value !== "number") throw new Error(`Valor inválido para ${kind.label}: informe o nome ou o id.`);
  const text = String(value).trim();
  if (!text) throw new Error(`Informe ${kind.fem ? "a" : "o"} ${kind.label}.`);
  if (typeof value === "number" || /^\d+$/.test(text)) {
    const id = Number(text);
    const found = list.find((item) => item.id === id);
    if (!found) throw new Error(`Não há ${none} ${kind.label} disponível com o id ${id}. Use listar_opcoes para ver os ids válidos.`);
    return found;
  }
  const match = matchName(list, text, options);
  if (match.kind === "one") return match.item;
  if (match.kind === "many") throw new Error(`Há mais de um(a) ${kind.label} com "${text}": ${match.items.slice(0, 6).map((item) => `${item.name} (id ${item.id})`).join(", ")}. Informe o nome completo ou o id.`);
  throw new Error(`Não encontrei ${none} ${kind.label} "${text}".${match.similar.length ? ` Parecidos: ${match.similar.map((item) => item.name).join(", ")}.` : ""} Use listar_opcoes para ver os nomes válidos.`);
}

/**
 * Lista de pessoas. Omitida (ou null): undefined. Lista vazia: [] (de propósito: "sem ninguém"). Um texto ou número vale como
 * lista de um. Repetidos entram uma vez só.
 */
export function resolveList<T extends Named>(list: readonly T[], value: unknown, kind: NameKind, options: { firstName?: boolean; prefix?: boolean } = {}): T[] | undefined {
  if (value === undefined || value === null) return undefined;
  const entries = Array.isArray(value) ? value : [value];
  const out: T[] = [];
  for (const entry of entries) {
    const item = resolveRef(list, entry, kind, options);
    if (!out.some((known) => known.id === item.id)) out.push(item);
  }
  return out;
}

/** Time ou cliente opcional: omitido (ou vazio) = undefined; "nenhum"/"sem" = null (tirar); senão o registro. */
export function resolveOptionalRef<T extends Named>(list: readonly T[], value: unknown, kind: NameKind, options: { firstName?: boolean; prefix?: boolean } = {}): T | null | undefined {
  if (value === undefined || value === null || (typeof value === "string" && !value.trim())) return undefined;
  if (typeof value === "string" && isNoneWord(value)) return null;
  return resolveRef(list, value, kind, options);
}

/** Categoria da demanda, sem diferenciar acento ou maiúsculas. Omitida: undefined; "nenhuma": "" (tirar); fora da lista: erro. */
export function resolveCategory(value: unknown, categories: readonly string[]): string | undefined {
  if (value === undefined || value === null) return undefined;
  const text = plainName(value);
  if (!text) return undefined;
  if (NONE_WORDS.has(text)) return "";
  const exact = categories.filter((category) => plainName(category) === text);
  if (exact.length === 1) return exact[0];
  const starts = categories.filter((category) => plainName(category).startsWith(text));
  if (starts.length === 1) return starts[0];
  throw new Error(`Não conheço a categoria "${String(value)}". Use uma destas: ${categories.join(", ")}.`);
}
