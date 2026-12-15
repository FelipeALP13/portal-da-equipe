import { test } from "node:test";
import assert from "node:assert/strict";
import { myOpenFollowups, routineBucket, routineGroups, type RoutineItem } from "../app/panel-routine.ts";

const today = "2026-12-14";
const item = (key: string, extra: Partial<RoutineItem> = {}): RoutineItem => ({ key, status: "todo", dueDay: null, late: false, priority: 3, ...extra });

test("rotina: o prazo cai em atrasadas, hoje, próximos 7 dias, mais adiante ou sem prazo", () => {
  assert.equal(routineBucket({ dueDay: "2026-12-13", late: false }, today), "late");
  assert.equal(routineBucket({ dueDay: "2026-12-20", late: true }, today), "late", "atrasado pela regra do registro (SLA ou Jira) mesmo com prazo futuro");
  assert.equal(routineBucket({ dueDay: today, late: false }, today), "today");
  assert.equal(routineBucket({ dueDay: "2026-12-21", late: false }, today), "next");
  assert.equal(routineBucket({ dueDay: "2026-12-22", late: false }, today), "later");
  assert.equal(routineBucket({ dueDay: null, late: false }, today), "noDue");
});

test("rotina: separa o que é meu como principal, como participante e o que espera a minha avaliação; o time não entra", () => {
  const items: RoutineItem[] = [
    item("t1", { mainOwnerId: 5, dueDay: "2026-12-10", late: true }),
    item("t2", { mainOwnerId: 5, participantIds: [7], dueDay: today }),
    item("t3", { mainOwnerId: 7, participantIds: [5], dueDay: "2026-12-16" }),
    item("t4", { mainOwnerId: 7, participantIds: [5, 8], status: "done" }),
    item("t5", { mainOwnerId: 7, participantIds: [8] }),
    item("t6", { mainOwnerId: null, participantIds: [] }),
    item("c1", { mainOwnerId: 5, priority: 1, dueDay: today }),
    item("c2", { mainOwnerId: 7, awaitingMyRating: true, status: "done" }),
    item("c3", { mainOwnerId: 5, awaitingMyRating: true, status: "done" }),
  ];
  const mine = routineGroups(items, 5, today);
  assert.deepEqual(mine.main.late.map((entry) => entry.key), ["t1"]);
  assert.deepEqual(mine.main.today.map((entry) => entry.key), ["c1", "t2"], "mais urgente primeiro no mesmo dia");
  assert.deepEqual(mine.participant.next.map((entry) => entry.key), ["t3"]);
  // A marca "aguarda minha avaliação" já vem calculada para quem está logado: todos os marcados entram.
  assert.deepEqual(mine.awaitingRating.map((entry) => entry.key), ["c2", "c3"]);
  // Concluído não conta; o que é de outra pessoa ou de ninguém não aparece.
  const all = [...Object.values(mine.main), ...Object.values(mine.participant)].flat().map((entry) => entry.key);
  assert.ok(!all.includes("t4") && !all.includes("t5") && !all.includes("t6"));
  // Quem é principal não repete como participante.
  assert.equal(all.filter((key) => key === "t2").length, 1);
});

test("rotina: encaminhamentos abertos em que sou o responsável, do mais vencido ao mais distante", () => {
  const list = [
    { id: 1, status: "open", responsibleId: 5, dueDate: "2026-12-20" },
    { id: 2, status: "done", responsibleId: 5, dueDate: "2026-12-01" },
    { id: 3, status: "open", responsibleId: 5, dueDate: "2026-12-10" },
    { id: 4, status: "open", responsibleId: 7, dueDate: "2026-12-05" },
  ];
  assert.deepEqual(myOpenFollowups(list, 5).map((entry) => entry.id), [3, 1]);
});
