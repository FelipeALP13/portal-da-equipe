// Painel: demandas e chamados vistos do mesmo jeito, com os indicadores, os filtros e os períodos.
// Regras puras (testadas). Sem imports de execução: o que depende de outros arquivos chega como parâmetro.
import type { TaskStatus } from "./tasks";
import type { TicketStatus, TicketUrgency } from "./tickets";

export type PanelStatus = "todo" | "doing" | "waiting" | "blocked" | "paused" | "done" | "canceled";
export const panelStatusLabels: Record<PanelStatus, string> = { todo: "A fazer / aberto", doing: "Em andamento", waiting: "Aguardando terceiros", blocked: "Bloqueado", paused: "Pausado", done: "Concluído / resolvido", canceled: "Cancelado" };
/** Mesma escala das demandas: 1 crítica … 4 baixa; 0 sem prioridade. */
export const panelPriorityLabels: Record<number, string> = { 1: "Crítica", 2: "Alta", 3: "Média / normal", 4: "Baixa", 0: "Sem prioridade" };

export type PanelItem = {
  key: string; kind: "task" | "ticket"; id: number; code: string; title: string; summary: string;
  client: string; project: string; requester: string; category: string;
  ownerIds: number[];
  /** Responsável no Jira: null = não é do Jira ou ainda não foi buscado; "" = o Jira não tem. */
  jiraAssignee: string | null;
  /** Prazo no Jira: undefined = não é do Jira; null = ainda não buscado; "" = o Jira não tem. */
  jiraDue?: string | null;
  teamId: number | null; priority: number; status: PanelStatus; statusLabel: string;
  openedDay: string | null; updatedAt: string; doneDay: string | null;
  dueDay: string | null; dueSource: "demand" | "sla" | "jira" | null;
  late: boolean; soon: boolean; impediment: string;
  /** Status do próprio módulo (para agrupar o tempo em cada um). */
  rawStatus: string;
  /** Desde quando está no status atual; null quando o histórico não permite saber (demanda importada). */
  statusSince: string | null;
  /** Último movimento (mudança, comentário ou evento). */
  lastMoveDay: string | null;
  /** SLA do chamado em aberto: estourado ou no último quarto. Demandas não têm SLA. */
  sla: "breached" | "warning" | null;
  estimatedHours: number | null;
  /** Prazo para a evolução dos atrasados, mesmo já encerrado: o da demanda; no chamado, o de solução (ou o do Jira, se vence antes). */
  deadlineDay: string | null;
  source: "portal" | "jira" | "atendechat"; externalKey: string | null;
  /** Minha rotina: responsável principal (o primeiro da demanda, o responsável do chamado) e os demais participantes. */
  mainOwnerId?: number | null; participantIds?: number[];
  /** Chamado resolvido que a pessoa logada abriu e ainda não avaliou. */
  awaitingMyRating?: boolean;
};

/** Situação do prazo no Jira, quando ele não é o prazo mostrado (vazio para o que não é do Jira). */
export function jiraDueText(item: Pick<PanelItem, "jiraDue" | "dueSource">) {
  if (item.jiraDue === undefined) return "";
  if (item.jiraDue === null) return "Jira: prazo ainda não buscado";
  if (!item.jiraDue) return "Jira: sem prazo";
  return item.dueSource === "jira" ? "" : `Jira: ${item.jiraDue.slice(8, 10)}/${item.jiraDue.slice(5, 7)}`;
}

/** Dias de antecedência para "perto do vencimento" (a mesma regra das etiquetas de prazo). */
export const SOON_DAYS = 3;

const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T12:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
export const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / 86400000);

/** Dia (AAAA-MM-DD) no horário de Brasília; aceita "AAAA-MM-DD HH:MM:SS" (UTC) ou ISO. */
export function dayOf(value: string | null | undefined): string | null {
  if (!value) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const time = Date.parse(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(value) ? `${value.replace(" ", "T")}Z` : value);
  return Number.isNaN(time) ? null : new Date(time - 3 * 3600000).toISOString().slice(0, 10);
}

export const isOpenItem = (item: Pick<PanelItem, "status">) => item.status !== "done" && item.status !== "canceled";

type TaskInput = {
  id: number; title: string; description: string; status: TaskStatus; priority: number; teamId: number | null; clientId: number | null; projectId: number | null;
  category: string; openedOn: string | null; dueDate: string | null; completedOn: string | null; completedAt: string | null; createdAt: string; updatedAt: string;
  createdByName: string; notes: string; origin: string; owners: number[]; waitingOn?: number; estimatedHours?: number | null;
};

/** Do histórico de um registro: quando entrou no status atual (null = desconhecido) e o último evento. */
export type ItemHistory = { since?: string | null; last?: string | null };

const latestDay = (a: string | null | undefined, b: string | null | undefined) => [dayOf(a), dayOf(b)].filter((value): value is string => value !== null).sort().at(-1) ?? null;

const taskStatusGroup: Record<TaskStatus, PanelStatus> = { backlog: "todo", todo: "todo", in_progress: "doing", in_review: "doing", waiting: "waiting", blocked: "blocked", paused: "paused", done: "done", canceled: "canceled" };

export function taskItem(task: TaskInput, today: string, names: { code: (id: number) => string; status: Record<TaskStatus, string>; client: (id: number | null) => string; project: (id: number | null) => string }, history?: ItemHistory): PanelItem {
  const status = taskStatusGroup[task.status];
  const open = status !== "done" && status !== "canceled";
  const waitingOn = open ? task.waitingOn ?? 0 : 0;
  const late = open && task.dueDate !== null && task.dueDate < today;
  return {
    key: `t${task.id}`, kind: "task", id: task.id, code: names.code(task.id), title: task.title, summary: task.description,
    client: names.client(task.clientId), project: names.project(task.projectId), requester: task.createdByName, category: task.category,
    ownerIds: task.owners, jiraAssignee: null, teamId: task.teamId, priority: task.priority, status, statusLabel: names.status[task.status],
    openedDay: task.openedOn ?? dayOf(task.createdAt), updatedAt: task.updatedAt,
    doneDay: status === "done" ? task.completedOn ?? dayOf(task.completedAt) : null,
    dueDay: task.dueDate, dueSource: task.dueDate ? "demand" : null,
    late, soon: open && !late && task.dueDate !== null && task.dueDate <= addDays(today, SOON_DAYS),
    impediment: [waitingOn ? `Depende de ${waitingOn} ${waitingOn === 1 ? "demanda" : "demandas"} em aberto` : "", status === "blocked" || status === "waiting" ? task.notes : ""].filter(Boolean).join(". "),
    source: "portal", externalKey: null,
    rawStatus: task.status, statusSince: dayOf(history?.since !== undefined ? history.since : task.createdAt), lastMoveDay: latestDay(task.updatedAt, history?.last),
    sla: null, estimatedHours: task.estimatedHours ?? null, deadlineDay: task.dueDate,
  };
}

type TicketInput = {
  id: number; title: string; description: string; status: TicketStatus; urgency: TicketUrgency; teamId: number | null; client: string;
  requesterName: string; assigneeId: number | null; createdAt: string; updatedAt: string; resolvedAt: string | null; firstResponseAt: string | null;
  source: "portal" | "jira" | "atendechat"; externalKey: string | null; externalAssignee?: string | null; externalDueDate?: string | null;
};

const ticketStatusGroup: Record<TicketStatus, PanelStatus> = { open: "todo", in_progress: "doing", waiting: "waiting", resolved: "done", canceled: "canceled" };
const urgencyPriority: Record<TicketUrgency, number> = { critical: 1, high: 2, normal: 3, low: 4 };

/** `sla` vem das regras dos chamados: estourado (late) e no último quarto do prazo (warning). */
export function ticketItem(ticket: TicketInput, today: string, sla: { late: boolean; warning: boolean; dueDay: string | null; solutionDay?: string | null }, names: { code: (id: number) => string; status: Record<TicketStatus, string>; client: string; type: string }, history?: ItemHistory): PanelItem {
  const status = ticketStatusGroup[ticket.status];
  const open = status !== "done" && status !== "canceled";
  const jiraDue = ticket.externalDueDate || null;
  const late = open && (sla.late || (jiraDue !== null && jiraDue < today));
  // O prazo mostrado é o que vence primeiro entre o SLA do Portal e o do Jira.
  const useJira = jiraDue !== null && (sla.dueDay === null || jiraDue < sla.dueDay);
  return {
    key: `c${ticket.id}`, kind: "ticket", id: ticket.id, code: names.code(ticket.id), title: ticket.title, summary: ticket.description,
    client: names.client, project: "", requester: ticket.requesterName, category: names.type,
    ownerIds: ticket.assigneeId ? [ticket.assigneeId] : [],
    jiraAssignee: ticket.source === "jira" ? ticket.externalAssignee ?? null : null,
    ...(ticket.source === "jira" ? { jiraDue: ticket.externalDueDate ?? null } : {}),
    teamId: ticket.teamId, priority: urgencyPriority[ticket.urgency], status, statusLabel: names.status[ticket.status],
    openedDay: dayOf(ticket.createdAt), updatedAt: ticket.updatedAt, doneDay: status === "done" ? dayOf(ticket.resolvedAt) : null,
    dueDay: open ? (useJira ? jiraDue : sla.dueDay) : null, dueSource: open ? (useJira ? "jira" : sla.dueDay ? "sla" : null) : null,
    late, soon: open && !late && (sla.warning || (jiraDue !== null && jiraDue <= addDays(today, SOON_DAYS))),
    impediment: "", source: ticket.source, externalKey: ticket.externalKey,
    rawStatus: ticket.status, statusSince: dayOf(history?.since !== undefined ? history.since : ticket.createdAt), lastMoveDay: latestDay(ticket.updatedAt, history?.last),
    sla: !open ? null : sla.late ? "breached" : sla.warning ? "warning" : null, estimatedHours: null,
    deadlineDay: [sla.solutionDay ?? null, jiraDue].filter((value): value is string => value !== null).sort()[0] ?? null,
  };
}

/* ---- Períodos ---- */

export type PeriodKey = "today" | "7" | "15" | "30" | "90" | "month" | "lastMonth" | "year" | "custom";
export const periodLabels: Record<PeriodKey, string> = { today: "Hoje", "7": "Últimos 7 dias", "15": "Últimos 15 dias", "30": "Últimos 30 dias", "90": "Últimos 90 dias", month: "Mês atual", lastMonth: "Mês anterior", year: "Este ano", custom: "Período personalizado" };
export type Range = { from: string; to: string };

export function periodRange(period: PeriodKey, today: string, custom: Range = { from: today, to: today }): Range {
  if (period === "today") return { from: today, to: today };
  if (period === "month") return { from: `${today.slice(0, 7)}-01`, to: today };
  if (period === "lastMonth") {
    const last = addDays(`${today.slice(0, 7)}-01`, -1);
    return { from: `${last.slice(0, 7)}-01`, to: last };
  }
  if (period === "year") return { from: `${today.slice(0, 4)}-01-01`, to: today };
  if (period === "custom") {
    const from = custom.from || today, to = custom.to || today;
    return from <= to ? { from, to } : { from: to, to: from };
  }
  return { from: addDays(today, 1 - Number(period)), to: today };
}

const inRange = (day: string | null, range: Range) => day !== null && day >= range.from && day <= range.to;

/* ---- Filtros globais ---- */

export type PanelFilters = { kind: "" | "task" | "ticket"; client: string; team: string; person: string; status: "" | "open" | PanelStatus; priority: string; category: string };
export const noFilters: PanelFilters = { kind: "", client: "", team: "", person: "", status: "", priority: "", category: "" };

/** "none" = sem responsável (nem no Portal nem no Jira). */
export const isUnassigned = (item: Pick<PanelItem, "ownerIds" | "jiraAssignee">) => item.ownerIds.length === 0 && !item.jiraAssignee;

export function applyFilters(items: readonly PanelItem[], filters: PanelFilters) {
  return items.filter((item) =>
    (!filters.kind || item.kind === filters.kind)
    && (!filters.client || item.client === filters.client)
    && (!filters.team || (filters.team === "none" ? item.teamId === null : item.teamId === Number(filters.team)))
    && (!filters.person || (filters.person === "none" ? isUnassigned(item) : item.ownerIds.includes(Number(filters.person))))
    && (!filters.status || (filters.status === "open" ? isOpenItem(item) : item.status === filters.status))
    && (!filters.priority || item.priority === Number(filters.priority))
    && (!filters.category || item.category === filters.category));
}

/* ---- Indicadores ---- */

export type IndicatorKey = "stale" | "lateTasks" | "lateTickets" | "soonTasks" | "soonTickets" | "slaBreached" | "slaWarning" | "open" | "doing" | "done" | "openTasks" | "openTickets" | "doingTasks" | "doingTickets" | "waiting" | "blocked" | "late" | "soon" | "unassigned" | "doneTasks" | "resolvedTickets" | "incoming";
/** `flow`: conta o que aconteceu no período escolhido. Os demais mostram a situação de agora. */
export const indicators: { key: IndicatorKey; label: string; detail: string; flow?: boolean; tone?: "danger" | "warn" }[] = [
  { key: "openTasks", label: "Demandas em aberto", detail: "Tudo que não foi concluído nem cancelado" },
  { key: "openTickets", label: "Chamados em aberto", detail: "Abertos, em atendimento e aguardando" },
  { key: "doingTasks", label: "Demandas em andamento", detail: "Fazendo e em validação" },
  { key: "doingTickets", label: "Chamados em atendimento", detail: "Com alguém trabalhando" },
  { key: "waiting", label: "Aguardando terceiros", detail: "Demandas e chamados esperando retorno", tone: "warn" },
  { key: "blocked", label: "Bloqueados", detail: "Demandas bloqueadas ou esperando outra. Chamados não têm este status", tone: "warn" },
  { key: "late", label: "Atrasados", detail: "Demanda com prazo vencido; chamado fora do SLA ou do prazo do Jira", tone: "danger" },
  { key: "soon", label: "Perto de vencer", detail: "Prazo em até 3 dias ou último quarto do SLA", tone: "warn" },
  { key: "unassigned", label: "Sem responsável", detail: "Ninguém no Portal e nenhum responsável conhecido no Jira (inclui o que ainda não foi buscado lá)", tone: "warn" },
  { key: "stale", label: "Sem movimentação", detail: "Em aberto e sem nenhuma mudança ou comentário nos dias escolhidos", tone: "warn" },
  { key: "doneTasks", label: "Demandas concluídas", detail: "No período", flow: true },
  { key: "resolvedTickets", label: "Chamados resolvidos", detail: "No período", flow: true },
  { key: "incoming", label: "Novas entradas", detail: "Demandas e chamados abertos no período", flow: true },
];

/** Recortes usados nas abas Equipe e Prazos (não aparecem como cartão na Visão geral). */
export const extraIndicators: { key: IndicatorKey; label: string }[] = [
  { key: "lateTasks", label: "Demandas atrasadas" }, { key: "lateTickets", label: "Chamados atrasados" },
  { key: "soonTasks", label: "Demandas perto de vencer" }, { key: "soonTickets", label: "Chamados perto de vencer" },
  { key: "slaBreached", label: "SLA estourado" }, { key: "slaWarning", label: "SLA perto de estourar" },
  { key: "open", label: "Em aberto" }, { key: "doing", label: "Em andamento" }, { key: "done", label: "Concluídos no período" },
];

export const STALE_CHOICES = [3, 5, 10] as const;
export const isStale = (item: Pick<PanelItem, "status" | "lastMoveDay">, today: string, days: number) => isOpenItem(item) && item.lastMoveDay !== null && daysBetween(item.lastMoveDay, today) >= days;

export type StaleRule = { today: string; days: number };

export function matchesIndicator(item: PanelItem, key: IndicatorKey, range: Range, stale: StaleRule = { today: range.to, days: 5 }) {
  if (key === "done") return inRange(item.doneDay, range);
  if (key === "doneTasks") return item.kind === "task" && inRange(item.doneDay, range);
  if (key === "resolvedTickets") return item.kind === "ticket" && inRange(item.doneDay, range);
  if (key === "incoming") return item.status !== "canceled" && inRange(item.openedDay, range);
  if (!isOpenItem(item)) return false;
  if (key === "open") return true;
  if (key === "doing") return item.status === "doing";
  if (key === "stale") return isStale(item, stale.today, stale.days);
  if (key === "lateTasks" || key === "lateTickets") return item.late && item.kind === (key === "lateTasks" ? "task" : "ticket");
  if (key === "soonTasks" || key === "soonTickets") return item.soon && item.kind === (key === "soonTasks" ? "task" : "ticket");
  if (key === "slaBreached") return item.sla === "breached";
  if (key === "slaWarning") return item.sla === "warning";
  if (key === "openTasks") return item.kind === "task";
  if (key === "openTickets") return item.kind === "ticket";
  if (key === "doingTasks") return item.kind === "task" && item.status === "doing";
  if (key === "doingTickets") return item.kind === "ticket" && item.status === "doing";
  if (key === "waiting") return item.status === "waiting";
  if (key === "blocked") return item.status === "blocked" || (item.kind === "task" && item.impediment.startsWith("Depende de"));
  if (key === "late") return item.late;
  if (key === "soon") return item.soon;
  return isUnassigned(item);
}

export function countIndicators(items: readonly PanelItem[], range: Range, stale?: StaleRule) {
  const keys = [...indicators, ...extraIndicators].map((entry) => entry.key);
  const counts = Object.fromEntries(keys.map((key) => [key, 0])) as Record<IndicatorKey, number>;
  for (const item of items) for (const key of keys) if (matchesIndicator(item, key, range, stale)) counts[key] += 1;
  return counts;
}

/** O que precisa de atenção vem primeiro: atrasado, prioridade e o prazo mais próximo. */
export function compareItems(a: PanelItem, b: PanelItem) {
  return Number(isOpenItem(b)) - Number(isOpenItem(a))
    || Number(b.late) - Number(a.late)
    || (a.priority || 9) - (b.priority || 9)
    || (a.dueDay ?? "9999").localeCompare(b.dueDay ?? "9999")
    || (a.openedDay ?? "").localeCompare(b.openedDay ?? "");
}

/** Dados com mais de 10 minutos não são apresentados como atuais. */
export const STALE_MS = 10 * 60 * 1000;
export const REFRESH_MS = 5 * 60 * 1000;

/** Contas do Jira que estão falhando ou sem buscar há mais de 15 minutos. */
export function staleJira(connections: readonly { name: string; lastSyncAt: string | null; failing: boolean }[], now: number) {
  return connections.filter((connection) => connection.failing || !connection.lastSyncAt || now - Date.parse(connection.lastSyncAt) > 15 * 60 * 1000);
}

/* ---- Tempo por status ---- */

export type StatusChange = readonly [id: number, status: string, at: string];
const time = (value: string) => Date.parse(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(value) ? `${value.replace(" ", "T")}Z` : value);

/**
 * Passagens completas por um status: do momento em que entrou até a mudança seguinte. `start` (quando existe)
 * dá a primeira passagem: o status inicial desde a criação. Sem isso, o trecho antes da primeira mudança é ignorado.
 */
export function statusPassages(changes: readonly StatusChange[], start?: (id: number) => { status: string; at: string } | null) {
  const byItem = new Map<number, StatusChange[]>();
  for (const change of changes) byItem.set(change[0], [...(byItem.get(change[0]) ?? []), change]);
  const passages: { id: number; status: string; hours: number }[] = [];
  for (const [id, list] of byItem) {
    const ordered = [...list].sort((a, b) => time(a[2]) - time(b[2]));
    let previous = start?.(id) ?? null;
    for (const [, status, at] of ordered) {
      if (previous) {
        const hours = (time(at) - time(previous.at)) / 3600000;
        if (hours >= 0 && previous.status !== status) passages.push({ id, status: previous.status, hours });
      }
      previous = { status, at };
    }
  }
  return passages;
}

const average = (values: number[]) => (values.length ? values.reduce((total, value) => total + value, 0) / values.length : null);

/** Por status: quantos estão nele agora, há quanto tempo, e a média das passagens completas registradas. */
export function statusTable(items: readonly PanelItem[], passages: readonly { status: string; hours: number }[], statuses: readonly string[], today: string) {
  return statuses.map((status) => {
    const now = items.filter((item) => item.rawStatus === status);
    const ages = now.map((item) => (item.statusSince ? daysBetween(item.statusSince, today) : null)).filter((value): value is number => value !== null);
    const done = passages.filter((passage) => passage.status === status).map((passage) => passage.hours / 24);
    return { status, now: now.length, unknown: now.length - ages.length, averageNow: average(ages), oldest: ages.length ? Math.max(...ages) : null, passages: done.length, averagePassage: average(done) };
  }).filter((row) => row.now > 0 || row.passages > 0);
}

/* ---- Pessoas e times ---- */

export type LoadRow = {
  key: string; tasks: number; tickets: number; open: number; urgent: number; estimatedHours: number; withoutEstimate: number;
  doing: number; waiting: number; blocked: number; late: number; stale: number; done: number;
};

const emptyRow = (key: string): LoadRow => ({ key, tasks: 0, tickets: 0, open: 0, urgent: 0, estimatedHours: 0, withoutEstimate: 0, doing: 0, waiting: 0, blocked: 0, late: 0, stale: 0, done: 0 });

/**
 * Carga por chave (pessoa ou time). Registro com dois responsáveis conta para os dois. Além da quantidade,
 * mostra urgentes (crítica e alta) e horas estimadas (só demandas têm; as sem estimativa são contadas à parte).
 */
export function loadRows(items: readonly PanelItem[], keysOf: (item: PanelItem) => string[], range: Range, stale: StaleRule) {
  const rows = new Map<string, LoadRow>();
  for (const item of items) {
    if (item.status === "canceled") continue;
    for (const key of new Set(keysOf(item))) {
      const row = rows.get(key) ?? emptyRow(key);
      rows.set(key, row);
      if (matchesIndicator(item, "done", range)) row.done += 1;
      if (!isOpenItem(item)) continue;
      row.open += 1;
      if (item.kind === "task") {
        row.tasks += 1;
        if (item.estimatedHours) row.estimatedHours += item.estimatedHours; else row.withoutEstimate += 1;
      } else row.tickets += 1;
      if (item.priority === 1 || item.priority === 2) row.urgent += 1;
      if (item.status === "doing") row.doing += 1;
      if (item.status === "waiting") row.waiting += 1;
      if (matchesIndicator(item, "blocked", range)) row.blocked += 1;
      if (item.late) row.late += 1;
      if (isStale(item, stale.today, stale.days)) row.stale += 1;
    }
  }
  return [...rows.values()].sort((a, b) => b.open - a.open || b.urgent - a.urgent || b.done - a.done);
}

/** Demandas concluídas no período: dias da abertura até a conclusão e quantas saíram dentro do prazo. */
export function taskDelivery(items: readonly PanelItem[], range: Range, dueOf: (id: number) => string | null) {
  const done = items.filter((item) => item.kind === "task" && matchesIndicator(item, "done", range));
  const days = done.filter((item) => item.openedDay && item.doneDay).map((item) => Math.max(0, daysBetween(item.openedDay!, item.doneDay!)));
  const withDue = done.filter((item) => dueOf(item.id) && item.doneDay);
  return { done: done.length, averageDays: average(days), withDue: withDue.length, onTime: withDue.filter((item) => item.doneDay! <= dueOf(item.id)!).length };
}

/* ---- Evolução no tempo ---- */

export type Bucket = { from: string; to: string; label: string };
const shortDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const monthNames = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

/** Divide o período: por dia (até 31 dias), por semana (até 6 meses) ou por mês. */
export function buckets(range: Range): Bucket[] {
  const total = daysBetween(range.from, range.to) + 1;
  const list: Bucket[] = [];
  for (let from = range.from; from <= range.to;) {
    let to = from;
    // Fim do mês: um dia antes do dia 1 do mês seguinte.
    if (total > 183) to = addDays(`${addDays(`${from.slice(0, 7)}-01`, 31).slice(0, 7)}-01`, -1);
    else if (total > 31) to = addDays(from, 6);
    if (to > range.to) to = range.to;
    list.push({ from, to, label: total > 183 ? `${monthNames[Number(from.slice(5, 7)) - 1]}/${from.slice(2, 4)}` : shortDay(from) });
    from = addDays(to, 1);
  }
  return list;
}

export type SeriesPoint = Bucket & {
  /** Chaves dos registros por trás de cada número (para abrir a lista). */
  received: string[]; done: string[]; open: string[]; late: string[];
  /** Média de dias da abertura à conclusão do que foi concluído no trecho. */
  solutionDays: number | null;
};

/**
 * Evolução reconstruída pelas datas de abertura, conclusão e prazo que o registro tem hoje. Cancelado fica de
 * fora; concluído sem data de conclusão não entra em "em aberto" nem em "atrasados".
 */
export function series(items: readonly PanelItem[], list: readonly Bucket[]): SeriesPoint[] {
  const valid = items.filter((item) => item.status !== "canceled");
  return list.map((bucket) => {
    const done = valid.filter((item) => inRange(item.doneDay, bucket));
    const open = valid.filter((item) => item.openedDay !== null && item.openedDay <= bucket.to && (isOpenItem(item) || (item.doneDay !== null && item.doneDay > bucket.to)));
    return {
      ...bucket,
      received: valid.filter((item) => inRange(item.openedDay, bucket)).map((item) => item.key),
      done: done.map((item) => item.key),
      open: open.map((item) => item.key),
      late: open.filter((item) => item.deadlineDay !== null && item.deadlineDay < bucket.to).map((item) => item.key),
      solutionDays: average(done.filter((item) => item.openedDay).map((item) => Math.max(0, daysBetween(item.openedDay!, item.doneDay!)))),
    };
  });
}

/** Quantos registros em cada grupo, do maior para o menor; o que passa do limite vira "Outros". */
export function distribution(items: readonly PanelItem[], labelsOf: (item: PanelItem) => string[], limit = 8) {
  const groups = new Map<string, string[]>();
  for (const item of items) for (const label of new Set(labelsOf(item))) groups.set(label, [...(groups.get(label) ?? []), item.key]);
  const rows = [...groups].map(([label, keys]) => ({ label, keys })).sort((a, b) => b.keys.length - a.keys.length || a.label.localeCompare(b.label));
  if (rows.length <= limit) return rows;
  return [...rows.slice(0, limit - 1), { label: `Outros (${rows.length - limit + 1})`, keys: [...new Set(rows.slice(limit - 1).flatMap((row) => row.keys))] }];
}

/* ---- Reunião diária ---- */

/** O dia útil anterior (na segunda, a sexta). */
export function previousWorkday(day: string) {
  const weekday = new Date(`${day}T12:00:00Z`).getUTCDay();
  return addDays(day, weekday === 1 ? -3 : weekday === 0 ? -2 : -1);
}

/** O que pede conversa, com o motivo. Urgente = prioridade crítica ou alta. */
export function attentionList(items: readonly PanelItem[], stale: StaleRule) {
  return items.filter(isOpenItem).map((item) => {
    const urgent = item.priority === 1 || item.priority === 2;
    const reasons: string[] = [];
    if (item.late) reasons.push("Atrasado");
    if (item.sla === "breached") reasons.push("SLA estourado");
    else if (item.sla === "warning") reasons.push("SLA perto de estourar");
    if (item.status === "blocked" || item.impediment.startsWith("Depende de")) reasons.push("Bloqueado");
    if (urgent && isUnassigned(item)) reasons.push("Urgente sem responsável");
    // Parado só pesa quando é urgente ou deveria estar andando.
    if ((urgent || item.status === "doing") && isStale(item, stale.today, stale.days)) reasons.push(`Parado há ${daysBetween(item.lastMoveDay!, stale.today)} dias`);
    return { item, reasons };
  }).filter((entry) => entry.reasons.length > 0)
    .sort((a, b) => b.reasons.length - a.reasons.length || compareItems(a.item, b.item));
}
