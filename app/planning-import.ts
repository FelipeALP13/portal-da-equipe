// Importação do plano por planilha: regras puras (sem banco), testadas em tests/planning-import.test.ts.
// Cada linha pode criar um objetivo, uma iniciativa dele e um item do checklist. O que já existe (mesmo nome) é reaproveitado:
// importar de novo a mesma planilha não duplica nada, e nada é apagado nem alterado.
import { foldText, parseDay } from "./data-transfer.ts";
import { MAX_CHECKLIST_ITEMS, MAX_CHECKLIST_TEXT, MAX_INITIATIVES_PER_OBJECTIVE, MAX_OBJECTIVES_PER_PLAN, MAX_TITLE } from "./planning.ts";

export const MAX_PLAN_IMPORT_ROWS = 300;
/** Linhas por pedido: o plano gratuito limita as consultas de cada um. */
export const PLAN_IMPORT_CHUNK = 8;

export const PLAN_COLUMNS = [
  { key: "objective", header: "Objetivo", width: 40 },
  { key: "team", header: "Time", width: 18 },
  { key: "initiative", header: "Iniciativa", width: 40 },
  { key: "owner", header: "Responsável", width: 24 },
  { key: "start", header: "Início", width: 12 },
  { key: "due", header: "Prazo", width: 12 },
  { key: "item", header: "Item do checklist", width: 40 },
] as const;
export type PlanColumn = (typeof PLAN_COLUMNS)[number]["key"];
export type PlanRow = Record<PlanColumn, string> & { line: number };

/** Transforma a planilha (linhas de texto, a primeira com os títulos) em linhas do plano. */
export function readPlanSheet(sheet: readonly (readonly string[])[]): { rows: PlanRow[]; error: string | null } {
  const header = (sheet[0] ?? []).map((cell) => foldText(String(cell ?? "")));
  const at = Object.fromEntries(PLAN_COLUMNS.map((column) => [column.key, header.indexOf(foldText(column.header))])) as Record<PlanColumn, number>;
  if (at.objective < 0) return { rows: [], error: "Não reconheci as colunas. Baixe o modelo e use os mesmos títulos." };
  const rows = sheet.slice(1).flatMap((cells, index): PlanRow[] => {
    const value = (key: PlanColumn) => (at[key] < 0 ? "" : String(cells[at[key]] ?? "").trim());
    const row = { line: index + 2, objective: value("objective"), team: value("team"), initiative: value("initiative"), owner: value("owner"), start: value("start"), due: value("due"), item: value("item") };
    return PLAN_COLUMNS.some((column) => row[column.key]) ? [row] : [];
  });
  if (!rows.length) return { rows: [], error: "A planilha não tem linhas preenchidas." };
  if (rows.length > MAX_PLAN_IMPORT_ROWS) return { rows: [], error: `A planilha tem ${rows.length} linhas. Importe no máximo ${MAX_PLAN_IMPORT_ROWS} por vez.` };
  return { rows, error: null };
}

export type ImportContext = {
  teams: { id: number; name: string }[];
  people: { id: number; name: string; email: string }[];
  objectives: { id: number; title: string }[];
  initiatives: { id: number; objectiveId: number; title: string }[];
  items: { initiativeId: number; text: string }[];
};

/** O que fazer com uma linha. `key` identifica o objetivo ou a iniciativa mesmo antes de existir no banco. */
export type ImportStep = {
  line: number;
  objective: { key: string; id: number | null; title: string; teamId: number | null; ownerId: number | null; dueDate: string | null; create: boolean };
  initiative: null | { key: string; id: number | null; title: string; ownerId: number | null; startDate: string | null; dueDate: string | null; create: boolean };
  item: null | { text: string; create: boolean };
};
export type ImportPlan = { steps: ImportStep[]; errors: { line: number; message: string }[]; summary: { objectives: number; initiatives: number; items: number } };

export function planImport(rows: readonly PlanRow[], context: ImportContext): ImportPlan {
  const teams = new Map(context.teams.map((team) => [foldText(team.name), team.id]));
  const people = new Map(context.people.flatMap((person) => [[foldText(person.name), person.id], [foldText(person.email), person.id]] as const));
  const objectives = new Map(context.objectives.map((row) => [foldText(row.title), { key: `o${row.id}`, id: row.id as number | null }]));
  const initiatives = new Map(context.initiatives.map((row) => [`o${row.objectiveId}|${foldText(row.title)}`, { key: `i${row.id}`, id: row.id as number | null }]));
  const items = new Set(context.items.map((row) => `i${row.initiativeId}|${foldText(row.text)}`));
  const count = (map: Iterable<string>, prefix: string) => [...map].filter((key) => key.startsWith(prefix)).length;

  const steps: ImportStep[] = [];
  const errors: ImportPlan["errors"] = [];
  const summary = { objectives: 0, initiatives: 0, items: 0 };
  for (const row of rows) {
    const problems: string[] = [];
    const title = row.objective.slice(0, MAX_TITLE);
    const initiativeTitle = row.initiative.slice(0, MAX_TITLE);
    const itemText = row.item.slice(0, MAX_CHECKLIST_TEXT);
    if (!title) problems.push("Objetivo é obrigatório");
    if (itemText && !initiativeTitle) problems.push("Item do checklist precisa de uma Iniciativa na mesma linha");
    const teamId = row.team ? teams.get(foldText(row.team)) ?? null : null;
    if (row.team && teamId === null) problems.push(`Time não encontrado: "${row.team.slice(0, 40)}"`);
    const ownerId = row.owner ? people.get(foldText(row.owner)) ?? null : null;
    if (row.owner && ownerId === null) problems.push(`Responsável não encontrado: "${row.owner.slice(0, 40)}"`);
    const startDate = row.start ? parseDay(row.start) : null;
    if (row.start && !startDate) problems.push(`Início inválido: "${row.start.slice(0, 20)}"`);
    const dueDate = row.due ? parseDay(row.due) : null;
    if (row.due && !dueDate) problems.push(`Prazo inválido: "${row.due.slice(0, 20)}"`);
    if (startDate && dueDate && startDate > dueDate) problems.push("O início não pode ser depois do prazo");
    if (problems.length) { errors.push({ line: row.line, message: problems.join("; ") }); continue; }

    let objective = objectives.get(foldText(title));
    const newObjective = !objective;
    if (!objective) {
      if (objectives.size >= MAX_OBJECTIVES_PER_PLAN) { errors.push({ line: row.line, message: `Limite de ${MAX_OBJECTIVES_PER_PLAN} objetivos por plano` }); continue; }
      objective = { key: `novo:${foldText(title)}`, id: null };
      objectives.set(foldText(title), objective);
      summary.objectives += 1;
    }
    let initiative: ImportStep["initiative"] = null;
    if (initiativeTitle) {
      const name = `${objective.key}|${foldText(initiativeTitle)}`;
      let found = initiatives.get(name);
      const create = !found;
      if (!found) {
        if (count(initiatives.keys(), `${objective.key}|`) >= MAX_INITIATIVES_PER_OBJECTIVE) { errors.push({ line: row.line, message: `Limite de ${MAX_INITIATIVES_PER_OBJECTIVE} iniciativas por objetivo` }); continue; }
        found = { key: `nova:${name}`, id: null };
        initiatives.set(name, found);
        summary.initiatives += 1;
      }
      initiative = { ...found, title: initiativeTitle, ownerId, startDate, dueDate, create };
    }
    let item: ImportStep["item"] = null;
    if (itemText && initiative) {
      const name = `${initiative.key}|${foldText(itemText)}`;
      const create = !items.has(name);
      if (create) {
        if (count(items, `${initiative.key}|`) >= MAX_CHECKLIST_ITEMS) { errors.push({ line: row.line, message: `Limite de ${MAX_CHECKLIST_ITEMS} itens por iniciativa` }); continue; }
        items.add(name);
        summary.items += 1;
      }
      item = { text: itemText, create };
    }
    // Responsável e prazo são da iniciativa quando a linha tem uma; senão, do objetivo.
    steps.push({ line: row.line, objective: { ...objective, title, teamId, ownerId: initiative ? null : ownerId, dueDate: initiative ? null : dueDate, create: newObjective }, initiative, item });
  }
  return { steps, errors, summary };
}
