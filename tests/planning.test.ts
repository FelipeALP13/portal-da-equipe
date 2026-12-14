// Planejamento Anual: progresso, pendências, resumo por time e permissões (regras puras).
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  averagePercent, daysSince, initiativeFlags, initiativeProgress, objectiveFlags, parseYear, planningScope, STALE_DAYS, summarizeByTeam,
  type Flag, type InitiativeStatus, type ProgressInput,
} from "../app/planning.ts";
import { assignableTeams, matchesFilter } from "../app/planning.ts";

const base: ProgressInput = { status: "in_progress", checklist: [], tasks: [], projects: [], goals: [] };
const NOW = Date.parse("2026-12-11T12:00:00Z");

// ---------------------------------------------------------------------------------------------------------------- progresso

test("progresso: sem nada para medir é 0; cancelada não conta (null); concluída vale 100", () => {
  assert.equal(initiativeProgress(base), 0);
  assert.equal(initiativeProgress({ ...base, status: "canceled", checklist: [{ done: true }] }), null);
  assert.equal(initiativeProgress({ ...base, status: "done" }), 100);
  assert.equal(initiativeProgress({ ...base, status: "done", checklist: [{ done: false }] }), 100);
});

test("progresso: itens do checklist pesam igual", () => {
  assert.equal(initiativeProgress({ ...base, checklist: [{ done: true }, { done: false }] }), 50);
  assert.equal(initiativeProgress({ ...base, checklist: [{ done: true }, { done: true }, { done: false }] }), 67);
  assert.equal(initiativeProgress({ ...base, checklist: [{ done: true }] }), 100);
});

test("progresso: demanda concluída conta, cancelada sai da conta, as demais valem zero", () => {
  assert.equal(initiativeProgress({ ...base, tasks: [{ status: "done" }, { status: "in_progress" }, { status: "todo" }, { status: "canceled" }] }), 33);
  assert.equal(initiativeProgress({ ...base, tasks: [{ status: "canceled" }] }), 0);
});

test("progresso: projeto pelos marcos (sem marcos não entra) e meta pela própria porcentagem", () => {
  assert.equal(initiativeProgress({ ...base, projects: [{ milestonesDone: 1, milestonesTotal: 4 }] }), 25);
  assert.equal(initiativeProgress({ ...base, projects: [{ milestonesDone: 0, milestonesTotal: 0 }] }), 0);
  assert.equal(initiativeProgress({ ...base, goals: [{ percent: 80 }] }), 80);
  assert.equal(initiativeProgress({ ...base, goals: [{ percent: 250 }, { percent: -10 }] }), 50, "porcentagem fora de 0 a 100 é limitada");
});

test("progresso: tudo junto, cada parte vale igual", () => {
  const value = initiativeProgress({ ...base, checklist: [{ done: true }], tasks: [{ status: "done" }, { status: "todo" }], projects: [{ milestonesDone: 2, milestonesTotal: 2 }], goals: [{ percent: 50 }] });
  // partes: 1, 1, 0, 1, 0,5 => 3,5 / 5 = 70%
  assert.equal(value, 70);
});

test("média: ignora canceladas, arredonda e dá null quando não há nada", () => {
  assert.equal(averagePercent([100, 50, null]), 75);
  assert.equal(averagePercent([null, null]), null);
  assert.equal(averagePercent([]), null);
  assert.equal(averagePercent([33, 34]), 34);
});

// ---------------------------------------------------------------------------------------------------------------- pendências

const item = (over: Partial<{ status: InitiativeStatus; ownerId: number | null; dueDate: string | null; hasWork: boolean; updatedAt: string }> = {}) => ({
  status: "in_progress" as InitiativeStatus, ownerId: 1, dueDate: "2027-03-31", hasWork: true, updatedAt: "2026-12-10T12:00:00Z", ...over,
});

test("dias sem atualização: aceita o formato do banco e nunca dá negativo", () => {
  assert.equal(daysSince("2026-12-10T12:00:00Z", NOW), 1);
  assert.equal(daysSince("2026-12-10 12:00:00", NOW), 1);
  assert.equal(daysSince("2026-12-12T12:00:00Z", NOW), 0);
  assert.equal(daysSince("lixo", NOW), null);
  assert.equal(daysSince(null, NOW), null);
});

test("pendências: iniciativa em dia e completa não tem nenhuma", () => {
  assert.deepEqual(initiativeFlags(item(), "2026-12-11", NOW), []);
});

test("pendências: cada situação aparece sozinha", () => {
  const flags = (over: Parameters<typeof item>[0]) => initiativeFlags(item(over), "2026-12-11", NOW);
  assert.deepEqual(flags({ dueDate: "2026-12-10" }), ["late"]);
  assert.deepEqual(flags({ dueDate: "2026-12-11" }), [], "prazo que é hoje ainda não está atrasado");
  assert.deepEqual(flags({ ownerId: null }), ["no_owner"]);
  assert.deepEqual(flags({ dueDate: null }), ["no_due_date"]);
  assert.deepEqual(flags({ hasWork: false }), ["no_work"]);
  assert.deepEqual(flags({ updatedAt: new Date(NOW - STALE_DAYS * 86400000).toISOString() }), ["stale"], "14 dias já conta");
  assert.deepEqual(flags({ updatedAt: new Date(NOW - (STALE_DAYS - 1) * 86400000).toISOString() }), []);
});

test("pendências: concluída e cancelada nunca têm pendência", () => {
  for (const status of ["done", "canceled"] as const) assert.deepEqual(initiativeFlags(item({ status, ownerId: null, dueDate: "2020-01-01", hasWork: false, updatedAt: "2020-01-01T00:00:00Z" }), "2026-12-11", NOW), []);
});

test("pendências: várias juntas, na ordem fixa", () => {
  assert.deepEqual(initiativeFlags(item({ dueDate: "2026-01-01", ownerId: null, hasWork: false, updatedAt: "2026-01-01T00:00:00Z" }), "2026-12-11", NOW), ["late", "no_owner", "no_work", "stale"]);
});

test("objetivo: atraso só se não chegou a 100%, sem responsável e sem iniciativas", () => {
  assert.deepEqual(objectiveFlags({ ownerId: 1, dueDate: "2026-12-10", initiativeCount: 2, percent: 40 }, "2026-12-11"), ["late"]);
  assert.deepEqual(objectiveFlags({ ownerId: 1, dueDate: "2026-12-10", initiativeCount: 2, percent: 100 }, "2026-12-11"), []);
  assert.deepEqual(objectiveFlags({ ownerId: null, dueDate: null, initiativeCount: 0, percent: null }, "2026-12-11"), ["no_owner", "no_initiatives"]);
});

// ------------------------------------------------------------------------------------------------------ resumo por departamento

test("resumo: por time e geral, sem contar canceladas; geral (sem time) por último", () => {
  const row = (teamId: number | null, status: InitiativeStatus, percent: number | null, flags: Flag[] = []) => ({ teamId, status, percent, flags });
  const summary = summarizeByTeam([
    row(2, "in_progress", 50, ["late"]), row(2, "done", 100), row(1, "in_progress", 0, ["no_owner", "stale"]), row(null, "not_started", 0, ["no_due_date"]), row(1, "canceled", null),
  ]);
  assert.deepEqual(summary.teams.map((team) => team.teamId), [1, 2, null]);
  assert.deepEqual(summary.teams[1], { teamId: 2, total: 2, done: 1, late: 1, pending: 0, percent: 75 });
  assert.deepEqual(summary.teams[0], { teamId: 1, total: 1, done: 0, late: 0, pending: 1, percent: 0 });
  assert.deepEqual(summary.overall, { teamId: null, total: 4, done: 1, late: 1, pending: 2, percent: 38 });
});

test("resumo: sem iniciativas, tudo zerado e sem porcentagem", () => {
  assert.deepEqual(summarizeByTeam([]), { overall: { teamId: null, total: 0, done: 0, late: 0, pending: 0, percent: null }, teams: [] });
});

// ---------------------------------------------------------------------------------------------------------------- permissões

const none = { teamId: null };
const team = (teamId: number) => ({ teamId });

test("permissões: administrador vê e altera tudo, inclusive plano e documentos", () => {
  const scope = planningScope({ id: 1, role: "admin" }, []);
  assert.equal(scope.canView, true);
  assert.equal(scope.canSeeObjective(team(9)), true);
  assert.equal(scope.canManageObjective(none), true);
  assert.equal(scope.canManageInitiative(team(9), none), true);
  assert.equal(scope.canAssignTeam(null), true);
  assert.equal(scope.canManagePlan, true);
  assert.equal(scope.canManageDocuments, true);
  assert.equal(scope.canSeeEvent(team(9)), true);
});

test("permissões: líder vê o que é do time dele e o que é geral, e só altera o do time dele", () => {
  const scope = planningScope({ id: 2, role: "member" }, [1]);
  assert.equal(scope.canView, true);
  assert.equal(scope.canSeeObjective(team(1)), true);
  assert.equal(scope.canSeeObjective(none), true);
  assert.equal(scope.canSeeObjective(team(2)), false);
  assert.equal(scope.canManageObjective(team(1)), true);
  assert.equal(scope.canManageObjective(none), false, "objetivo geral é do administrador");
  assert.equal(scope.canManageObjective(team(2)), false);
  assert.equal(scope.canAssignTeam(1), true);
  assert.equal(scope.canAssignTeam(2), false);
  assert.equal(scope.canAssignTeam(null), false);
  assert.equal(scope.canViewDocuments, true);
  assert.equal(scope.canManageDocuments, false);
  assert.equal(scope.canManagePlan, false);
});

test("permissões: iniciativa sem time herda o time do objetivo", () => {
  const scope = planningScope({ id: 2, role: "member" }, [1]);
  assert.equal(scope.canManageInitiative({ teamId: null }, team(1)), true);
  assert.equal(scope.canManageInitiative({ teamId: null }, team(2)), false);
  assert.equal(scope.canManageInitiative({ teamId: null }, none), false);
  assert.equal(scope.canManageInitiative(team(1), team(2)), true, "o time da própria iniciativa vale mais que o do objetivo");
  assert.equal(scope.canSeeInitiative({ teamId: null }, none), true);
  assert.equal(scope.canSeeInitiative(team(2), none), false, "iniciativa de outro time não aparece, mesmo sob objetivo geral");
  assert.equal(scope.canSeeInitiative(team(1), team(2)), true);
});

test("permissões: histórico do líder é só do time dele e do geral", () => {
  const scope = planningScope({ id: 2, role: "member" }, [1, 3]);
  assert.equal(scope.canSeeEvent(none), true);
  assert.equal(scope.canSeeEvent(team(3)), true);
  assert.equal(scope.canSeeEvent(team(2)), false);
});

test("permissões: membro comum e Somente leitura não veem o módulo, nem sendo líder (Somente leitura)", () => {
  for (const [role, led] of [["member", []], ["viewer", []], ["viewer", [1]]] as const) {
    const scope = planningScope({ id: 3, role }, led);
    assert.equal(scope.canView, false, `${role} ${led.length}`);
    assert.equal(scope.canSeeObjective(none), false);
    assert.equal(scope.canSeeInitiative(none, none), false);
    assert.equal(scope.canManageObjective(team(1)), false);
    assert.equal(scope.canManageInitiative(team(1), team(1)), false);
    assert.equal(scope.canViewDocuments, false);
  }
});

// -------------------------------------------------------------------------------------------------------------------- ano

test("ano: só inteiro de 2000 a 2100", () => {
  assert.equal(parseYear("2027"), 2027);
  assert.equal(parseYear(2027), 2027);
  for (const value of ["", "abc", "2027.5", 1999, 2101, null, undefined, NaN, "1e3", {}]) assert.equal(parseYear(value), null, String(value));
});

test("na tela, o líder só escolhe os times que lidera; o administrador escolhe qualquer um", () => {
  const teams = [{ id: 1 }, { id: 2 }, { id: 3 }];
  assert.deepEqual(assignableTeams(true, [], teams), teams);
  assert.deepEqual(assignableTeams(false, [2], teams), [{ id: 2 }]);
  assert.deepEqual(assignableTeams(false, [], teams), []);
});

test("filtro da tela: atrasadas e pendências", () => {
  assert.ok(matchesFilter([], "all"));
  assert.ok(matchesFilter(["late"], "late") && !matchesFilter(["late"], "pending"));
  assert.ok(matchesFilter(["no_owner"], "pending") && !matchesFilter(["no_owner"], "late"));
  assert.ok(!matchesFilter([], "pending") && !matchesFilter([], "late"));
});
