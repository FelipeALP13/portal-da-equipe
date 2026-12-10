import { test } from "node:test";
import assert from "node:assert/strict";
import { IDLE_UNLOAD_MS, idleLimitMs, shouldUnload } from "../app/atendechat-idle.ts";

const MIN = 60_000;

test("inatividade: descarrega só depois de 30 minutos fora do Atendimento", () => {
  const base = { dirty: false, limitMs: IDLE_UNLOAD_MS };
  assert.equal(shouldUnload({ ...base, leftAt: 0, now: 29 * MIN }), false);
  assert.equal(shouldUnload({ ...base, leftAt: 0, now: 30 * MIN }), true);
  assert.equal(shouldUnload({ ...base, leftAt: 0, now: 90 * MIN }), true);
});

test("inatividade: com mensagem por enviar nunca descarrega, e descarrega quando ela some", () => {
  assert.equal(shouldUnload({ leftAt: 0, now: 120 * MIN, dirty: true, limitMs: IDLE_UNLOAD_MS }), false);
  assert.equal(shouldUnload({ leftAt: 0, now: 120 * MIN, dirty: false, limitMs: IDLE_UNLOAD_MS }), true);
});

test("inatividade: dentro do Atendimento (ou sem ter saído) nunca descarrega", () => {
  assert.equal(shouldUnload({ leftAt: null, now: 1e12, dirty: false, limitMs: IDLE_UNLOAD_MS }), false);
});

test("inatividade: voltar antes do prazo zera a contagem (leftAt volta a nulo)", () => {
  let leftAt: number | null = 0;
  assert.equal(shouldUnload({ leftAt, now: 20 * MIN, dirty: false, limitMs: IDLE_UNLOAD_MS }), false);
  leftAt = null; // voltou
  assert.equal(shouldUnload({ leftAt, now: 100 * MIN, dirty: false, limitMs: IDLE_UNLOAD_MS }), false);
  leftAt = 100 * MIN; // saiu de novo
  assert.equal(shouldUnload({ leftAt, now: 129 * MIN, dirty: false, limitMs: IDLE_UNLOAD_MS }), false);
  assert.equal(shouldUnload({ leftAt, now: 130 * MIN, dirty: false, limitMs: IDLE_UNLOAD_MS }), true);
});

test("inatividade: o ajuste de teste só vale em desenvolvimento e com no mínimo 5 s", () => {
  const storage = { getItem: (key: string) => (key === "atd.idleMs" ? "8000" : null) };
  assert.equal(idleLimitMs(storage, true), 8000);
  assert.equal(idleLimitMs(storage, false), IDLE_UNLOAD_MS);
  assert.equal(idleLimitMs({ getItem: () => "100" }, true), IDLE_UNLOAD_MS);
  assert.equal(idleLimitMs({ getItem: () => "lixo" }, true), IDLE_UNLOAD_MS);
  assert.equal(idleLimitMs(null, true), IDLE_UNLOAD_MS);
  assert.equal(IDLE_UNLOAD_MS, 30 * MIN);
});
