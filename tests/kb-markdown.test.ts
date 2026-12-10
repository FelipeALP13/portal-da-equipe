import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeMarkdown, isMarkdownName, markdownProblem, markdownTitle, MD_LIMITS } from "../app/kb-markdown.ts";

const bytes = (text: string) => new TextEncoder().encode(text);

test("md: só aceita .md e .markdown, dentro do tamanho", () => {
  assert.equal(isMarkdownName("manual.MD"), true);
  assert.equal(isMarkdownName("notas.markdown"), true);
  assert.equal(isMarkdownName("script.js"), false);
  assert.equal(isMarkdownName("md"), false);
  assert.equal(markdownProblem({ name: "a.md", size: 100 }), "");
  assert.match(markdownProblem({ name: "a.exe", size: 100 }), /Markdown/);
  assert.match(markdownProblem({ name: "a.md", size: 0 }), /vazio/);
  assert.match(markdownProblem({ name: "a.md", size: MD_LIMITS.bytes + 1 }), /até 300 KB/);
});

test("md: lê UTF-8, tira BOM e quebra de linha do Windows", () => {
  const result = decodeMarkdown(bytes("\uFEFF# Título com acento ç\r\n\r\nPasso um.\r\n"));
  assert.ok("text" in result);
  if ("text" in result) { assert.equal(result.text, "# Título com acento ç\n\nPasso um."); assert.equal(result.truncated, false); }
});

test("md: recusa binário, codificação errada e texto vazio", () => {
  const binary = decodeMarkdown(new Uint8Array([0x4d, 0x5a, 0x00, 0x01, 0x02]));
  assert.ok("error" in binary && /binário/.test(binary.error));
  const latin1 = decodeMarkdown(new Uint8Array([0x70, 0x61, 0xe7, 0xe3, 0x6f, 0x20, 0x61, 0x62, 0x63, 0x64, 0x65]));
  assert.ok("error" in latin1 && /UTF-8/.test(latin1.error));
  assert.ok("error" in decodeMarkdown(bytes("   oi  ")));
});

test("md: texto enorme é cortado no limite", () => {
  const result = decodeMarkdown(bytes("palavra ".repeat(20000)));
  assert.ok("text" in result);
  if ("text" in result) { assert.equal(result.truncated, true); assert.equal(result.text.length, MD_LIMITS.text); }
});

test("md: título vem do cabeçalho do arquivo, do primeiro título ou do nome", () => {
  assert.equal(markdownTitle("---\ntitle: \"Guia de acesso\"\ntags: a\n---\n# Outro\ntexto", "x.md"), "Guia de acesso");
  assert.equal(markdownTitle("texto antes\n## Como **reiniciar** o `serviço`\nmais", "x.md"), "Como reiniciar o serviço");
  assert.equal(markdownTitle("só texto sem título aqui", "C:\\docs\\passo-a-passo_backup.md"), "passo a passo backup");
  assert.equal(markdownTitle("sem nada", ""), "Documento Markdown");
});
