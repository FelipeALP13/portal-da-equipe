// Mesmos status das planilhas de demandas, na ordem do fluxo, mais "Cancelado".
import type { BulkItem } from "./bulk";

export const taskStatuses = ["backlog", "todo", "in_progress", "in_review", "waiting", "blocked", "paused", "done", "canceled"] as const;
export type TaskStatus = (typeof taskStatuses)[number];

export const taskStatusLabels: Record<TaskStatus, string> = {
  backlog: "Backlog",
  todo: "A Fazer",
  in_progress: "Fazendo",
  in_review: "Em Validação",
  waiting: "Aguardando Resposta",
  blocked: "Bloqueado",
  paused: "Pausado",
  done: "Concluído",
  canceled: "Cancelado",
};

/** Demanda pausada não tem prazo (e por isso nunca conta como vencida). */
export function dueDateForStatus(status: TaskStatus, dueDate: string | null) {
  return status === "paused" ? null : dueDate;
}

/** Ordem de exibição: 1 crítica … 4 baixa, e 0 (sem prioridade) por último. */
export const taskPriorities = [1, 2, 3, 4, 0] as const;
export type TaskPriority = (typeof taskPriorities)[number];

export const taskPriorityLabels: Record<TaskPriority, string> = {
  0: "Sem prioridade",
  1: "Crítica",
  2: "Alta",
  3: "Média",
  4: "Baixa",
};

/** Categorias das planilhas de Suporte e Desenvolvimento (lista unificada). */
export const taskCategories = ["Atendimento", "Incidente", "Solicitação", "Bug", "Desenvolvimento", "Melhoria", "Análise", "Homologação", "Deploy", "Reunião", "Rotina interna", "Suporte", "Treinamento", "Marketing/Design"] as const;

export const TASK_CODE_PREFIX = "DEM";
export const MAX_TITLE_LENGTH = 160;
export const MAX_DESCRIPTION_LENGTH = 8000;
export const MAX_COMMENT_LENGTH = 4000;

export type TaskEventKind = "comment" | "created" | "status" | "priority" | "assignee" | "due_date" | "title" | "team" | "people" | "client" | "category" | "imported";

export function taskCode(id: number) {
  return `${TASK_CODE_PREFIX}-${id}`;
}

export function isTaskStatus(value: unknown): value is TaskStatus {
  return typeof value === "string" && (taskStatuses as readonly string[]).includes(value);
}

export function isTaskPriority(value: unknown): value is TaskPriority {
  return typeof value === "number" && (taskPriorities as readonly number[]).includes(value);
}

export function isClosedStatus(status: TaskStatus) {
  return status === "done" || status === "canceled";
}

export function cleanTitle(value: unknown) {
  return String(value ?? "").replace(/\s+/g, " ").trim().slice(0, MAX_TITLE_LENGTH);
}

export function cleanMultiline(value: unknown, max: number) {
  return String(value ?? "").replace(/\r\n/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, max);
}

/** Aceita AAAA-MM-DD válido, vazio (sem prazo) ou devolve undefined para valor inválido. */
export function parseDueDate(value: unknown): string | null | undefined {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : undefined;
}

/**
 * Posição para inserir um cartão entre dois vizinhos (ordem crescente).
 * Sem vizinho acima, vai para antes do primeiro; sem vizinho abaixo, depois do último.
 */
export function sortOrderBetween(before: number | null, after: number | null) {
  if (before === null && after === null) return 1000;
  if (before === null) return after! - 1000;
  if (after === null) return before + 1000;
  return (before + after) / 2;
}

export const taskDuePeriods = ["morning", "afternoon"] as const;
export type TaskDuePeriod = (typeof taskDuePeriods)[number];
export const taskDuePeriodLabels: Record<TaskDuePeriod, string> = { morning: "Manhã", afternoon: "Tarde" };

/** Período do prazo vindo da tela: null é "qualquer hora"; undefined é valor inválido. */
export function parseDuePeriod(value: unknown): TaskDuePeriod | null | undefined {
  if (value === null || value === undefined || value === "") return null;
  return taskDuePeriods.includes(value as TaskDuePeriod) ? value as TaskDuePeriod : undefined;
}

/** Soma dias a uma data AAAA-MM-DD, sem depender do fuso do aparelho. */
export function addDaysIso(date: string, days: number) {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

/** Segunda-feira da semana da data. */
export const weekStart = (date: string) => addDaysIso(date, -((new Date(`${date}T12:00:00Z`).getUTCDay() + 6) % 7));
export const weekDays = (start: string) => Array.from({ length: 7 }, (_, index) => addDaysIso(start, index));
export const dueShortcuts = (today: string) => [{ label: "Hoje", value: today }, { label: "Amanhã", value: addDaysIso(today, 1) }, { label: "+1 semana", value: addDaysIso(today, 7) }];

export type DueState = "overdue" | "today" | "soon" | "later";

/** Situação do prazo em relação a hoje (datas AAAA-MM-DD). */
export function dueState(dueDate: string, today: string): DueState {
  if (dueDate < today) return "overdue";
  if (dueDate === today) return "today";
  const diff = (new Date(`${dueDate}T12:00:00Z`).getTime() - new Date(`${today}T12:00:00Z`).getTime()) / 86400000;
  return diff <= 3 ? "soon" : "later";
}

/** Próximo dia útil depois de `today` (sexta e fim de semana pulam para segunda). Usado no "Adiar" do Meu dia. */
export function nextWorkday(today: string) {
  const date = new Date(`${today}T12:00:00Z`);
  do date.setUTCDate(date.getUTCDate() + 1); while (date.getUTCDay() === 0 || date.getUTCDay() === 6);
  return date.toISOString().slice(0, 10);
}

function shortDate(isoDate: string) {
  const [, month, day] = isoDate.split("-");
  return `${day}/${month}`;
}

/** Texto do histórico para uma mudança registrada em task_events. */
export function describeTaskEvent(kind: TaskEventKind, body: string) {
  if (kind === "created") return "criou a demanda";
  if (kind === "imported") return `importou da planilha (${body})`;
  if (kind === "people") return body ? `definiu os responsáveis: ${body}` : "removeu os responsáveis";
  if (kind === "client") return body ? `mudou o cliente/projeto para ${body}` : "removeu o cliente/projeto";
  if (kind === "category") return body ? `mudou a categoria para ${body}` : "removeu a categoria";
  if (kind === "status") return `mudou o status para ${isTaskStatus(body) ? taskStatusLabels[body] : body}`;
  if (kind === "priority") {
    const priority = Number(body);
    return isTaskPriority(priority) ? (priority === 0 ? "removeu a prioridade" : `definiu a prioridade como ${taskPriorityLabels[priority]}`) : "mudou a prioridade";
  }
  if (kind === "assignee") return body ? `atribuiu a ${body}` : "removeu o responsável";
  if (kind === "due_date") return body ? `definiu o prazo para ${shortDate(body)}` : "removeu o prazo";
  if (kind === "title") return `renomeou para “${body}”`;
  if (kind === "team") return body ? `moveu para o time ${body}` : "removeu o time";
  return body;
}

/* ---- Movimentação em lote ---- */

export type TaskBulkMove = { status?: TaskStatus; teamId?: number | null; ownerId?: number | null };
export type TaskBulkChanges = { status?: TaskStatus; teamId?: number | null; owners?: number[] };
export type TaskBulkRow = { id: number; status: TaskStatus; teamId: number | null; owners: number[] };

/**
 * O que vai acontecer com cada demanda, com a mesma regra do servidor: quem não é somente leitura muda
 * qualquer demanda. O responsável escolhido substitui todos os atuais (o apoio continua).
 */
export function planBulkTasks(rows: readonly TaskBulkRow[], move: TaskBulkMove, viewer: { canEdit: boolean }): BulkItem<TaskBulkChanges>[] {
  return rows.map((task) => {
    const changes: TaskBulkChanges = {};
    if (move.status !== undefined && move.status !== task.status) changes.status = move.status;
    if (move.teamId !== undefined && move.teamId !== task.teamId) changes.teamId = move.teamId;
    if (move.ownerId !== undefined) {
      const owners = move.ownerId === null ? [] : [move.ownerId];
      if (owners.length !== task.owners.length || owners.some((id) => !task.owners.includes(id))) changes.owners = owners;
    }
    if (!Object.keys(changes).length) return { id: task.id, kind: "same", changes, reason: "Já está assim." };
    if (!viewer.canEdit) return { id: task.id, kind: "blocked", changes: {}, reason: "Seu perfil pode apenas visualizar as demandas." };
    return { id: task.id, kind: "move", changes, reason: "" };
  });
}
