import assert from "node:assert/strict";
import test from "node:test";
import vm from "node:vm";
import { readFileSync } from "node:fs";
import { SEASON_BOOT_SCRIPT, SEASON_CYCLES, applySeason, currentSeason, dayInSaoPaulo, daysBetween, SEASON_OPTOUT_KEY, scheduleNotice, seasonActive, seasonBootScript, seasonCycleId, seasonDayMark, seasonGreeting, seasonGreetingPlan, seasonMessage, seasonPhase } from "../app/season.ts";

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

test("o CSS usa as fases do código e só age com data-season", () => {
  for (const name of ["season.css", "season-theme.css", "season-hub.css", "season-login.css"]) {
    const css = readFileSync(new URL(`../app/${name}`, import.meta.url), "utf8");
    assert.ok(css.includes('html[data-season]'), name);
    // Nenhuma regra solta: todo seletor de regra começa em html[data-season...] (ou é @media/@keyframes/comentário/fechamento).
    const body = css.replace(/\/\*[\s\S]*?\*\//g, "");
    const selectors = body.split("{").slice(0, -1).map((part) => part.split("}").pop()!.trim()).filter((s) => s && !s.startsWith("@") && !/^\d+%|^0%/.test(s));
    assert.ok(selectors.length > 5, `${name}: seletores lidos`);
    // Separa por vírgula só fora de parênteses (:is(a, b) conta como um seletor).
    const split = (text: string) => { const parts: string[] = []; let depth = 0; let current = ""; for (const ch of text) { if (ch === "(" || ch === "[") depth++; if (ch === ")" || ch === "]") depth--; if (ch === "," && depth === 0) { parts.push(current); current = ""; } else current += ch; } parts.push(current); return parts; };
    for (const selector of selectors) for (const one of split(selector)) assert.ok(one.trim().startsWith("html[data-season"), `${name}: seletor fora do tema sazonal: ${one.trim()}`);
  }
});

test("dias entre duas datas, inclusive na virada do ano", () => {
  assert.equal(daysBetween("2026-12-11", "2026-12-25"), 14);
  assert.equal(daysBetween("2026-12-31", "2027-01-01"), 1);
  assert.equal(daysBetween("2026-12-25", "2026-12-25"), 0);
});

test("mensagem do dia: contagem do Advento, véspera, Natal, contagem do ano novo e Feliz ANO", () => {
  const cases: [string, string | null][] = [
    ["2026-11-28", null],
    ["2026-11-29", "Faltam 26 dias para o Natal"],
    ["2026-12-11", "Faltam 14 dias para o Natal"],
    ["2026-12-23", "Faltam 2 dias para o Natal"],
    ["2026-12-24", "Amanhã é Natal!"],
    ["2026-12-25", "Feliz Natal!"],
    ["2026-12-26", "Faltam 6 dias para o ano novo"],
    ["2026-12-30", "Faltam 2 dias para o ano novo"],
    ["2026-12-31", "Hoje é a virada do ano!"],
    ["2027-01-01", "Feliz 2027!"],
    ["2027-01-10", "Feliz 2027!"],
    ["2027-01-11", null],
  ];
  for (const [day, expected] of cases) assert.equal(seasonMessage(day), expected, day);
  // Singular na contagem (ciclo de teste com Advento até 24/12).
  const cycle = [{ id: "teste", ranges: [{ phase: "advento" as const, from: "2030-11-29", to: "2030-12-24" }] }];
  assert.equal(seasonMessage("2030-12-24", cycle), "Falta 1 dia para o Natal");
});

test("aviso da Escala só durante o recesso (18/12 a 03/01, volta em 04/01)", () => {
  for (const day of ["2026-12-18", "2026-12-24", "2026-12-31", "2027-01-01", "2027-01-03"]) {
    const text = scheduleNotice(day) ?? "";
    assert.match(text, /Recesso da equipe de 18\/12 a 03\/01, com retorno em 04\/01/, day);
    assert.match(text, /suporte fica de plantão/, day);
  }
  for (const day of ["2026-11-29", "2026-12-11", "2026-12-17", "2027-01-04", "2027-01-10", "2027-01-11", "2026-06-01", "2027-12-20"]) assert.equal(scheduleNotice(day), null, day);
  // Sem recesso no ciclo, não há aviso.
  assert.equal(scheduleNotice("2026-12-25", [{ id: "x", ranges: [{ phase: "natal", from: "2026-12-24", to: "2027-01-10" }] }]), null);
});

test("boas festas no sino: só em 24/12 e 31/12, uma chave por ano, com o primeiro nome", () => {
  assert.equal(seasonGreeting("2026-12-23"), null);
  assert.equal(seasonGreeting("2026-12-25"), null);
  assert.equal(seasonGreeting("2027-01-01"), null);
  const natal = seasonGreeting("2026-12-24");
  assert.equal(natal?.key, "season:natal:2026");
  assert.match(natal!.text("Ana"), /^Boas festas, Ana!/);
  const virada = seasonGreeting("2026-12-31");
  assert.equal(virada?.key, "season:ano-novo:2026");
  assert.match(virada!.text("Ana"), /^Feliz ano novo, Ana!/);
  // Fora do ciclo (ano sem ciclo cadastrado), nada é enviado.
  assert.equal(seasonGreeting("2027-12-24"), null);
  assert.equal(seasonGreeting("2027-12-31"), null);
});

test("plano das boas festas: só nos dias certos, depois das 7h, uma mensagem por pessoa", () => {
  const people = [{ id: 1, name: "Ana Souza" }, { id: 2, name: "  Bruno   Costa " }, { id: 3, name: "" }];
  assert.equal(seasonGreetingPlan({ day: "2026-12-24", time: "06:59" }, people), null);
  assert.equal(seasonGreetingPlan({ day: "2026-12-23", time: "09:00" }, people), null);
  assert.equal(seasonGreetingPlan({ day: "2027-01-01", time: "09:00" }, people), null);
  const plan = seasonGreetingPlan({ day: "2026-12-24", time: "07:00" }, people)!;
  assert.equal(plan.key, "season:natal:2026");
  assert.deepEqual(plan.rows.map((row) => row.memberId), [1, 2, 3]);
  assert.match(plan.rows[0].body, /^Boas festas, Ana!/);
  assert.match(plan.rows[1].body, /^Boas festas, Bruno!/);
  assert.match(plan.rows[2].body, /^Boas festas, equipe!/);
  assert.equal(seasonGreetingPlan({ day: "2026-12-31", time: "10:30" }, people)!.key, "season:ano-novo:2026");
  assert.equal(seasonGreetingPlan({ day: "2026-12-24", time: "09:00" }, [])?.rows.length, 0);
});

test("datas especiais do Calendário: só as seis, só dentro do ciclo", () => {
  const expected: [string, string, string][] = [
    ["2026-12-24", "vespera", "Véspera de Natal"], ["2026-12-25", "natal", "Natal"], ["2026-12-31", "virada", "Véspera de Ano Novo"],
    ["2027-01-01", "anonovo", "Ano Novo"], ["2027-01-06", "reis", "Dia de Reis"], ["2027-01-10", "fim", "Último dia do Tempo do Natal"],
  ];
  for (const [day, kind, label] of expected) assert.deepEqual(seasonDayMark(day), { kind, label }, day);
  for (const day of ["2026-12-23", "2026-12-26", "2027-01-02", "2027-01-11", "2027-12-25", "2026-06-06", "2026-11-29"]) assert.equal(seasonDayMark(day), null, day);
});

test("escolha da pessoa: voltar ao visual padrão vale só neste ciclo", () => {
  assert.equal(seasonCycleId("2026-12-25"), "natal-2026");
  assert.equal(seasonCycleId("2027-01-10"), "natal-2026");
  assert.equal(seasonCycleId("2027-01-11"), null);
  assert.equal(seasonActive("2026-12-25", null), "natal");
  assert.equal(seasonActive("2026-12-25", "natal-2026"), null, "voltou ao padrão neste ciclo");
  assert.equal(seasonActive("2026-12-25", "natal-2025"), "natal", "registro de outro ciclo não vale");
  assert.equal(seasonActive("2026-12-11", "natal-2026"), null);
  assert.equal(seasonActive("2027-01-11", null), null, "fora do período nunca há tema");
  assert.equal(seasonActive("2027-01-11", "natal-2026"), null);
});

// Script do <head> com a escolha guardada no navegador e o modo único (claro) durante o Natal.
function bootWith(instant: string, store: Record<string, string>, theme: string, path = "/painel") {
  const attrs = new Map<string, string>([["data-theme", theme]]);
  const root = { setAttribute: (n: string, v: string) => attrs.set(n, v), removeAttribute: (n: string) => attrs.delete(n) };
  const RealDate = Date;
  class FakeDate extends RealDate { constructor(value?: string | number | Date) { super(value === undefined ? instant : value); } }
  vm.runInNewContext(SEASON_BOOT_SCRIPT, { Date: FakeDate, Intl, document: { documentElement: root }, location: { pathname: path }, localStorage: { getItem: (key: string) => store[key] ?? null } });
  return { season: attrs.get("data-season") ?? null, theme: attrs.get("data-theme") ?? null, ui: attrs.get("data-season-ui") ?? null };
}

test("durante o Natal a tela usa o modo claro, qualquer que seja a escolha de claro/escuro", () => {
  for (const theme of ["light", "dark"]) assert.deepEqual(bootWith("2026-12-25T15:00:00Z", {}, theme), { season: "natal", theme: "light", ui: "1" }, theme);
  assert.deepEqual(bootWith("2026-12-11T15:00:00Z", {}, "dark"), { season: "advento", theme: "light", ui: "1" });
});

test("quem voltou ao visual padrão fica com a escolha de claro/escuro, sem tema", () => {
  const store = { [SEASON_OPTOUT_KEY]: "natal-2026" };
  assert.deepEqual(bootWith("2026-12-25T15:00:00Z", store, "dark"), { season: null, theme: "dark", ui: null });
  assert.deepEqual(bootWith("2026-12-25T15:00:00Z", { [SEASON_OPTOUT_KEY]: "natal-2025" }, "dark"), { season: "natal", theme: "light", ui: "1" });
});

test("fora do período o script não mexe em nada, nem no claro/escuro, mesmo com registro guardado", () => {
  for (const instant of ["2026-11-28T15:00:00Z", "2027-01-11T15:00:00Z", "2027-06-01T15:00:00Z"]) {
    assert.deepEqual(bootWith(instant, {}, "dark"), { season: null, theme: "dark", ui: null }, instant);
    assert.deepEqual(bootWith(instant, { [SEASON_OPTOUT_KEY]: "natal-2026" }, "light"), { season: null, theme: "light", ui: null }, instant);
  }
});

test("fora do painel (tela de entrada) só entram a fase, as luzes e a mensagem: o claro/escuro e as cores ficam como estão", () => {
  assert.deepEqual(bootWith("2026-12-25T15:00:00Z", {}, "dark", "/"), { season: "natal", theme: "dark", ui: null });
  assert.deepEqual(bootWith("2026-12-25T15:00:00Z", {}, "light", "/avaliar/abc"), { season: "natal", theme: "light", ui: null });
});
