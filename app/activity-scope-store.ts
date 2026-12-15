// Leitura restrita das demandas e dos chamados para o Painel. É o ÚNICO lugar que lê esses dados para as rotas /api/panel*:
// a regra entra na própria consulta (WHERE), não é um filtro depois. As regras puras estão em `activity-scope.ts` e o teste
// compara as duas para cada perfil e cada tipo de registro.
// Imports com ".ts": os testes rodam no Node, sem o resolvedor do projeto.
import { and, asc, desc, eq, gte, inArray, isNull, lte, ne, or, sql, type SQL } from "drizzle-orm";
import type { BaseSQLiteDatabase } from "drizzle-orm/sqlite-core";
import {
  clients, jiraConnections, jiraProjects, members, panelFollowupEvents, panelFollowups, projectPeople, projects, taskDependencies,
  taskEvents, taskPeople, tasks, teamMembers, teams, ticketEvents, tickets, timeEntries,
} from "../db/schema.ts";
import type * as schema from "../db/schema.ts";
import type { ScopeViewer } from "./activity-scope.ts";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- o D1 do Worker e o banco de teste em memória têm resultados de execução diferentes
export type ScopeDb = BaseSQLiteDatabase<"async", any, typeof schema>;

/** Máximo de chamados trazidos por vez (igual ao da tela de Chamados). */
export const TICKET_LIMIT = 3000;
/** O banco aceita poucos valores por consulta: listas longas vão em lotes. */
const CHUNK = 50;
const chunks = <T,>(list: readonly T[]) => Array.from({ length: Math.ceil(list.length / CHUNK) }, (_, index) => list.slice(index * CHUNK, (index + 1) * CHUNK));

const isAdmin = (viewer: ScopeViewer) => viewer.active && viewer.role === "admin";

/** Times da pessoa, os que ela lidera e quem faz parte desses. Tudo vem do banco, nunca do pedido. */
export async function loadScopeViewer(db: ScopeDb, member: { id: number; role: string; active: boolean }): Promise<ScopeViewer> {
  const mine = await db.select({ teamId: teamMembers.teamId, isLead: teamMembers.isLead }).from(teamMembers).where(eq(teamMembers.memberId, member.id));
  const ledTeamIds = mine.filter((row) => row.isLead).map((row) => row.teamId);
  const led = ledTeamIds.length ? await db.select({ memberId: teamMembers.memberId }).from(teamMembers).where(inArray(teamMembers.teamId, ledTeamIds)) : [];
  return { id: member.id, role: member.role, active: member.active, teamIds: mine.map((row) => row.teamId), ledTeamIds, ledPeopleIds: new Set(led.map((row) => row.memberId)) };
}

/* ---- A regra, em SQL ---- */

/** Condição das demandas que a pessoa vê. `undefined`: sem restrição (administrador). */
export function taskScopeWhere(viewer: ScopeViewer): SQL | undefined {
  if (!viewer.active) return sql`0`;
  if (viewer.role === "admin") return undefined;
  const parts: (SQL | undefined)[] = [
    eq(tasks.assigneeId, viewer.id),
    eq(tasks.createdById, viewer.id),
    sql`exists (select 1 from ${taskPeople} where ${taskPeople.taskId} = ${tasks.id} and ${taskPeople.memberId} = ${viewer.id})`,
  ];
  if (viewer.ledTeamIds.length) {
    const led = [...viewer.ledTeamIds];
    parts.push(inArray(tasks.teamId, led));
    parts.push(sql`exists (select 1 from ${taskPeople} inner join ${teamMembers} on ${teamMembers.memberId} = ${taskPeople.memberId} where ${taskPeople.taskId} = ${tasks.id} and ${inArray(teamMembers.teamId, led)})`);
    parts.push(sql`exists (select 1 from ${teamMembers} where ${teamMembers.memberId} = ${tasks.assigneeId} and ${inArray(teamMembers.teamId, led)})`);
  }
  // Fila do time: sem nenhum responsável.
  if (viewer.teamIds.length) parts.push(and(inArray(tasks.teamId, [...viewer.teamIds]), isNull(tasks.assigneeId), sql`not exists (select 1 from ${taskPeople} where ${taskPeople.taskId} = ${tasks.id} and ${taskPeople.role} = 'owner')`));
  return or(...parts);
}

/** Condição dos chamados que a pessoa vê. `undefined`: sem restrição (administrador). */
export function ticketScopeWhere(viewer: ScopeViewer): SQL | undefined {
  if (!viewer.active) return sql`0`;
  if (viewer.role === "admin") return undefined;
  const parts: (SQL | undefined)[] = [eq(tickets.assigneeId, viewer.id), eq(tickets.requesterId, viewer.id)];
  if (viewer.ledTeamIds.length) {
    const led = [...viewer.ledTeamIds];
    parts.push(inArray(tickets.teamId, led));
    parts.push(sql`exists (select 1 from ${teamMembers} where ${teamMembers.memberId} = ${tickets.assigneeId} and ${inArray(teamMembers.teamId, led)})`);
  }
  if (viewer.teamIds.length) parts.push(and(inArray(tickets.teamId, [...viewer.teamIds]), isNull(tickets.assigneeId)));
  return or(...parts);
}

const visibleTaskIds = (db: ScopeDb, viewer: ScopeViewer) => db.select({ id: tasks.id }).from(tasks).where(taskScopeWhere(viewer));
const visibleTicketIds = (db: ScopeDb, viewer: ScopeViewer) => db.select({ id: tickets.id }).from(tickets).where(ticketScopeWhere(viewer));

/* ---- Encaminhamentos da Daily ---- */

const FOLLOWUP_DAYS = 30;

/** Em aberto e os encerrados nos últimos 30 dias, só os que a pessoa pode ver: é o responsável, quem criou, ou vê o registro ligado. */
function followupWhere(db: ScopeDb, viewer: ScopeViewer, now: number): SQL | undefined {
  const since = new Date(now - FOLLOWUP_DAYS * 86400000).toISOString();
  const period = or(eq(panelFollowups.status, "open"), gte(panelFollowups.updatedAt, since));
  if (!viewer.active) return and(period, sql`0`);
  if (viewer.role === "admin") return period;
  return and(period, or(
    eq(panelFollowups.responsibleId, viewer.id),
    eq(panelFollowups.createdById, viewer.id),
    inArray(panelFollowups.taskId, visibleTaskIds(db, viewer)),
    inArray(panelFollowups.ticketId, visibleTicketIds(db, viewer)),
  ));
}

export async function loadScopedFollowups(db: ScopeDb, viewer: ScopeViewer, now = Date.now()) {
  const where = followupWhere(db, viewer, now);
  const rows = await db.select().from(panelFollowups).where(where).orderBy(asc(panelFollowups.dueDate), asc(panelFollowups.id));
  const events = await db.select({ id: panelFollowupEvents.id, followupId: panelFollowupEvents.followupId, actorName: panelFollowupEvents.actorName, body: panelFollowupEvents.body, createdAt: panelFollowupEvents.createdAt })
    .from(panelFollowupEvents).where(inArray(panelFollowupEvents.followupId, db.select({ id: panelFollowups.id }).from(panelFollowups).where(where))).orderBy(asc(panelFollowupEvents.id));
  return rows.map((row) => ({
    id: row.id, taskId: row.taskId, ticketId: row.ticketId, text: row.text, responsibleId: row.responsibleId, dueDate: row.dueDate, status: row.status,
    createdByName: row.createdByName, createdAt: row.createdAt, updatedAt: row.updatedAt, events: events.filter((event) => event.followupId === row.id),
  }));
}

/* ---- Histórico de um registro ---- */

/** Movimentações (sem os comentários) de uma demanda ou de um chamado. `null`: não existe ou a pessoa não vê (a resposta é a mesma). */
export async function loadPanelEvents(db: ScopeDb, viewer: ScopeViewer, kind: "task" | "ticket", id: number) {
  if (kind === "task") {
    const [row] = await db.select({ id: tasks.id }).from(tasks).where(and(eq(tasks.id, id), taskScopeWhere(viewer))).limit(1);
    if (!row) return null;
    return db.select({ id: taskEvents.id, kind: taskEvents.kind, body: taskEvents.body, actorName: taskEvents.actorName, createdAt: taskEvents.createdAt })
      .from(taskEvents).where(and(eq(taskEvents.taskId, id), ne(taskEvents.kind, "comment"))).orderBy(asc(taskEvents.createdAt), asc(taskEvents.id));
  }
  const [row] = await db.select({ id: tickets.id }).from(tickets).where(and(eq(tickets.id, id), ticketScopeWhere(viewer))).limit(1);
  if (!row) return null;
  return db.select({ id: ticketEvents.id, kind: ticketEvents.kind, body: ticketEvents.body, actorName: ticketEvents.actorName, createdAt: ticketEvents.createdAt })
    .from(ticketEvents).where(and(eq(ticketEvents.ticketId, id), ne(ticketEvents.kind, "comment"))).orderBy(asc(ticketEvents.createdAt), asc(ticketEvents.id));
}

/* ---- Horas lançadas no período (Painel › Por cliente) ---- */

/**
 * Lançamentos de horas só das demandas que a pessoa vê. Nome e anotação de quem lançou: administrador vê todos; líder, os de
 * quem é do time dele e os próprios; os demais, só os próprios (as horas dos outros vão sem nome, para os totais fecharem).
 */
export async function loadPanelHours(db: ScopeDb, viewer: ScopeViewer, from: string, to: string) {
  const admin = isAdmin(viewer);
  const rows = await db.select({ id: timeEntries.id, taskId: timeEntries.taskId, memberId: timeEntries.memberId, memberName: timeEntries.memberName, workDate: timeEntries.workDate, hours: timeEntries.hours, note: timeEntries.note })
    .from(timeEntries)
    .where(and(gte(timeEntries.workDate, from), lte(timeEntries.workDate, to), admin ? undefined : inArray(timeEntries.taskId, visibleTaskIds(db, viewer))))
    .orderBy(asc(timeEntries.workDate), asc(timeEntries.id));
  return rows.map((entry) => {
    const named = admin || (entry.memberId !== null && (entry.memberId === viewer.id || viewer.ledPeopleIds.has(entry.memberId)));
    return { id: entry.id, taskId: entry.taskId, memberId: named ? entry.memberId : null, memberName: named ? entry.memberName : "", workDate: entry.workDate, hours: entry.hours, note: named ? entry.note : "" };
  });
}

/* ---- Dados do Painel ---- */

/** Quantas pendências ainda seguram cada demanda (só as que não terminaram). */
function openBlockerCounts(edges: readonly { taskId: number; blockedById: number }[], statusById: ReadonlyMap<number, string>) {
  const counts = new Map<number, number>();
  for (const edge of edges) {
    const status = statusById.get(edge.blockedById);
    if (status === undefined || status === "done" || status === "canceled") continue;
    counts.set(edge.taskId, (counts.get(edge.taskId) ?? 0) + 1);
  }
  return counts;
}

async function byIds<Row>(ids: readonly number[], read: (chunk: number[]) => Promise<Row[]>) {
  const rows: Row[] = [];
  for (const chunk of chunks([...new Set(ids)])) rows.push(...await read(chunk));
  return rows;
}

/**
 * Tudo o que o Painel mostra, já restrito: demandas, chamados, histórico e também os dados de apoio (pessoas, times, clientes,
 * projetos, contas do Jira). Dado de apoio só vai se a pessoa tem motivo para vê-lo: aparece num registro dela, é do time dela,
 * ou ela é administradora.
 */
export async function loadPanel(db: ScopeDb, viewer: ScopeViewer, now = Date.now()) {
  const admin = isAdmin(viewer);
  const taskWhere = taskScopeWhere(viewer);
  const ticketWhere = ticketScopeWhere(viewer);
  const inVisibleTasks = (column: Parameters<typeof inArray>[0]) => (admin ? undefined : inArray(column, visibleTaskIds(db, viewer)));
  const inVisibleTickets = (column: Parameters<typeof inArray>[0]) => (admin ? undefined : inArray(column, visibleTicketIds(db, viewer)));

  const [taskRows, peopleRows, ticketRows, edges, blockerStatus, taskStatus, taskLast, ticketStatus, ticketLast, followups] = await Promise.all([
    db.select({
      id: tasks.id, title: tasks.title, description: tasks.description, status: tasks.status, priority: tasks.priority, assigneeId: tasks.assigneeId,
      teamId: tasks.teamId, clientId: tasks.clientId, projectId: tasks.projectId, sprintId: tasks.sprintId, category: tasks.category,
      openedOn: tasks.openedOn, startDate: tasks.startDate, dueDate: tasks.dueDate, duePeriod: tasks.duePeriod, completedOn: tasks.completedOn,
      estimatedHours: tasks.estimatedHours, workedHours: tasks.workedHours, baseHours: tasks.baseHours, hoursFlag: tasks.hoursFlag, origin: tasks.origin,
      notes: tasks.notes, sortOrder: tasks.sortOrder, createdByName: tasks.createdByName, completedAt: tasks.completedAt, createdAt: tasks.createdAt, updatedAt: tasks.updatedAt,
    }).from(tasks).where(taskWhere).orderBy(asc(tasks.sortOrder), desc(tasks.id)),
    db.select().from(taskPeople).where(inVisibleTasks(taskPeople.taskId)),
    db.select().from(tickets).where(ticketWhere).orderBy(desc(tickets.createdAt)).limit(TICKET_LIMIT),
    db.select({ taskId: taskDependencies.taskId, blockedById: taskDependencies.blockedById }).from(taskDependencies).where(inVisibleTasks(taskDependencies.taskId)),
    // Quem segura a demanda só entra na contagem se a própria pessoa também pode ver aquele registro: pendência de outra
    // pessoa ou de outro time não aparece nem como número.
    db.select({ id: tasks.id, status: tasks.status }).from(tasks).where(and(inArray(tasks.id, db.select({ id: taskDependencies.blockedById }).from(taskDependencies).where(inVisibleTasks(taskDependencies.taskId))), taskWhere)),
    db.select({ id: taskEvents.taskId, kind: taskEvents.kind, body: taskEvents.body, at: taskEvents.createdAt }).from(taskEvents).where(and(inArray(taskEvents.kind, ["status", "imported"]), inVisibleTasks(taskEvents.taskId))).orderBy(asc(taskEvents.id)),
    db.select({ id: taskEvents.taskId, at: sql<string>`max(datetime(${taskEvents.createdAt}))` }).from(taskEvents).where(inVisibleTasks(taskEvents.taskId)).groupBy(taskEvents.taskId),
    db.select({ id: ticketEvents.ticketId, body: ticketEvents.body, at: ticketEvents.createdAt }).from(ticketEvents).where(and(eq(ticketEvents.kind, "status"), inVisibleTickets(ticketEvents.ticketId))).orderBy(asc(ticketEvents.id)),
    db.select({ id: ticketEvents.ticketId, at: sql<string>`max(datetime(${ticketEvents.createdAt}))` }).from(ticketEvents).where(inVisibleTickets(ticketEvents.ticketId)).groupBy(ticketEvents.ticketId),
    db.select({ responsibleId: panelFollowups.responsibleId }).from(panelFollowups).where(followupWhere(db, viewer, now)),
  ]);

  const owners = new Map<number, number[]>();
  const support = new Map<number, number[]>();
  for (const row of peopleRows) {
    const target = row.role === "support" ? support : owners;
    target.set(row.taskId, [...(target.get(row.taskId) ?? []), row.memberId]);
  }
  const blockers = openBlockerCounts(edges, new Map(blockerStatus.map((row) => [row.id, row.status])));
  const taskList = taskRows.map((task) => ({
    ...task, commentCount: 0, codes: [] as string[], checklist: null, // o Painel não usa
    owners: owners.get(task.id) ?? [], support: support.get(task.id) ?? [], waitingOn: blockers.get(task.id) ?? 0,
  }));
  const ticketList = ticketRows.map((ticket) => ({ ...ticket, surveyToken: undefined, requestKey: undefined }));

  // Dados de apoio.
  const personIds = new Set<number>([viewer.id, ...viewer.ledPeopleIds]);
  for (const task of taskList) { if (task.assigneeId) personIds.add(task.assigneeId); for (const id of [...task.owners, ...task.support]) personIds.add(id); }
  for (const ticket of ticketList) if (ticket.assigneeId) personIds.add(ticket.assigneeId);
  for (const followup of followups) if (followup.responsibleId) personIds.add(followup.responsibleId);

  const referencedTeams = new Set<number>(viewer.teamIds);
  for (const record of [...taskList, ...ticketList]) if (record.teamId) referencedTeams.add(record.teamId);
  const referencedClients = new Set(taskList.map((task) => task.clientId).filter((id): id is number => id !== null));
  const projectIds = new Set(taskList.map((task) => task.projectId).filter((id): id is number => id !== null));
  if (!admin) for (const row of await db.select({ projectId: projectPeople.projectId }).from(projectPeople).where(eq(projectPeople.memberId, viewer.id))) projectIds.add(row.projectId);

  const [people, teamRows, clientRows, projectRows] = await Promise.all([
    admin ? db.select({ id: members.id, name: members.name }).from(members).where(eq(members.active, true)).orderBy(asc(members.name))
      : byIds([...personIds], (ids) => db.select({ id: members.id, name: members.name }).from(members).where(and(eq(members.active, true), inArray(members.id, ids)))),
    admin ? db.select({ id: teams.id, name: teams.name, color: teams.color }).from(teams).orderBy(asc(teams.name))
      : byIds([...referencedTeams], (ids) => db.select({ id: teams.id, name: teams.name, color: teams.color }).from(teams).where(inArray(teams.id, ids))),
    admin ? db.select({ id: clients.id, name: clients.name }).from(clients).orderBy(asc(clients.name))
      : byIds([...referencedClients], (ids) => db.select({ id: clients.id, name: clients.name }).from(clients).where(inArray(clients.id, ids))),
    admin ? db.select({ id: projects.id, name: projects.name, status: projects.status, phase: projects.phase, farol: projects.farol, endForecast: projects.endForecast }).from(projects).orderBy(asc(projects.name))
      : byIds([...projectIds], (ids) => db.select({ id: projects.id, name: projects.name, status: projects.status, phase: projects.phase, farol: projects.farol, endForecast: projects.endForecast }).from(projects).where(inArray(projects.id, ids))),
  ]);
  const sortByName = <T extends { name: string }>(list: T[]) => [...list].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));

  // Jira: só as contas e os projetos dos chamados do Jira que a pessoa vê (o administrador vê todas as contas, como antes).
  const jiraTickets = ticketList.filter((ticket) => ticket.source === "jira");
  const jiraKeys = new Set(jiraTickets.map((ticket) => (ticket.externalKey ?? "").split("-")[0].toUpperCase()));
  const jiraConnectionIds = new Set(jiraTickets.map((ticket) => ticket.jiraConnectionId).filter((id): id is number => id !== null));
  let jiraOrigins: { connectionId: number; key: string; label: string }[] = [];
  if (jiraTickets.length) {
    const rows = await db.select({ connectionId: jiraProjects.connectionId, key: jiraProjects.projectKey, name: jiraProjects.projectName, clientName: clients.name }).from(jiraProjects).leftJoin(clients, eq(jiraProjects.clientId, clients.id));
    jiraOrigins = rows.filter((row) => admin || jiraKeys.has(row.key.toUpperCase())).map((row) => ({ connectionId: row.connectionId, key: row.key, label: row.clientName ?? row.name }));
  }
  const healthRows = await db.select({ id: jiraConnections.id, name: jiraConnections.name, lastSyncAt: jiraConnections.lastSyncAt, lastError: jiraConnections.lastError }).from(jiraConnections).where(eq(jiraConnections.active, true));
  const jiraHealth = healthRows.filter((row) => admin || jiraConnectionIds.has(row.id)).map((row) => ({ name: row.name, lastSyncAt: row.lastSyncAt, failing: Boolean(row.lastError) }));

  return {
    tasks: taskList,
    tickets: ticketList,
    people: sortByName(people),
    teams: sortByName(teamRows),
    clients: sortByName(clientRows),
    projects: sortByName(projectRows),
    jiraOrigins,
    jiraHealth,
    taskHistory: {
      status: taskStatus.filter((row) => row.kind === "status").map((row) => [row.id, row.body, row.at] as const),
      imported: taskStatus.filter((row) => row.kind === "imported").map((row) => row.id),
      last: taskLast.map((row) => [row.id, row.at] as const),
    },
    ticketHistory: { status: ticketStatus.map((row) => [row.id, row.body, row.at] as const), last: ticketLast.map((row) => [row.id, row.at] as const) },
    me: { id: viewer.id, isAdmin: admin, isLead: viewer.ledTeamIds.length > 0 },
  };
}
