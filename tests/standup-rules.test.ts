import { test } from "node:test";
import assert from "node:assert/strict";
import { NO_TEAM, inGroup, isDailyDay, nextDailyDay, standupGroups } from "../app/standup-rules.ts";

test("daily: só na segunda-feira", () => {
  assert.equal(isDailyDay("2026-11-30"), true, "segunda");
  assert.equal(isDailyDay("2026-11-27"), false, "sexta");
  assert.equal(isDailyDay("2026-11-29"), false, "domingo");
});

test("daily: próxima segunda", () => {
  assert.equal(nextDailyDay("2026-11-27"), "2026-11-30", "de sexta para segunda");
  assert.equal(nextDailyDay("2026-11-30"), "2026-11-30", "na segunda, é hoje");
  assert.equal(nextDailyDay("2026-12-01"), "2026-12-07", "de terça para a outra segunda");
});

test("abas da daily: um time por aba, \"Sem time\" quando falta alguém, nenhuma com um grupo só", () => {
  const teams = [{ id: 1, name: "Suporte" }, { id: 2, name: "Desenvolvimento" }];
  assert.deepEqual(standupGroups({ teams, entries: [{ teamIds: [1] }], missing: [{ teamIds: [2] }] }).map((group) => group.name), ["Suporte", "Desenvolvimento"]);
  assert.deepEqual(standupGroups({ teams, entries: [{ teamIds: [1] }], missing: [{ teamIds: [] }] }).map((group) => group.id), [1, 2, NO_TEAM]);
  assert.deepEqual(standupGroups({ teams: [teams[0]], entries: [{ teamIds: [1] }], missing: [] }), []);
});

test("abas da daily: resposta de \"hoje não é dia de daily\" (sem respostas) não quebra", () => {
  // O servidor responde só { day, isDailyDay: false, nextDay } quando o relógio do navegador diz segunda e o dele não.
  assert.deepEqual(standupGroups({ isDailyDay: false }), []);
  assert.deepEqual(standupGroups(null), []);
  assert.deepEqual(standupGroups({ teams: [{ id: 1, name: "A" }, { id: 2, name: "B" }] }), [{ id: 1, name: "A" }, { id: 2, name: "B" }]);
});

test("quem aparece em cada aba", () => {
  assert.equal(inGroup([1, 2], 2), true);
  assert.equal(inGroup([1], 2), false);
  assert.equal(inGroup([], NO_TEAM), true);
  assert.equal(inGroup(undefined, NO_TEAM), true);
  assert.equal(inGroup([3], NO_TEAM), false);
  assert.equal(inGroup([3], null), true);
});
