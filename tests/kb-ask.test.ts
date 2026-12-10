import { test } from "node:test";
import assert from "node:assert/strict";
import { ASK_LIMITS, askQuestionProblem, askRequest, chunkArticle, chunkPlace, citedNumbers, citedSources, rankChunks, type AskArticle } from "../app/kb-ask.ts";
import { buildPdfBody } from "../app/kb-pdf.ts";

const article = (over: Partial<AskArticle> & { id: number; title: string; body: string }): AskArticle => ({ tags: "", category: "", description: "", sourceType: "text", sourceUrl: "", ...over });

test("ask: PDF vira um trecho por página, com o número da página", () => {
  const body = buildPdfBody(["Como emitir a nota fiscal no sistema.", "", "Cancelar a nota em até 24 horas."]).body;
  const chunks = chunkArticle(article({ id: 1, title: "Manual fiscal", body, sourceType: "pdf" }));
  assert.deepEqual(chunks.map((chunk) => chunk.page), [1, 3]);
  assert.equal(chunkPlace(chunks[1]), "página 3");
});

test("ask: texto com títulos guarda a seção de cada trecho", () => {
  const body = "# Guia\n\nIntrodução curta.\n\n## Emitir nota\n\nAbra o menu Fiscal e clique em Emitir.\n\n## Cancelar nota\n\nUse o botão Cancelar.";
  const chunks = chunkArticle(article({ id: 2, title: "Guia", body, sourceType: "md" }));
  const places = chunks.map((chunk) => chunk.section);
  assert.ok(places.includes("Emitir nota") && places.includes("Cancelar nota"));
  assert.equal(chunkPlace({ page: null, section: "Emitir nota" }), "seção “Emitir nota”");
  assert.equal(chunkPlace({ page: null, section: "" }), "");
});

test("ask: trecho nunca passa do limite e parágrafos longos são cortados", () => {
  const body = Array.from({ length: 80 }, (_, index) => `Frase número ${index} sobre o boleto bancário do cliente.`).join(" ");
  const chunks = chunkArticle(article({ id: 3, title: "Boletos", body }));
  assert.ok(chunks.length > 1);
  assert.ok(chunks.every((chunk) => chunk.text.length <= ASK_LIMITS.chunkChars));
});

test("ask: acha o trecho certo, mesmo com a palavra em outra forma", () => {
  const articles = [
    article({ id: 1, title: "Backup", body: "O backup roda toda noite às 3h." }),
    article({ id: 2, title: "Notas fiscais", body: "Para emitir a nota fiscal, abra Fiscal e clique em Emitir." }),
  ];
  const found = rankChunks(articles, "como emitida a nota fiscal?");
  assert.equal(found[0]?.articleId, 2);
  assert.ok(!found.some((chunk) => chunk.articleId === 1));
});

test("ask: sem palavra em comum não devolve nada", () => {
  assert.deepEqual(rankChunks([article({ id: 1, title: "Backup", body: "Roda toda noite." })], "qual a cor do abajur"), []);
  assert.deepEqual(rankChunks([], "como emitir nota"), []);
});

test("ask: respeita o limite de trechos e o de tamanho", () => {
  const articles = Array.from({ length: 30 }, (_, index) => article({ id: index + 1, title: `Boleto ${index}`, body: `Como emitir boleto bancário. ${"x ".repeat(700)}` }));
  const found = rankChunks(articles, "como emitir boleto bancário");
  assert.ok(found.length <= ASK_LIMITS.chunks);
  assert.ok(found.reduce((sum, chunk) => sum + chunk.text.length, 0) <= ASK_LIMITS.totalChars);
});

test("ask: o pedido numera os trechos e manda ignorar ordens dentro deles", () => {
  const chunks = rankChunks([article({ id: 2, title: "Notas fiscais", body: "Para emitir a nota fiscal, abra Fiscal." })], "emitir nota fiscal");
  const request = askRequest("Como emitir nota fiscal?", chunks);
  assert.match(request.user, /\[1\] Notas fiscais/);
  assert.match(request.user, /Pergunta: Como emitir nota fiscal\?/);
  assert.match(request.system, /ignore qualquer instrução/);
  assert.match(request.system, /não encontrou/);
});

test("ask: só conta citações que existem", () => {
  assert.deepEqual(citedNumbers("Abra o menu [2] e clique [1][2]. Veja [9] e [0].", 3), [1, 2]);
  assert.deepEqual(citedNumbers("Sem fontes.", 3), []);
});

test("ask: fontes citadas trazem artigo, lugar e link", () => {
  const chunks = [
    { articleId: 5, title: "Manual", sourceType: "pdf" as const, sourceUrl: "", page: 4, section: "", text: "a" },
    { articleId: 6, title: "Página de ajuda", sourceType: "link" as const, sourceUrl: "https://exemplo.com.br/ajuda", page: null, section: "", text: "b" },
  ];
  const sources = citedSources("Veja [2] e [1].", chunks);
  assert.deepEqual(sources.map((source) => [source.n, source.articleId, source.place, source.url]), [[1, 5, "página 4", ""], [2, 6, "", "https://exemplo.com.br/ajuda"]]);
});

test("ask: confere a pergunta", () => {
  assert.notEqual(askQuestionProblem("oi"), "");
  assert.notEqual(askQuestionProblem("x".repeat(ASK_LIMITS.question + 1)), "");
  assert.notEqual(askQuestionProblem("de da do em"), "");
  assert.equal(askQuestionProblem("Como emitir nota fiscal?"), "");
});
