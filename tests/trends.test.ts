import assert from "node:assert/strict";
import test from "node:test";
import { countByWeek, localDay, weekStarts } from "../app/trends.ts";

test("oito semanas começando na segunda, terminando na semana de hoje", () => {
  const weeks = weekStarts("2026-12-02");
  assert.equal(weeks.length, 8);
  assert.equal(weeks[7], "2026-11-30");
  assert.equal(weeks[0], "2026-10-12");
  // domingo ainda pertence à semana que começou na segunda anterior
  assert.equal(weekStarts("2026-12-06")[7], "2026-11-30");
});

test("o dia vale no horário de Brasília", () => {
  assert.equal(localDay("2026-11-30 02:00:00"), "2026-11-29");
  assert.equal(localDay("2026-11-30T12:00:00.000Z"), "2026-11-30");
  assert.equal(localDay("2026-11-30"), "2026-11-30");
  assert.equal(localDay(null), null);
  assert.equal(localDay("sem data"), null);
});

test("conta por semana e por time, ignorando o que está fora do período", () => {
  const weeks = weekStarts("2026-12-02", 3);
  const rows = [
    { day: "2026-11-16", teamId: 1 },
    { day: "2026-11-29", teamId: 2 },
    { day: "2026-11-30", teamId: 1 },
    { day: "2026-12-06", teamId: 1 },
    { day: "2026-12-07", teamId: 1 },
    { day: "2026-11-15", teamId: 1 },
    { day: null, teamId: 1 },
  ];
  assert.deepEqual(countByWeek(rows, weeks), [1, 1, 2]);
  assert.deepEqual(countByWeek(rows, weeks, 2), [0, 1, 0]);
});
