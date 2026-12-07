import { test } from "node:test";
import assert from "node:assert/strict";
import { planBulkTasks } from "../app/tasks.ts";

const rows = [
  { id: 1, status: "todo" as const, teamId: 1, owners: [7] },
  { id: 2, status: "done" as const, teamId: null, owners: [7, 8] },
];

test("lote de demandas: só muda o que difere e diz o que já estava assim", () => {
  const [first, second] = planBulkTasks(rows, { status: "done" }, { canEdit: true });
  assert.deepEqual(first, { id: 1, kind: "move", changes: { status: "done" }, reason: "" });
  assert.equal(second.kind, "same");
});

test("lote de demandas: trocar ou remover o responsável substitui a lista inteira", () => {
  assert.deepEqual(planBulkTasks(rows, { ownerId: 7 }, { canEdit: true }).map((item) => item.changes.owners), [undefined, [7]]);
  assert.deepEqual(planBulkTasks(rows, { ownerId: null }, { canEdit: true }).map((item) => item.changes.owners), [[], []]);
});

test("lote de demandas: tirar do time e perfil somente leitura", () => {
  assert.deepEqual(planBulkTasks(rows, { teamId: null }, { canEdit: true }).map((item) => item.kind), ["move", "same"]);
  assert.deepEqual(planBulkTasks(rows, { teamId: 2 }, { canEdit: false }).map((item) => item.kind), ["blocked", "blocked"]);
});
