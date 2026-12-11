import { test } from "node:test";
import assert from "node:assert/strict";
import { CLIENT, dayInput, demandId, findTicket, isNoneWord, matchName, PERSON, resolveCategory, resolveList, resolveOptionalRef, resolveRef, statusWords, TEAM, urgencyWords, word } from "../app/mcp-input.ts";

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

const people = [{ id: 1, name: "Ana Souza" }, { id: 2, name: "Ana Paula" }, { id: 3, name: "Carlos Lima" }, { id: 4, name: "Bruno Souza Neto" }];
const teams = [{ id: 1, name: "Suporte" }, { id: 2, name: "Desenvolvimento" }];

test("MCP nomes: nome inteiro tem prioridade e acento e maiúsculas não importam", () => {
  assert.equal(resolveRef(people, "ana souza", PERSON, { firstName: true }).id, 1);
  assert.equal(resolveRef(people, "CARLOS  lima", PERSON, { firstName: true }).id, 3);
  assert.equal(resolveRef(teams, "suporte", TEAM, { prefix: true }).id, 1);
});

test("MCP nomes: primeiro nome só vale se for único; repetido dá erro listando as opções", () => {
  assert.equal(resolveRef(people, "Carlos", PERSON, { firstName: true }).id, 3);
  assert.throws(() => resolveRef(people, "Ana", PERSON, { firstName: true }), /Há mais de um\(a\) pessoa com "Ana": Ana Souza \(id 1\), Ana Paula \(id 2\)/);
});

test("MCP nomes: nunca escolhe só porque o nome contém o texto; mostra parecidos", () => {
  assert.throws(() => resolveRef(people, "Souza", PERSON, { firstName: true }), /Não encontrei nenhuma pessoa "Souza"\. Parecidos: Ana Souza, Bruno Souza Neto\./);
  assert.throws(() => resolveRef(teams, "volvimento", TEAM, { prefix: true }), /Não encontrei nenhum time "volvimento"\. Parecidos: Desenvolvimento/);
  assert.equal(matchName(people, "Souza", { firstName: true }).kind, "none");
});

test("MCP nomes: começo único vale para time; começo repetido dá erro", () => {
  assert.equal(resolveRef(teams, "Desenv", TEAM, { prefix: true }).id, 2);
  assert.throws(() => resolveRef([{ id: 1, name: "Suporte N1" }, { id: 2, name: "Suporte N2" }], "Suporte", TEAM, { prefix: true }), /Há mais de um\(a\) time/);
});

test("MCP nomes: id vale só se estiver entre os disponíveis (ativos); número ou texto de dígitos", () => {
  assert.equal(resolveRef(people, 3, PERSON).name, "Carlos Lima");
  assert.equal(resolveRef(people, "3", PERSON).name, "Carlos Lima");
  assert.throws(() => resolveRef(people, 99, PERSON), /Não há nenhuma pessoa disponível com o id 99/);
  assert.throws(() => resolveRef(people, "", PERSON), /Informe a pessoa/);
  assert.throws(() => resolveRef(people, { id: 1 }, PERSON), /informe o nome ou o id/);
});

test("MCP listas: omitida é diferente de vazia; um valor vale como lista de um; repetidos entram uma vez", () => {
  assert.equal(resolveList(people, undefined, PERSON), undefined);
  assert.equal(resolveList(people, null, PERSON), undefined);
  assert.deepEqual(resolveList(people, [], PERSON), []);
  assert.deepEqual(resolveList(people, "Carlos Lima", PERSON)?.map((p) => p.id), [3]);
  assert.deepEqual(resolveList(people, ["Carlos Lima", 3, "carlos lima"], PERSON)?.map((p) => p.id), [3]);
  assert.throws(() => resolveList(people, ["Carlos Lima", "Zé"], PERSON), /Não encontrei nenhuma pessoa "Zé"/);
});

test("MCP opcionais: vazio não muda, nenhum tira, nome vira registro", () => {
  const clients = [{ id: 7, name: "Padaria Exemplo" }];
  assert.equal(resolveOptionalRef(clients, undefined, CLIENT), undefined);
  assert.equal(resolveOptionalRef(clients, "  ", CLIENT), undefined);
  assert.equal(resolveOptionalRef(clients, "Nenhum", CLIENT), null);
  assert.equal(resolveOptionalRef(clients, "padaria exemplo", CLIENT)?.id, 7);
  assert.equal(isNoneWord("ninguém"), true);
  assert.equal(isNoneWord("Ana"), false);
});

test("MCP categoria: ignora acento, aceita começo único e recusa o que não existe", () => {
  const categories = ["Atendimento", "Análise", "Bug", "Reunião"];
  assert.equal(resolveCategory("analise", categories), "Análise");
  assert.equal(resolveCategory("reun", categories), "Reunião");
  assert.equal(resolveCategory("nenhuma", categories), "");
  assert.equal(resolveCategory(undefined, categories), undefined);
  assert.equal(resolveCategory("", categories), undefined);
  assert.throws(() => resolveCategory("Qualquer", categories), /Não conheço a categoria "Qualquer"\. Use uma destas: Atendimento, Análise, Bug, Reunião\./);
  assert.throws(() => resolveCategory("A", categories), /Não conheço a categoria/);
});
