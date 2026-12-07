import { test } from "node:test";
import assert from "node:assert/strict";
import { dayInput, demandId, findTicket, statusWords, urgencyWords, word } from "../app/mcp-input.ts";

test("MCP: aceita palavras em português e recusa o que não entende", () => {
  assert.equal(word("Alta", urgencyWords, "a urgência"), "high");
  assert.equal(word("crítica", urgencyWords, "a urgência"), "critical");
  assert.equal(word("high", urgencyWords, "a urgência"), "high");
  assert.equal(word("Em atendimento", statusWords, "o status"), "in_progress");
  assert.equal(word("", urgencyWords, "a urgência"), undefined);
  assert.throws(() => word("para ontem", urgencyWords, "a urgência"), /Não entendi a urgência/);
});

test("MCP: datas impossíveis dão erro em vez de ficar sem prazo", () => {
  assert.equal(dayInput("2026-12-10"), "2026-12-10");
  assert.equal(dayInput("10/12/2026"), "2026-12-10");
  assert.equal(dayInput(undefined), undefined);
  assert.throws(() => dayInput("sexta"), /Data inválida/);
  assert.throws(() => dayInput("2026-02-30"), /Data inválida/);
});

test("MCP: a chave do Jira nunca vira o número de outro chamado", () => {
  const tickets = [{ id: 2, externalKey: null }, { id: 214, externalKey: null }, { id: 4, externalKey: "SUP-214" }];
  assert.equal(findTicket(tickets, "SUP-214").id, 4);
  assert.equal(findTicket(tickets, "sup-214").id, 4);
  assert.equal(findTicket(tickets, "CH-214").id, 214);
  assert.equal(findTicket(tickets, 2).id, 2);
  assert.throws(() => findTicket(tickets, "SUP-2"), /não encontrado/);
  assert.throws(() => findTicket(tickets, "CH-9"), /CH-9 não encontrado/);
  assert.throws(() => findTicket([{ id: 1, externalKey: "A-1" }, { id: 2, externalKey: "A-1" }], "A-1"), /Há 2 chamados/);
});

test("MCP: código de demanda estranho é recusado", () => {
  assert.equal(demandId("DEM-12"), 12);
  assert.equal(demandId(12), 12);
  assert.throws(() => demandId("CH-12"), /não é um código de demanda/);
});
