// Tipos de chamado (Administração → Chamados). Regras puras, testadas, usadas no servidor e nas telas.
// Os cinco do Portal sempre existem (o Jira, o atendimento N1 e a IA conectada dependem deles): dá para
// renomear e desativar, menos "Dúvida", usado quando ninguém informa o tipo. Nenhum tipo é excluído.
import { ticketTypeLabels, ticketTypes } from "./tickets.ts";

export type TypeRule = { key: string; label: string; active: boolean };

export const DEFAULT_TYPE = "question";
export const MAX_TYPE_LABEL = 30;
export const MAX_TYPES = 20;
export const DEFAULT_TYPE_RULES: TypeRule[] = ticketTypes.map((key) => ({ key, label: ticketTypeLabels[key], active: true }));

export const isCustomTypeKey = (key: string) => /^c_[a-z0-9]{6,12}$/.test(key);
const clean = (value: unknown) => String(value ?? "").replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, MAX_TYPE_LABEL);
const fold = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR");

/** O que está salvo (texto JSON) → lista válida, com os cinco do Portal primeiro. */
export function parseTypeRules(raw: string | null | undefined): TypeRule[] {
  let list: Partial<TypeRule>[] = [];
  try {
    const data = raw ? JSON.parse(raw) as unknown : [];
    list = Array.isArray(data) ? data.filter((entry): entry is Partial<TypeRule> => Boolean(entry) && typeof entry === "object") : [];
  } catch { list = []; }
  const saved = new Map(list.map((entry) => [String(entry.key), entry]));
  const base = DEFAULT_TYPE_RULES.map((rule) => ({ key: rule.key, label: clean(saved.get(rule.key)?.label) || rule.label, active: rule.key === DEFAULT_TYPE || saved.get(rule.key)?.active !== false }));
  const custom = list.filter((entry) => isCustomTypeKey(String(entry.key)) && clean(entry.label)).map((entry) => ({ key: String(entry.key), label: clean(entry.label), active: entry.active !== false }));
  return [...base, ...custom].slice(0, MAX_TYPES);
}

/**
 * Junta o que veio da tela com o que já existia: nada some (o que não vier continua como está) e tipo novo,
 * sem chave, ganha uma. Devolve a lista pronta ou a mensagem do problema.
 */
export function mergeTypeRules(previous: readonly TypeRule[], input: unknown, newKey: () => string): { rules: TypeRule[] } | { error: string } {
  if (!Array.isArray(input)) return { error: "Dados inválidos." };
  const sent = input as Partial<TypeRule>[];
  const byKey = new Map(sent.filter((entry) => entry?.key).map((entry) => [String(entry.key), entry]));
  const rules: TypeRule[] = previous.map((rule) => {
    const next = byKey.get(rule.key);
    return next ? { key: rule.key, label: clean(next.label), active: next.active !== false } : { ...rule };
  });
  for (const entry of sent) if (entry && !entry.key) rules.push({ key: newKey(), label: clean(entry.label), active: entry.active !== false });
  if (rules.length > MAX_TYPES) return { error: `O limite é de ${MAX_TYPES} tipos.` };
  if (rules.some((rule) => !rule.label)) return { error: "Todo tipo precisa de um nome." };
  if (rules.find((rule) => rule.key === DEFAULT_TYPE)?.active === false) return { error: "O tipo usado quando nada é informado não pode ser desativado." };
  const names = rules.map((rule) => fold(rule.label));
  const repeated = names.findIndex((name, index) => names.indexOf(name) !== index);
  if (repeated >= 0) return { error: `Há dois tipos com o nome "${rules[repeated].label}".` };
  return { rules };
}

/** Chave → nome, de todos (inclusive desativados): é o que as listas e relatórios mostram. */
export const typeLabels = (rules: readonly TypeRule[]) => Object.fromEntries(rules.map((rule) => [rule.key, rule.label])) as Record<string, string>;
/** Só os que valem para chamados novos; `keep` mantém o tipo que o chamado já tem. */
export const selectableTypes = (rules: readonly TypeRule[], keep?: string) => rules.filter((rule) => rule.active || rule.key === keep);
export const canUseType = (rules: readonly TypeRule[], key: unknown) => typeof key === "string" && rules.some((rule) => rule.key === key && rule.active);
/** Para o histórico. */
export const typeRuleValues = (rules: readonly TypeRule[]) => Object.fromEntries(rules.map((rule) => [isCustomTypeKey(rule.key) ? `Tipo criado ${rule.key.slice(2, 6)}` : `Tipo ${ticketTypeLabels[rule.key as keyof typeof ticketTypeLabels]}`, `${rule.label}${rule.active ? "" : " (desativado)"}`]));
