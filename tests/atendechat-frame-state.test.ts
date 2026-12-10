import { test } from "node:test";
import assert from "node:assert/strict";
import { frameReducer, INITIAL_FRAME, showsOverlay, type FrameEvent, type FrameState } from "../app/atendechat-frame-state.ts";

const run = (events: FrameEvent[], from: FrameState = INITIAL_FRAME) => events.reduce(frameReducer, from);

test("moldura: caminho feliz (abrir, pronta, código enviado, sessão pronta)", () => {
  assert.equal(run([{ type: "open" }]).status, "loading");
  assert.equal(run([{ type: "open" }, { type: "ready" }]).status, "requesting");
  assert.equal(run([{ type: "open" }, { type: "ready" }, { type: "code_sent" }]).status, "exchanging");
  assert.equal(run([{ type: "open" }, { type: "ready" }, { type: "code_sent" }, { type: "session", state: "ready" }]).status, "connected");
});

test("moldura: código negado vira cobertura do Portal com a mensagem do servidor", () => {
  const state = run([{ type: "open" }, { type: "ready" }, { type: "code_denied", message: "Sua conta ainda não está ligada." }]);
  assert.equal(state.status, "error");
  assert.equal(showsOverlay(state), true);
  assert.equal(state.message, "Sua conta ainda não está ligada.");
});

test("moldura: erro da própria moldura não ganha cobertura (ela mostra o dela)", () => {
  const state = run([{ type: "open" }, { type: "ready" }, { type: "code_sent" }, { type: "session", state: "error", reason: "ERR_INVALID_SSO_CODE" }]);
  assert.equal(state.status, "error");
  assert.equal(showsOverlay(state), false);
});

test("moldura: sem aviso de pronta ou sem resposta da troca, falha do Portal", () => {
  assert.match(run([{ type: "open" }, { type: "timeout" }]).message, /não respondeu/);
  assert.match(run([{ type: "open" }, { type: "ready" }, { type: "code_sent" }, { type: "timeout" }]).message, /demorou demais/);
  assert.equal(run([{ type: "open" }, { type: "ready" }, { type: "timeout" }]).status, "requesting");
  assert.equal(run([{ type: "open" }, { type: "ready" }, { type: "code_sent" }, { type: "session", state: "ready" }, { type: "timeout" }]).status, "connected");
});

test("moldura: tentar de novo volta a carregar", () => {
  const state = run([{ type: "open" }, { type: "timeout" }, { type: "retry" }]);
  assert.equal(state.status, "loading");
  assert.equal(state.message, "");
});

test("moldura: pronta duas vezes não pede dois códigos", () => {
  const first = run([{ type: "open" }, { type: "ready" }]);
  assert.equal(frameReducer(first, { type: "ready" }), first);
  const second = run([{ type: "code_sent" }], first);
  assert.equal(frameReducer(second, { type: "ready" }), second);
});

test("moldura: sessão encerrada, nova entrada automática, e `expirou` não desfaz um código a caminho", () => {
  const connected = run([{ type: "open" }, { type: "ready" }, { type: "code_sent" }, { type: "session", state: "ready" }]);
  assert.equal(frameReducer(connected, { type: "session", state: "expired" }).status, "expired");
  const reentry = run([{ type: "ready" }, { type: "session", state: "expired" }], connected);
  assert.equal(reentry.status, "requesting");
  assert.equal(run([{ type: "code_sent" }, { type: "session", state: "ready" }], reentry).status, "connected");
});

test("moldura: logout volta ao começo e abrir não repete se já abriu", () => {
  assert.deepEqual(run([{ type: "open" }, { type: "logout" }]), INITIAL_FRAME);
  const open = run([{ type: "open" }]);
  assert.equal(frameReducer(open, { type: "open" }), open);
});
