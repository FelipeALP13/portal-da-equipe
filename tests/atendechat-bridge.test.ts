import { test } from "node:test";
import assert from "node:assert/strict";
import { boundedSize, isSsoCode, logoutMessage, MAX_FIELDS, MAX_MESSAGE_CHARS, parseFrameMessage, ssoMessage } from "../app/atendechat-bridge.ts";

const ORIGIN = "http://localhost:3000";
const win = { id: "moldura" };
const expected = { origin: ORIGIN, source: win };
const ev = (data: unknown, extra: Record<string, unknown> = {}) => ({ origin: ORIGIN, source: win as unknown, data, ...extra }) as { origin: string; source: unknown; data: unknown };
const CODE = "ab".repeat(32);

test("ponte: o Portal só monta as duas mensagens do contrato", () => {
  assert.deepEqual(ssoMessage(CODE), { v: 1, type: "portal:sso", code: CODE });
  assert.deepEqual(logoutMessage(), { v: 1, type: "portal:logout" });
  for (const bad of ["", "curto", CODE.toUpperCase(), `${CODE}0`]) assert.throws(() => ssoMessage(bad));
  assert.equal(isSsoCode(CODE), true);
  assert.equal(isSsoCode(null), false);
});

test("ponte: aceita atd:ready e atd:session da moldura certa", () => {
  assert.deepEqual(parseFrameMessage(ev({ v: 1, type: "atd:ready" }), expected), { type: "atd:ready" });
  assert.deepEqual(parseFrameMessage(ev({ v: 1, type: "atd:session", state: "ready" }), expected), { type: "atd:session", state: "ready", reason: "" });
  assert.deepEqual(parseFrameMessage(ev({ v: 1, type: "atd:session", state: "error", reason: "ERR_INVALID_SSO_CODE" }), expected), { type: "atd:session", state: "error", reason: "ERR_INVALID_SSO_CODE" });
  assert.equal(parseFrameMessage(ev({ v: 1, type: "atd:session", state: "expired" }), expected)?.type, "atd:session");
});

test("ponte: origem incorreta, janela incorreta e moldura ausente são ignoradas", () => {
  const msg = { v: 1, type: "atd:ready" };
  assert.equal(parseFrameMessage(ev(msg, { origin: "http://evil.example" }), expected), null);
  assert.equal(parseFrameMessage(ev(msg, { origin: "https://localhost:3000" }), expected), null);
  assert.equal(parseFrameMessage(ev(msg, { source: { id: "outra" } }), expected), null);
  assert.equal(parseFrameMessage(ev(msg, { source: null }), expected), null);
  assert.equal(parseFrameMessage(ev(msg), { origin: ORIGIN, source: null }), null);
  assert.equal(parseFrameMessage(ev(msg), { origin: "", source: win }), null);
  assert.equal(parseFrameMessage(null, expected), null);
});

test("ponte: formato fora do contrato é ignorado", () => {
  const bad: unknown[] = [null, "texto", 5, [], {}, { v: 2, type: "atd:ready" }, { v: 1, type: "portal:sso", code: CODE }, { v: 1, type: "atd:outra" },
    { v: 1, type: "atd:session" }, { v: 1, type: "atd:session", state: "qualquer" }, { v: 1, type: "atd:session", state: "ready", reason: 5 },
    { v: 1, type: "atd:session", state: "error", reason: "<script>" }, { v: 1, type: "atd:session", state: "error", reason: "x".repeat(61) },
    { v: 1, type: "atd:ready", extra: "x" }, { v: 1, type: "atd:session", state: "ready", token: "t" }];
  for (const data of bad) assert.equal(parseFrameMessage(ev(data), expected), null, JSON.stringify(data));
});

test("ponte: mensagem grande, com campo demais ou com valor que não é simples é recusada antes de usar o conteúdo", () => {
  assert.equal(parseFrameMessage(ev({ v: 1, type: "atd:session", state: "error", reason: "a".repeat(100000) }), expected), null);
  assert.equal(boundedSize({ v: 1, type: "atd:session", state: "error", reason: "a".repeat(MAX_MESSAGE_CHARS) }), -1);
  const muitos: Record<string, unknown> = { v: 1, type: "atd:ready" };
  for (let i = 0; i < 40; i += 1) muitos[`extra${i}`] = "x";
  assert.equal(parseFrameMessage(ev(muitos), expected), null);
  let lidos = 0;
  const espiao = new Proxy({ v: 1, type: "atd:ready", a: 1, b: 2, c: 3, d: 4, e: 5 } as Record<string, unknown>, { get(alvo, chave) { lidos += 1; return alvo[chave as string]; } });
  assert.equal(parseFrameMessage(ev(espiao), expected), null);
  assert.ok(lidos <= MAX_FIELDS + 2, `leu ${lidos} campos`);
  for (const valor of [{ a: 1 }, [1], () => 1, null, undefined]) assert.equal(boundedSize({ v: 1, type: "atd:ready", x: valor }), -1);
});

test("ponte: mensagem de origem certa mas de outra janela nunca vale", () => {
  const outraJanela = { id: "outra-moldura" };
  assert.equal(parseFrameMessage({ origin: ORIGIN, source: outraJanela, data: { v: 1, type: "atd:ready" } }, expected), null);
});

test("ponte (3.3): atd:dirty só com um campo booleano e da moldura certa", () => {
  assert.deepEqual(parseFrameMessage(ev({ v: 1, type: "atd:dirty", dirty: true }), expected), { type: "atd:dirty", dirty: true });
  assert.deepEqual(parseFrameMessage(ev({ v: 1, type: "atd:dirty", dirty: false }), expected), { type: "atd:dirty", dirty: false });
  for (const data of [{ v: 1, type: "atd:dirty" }, { v: 1, type: "atd:dirty", dirty: "true" }, { v: 1, type: "atd:dirty", dirty: 1 }, { v: 1, type: "atd:dirty", dirty: true, extra: "x" }, { v: 1, type: "atd:dirty", dirty: [true] }]) {
    assert.equal(parseFrameMessage(ev(data), expected), null, JSON.stringify(data));
  }
  assert.equal(parseFrameMessage(ev({ v: 1, type: "atd:dirty", dirty: true }, { origin: "http://evil.example" }), expected), null);
  assert.equal(parseFrameMessage(ev({ v: 1, type: "atd:dirty", dirty: true }, { source: { id: "outra" } }), expected), null);
});
