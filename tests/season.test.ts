import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { SEASON_BOOT_SCRIPT, SEASON_MESSAGES, SEASON_CYCLES, applySeason, currentSeason, dayInSaoPaulo, seasonBootScript, seasonPhase } from "../app/season.ts";

// Meio-dia em Brasília (UTC-3, sem horário de verão desde 2019): longe de qualquer virada de dia.
const noon = (day: string) => new Date(`${day}T15:00:00Z`);

test("fases do ciclo 2026/2027 nos dias combinados", () => {
  const cases: [string, "advento" | "natal" | null][] = [
    ["2026-11-28", null],
    ["2026-11-29", "advento"],
    ["2026-12-23", "advento"],
    ["2026-12-24", "natal"],
    ["2026-12-25", "natal"],
    ["2026-12-31", "natal"],
    ["2027-01-01", "natal"],
    ["2027-01-06", "natal"],
    ["2027-01-10", "natal"],
    ["2027-01-11", null],
  ];
  for (const [day, expected] of cases) {
    assert.equal(seasonPhase(day), expected, day);
    assert.equal(currentSeason(noon(day)), expected, `instante ao meio-dia de ${day}`);
  }
});

test("fora do ciclo o Portal fica no visual padrão", () => {
  for (const day of ["2026-01-15", "2026-06-30", "2026-11-01", "2027-02-01", "2027-12-24", "2028-12-24"]) assert.equal(seasonPhase(day), null, day);
});

test("a virada de dia é a de Brasília, não a de UTC", () => {
  // 24/12 às 01:30 UTC ainda é 23/12 às 22:30 em Brasília: continua Advento.
  assert.equal(dayInSaoPaulo(new Date("2026-12-24T01:30:00Z")), "2026-12-23");
  assert.equal(currentSeason(new Date("2026-12-24T01:30:00Z")), "advento");
  // 24/12 às 03:00 UTC é meia-noite em Brasília: começa o Natal.
  assert.equal(currentSeason(new Date("2026-12-24T02:59:59Z")), "advento");
  assert.equal(currentSeason(new Date("2026-12-24T03:00:00Z")), "natal");
  // 29/11 às 02:00 UTC ainda é 28/11 à noite: padrão. Às 03:00 UTC começa o Advento.
  assert.equal(currentSeason(new Date("2026-11-29T02:59:59Z")), null);
  assert.equal(currentSeason(new Date("2026-11-29T03:00:00Z")), "advento");
  // 11/01 às 02:00 UTC ainda é 10/01 às 23:00 em Brasília: continua Natal. Às 03:00 UTC volta ao padrão.
  assert.equal(currentSeason(new Date("2027-01-11T02:59:59Z")), "natal");
  assert.equal(currentSeason(new Date("2027-01-11T03:00:00Z")), null);
});

test("a virada do ano não quebra o Natal", () => {
  assert.equal(currentSeason(new Date("2026-12-31T23:59:59-03:00")), "natal");
  assert.equal(currentSeason(new Date("2027-01-01T00:00:00-03:00")), "natal");
  // 1º de janeiro às 02:00 UTC ainda é 31/12 em Brasília.
  assert.equal(dayInSaoPaulo(new Date("2027-01-01T02:00:00Z")), "2026-12-31");
});

test("o ciclo configurado é contínuo e as datas são válidas", () => {
  for (const cycle of SEASON_CYCLES) {
    let previousEnd = "";
    for (const range of cycle.ranges) {
      assert.match(range.from, /^\d{4}-\d{2}-\d{2}$/);
      assert.match(range.to, /^\d{4}-\d{2}-\d{2}$/);
      assert.ok(range.from <= range.to, `${range.phase}: início antes do fim`);
      assert.ok(Number.isFinite(Date.parse(`${range.from}T12:00:00Z`)) && Number.isFinite(Date.parse(`${range.to}T12:00:00Z`)));
      if (previousEnd) assert.equal(new Date(Date.parse(`${previousEnd}T12:00:00Z`) + 86400000).toISOString().slice(0, 10), range.from, "uma fase começa no dia seguinte ao fim da anterior");
      previousEnd = range.to;
    }
  }
});

// O script do <head> repete a regra em texto; roda aqui com um relógio falso para provar que dá o mesmo resultado.
function runBoot(instant: string, script = SEASON_BOOT_SCRIPT) {
  const attrs = new Map<string, string>();
  const RealDate = Date;
  class FakeDate extends RealDate {
    constructor(value?: string | number | Date) { super(value === undefined ? instant : value); }
  }
  const root = { setAttribute: (name: string, value: string) => attrs.set(name, value), removeAttribute: (name: string) => attrs.delete(name) };
  vm.runInNewContext(script, { Date: FakeDate, Intl, document: { documentElement: root } });
  return attrs.get("data-season") ?? null;
}

test("o script do <head> dá a mesma fase que a regra, em instantes de borda", () => {
  const instants = ["2026-11-29T02:59:59Z", "2026-11-29T03:00:00Z", "2026-12-24T02:59:59Z", "2026-12-24T03:00:00Z", "2027-01-01T02:00:00Z", "2027-01-11T02:59:59Z", "2027-01-11T03:00:00Z", "2026-06-10T12:00:00Z", "2028-12-24T12:00:00Z"];
  for (const instant of instants) assert.equal(runBoot(instant), currentSeason(new Date(instant)), instant);
});

test("o script tira a fase quando o período acabou e não falha sem ciclo", () => {
  const attrs = new Map<string, string>([["data-season", "natal"]]);
  const root = { setAttribute: (n: string, v: string) => attrs.set(n, v), removeAttribute: (n: string) => attrs.delete(n) };
  vm.runInNewContext(SEASON_BOOT_SCRIPT, { Date: class extends Date { constructor(value?: string | number | Date) { super(value === undefined ? "2027-02-01T15:00:00Z" : value); } }, Intl, document: { documentElement: root } });
  assert.equal(attrs.has("data-season"), false);
  assert.equal(runBoot("2026-12-25T15:00:00Z", seasonBootScript([])), null);
});

test("applySeason coloca e tira o atributo", () => {
  const attrs = new Map<string, string>();
  const root = { setAttribute: (n: string, v: string) => attrs.set(n, v), removeAttribute: (n: string) => attrs.delete(n) };
  assert.equal(applySeason(root, "advento"), "advento");
  assert.equal(attrs.get("data-season"), "advento");
  applySeason(root, null);
  assert.equal(attrs.has("data-season"), false);
});

test("o CSS usa as mesmas mensagens e fases do código e só age com data-season", () => {
  const css = readFileSync(new URL("../app/season.css", import.meta.url), "utf8");
  assert.ok(css.includes(SEASON_MESSAGES.advento), "mensagem do Advento no CSS");
  assert.ok(css.includes(SEASON_MESSAGES.natal), "mensagem do Natal no CSS");
  assert.ok(css.includes('html[data-season="advento"]') && css.includes('html[data-season="natal"]'));
  // Nenhuma regra solta: todo seletor de regra começa em html[data-season...] (ou é @media/@keyframes/comentário/fechamento).
  const body = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const selectors = body.split("{").slice(0, -1).map((part) => part.split("}").pop()!.trim()).filter((s) => s && !s.startsWith("@") && !/^\d+%|^0%/.test(s));
  for (const selector of selectors) for (const one of selector.split(",")) assert.ok(one.trim().startsWith("html[data-season"), "seletor fora do tema sazonal: " + one.trim());
});
