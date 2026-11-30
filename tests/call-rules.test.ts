import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_SIGNAL_BYTES, isPolite, isTicket, parseCallState, parseClientMessage, readTicket } from "../app/call-rules.ts";

test("mensagens do navegador para a sala são conferidas", () => {
  assert.deepEqual(parseClientMessage(JSON.stringify({ type: "signal", to: "abc", data: { candidate: {} } })), { type: "signal", to: "abc", data: { candidate: {} } });
  assert.deepEqual(parseClientMessage(JSON.stringify({ type: "media", media: { mic: true, cam: "sim", screen: 1 } })), { type: "media", media: { mic: true, cam: false, screen: false } });
  assert.equal(parseClientMessage("não é json"), null);
  assert.equal(parseClientMessage(JSON.stringify({ type: "signal", to: "abc" })), null, "sinal sem dados");
  assert.equal(parseClientMessage(JSON.stringify({ type: "joined" })), null, "o navegador não manda mensagens da sala");
  assert.equal(parseClientMessage("x".repeat(MAX_SIGNAL_BYTES + 1)), null, "grande demais");
});

test("bilhete de entrada vale uma vez e por pouco tempo", () => {
  const now = 1_000_000;
  const stored = JSON.stringify({ memberId: 3, name: "Ana", topicId: 7, expires: now + 1000 });
  assert.deepEqual(readTicket(stored, now), { memberId: 3, name: "Ana", topicId: 7, lobby: false });
  assert.equal(readTicket(stored, now + 2000), null, "vencido");
  assert.equal(readTicket(null, now), null, "já usado (apagado)");
  assert.equal(readTicket(JSON.stringify({ memberId: 0, name: "x", topicId: 7, expires: now + 1 }), now), null);
  assert.ok(isTicket("a".repeat(43)));
  assert.ok(!isTicket("curto"));
  assert.ok(!isTicket("a".repeat(40) + "';--"));
});

test("estado da chamada para o chat", () => {
  assert.deepEqual(parseCallState(JSON.stringify({ count: 2, names: ["Ana", "Bruno", 3], memberIds: [1, 2, "x"], since: "2026-11-27T10:00:00Z" })), { count: 2, names: ["Ana", "Bruno"], memberIds: [1, 2], since: "2026-11-27T10:00:00Z" });
  assert.equal(parseCallState(JSON.stringify({ count: 0 })), null, "sala vazia não aparece");
  assert.equal(parseCallState("{"), null);
});

test("só um lado cede quando os dois pedem conexão juntos", () => {
  assert.notEqual(isPolite("a", "b"), isPolite("b", "a"));
});

test("portaria: bilhete e mensagens de toque", async () => {
  const { parseLobbyMessage } = await import("../app/call-rules.ts");
  const now = 1_000_000;
  assert.deepEqual(readTicket(JSON.stringify({ memberId: 3, name: "Ana", topicId: 0, lobby: true, expires: now + 1000 }), now), { memberId: 3, name: "Ana", topicId: 0, lobby: true });
  assert.equal(readTicket(JSON.stringify({ memberId: 3, name: "Ana", topicId: 0, expires: now + 1000 }), now), null, "sem conversa só vale para a portaria");
  assert.equal(readTicket(JSON.stringify({ memberId: 3, name: "Ana", topicId: 7, lobby: true, expires: now + 1000 }), now), null, "bilhete de portaria não abre sala de conversa");
  assert.deepEqual(parseLobbyMessage(JSON.stringify({ type: "ring", topicId: 7, callerName: "Ana Souza", since: "2026-11-30T10:00:00Z" })), { type: "ring", topicId: 7, callerName: "Ana Souza", since: "2026-11-30T10:00:00Z" });
  assert.deepEqual(parseLobbyMessage(JSON.stringify({ type: "stop", topicId: 7 })), { type: "stop", topicId: 7 });
  assert.equal(parseLobbyMessage("pong"), null);
  assert.equal(parseLobbyMessage(JSON.stringify({ type: "ring", topicId: -1 })), null);
});
