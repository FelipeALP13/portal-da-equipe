// Massa de teste do escopo do Painel (nomes fictícios). Usada em dois lugares, sempre em banco ISOLADO:
// - tests/activity-scope.test.ts: banco em memória, com as migrações de verdade;
// - scripts/panel-scope-check.mjs: servidor de teste com pasta de estado temporária.
// Nunca é gravada no banco local de sempre nem no publicado.

const q = (value: string | number | null) => (value === null ? "NULL" : typeof value === "number" ? String(value) : `'${value.replace(/'/g, "''")}'`);

export const COMMENT_MARK = "COMENTARIO-SECRETO";

export type FixtureViewer = { id: number; name: string; role: "admin" | "member" | "viewer"; active: boolean };

/** Perfis: administrador, líder, líder que é colaborador de outro time, colaboradores, sem time, Somente leitura e desativado. */
export const VIEWERS: FixtureViewer[] = [
  { id: 1, name: "Ana Admin", role: "admin", active: true },
  { id: 2, name: "Bruno Líder Suporte", role: "member", active: true },
  { id: 3, name: "Carla Suporte", role: "member", active: true },
  { id: 4, name: "Diego Suporte", role: "member", active: true },
  { id: 5, name: "Eva Desenvolvimento", role: "member", active: true },
  { id: 6, name: "Fábio Sem Time", role: "member", active: true },
  { id: 7, name: "Gil Somente Leitura", role: "viewer", active: true },
  { id: 8, name: "Helena Líder Dev", role: "member", active: true },
  { id: 9, name: "Ivo Desativado", role: "member", active: false },
  { id: 10, name: "Júlia Desenvolvimento", role: "member", active: true },
];

export const TEAMS = [{ id: 1, name: "Suporte" }, { id: 2, name: "Desenvolvimento" }, { id: 3, name: "Marketing/Design" }];
/** Helena lidera Desenvolvimento e também é colaboradora do Suporte. */
export const MEMBERSHIPS = [
  { teamId: 1, memberId: 2, isLead: true }, { teamId: 1, memberId: 3, isLead: false }, { teamId: 1, memberId: 4, isLead: false },
  { teamId: 1, memberId: 7, isLead: false }, { teamId: 1, memberId: 8, isLead: false }, { teamId: 1, memberId: 9, isLead: false },
  { teamId: 2, memberId: 5, isLead: false }, { teamId: 2, memberId: 8, isLead: true }, { teamId: 2, memberId: 10, isLead: false },
];

export type FixtureTask = { id: number; teamId: number | null; assigneeId: number | null; createdById: number | null; owners: number[]; support: number[]; clientId?: number; projectId?: number; status?: string; /** Prazo: dias a partir de hoje (negativo = atrasado). */ dueOffset?: number };
export const TASKS: FixtureTask[] = [
  { id: 1, teamId: 1, assigneeId: 3, createdById: 3, owners: [3], support: [], clientId: 1, projectId: 1, dueOffset: -3 },
  { id: 2, teamId: 1, assigneeId: 4, createdById: 2, owners: [4], support: [3], dueOffset: 0 },
  { id: 3, teamId: 1, assigneeId: null, createdById: 2, owners: [], support: [], dueOffset: 2 },
  { id: 4, teamId: 2, assigneeId: 5, createdById: 5, owners: [5], support: [], clientId: 2, projectId: 2 },
  { id: 5, teamId: 2, assigneeId: null, createdById: 1, owners: [], support: [] },
  { id: 6, teamId: null, assigneeId: 6, createdById: 6, owners: [6], support: [] },
  { id: 7, teamId: null, assigneeId: null, createdById: 1, owners: [], support: [] },
  { id: 8, teamId: 1, assigneeId: 4, createdById: 4, owners: [4], support: [] },
  { id: 9, teamId: 2, assigneeId: 10, createdById: 10, owners: [10], support: [3], dueOffset: 5 },
  { id: 10, teamId: null, assigneeId: 3, createdById: 7, owners: [3], support: [], dueOffset: 20 },
  { id: 11, teamId: 1, assigneeId: null, createdById: null, owners: [], support: [] },
  { id: 12, teamId: 2, assigneeId: 4, createdById: 5, owners: [4], support: [] },
  { id: 13, teamId: 3, assigneeId: null, createdById: 1, owners: [], support: [] },
];

export type FixtureTicket = { id: number; teamId: number | null; assigneeId: number | null; requesterId: number | null; source: "portal" | "jira" | "atendechat"; jiraConnectionId?: number; externalKey?: string; status?: string };
export const TICKETS: FixtureTicket[] = [
  { id: 1, teamId: 1, assigneeId: 3, requesterId: 4, source: "portal" },
  { id: 2, teamId: 1, assigneeId: null, requesterId: 5, source: "portal" },
  { id: 3, teamId: 2, assigneeId: 5, requesterId: 3, source: "portal" },
  { id: 4, teamId: 2, assigneeId: null, requesterId: 6, source: "portal" },
  { id: 5, teamId: null, assigneeId: null, requesterId: null, source: "atendechat" },
  { id: 6, teamId: 1, assigneeId: 4, requesterId: 6, source: "portal" },
  { id: 7, teamId: null, assigneeId: 6, requesterId: 3, source: "portal" },
  { id: 8, teamId: 1, assigneeId: null, requesterId: null, source: "jira", jiraConnectionId: 1, externalKey: "HER-1" },
  { id: 9, teamId: 2, assigneeId: 3, requesterId: 10, source: "portal" },
  { id: 10, teamId: 2, assigneeId: null, requesterId: null, source: "jira", jiraConnectionId: 2, externalKey: "ZZZ-1" },
  { id: 11, teamId: 1, assigneeId: 3, requesterId: 3, source: "portal", status: "resolved" },
];

export type FixtureFollowup = { id: number; taskId: number | null; ticketId: number | null; responsibleId: number; createdById: number; status: string; updatedAt: string };
export const FOLLOWUPS: FixtureFollowup[] = [
  { id: 1, taskId: 1, ticketId: null, responsibleId: 3, createdById: 2, status: "open", updatedAt: "2026-12-10T00:00:00.000Z" },
  { id: 2, taskId: 4, ticketId: null, responsibleId: 5, createdById: 8, status: "open", updatedAt: "2026-12-10T00:00:00.000Z" },
  { id: 3, taskId: null, ticketId: 6, responsibleId: 4, createdById: 2, status: "open", updatedAt: "2026-12-10T00:00:00.000Z" },
  { id: 4, taskId: 7, ticketId: null, responsibleId: 6, createdById: 1, status: "open", updatedAt: "2026-12-10T00:00:00.000Z" },
  { id: 5, taskId: 1, ticketId: null, responsibleId: 3, createdById: 2, status: "done", updatedAt: "2026-10-01T00:00:00.000Z" },
  { id: 6, taskId: 3, ticketId: null, responsibleId: 2, createdById: 2, status: "open", updatedAt: "2026-12-10T00:00:00.000Z" },
  { id: 7, taskId: 5, ticketId: null, responsibleId: 5, createdById: 1, status: "done", updatedAt: "2026-12-12T00:00:00.000Z" },
];

export type FixtureEntry = { id: number; taskId: number; memberId: number; workDate: string; hours: number; note: string };
/** Horas lançadas: a 8 fica fora do período usado nos testes (2026-12-01 a 2026-12-31). */
export const TIME_ENTRIES: FixtureEntry[] = [
  { id: 1, taskId: 1, memberId: 3, workDate: "2026-12-10", hours: 2, note: "nota da Carla" },
  { id: 2, taskId: 2, memberId: 4, workDate: "2026-12-10", hours: 1, note: "nota do Diego" },
  { id: 3, taskId: 4, memberId: 5, workDate: "2026-12-11", hours: 3, note: "nota da Eva" },
  { id: 4, taskId: 9, memberId: 3, workDate: "2026-12-11", hours: 1.5, note: "Carla apoiando" },
  { id: 5, taskId: 9, memberId: 10, workDate: "2026-12-12", hours: 2, note: "nota da Júlia" },
  { id: 6, taskId: 8, memberId: 4, workDate: "2026-12-12", hours: 4, note: "nota do Diego 2" },
  { id: 7, taskId: 7, memberId: 1, workDate: "2026-12-12", hours: 1, note: "nota da Ana" },
  { id: 8, taskId: 1, memberId: 3, workDate: "2026-11-01", hours: 5, note: "fora do período" },
];

/** Sessões de teste (servidor isolado): um token fixo por perfil, só existe no banco de teste. */
export const TOKENS: Record<number, string> = Object.fromEntries(VIEWERS.map((viewer) => [viewer.id, `token-de-teste-${String(viewer.id).padStart(2, "0")}-${"x".repeat(40)}`]));

/** Os comandos que montam a massa de teste (depois das migrações). `hash` vira o resumo do token (SHA-256), calculado por quem chama. */
export function fixtureStatements(hash: (token: string) => string, now = "2026-12-14T12:00:00.000Z"): string[] {
  const out: string[] = [];
  for (const viewer of VIEWERS) out.push(`INSERT INTO members (id, user_id, name, email, role, permissions, active) VALUES (${viewer.id}, ${q(`teste-escopo-${viewer.id}`)}, ${q(viewer.name)}, ${q(`escopo-${viewer.id}@exemplo.test`)}, ${q(viewer.role)}, '{}', ${viewer.active ? 1 : 0});`);
  // As migrações já criam três times de fábrica (Suporte, Desenvolvimento e Liderança): aqui só ganham os nomes da massa de teste.
  for (const team of TEAMS) out.push(`INSERT INTO teams (id, name) VALUES (${team.id}, ${q(team.name)}) ON CONFLICT (id) DO UPDATE SET name = excluded.name;`);
  for (const row of MEMBERSHIPS) out.push(`INSERT INTO team_members (team_id, member_id, is_lead) VALUES (${row.teamId}, ${row.memberId}, ${row.isLead ? 1 : 0});`);
  out.push(`INSERT INTO clients (id, name) VALUES (1, 'Padaria Exemplo'), (2, 'Cliente Reservado');`);
  out.push(`INSERT INTO projects (id, name, status, phase) VALUES (1, 'Projeto Aberto', 'in_progress', 'execution'), (2, 'Projeto Reservado', 'in_progress', 'execution'), (3, 'Projeto Alheio', 'todo', 'planning');`);
  out.push(`INSERT INTO project_people (project_id, member_id) VALUES (2, 3);`);
  for (const task of TASKS) {
    const due = task.dueOffset === undefined ? null : new Date(Date.parse(now) + task.dueOffset * 86400000).toISOString().slice(0, 10);
    out.push(`INSERT INTO tasks (id, title, status, team_id, assignee_id, created_by_id, client_id, project_id, due_date, created_at, updated_at) VALUES (${task.id}, ${q(`Demanda ${task.id}`)}, ${q(task.status ?? "todo")}, ${q(task.teamId)}, ${q(task.assigneeId)}, ${q(task.createdById)}, ${q(task.clientId ?? null)}, ${q(task.projectId ?? null)}, ${q(due)}, ${q(now)}, ${q(now)});`);
    for (const id of task.owners) out.push(`INSERT INTO task_people (task_id, member_id, role) VALUES (${task.id}, ${id}, 'owner');`);
    for (const id of task.support) out.push(`INSERT INTO task_people (task_id, member_id, role) VALUES (${task.id}, ${id}, 'support');`);
  }
  // 2 depende da 4 (de outro time) e a 3 depende da 1 (do mesmo time).
  out.push(`INSERT INTO task_dependencies (task_id, blocked_by_id) VALUES (2, 4), (3, 1);`);
  for (const entry of TIME_ENTRIES) out.push(`INSERT INTO time_entries (id, task_id, member_id, member_name, work_date, hours, note, created_by_id) VALUES (${entry.id}, ${entry.taskId}, ${entry.memberId}, ${q(VIEWERS.find((viewer) => viewer.id === entry.memberId)!.name)}, ${q(entry.workDate)}, ${entry.hours}, ${q(entry.note)}, ${entry.memberId});`);
  out.push(`INSERT INTO jira_connections (id, name, base_url, email, api_token) VALUES (1, 'Conta Exemplo', 'https://exemplo.atlassian.net', 'conta@exemplo.test', 'x'), (2, 'Conta Reservada', 'https://reservada.atlassian.net', 'conta@exemplo.test', 'x');`);
  out.push(`INSERT INTO jira_projects (connection_id, project_key, project_name, client_id, enabled) VALUES (1, 'HER', 'Hermanos', 1, 1), (2, 'ZZZ', 'Reservado', 2, 1);`);
  for (const ticket of TICKETS) {
    out.push(`INSERT INTO tickets (id, title, team_id, assignee_id, requester_id, source, jira_connection_id, external_key, status, created_at, updated_at) VALUES (${ticket.id}, ${q(`Chamado ${ticket.id}`)}, ${q(ticket.teamId)}, ${q(ticket.assigneeId)}, ${q(ticket.requesterId)}, ${q(ticket.source)}, ${q(ticket.jiraConnectionId ?? null)}, ${q(ticket.externalKey ?? null)}, ${q(ticket.status ?? "open")}, ${q(now)}, ${q(now)});`);
    out.push(`INSERT INTO ticket_events (ticket_id, kind, body, actor_name, created_at) VALUES (${ticket.id}, 'created', '', 'Teste', ${q(now)}), (${ticket.id}, 'status', 'in_progress', 'Teste', ${q(now)}), (${ticket.id}, 'comment', ${q(COMMENT_MARK)}, 'Teste', ${q(now)});`);
  }
  for (const task of TASKS) out.push(`INSERT INTO task_events (task_id, kind, body, actor_name, created_at) VALUES (${task.id}, 'created', '', 'Teste', ${q(now)}), (${task.id}, 'status', 'in_progress', 'Teste', ${q(now)}), (${task.id}, 'comment', ${q(COMMENT_MARK)}, 'Teste', ${q(now)});`);
  for (const followup of FOLLOWUPS) {
    out.push(`INSERT INTO panel_followups (id, task_id, ticket_id, text, responsible_id, due_date, status, created_by_id, created_by_name, created_at, updated_at) VALUES (${followup.id}, ${q(followup.taskId)}, ${q(followup.ticketId)}, ${q(`Encaminhamento ${followup.id}`)}, ${followup.responsibleId}, '2026-12-20', ${q(followup.status)}, ${followup.createdById}, 'Teste', ${q(now)}, ${q(followup.updatedAt)});`);
    out.push(`INSERT INTO panel_followup_events (followup_id, actor_name, body, created_at) VALUES (${followup.id}, 'Teste', 'criou o encaminhamento', ${q(now)});`);
  }
  for (const viewer of VIEWERS) out.push(`INSERT INTO sessions (member_id, token_hash, expires_at, last_seen_at, device) VALUES (${viewer.id}, ${q(hash(TOKENS[viewer.id]))}, '2099-01-01T00:00:00.000Z', ${q(new Date().toISOString())}, 'Teste isolado');`);
  return out;
}
