import { test } from "node:test";
import assert from "node:assert/strict";
import { attentionList, previousWorkday, applyFilters, buckets, distribution, series, countIndicators, dayOf, jiraDueText, loadRows, matchesIndicator, noFilters, statusPassages, statusTable, taskDelivery, periodRange, staleJira, taskItem, ticketItem } from "../app/panel.ts";
import { canManageFollowups, canSetFollowupStatus, followupChanges, isFollowupOverdue } from "../app/followups.ts";

const today = "2026-12-07";
const statuses = { backlog: "Backlog", todo: "A Fazer", in_progress: "Fazendo", in_review: "Em Validação", waiting: "Aguardando", blocked: "Bloqueado", paused: "Pausado", done: "Concluído", canceled: "Cancelado" };
const taskNames = { code: (id: number) => `DEM-${id}`, status: statuses, client: () => "Clínica Modelo", project: () => "" };
const task = (id: number, over: Record<string, unknown>) => taskItem({
  id, title: `T${id}`, description: "", status: "todo", priority: 0, teamId: 1, clientId: 1, projectId: null, category: "", openedOn: "2026-12-01",
  dueDate: null, completedOn: null, completedAt: null, createdAt: "2026-12-01 10:00:00", updatedAt: "2026-12-01 10:00:00", createdByName: "Ana", notes: "", origin: "", owners: [7],
  ...over,
} as Parameters<typeof taskItem>[0], today, taskNames);
const ticket = (id: number, over: Record<string, unknown>, sla = { late: false, warning: false, dueDay: "2026-12-12" as string | null }) => ticketItem({
  id, title: `C${id}`, description: "", status: "open", urgency: "normal", teamId: 1, client: "Padaria Exemplo", requesterName: "Bia", assigneeId: null,
  createdAt: "2026-12-06T12:00:00Z", updatedAt: "2026-12-06T12:00:00Z", resolvedAt: null, firstResponseAt: null, source: "portal", externalKey: null,
  ...over,
} as Parameters<typeof ticketItem>[0], today, sla, { code: (value) => `CH-${value}`, status: { open: "Aberto", in_progress: "Em atendimento", waiting: "Aguardando", resolved: "Resolvido", canceled: "Cancelado" }, client: "Padaria Exemplo", type: "Bug" });

test("painel: dia no horário de Brasília", () => {
  assert.equal(dayOf("2026-12-07 02:00:00"), "2026-12-06");
  assert.equal(dayOf("2026-12-07"), "2026-12-07");
  assert.equal(dayOf(null), null);
});

test("painel: indicadores de agora e do período", () => {
  const items = [
    task(1, { status: "in_progress", dueDate: "2026-12-01" }),
    task(2, { status: "waiting", owners: [] }),
    task(3, { status: "todo", waitingOn: 2, dueDate: "2026-12-09" }),
    task(4, { status: "done", completedOn: "2026-12-05" }),
    task(5, { status: "done", completedOn: "2026-10-05", openedOn: "2026-10-01" }),
    ticket(1, { status: "in_progress", assigneeId: 7 }, { late: true, warning: false, dueDay: "2026-12-05" }),
    ticket(2, { status: "resolved", resolvedAt: "2026-12-06T15:00:00Z" }),
    ticket(3, { source: "jira", externalAssignee: "Carla", externalDueDate: "2026-12-08" }),
  ];
  const counts = countIndicators(items, periodRange("7", today));
  assert.equal(counts.openTasks, 3);
  assert.equal(counts.openTickets, 2);
  assert.equal(counts.doingTasks, 1);
  assert.equal(counts.doingTickets, 1);
  assert.equal(counts.waiting, 1);
  assert.equal(counts.blocked, 1, "demanda que depende de outra conta como bloqueada");
  assert.equal(counts.late, 2);
  assert.equal(counts.soon, 2);
  assert.equal(counts.unassigned, 1, "com responsável no Jira não é sem responsável");
  assert.equal(counts.doneTasks, 1);
  assert.equal(counts.resolvedTickets, 1);
  assert.equal(counts.incoming, 7);
});

test("painel: prazo do chamado é o que vence primeiro, SLA ou Jira", () => {
  assert.deepEqual([ticket(1, { source: "jira", externalDueDate: "2026-12-08" }).dueSource, ticket(1, { source: "jira", externalDueDate: "2026-12-20" }).dueSource], ["jira", "sla"]);
  assert.equal(ticket(2, { source: "jira", externalDueDate: "" }).dueSource, "sla");
  assert.equal(ticket(3, { source: "jira", externalAssignee: null }).jiraAssignee, null);
  assert.equal(ticket(4, { source: "jira", externalDueDate: "2026-12-01" }).late, true);
});

test("painel: filtros valem juntos", () => {
  const items = [task(1, {}), ticket(1, { assigneeId: 9 }), ticket(2, {})];
  assert.equal(applyFilters(items, { ...noFilters, kind: "ticket" }).length, 2);
  assert.equal(applyFilters(items, { ...noFilters, client: "Clínica Modelo" }).length, 1);
  assert.equal(applyFilters(items, { ...noFilters, person: "none" }).length, 1);
  assert.equal(applyFilters(items, { ...noFilters, person: "9", kind: "task" }).length, 0);
  assert.equal(applyFilters(items, { ...noFilters, status: "open", priority: "3" }).length, 2);
});

test("painel: períodos", () => {
  assert.deepEqual(periodRange("today", today), { from: today, to: today });
  assert.deepEqual(periodRange("7", today), { from: "2026-12-01", to: today });
  assert.deepEqual(periodRange("lastMonth", today), { from: "2026-11-01", to: "2026-11-30" });
  assert.deepEqual(periodRange("month", today), { from: "2026-12-01", to: today });
  assert.deepEqual(periodRange("custom", today, { from: "2026-12-05", to: "2026-12-02" }), { from: "2026-12-02", to: "2026-12-05" });
});

test("painel: conta do Jira falhando ou parada é avisada", () => {
  const now = Date.parse("2026-12-07T12:00:00Z");
  const names = staleJira([
    { name: "ok", lastSyncAt: "2026-12-07T11:55:00Z", failing: false },
    { name: "erro", lastSyncAt: "2026-12-07T11:59:00Z", failing: true },
    { name: "parada", lastSyncAt: "2026-12-07T11:00:00Z", failing: false },
  ], now).map((item) => item.name);
  assert.deepEqual(names, ["erro", "parada"]);
});

test("painel: diz a situação do prazo no Jira quando ele não é o mostrado", () => {
  const text = (due: string | null) => jiraDueText(ticket(1, { source: "jira", externalDueDate: due }));
  assert.equal(text(null), "Jira: prazo ainda não buscado");
  assert.equal(text(""), "Jira: sem prazo");
  assert.equal(text("2026-12-20"), "Jira: 20/12");
  assert.equal(text("2026-12-08"), "", "quando o prazo mostrado já é o do Jira, não repete");
  assert.equal(jiraDueText(ticket(2, {})), "");
});

test("painel: sem movimentação conta dias desde o último evento, só do que está em aberto", () => {
  const item = taskItem({ id: 1, title: "x", description: "", status: "todo", priority: 0, teamId: 1, clientId: null, projectId: null, category: "", openedOn: "2026-11-01", dueDate: null, completedOn: null, completedAt: null, createdAt: "2026-11-01 10:00:00", updatedAt: "2026-11-25 10:00:00", createdByName: "Ana", notes: "", origin: "", owners: [] } as Parameters<typeof taskItem>[0], today, taskNames, { since: null, last: "2026-12-02 09:00:00" });
  assert.equal(item.lastMoveDay, "2026-12-02", "vale o evento mais recente, não só a data da demanda");
  assert.equal(item.statusSince, null, "importada sem histórico: não dá para saber");
  const range = periodRange("7", today);
  assert.equal(matchesIndicator(item, "stale", range, { today, days: 5 }), true);
  assert.equal(matchesIndicator(item, "stale", range, { today, days: 10 }), false);
  assert.equal(matchesIndicator({ ...item, status: "done" }, "stale", range, { today, days: 3 }), false);
});

test("painel: tempo em cada status só conta passagens completas", () => {
  const changes = [[1, "in_progress", "2026-12-01T12:00:00Z"], [1, "waiting", "2026-12-03T12:00:00Z"], [1, "done", "2026-12-04T00:00:00Z"], [2, "in_progress", "2026-12-02 00:00:00"]] as const;
  const passages = statusPassages(changes);
  assert.deepEqual(passages.map((p) => [p.status, p.hours]), [["in_progress", 48], ["waiting", 12]]);
  const withStart = statusPassages(changes, (id) => (id === 2 ? { status: "todo", at: "2026-12-01T00:00:00Z" } : null));
  assert.deepEqual(withStart.filter((p) => p.id === 2).map((p) => [p.status, p.hours]), [["todo", 24]]);
  const rows = statusTable([task(1, { status: "in_progress" }), { ...task(2, { status: "in_progress" }), statusSince: null }], passages, ["in_progress", "waiting", "blocked"], today);
  assert.deepEqual(rows.map((row) => [row.status, row.now, row.unknown, row.passages]), [["in_progress", 2, 1, 1], ["waiting", 0, 0, 1]]);
});

test("painel: carga por pessoa mostra urgentes e horas estimadas, e registro compartilhado conta para os dois", () => {
  const items = [task(1, { owners: [7, 8], priority: 1, estimatedHours: 6 }), task(2, { owners: [7], status: "waiting" }), task(3, { owners: [7], status: "done", completedOn: "2026-12-05" }), ticket(1, { assigneeId: 7, urgency: "high" })];
  const rows = loadRows(items, (item) => item.ownerIds.map(String), periodRange("7", today), { today, days: 5 });
  const ana = rows.find((row) => row.key === "7")!;
  assert.deepEqual([ana.tasks, ana.tickets, ana.open, ana.urgent, ana.estimatedHours, ana.withoutEstimate, ana.waiting, ana.done], [2, 1, 3, 2, 6, 1, 1, 1]);
  assert.equal(rows.find((row) => row.key === "8")!.open, 1);
});

test("painel: entregas no prazo e tempo médio das demandas concluídas", () => {
  const items = [task(1, { status: "done", openedOn: "2026-12-01", completedOn: "2026-12-05" }), task(2, { status: "done", openedOn: "2026-12-03", completedOn: "2026-12-05" })];
  assert.deepEqual(taskDelivery(items, periodRange("7", today), (id) => (id === 1 ? "2026-12-04" : null)), { done: 2, averageDays: 3, withDue: 1, onTime: 0 });
});

test("painel: período dividido por dia, semana ou mês, sem passar do fim", () => {
  assert.equal(buckets(periodRange("7", today)).length, 7);
  const weeks = buckets(periodRange("90", today));
  assert.deepEqual([weeks.length, weeks.at(-1)!.to], [13, today]);
  const months = buckets({ from: "2026-01-15", to: "2026-12-07" });
  assert.deepEqual([months[0].from, months[0].to, months[1].from, months.at(-1)!.to, months[0].label], ["2026-01-15", "2026-01-31", "2026-02-01", "2026-12-07", "jan/26"]);
});

test("painel: evolução de recebidos, concluídos, em aberto e atrasados", () => {
  const items = [
    task(1, { openedOn: "2026-12-05", dueDate: "2026-12-05" }),
    task(2, { openedOn: "2026-12-01", status: "done", completedOn: "2026-12-06", dueDate: "2026-12-04" }),
    task(3, { openedOn: "2026-12-06", status: "canceled" }),
  ];
  const points = series(items, buckets({ from: "2026-12-05", to: "2026-12-07" }));
  assert.deepEqual(points.map((p) => [p.received.length, p.done.length, p.open.length, p.late.length, p.solutionDays]), [[1, 0, 2, 1, null], [0, 1, 1, 1, 5], [0, 0, 1, 1, null]]);
});

test("painel: distribuição junta o excedente em Outros", () => {
  const items = [task(1, { category: "a" }), task(2, { category: "a" }), task(3, { category: "b" }), task(4, { category: "c" })];
  assert.deepEqual(distribution(items, (item) => [item.category], 2).map((row) => [row.label, row.keys.length]), [["a", 2], ["Outros (2)", 2]]);
});

test("painel: dia útil anterior pula o fim de semana", () => {
  assert.deepEqual(["2026-12-07", "2026-12-08", "2026-12-06"].map(previousWorkday), ["2026-12-04", "2026-12-07", "2026-12-04"]);
});

test("painel: pontos de atenção trazem o motivo e ignoram o que está em dia", () => {
  const list = attentionList([task(1, { priority: 1, owners: [], dueDate: "2026-12-01" }), task(2, {}), task(3, { status: "blocked" }), task(4, { status: "done", completedOn: "2026-12-05", dueDate: "2026-12-01" })], { today, days: 10 });
  assert.deepEqual(list.map((entry) => [entry.item.id, entry.reasons]), [[1, ["Atrasado", "Urgente sem responsável"]], [3, ["Bloqueado"]]]);
});

test("encaminhamentos: quem pode e o que entra no histórico", () => {
  const admin = { id: 1, role: "admin", isLead: false }, lead = { id: 2, role: "member", isLead: true }, member = { id: 3, role: "member", isLead: false }, viewer = { id: 4, role: "viewer", isLead: true };
  assert.deepEqual([admin, lead, member, viewer].map(canManageFollowups), [true, true, false, false]);
  assert.deepEqual([member, viewer].map((person) => canSetFollowupStatus(person, { responsibleId: person.id })), [true, false]);
  assert.equal(canSetFollowupStatus(member, { responsibleId: 9 }), false);
  const before = { text: "a", responsibleId: 1, dueDate: "2026-12-10", status: "open" as const };
  assert.deepEqual(followupChanges(before, before, () => "x"), []);
  assert.deepEqual(followupChanges(before, { ...before, status: "done", dueDate: "2026-12-12" }, () => "x"), ["marcou como concluído", "mudou o prazo de 10/12/2026 para 12/12/2026"]);
  assert.equal(isFollowupOverdue({ status: "open", dueDate: "2026-12-06" }, today), true);
  assert.equal(isFollowupOverdue({ status: "done", dueDate: "2026-12-06" }, today), false);
});
