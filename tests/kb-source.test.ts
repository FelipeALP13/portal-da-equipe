import { test } from "node:test";
import assert from "node:assert/strict";
import { canReadArticle, extractPage, hostOf, linkProblem } from "../app/kb-source.ts";

const page = `<!doctype html><html><head><title>Como emitir a nota &amp; reenviar</title><style>p{color:red}</style><script>alert("x")</script></head>
<body><nav><a href="/">Início</a> Menu lateral</nav>
<main><h1>Emitir nota</h1><p>Abra o <b>módulo fiscal</b> e clique em &quot;Emitir&quot;.</p><ul><li>Passo um</li><li>Passo dois</li></ul>
<script>document.write("<p>injetado</p>")</script><h2>Erros comuns</h2><p>Certificado vencido: renove em 5&nbsp;minutos.</p></main>
<footer>Rodapé &copy; 2026</footer></body></html>`;

test("link: título e texto legível, sem menu, rodapé, script nem estilo", () => {
  const result = extractPage(page);
  assert.equal(result.title, "Como emitir a nota & reenviar");
  assert.match(result.text, /# Emitir nota/);
  assert.match(result.text, /módulo fiscal/);
  assert.match(result.text, /- Passo um\n- Passo dois/);
  assert.match(result.text, /## Erros comuns/);
  for (const bad of ["Menu lateral", "Rodapé", "alert", "injetado", "color:red", "<"]) assert.equal(result.text.includes(bad), false, bad);
});

test("link: sem marcação de conteúdo principal, usa o corpo todo; script sozinho vira texto vazio", () => {
  assert.match(extractPage("<html><body><p>Texto solto da página</p></body></html>").text, /Texto solto/);
  assert.equal(extractPage("<html><body><div id=app></div><script>render()</script></body></html>").text, "");
});

test("link: HTML quebrado e enorme não trava nem passa do limite", () => {
  const messy = "<p>aberto <b>sem fechar " + "x ".repeat(200000) + "<script>nunca fecha";
  const result = extractPage(messy);
  assert.equal(result.text.includes("nunca fecha"), false);
  assert.ok(result.text.length <= 100000);
});

test("link: mensagens para o que não pôde ser lido", () => {
  assert.match(linkProblem(403, ""), /não tenta contornar/);
  assert.match(linkProblem(404, ""), /não existe/);
  assert.match(linkProblem(200, "application/pdf"), /PDF/);
  assert.equal(linkProblem(200, "text/html; charset=utf-8"), "");
  assert.equal(hostOf("https://www.exemplo.test/a/b"), "exemplo.test");
});

test("artigo: quem pode ler", () => {
  const viewer = { id: 5, role: "member", teamIds: [2] };
  assert.equal(canReadArticle(viewer, { visibility: "all", createdById: 9 }, []), true);
  assert.equal(canReadArticle(viewer, { visibility: "teams", createdById: 9 }, [1, 2]), true);
  assert.equal(canReadArticle(viewer, { visibility: "teams", createdById: 9 }, [1]), false);
  assert.equal(canReadArticle(viewer, { visibility: "teams", createdById: 5 }, []), true, "quem criou lê");
  assert.equal(canReadArticle({ ...viewer, role: "admin" }, { visibility: "teams", createdById: 9 }, []), true);
  assert.equal(canReadArticle(viewer, { visibility: "teams", createdById: 9 }, []), false, "sem time autorizado, só criador e administrador");
});
