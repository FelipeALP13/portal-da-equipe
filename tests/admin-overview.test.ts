import { test } from "node:test";
import assert from "node:assert/strict";
import { adminAlerts, type AdminNumbers } from "../app/admin-overview.ts";

const now = Date.parse("2026-12-08T12:00:00Z");
const fine: AdminNumbers = { activeMembers: 5, inactiveMembers: 0, admins: 2, adminsWithoutTwoStep: 0, membersWithoutTeam: 0, teams: 2, teamsWithoutLead: 0, activeSessions: 3, peopleSeen7: 4, peopleSeen30: 5, openTasks: {}, openTickets: {}, newTasks30: 0, newTickets30: 0, failedLogins7: 0, lastBackupAt: "2026-12-07T12:00:00Z", jira: [] };

test("administração: sem problema, sem alerta", () => {
  assert.deepEqual(adminAlerts(fine, now), []);
});

test("administração: cada problema vira um alerta que leva à seção certa", () => {
  const alerts = adminAlerts({ ...fine, admins: 1, adminsWithoutTwoStep: 1, teamsWithoutLead: 2, membersWithoutTeam: 1, failedLogins7: 3, lastBackupAt: "2026-11-01T00:00:00Z", jira: [{ name: "Conta A", active: true, lastSyncAt: null, failing: true }, { name: "Desligada", active: false, lastSyncAt: null, failing: true }] }, now);
  assert.deepEqual(alerts.map((alert) => alert.section), ["integrations", "data", "users", "users", "teams", "teams", "audit"]);
  assert.match(alerts[0].text, /Conta A/);
  assert.doesNotMatch(alerts[0].text, /Desligada/);
  assert.match(adminAlerts({ ...fine, lastBackupAt: null }, now)[0].text, /Nenhuma cópia/);
});
