import { test } from "node:test";
import assert from "node:assert/strict";
import { originTabs, planBulkMove, ticketOrigin, type BulkTicket, type JiraOrigin } from "../app/tickets.ts";

const ticket = (id: number, extra: Partial<BulkTicket> = {}): BulkTicket => ({ id, status: "open", teamId: 1, assigneeId: null, requesterId: 9, ...extra });
const member = { id: 5, isAdmin: false, canEdit: true, teamIds: [1] };

test("lote: move o que pode, pula o que já está assim e bloqueia outro time", () => {
  const plan = planBulkMove([ticket(1), ticket(2, { status: "waiting" }), ticket(3, { teamId: 2 })], { status: "waiting" }, member);
  assert.deepEqual(plan.map((item) => item.kind), ["move", "same", "blocked"]);
  assert.deepEqual(plan[0].changes, { status: "waiting" });
});

test("lote: quem abriu só cancela ou reabre; somente leitura não move nada", () => {
  const mine = ticket(1, { teamId: 2, requesterId: 5 });
  assert.equal(planBulkMove([mine], { status: "canceled" }, member)[0].kind, "move");
  assert.equal(planBulkMove([mine], { status: "resolved" }, member)[0].kind, "blocked");
  assert.equal(planBulkMove([mine], { status: "canceled", assigneeId: 5 }, member)[0].kind, "blocked");
  assert.equal(planBulkMove([mine], { status: "canceled" }, { ...member, canEdit: false })[0].kind, "blocked");
});

test("lote: administrador move para outro time e tira o responsável", () => {
  const plan = planBulkMove([ticket(1, { teamId: 2, assigneeId: 7 })], { teamId: 3, assigneeId: null }, { ...member, isAdmin: true });
  assert.deepEqual(plan[0], { id: 1, kind: "move", changes: { teamId: 3, assigneeId: null }, reason: "" });
});

const origins: JiraOrigin[] = [
  { connectionId: 1, key: "HER", label: "Hermanos" },
  { connectionId: 1, key: "DRH", label: "DrHoje" },
  { connectionId: 2, key: "SAL", label: "Salus" },
  { connectionId: 2, key: "SAL2", label: "Salus" },
  { connectionId: 2, key: "HER", label: "Outra Empresa" },
];
const jira = (externalKey: string, jiraConnectionId: number | null = 1, client = "") => ({ source: "jira", externalKey, jiraConnectionId, client });

test("origem: pelo cliente do projeto, sem misturar contas com a mesma chave", () => {
  assert.equal(ticketOrigin(jira("HER-1"), origins).label, "Hermanos");
  assert.equal(ticketOrigin(jira("HER-1", 2), origins).label, "Outra Empresa");
  assert.equal(ticketOrigin(jira("DRH-3"), origins).label, "DrHoje");
  assert.equal(ticketOrigin(jira("SAL-1", 2), origins).key, ticketOrigin(jira("SAL2-8", 2), origins).key);
});

test("origem: conta removida cai no cliente do chamado; o que não é do Jira é Portal", () => {
  assert.equal(ticketOrigin(jira("DRH-3", null), origins).label, "DrHoje");
  assert.equal(ticketOrigin(jira("HER-3", null, "Hermanos"), origins).label, "Hermanos");
  assert.equal(ticketOrigin(jira("XYZ-1", 1), origins).label, "XYZ");
  assert.equal(ticketOrigin({ source: "portal", externalKey: null, jiraConnectionId: null, client: "Hermanos" }, origins).label, "Portal");
});

test("origem: cada chamado em uma aba só; sem Jira não há abas", () => {
  const list = [jira("HER-1"), jira("DRH-1"), jira("DRH-2"), { source: "portal", externalKey: null, jiraConnectionId: null, client: "" }];
  const tabs = originTabs(list, list, (item) => ticketOrigin(item, origins));
  assert.deepEqual(tabs.map((tab) => `${tab.label}:${tab.count}`), ["DrHoje:2", "Hermanos:1", "Portal:1"]);
  assert.equal(tabs.reduce((total, tab) => total + tab.count, 0), list.length);
  assert.deepEqual(originTabs([{ source: "portal" }], [], () => ({ key: "portal", label: "Portal" })), []);
});
