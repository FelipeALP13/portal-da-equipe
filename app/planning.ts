// Planejamento Anual: regras puras (sem banco), testadas em tests/planning.test.ts.
// Estrutura: plano do ano → objetivos → iniciativas (com checklist e ligações a demandas, projetos e metas que já existem).
// "Departamento" é o time do Portal. Percentuais e pendências são calculados na leitura, nunca guardados.

export const MIN_YEAR = 2000;
export const MAX_YEAR = 2100;
/** Iniciativa que não é mexida há este número de dias (e não está concluída nem cancelada) vira pendência. */
export const STALE_DAYS = 14;

export const MAX_TITLE = 160;
export const MAX_DESCRIPTION = 2000;
export const MAX_CHECKLIST_TEXT = 200;
export const MAX_OBJECTIVES_PER_PLAN = 50;
export const MAX_INITIATIVES_PER_OBJECTIVE = 100;
export const MAX_CHECKLIST_ITEMS = 50;
export const MAX_LINKS_PER_INITIATIVE = 50;

export const planStatuses = ["draft", "published", "archived"] as const;
export type PlanStatus = (typeof planStatuses)[number];
export const planStatusLabels: Record<PlanStatus, string> = { draft: "Rascunho", published: "Publicado", archived: "Arquivado" };

export const initiativeStatuses = ["not_started", "in_progress", "done", "canceled"] as const;
export type InitiativeStatus = (typeof initiativeStatuses)[number];
export const initiativeStatusLabels: Record<InitiativeStatus, string> = { not_started: "Não iniciada", in_progress: "Em andamento", done: "Concluída", canceled: "Cancelada" };

export const linkKinds = ["task", "project", "goal"] as const;
export type LinkKind = (typeof linkKinds)[number];
export const linkKindLabels: Record<LinkKind, string> = { task: "Demanda", project: "Projeto", goal: "Meta do time" };

export const isPlanStatus = (value: unknown): value is PlanStatus => typeof value === "string" && (planStatuses as readonly string[]).includes(value);
export const isInitiativeStatus = (value: unknown): value is InitiativeStatus => typeof value === "string" && (initiativeStatuses as readonly string[]).includes(value);
export const isLinkKind = (value: unknown): value is LinkKind => typeof value === "string" && (linkKinds as readonly string[]).includes(value);
export const isValidYear = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= MIN_YEAR && value <= MAX_YEAR;

// ------------------------------------------------------------------------------------------------------------------ progresso

export type ProgressInput = {
  status: InitiativeStatus;
  checklist: { done: boolean }[];
  /** Demandas ligadas: concluída conta 1; cancelada não entra; as demais contam 0. */
  tasks: { status: string }[];
  /** Projetos ligados: pelos marcos concluídos. Projeto sem marcos não entra (não há como medir). */
  projects: { milestonesDone: number; milestonesTotal: number }[];
  /** Metas ligadas: a porcentagem delas (0 a 100). */
  goals: { percent: number }[];
};

/**
 * Progresso de uma iniciativa, de 0 a 100, ou null quando cancelada (não conta em nada).
 * Cada item do checklist, demanda, projeto e meta ligados vale uma parte igual. Concluída (marcada por quem lidera) vale 100.
 * Sem nada para medir, o progresso é 0.
 */
export function initiativeProgress(input: ProgressInput): number | null {
  if (input.status === "canceled") return null;
  if (input.status === "done") return 100;
  const parts: number[] = [];
  for (const item of input.checklist) parts.push(item.done ? 1 : 0);
  for (const task of input.tasks) if (task.status !== "canceled") parts.push(task.status === "done" ? 1 : 0);
  for (const project of input.projects) if (project.milestonesTotal > 0) parts.push(Math.min(1, Math.max(0, project.milestonesDone / project.milestonesTotal)));
  for (const goal of input.goals) parts.push(Math.min(1, Math.max(0, goal.percent / 100)));
  if (!parts.length) return 0;
  return Math.round((parts.reduce((sum, part) => sum + part, 0) / parts.length) * 100);
}

/** Média simples (todas as iniciativas pesam igual) ignorando as canceladas (null). Sem nenhuma, null. */
export function averagePercent(values: readonly (number | null)[]): number | null {
  const counted = values.filter((value): value is number => value !== null);
  if (!counted.length) return null;
  return Math.round(counted.reduce((sum, value) => sum + value, 0) / counted.length);
}

// ------------------------------------------------------------------------------------------------------ pendências e atrasos

export type Flag = "late" | "no_owner" | "no_due_date" | "no_work" | "stale";
export const flagLabels: Record<Flag, string> = {
  late: "Atrasada", no_owner: "Sem responsável", no_due_date: "Sem prazo", no_work: "Sem itens nem ligações", stale: `Sem atualização há ${STALE_DAYS} dias ou mais`,
};
/** Atrasada é um problema à parte; as demais são pendências de cadastro e acompanhamento. */
export const isPending = (flag: Flag) => flag !== "late";

/** Dias inteiros desde uma data do banco ("AAAA-MM-DDTHH:MM:SSZ" ou "AAAA-MM-DD HH:MM:SS", que vem do CURRENT_TIMESTAMP). */
export function daysSince(value: string | null | undefined, now: number): number | null {
  if (!value) return null;
  const parsed = Date.parse(/Z$|[+-]\d\d:\d\d$/.test(value) ? value : `${value.replace(" ", "T")}Z`);
  if (!Number.isFinite(parsed)) return null;
  return Math.max(0, Math.floor((now - parsed) / 86400000));
}

export function initiativeFlags(item: { status: InitiativeStatus; ownerId: number | null; dueDate: string | null; hasWork: boolean; updatedAt: string }, today: string, now: number): Flag[] {
  if (item.status === "done" || item.status === "canceled") return [];
  const flags: Flag[] = [];
  if (item.dueDate && item.dueDate < today) flags.push("late");
  if (item.ownerId === null) flags.push("no_owner");
  if (!item.dueDate) flags.push("no_due_date");
  if (!item.hasWork) flags.push("no_work");
  const idle = daysSince(item.updatedAt, now);
  if (idle !== null && idle >= STALE_DAYS) flags.push("stale");
  return flags;
}

export type ObjectiveFlag = "late" | "no_owner" | "no_initiatives";
export const objectiveFlagLabels: Record<ObjectiveFlag, string> = { late: "Atrasado", no_owner: "Sem responsável", no_initiatives: "Sem iniciativas" };

/** Filtro da tela: tudo, só as atrasadas ou só as que têm pendência de cadastro ou acompanhamento. */
export type InitiativeFilter = "all" | "late" | "pending";
export const matchesFilter = (flags: readonly Flag[], filter: InitiativeFilter) => filter === "all" || (filter === "late" ? flags.includes("late") : flags.some(isPending));
export function objectiveFlags(item: { ownerId: number | null; dueDate: string | null; initiativeCount: number; percent: number | null }, today: string): ObjectiveFlag[] {
  const flags: ObjectiveFlag[] = [];
  if (item.dueDate && item.dueDate < today && (item.percent ?? 0) < 100) flags.push("late");
  if (item.ownerId === null) flags.push("no_owner");
  if (item.initiativeCount === 0) flags.push("no_initiatives");
  return flags;
}

/** Avisar no sino? "soon" quando faltam até 7 dias, "late" quando o prazo passou. Concluída, cancelada e sem prazo não avisam. */
export function planDueStage(item: { status: string; dueDate: string | null }, today: string): "soon" | "late" | null {
  if (!item.dueDate || item.status === "done" || item.status === "canceled") return null;
  if (item.dueDate < today) return "late";
  const days = Math.round((Date.parse(`${item.dueDate}T12:00:00Z`) - Date.parse(`${today}T12:00:00Z`)) / 86400000);
  return days <= 7 ? "soon" : null;
}

// ------------------------------------------------------------------------------------------------------ resumo por departamento

export type SummaryRow = { teamId: number | null; status: InitiativeStatus; percent: number | null; flags: Flag[] };
export type TeamSummary = { teamId: number | null; total: number; done: number; late: number; pending: number; percent: number | null };

const emptySummary = (teamId: number | null): TeamSummary => ({ teamId, total: 0, done: 0, late: 0, pending: 0, percent: null });

/** Resumo por time (e geral, com teamId null) das iniciativas, sem contar as canceladas. Ordem: times em ordem de id, geral por último. */
export function summarizeByTeam(rows: readonly SummaryRow[]): { overall: TeamSummary; teams: TeamSummary[] } {
  const active = rows.filter((row) => row.status !== "canceled");
  const build = (teamId: number | null, subset: readonly SummaryRow[]): TeamSummary => ({
    teamId, total: subset.length, done: subset.filter((row) => row.status === "done").length,
    late: subset.filter((row) => row.flags.includes("late")).length, pending: subset.filter((row) => row.flags.some(isPending)).length,
    percent: averagePercent(subset.map((row) => row.percent)),
  });
  const ids = [...new Set(active.map((row) => row.teamId))].sort((a, b) => (a === null ? 1 : b === null ? -1 : a - b));
  return { overall: active.length ? build(null, active) : emptySummary(null), teams: ids.map((teamId) => build(teamId, active.filter((row) => row.teamId === teamId))) };
}

// ------------------------------------------------------------------------------------------------------------ permissões

export type PlanningMember = { id: number; role: string };

/**
 * Quem vê e quem altera, sem consultar o banco (a rota informa os times que a pessoa lidera).
 * Vê o módulo: administrador, ou líder de pelo menos um time (perfil Somente leitura nunca). O líder vê o que é do(s) time(s) dele e
 * o que é geral (sem time). Cria e altera só o que é do time que lidera; plano, publicação, exclusões de objetivo e documento são do administrador.
 * "Time efetivo" de uma iniciativa é o dela, ou o do objetivo quando ela não tem time.
 */
export function planningScope(member: PlanningMember, ledTeamIds: readonly number[]) {
  const isAdmin = member.role === "admin";
  const led = new Set(ledTeamIds);
  const canView = isAdmin || (member.role !== "viewer" && led.size > 0);
  const leads = (teamId: number | null | undefined) => typeof teamId === "number" && led.has(teamId);
  const effectiveTeam = (initiative: { teamId: number | null }, objective: { teamId: number | null }) => initiative.teamId ?? objective.teamId;
  return {
    isAdmin, canView, ledTeamIds: [...led],
    canSeeObjective: (objective: { teamId: number | null }) => canView && (isAdmin || objective.teamId === null || leads(objective.teamId)),
    canSeeInitiative: (initiative: { teamId: number | null }, objective: { teamId: number | null }) => { const team = effectiveTeam(initiative, objective); return canView && (isAdmin || team === null || leads(team)); },
    canSeeEvent: (event: { teamId: number | null }) => canView && (isAdmin || event.teamId === null || leads(event.teamId)),
    canManageObjective: (objective: { teamId: number | null }) => isAdmin || (canView && leads(objective.teamId)),
    /** Time escolhido para um objetivo ou iniciativa: o líder só escolhe um time que lidera; geral (sem time) é do administrador. */
    canAssignTeam: (teamId: number | null) => isAdmin || (canView && leads(teamId)),
    canManageInitiative: (initiative: { teamId: number | null }, objective: { teamId: number | null }) => isAdmin || (canView && leads(effectiveTeam(initiative, objective))),
    canManagePlan: isAdmin,
    canViewDocuments: canView,
    canManageDocuments: isAdmin,
  };
}
export type PlanningScope = ReturnType<typeof planningScope>;

/** Times que a pessoa pode escolher num objetivo ou iniciativa: todos para o administrador; para o líder, só os que lidera. */
export function assignableTeams<T extends { id: number }>(isAdmin: boolean, ledTeamIds: readonly number[], teams: readonly T[]): T[] {
  return isAdmin ? [...teams] : teams.filter((team) => ledTeamIds.includes(team.id));
}

// --------------------------------------------------------------------------------------------------------------- validação

/** Ano pedido na tela: número inteiro de 2000 a 2100; qualquer outra coisa vira null. */
export function parseYear(value: unknown): number | null {
  const number = typeof value === "string" && value.trim() !== "" ? Number(value) : value;
  return isValidYear(number) ? number : null;
}
