// Auditoria: o que mudou de um registro. Regra pura (testada); senhas, chaves e tokens nunca entram no histórico.

export type AuditValues = Record<string, string | number | boolean | null | undefined>;

const SECRET = /senha|password|token|secret|segredo|chave|hash|salt/i;
const MAX_VALUE = 300;

const text = (value: AuditValues[string]) => (value === null || value === undefined || value === "" ? "—" : typeof value === "boolean" ? (value ? "Sim" : "Não") : String(value).slice(0, MAX_VALUE));

const clean = (values: AuditValues) => Object.fromEntries(Object.entries(values).filter(([key]) => !SECRET.test(key)).map(([key, value]) => [key, text(value)]));

/**
 * Só os campos que mudaram, como texto. Criação: só `after`. Exclusão: só `before`.
 * Sem nada diferente, devolve os dois vazios.
 */
export function auditChange(before: AuditValues | null, after: AuditValues | null) {
  const from = before ? clean(before) : null, to = after ? clean(after) : null;
  if (!from || !to) return { before: from ? JSON.stringify(from) : "", after: to ? JSON.stringify(to) : "" };
  const keys = [...new Set([...Object.keys(from), ...Object.keys(to)])].filter((key) => (from[key] ?? "—") !== (to[key] ?? "—"));
  if (!keys.length) return { before: "", after: "" };
  const pick = (values: Record<string, string>) => JSON.stringify(Object.fromEntries(keys.map((key) => [key, values[key] ?? "—"])));
  return { before: pick(from), after: pick(to) };
}

/** Linhas para a tela: campo, antes e depois. */
export function auditRows(before: string, after: string) {
  const parse = (value: string) => { try { return value ? JSON.parse(value) as Record<string, string> : {}; } catch { return {}; } };
  const from = parse(before), to = parse(after);
  return [...new Set([...Object.keys(from), ...Object.keys(to)])].map((field) => ({ field, before: from[field] ?? "—", after: to[field] ?? "—" }));
}
