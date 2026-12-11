import { test } from "node:test";
import assert from "node:assert/strict";
import { attachmentError, canSendComment, cleanFileName, commentFilesProblem, contentDisposition, contentMatches, extensionOf, formatSize, isImageName, MAX_ATTACHMENTS_PER_COMMENT, shrinkTarget, SHRINK_ABOVE_BYTES, SHRINK_MAX_SIDE } from "../app/attachments.ts";

test("tipos e tamanho aceitos", () => {
  assert.equal(attachmentError("print.PNG", 1000), null);
  assert.equal(attachmentError("relatorio.xlsx", 5 * 1024 * 1024), null);
  assert.match(attachmentError("programa.exe", 10) ?? "", /não aceito/);
  assert.match(attachmentError("sem-extensao", 10) ?? "", /não aceito/);
  assert.match(attachmentError("grande.pdf", 11 * 1024 * 1024) ?? "", /10 MB/);
  assert.match(attachmentError("vazio.txt", 0) ?? "", /vazio/);
});

test("nome do arquivo", () => {
  assert.equal(extensionOf("Foto.JPEG"), "jpeg");
  assert.equal(cleanFileName("C:\\Users\\ana\\Desktop\\erro: tela?.png"), "erro tela.png");
  assert.equal(cleanFileName("   "), "arquivo");
  const long = cleanFileName(`${"a".repeat(200)}.pdf`);
  assert.equal(long.length, 120);
  assert.ok(long.endsWith(".pdf"));
});

test("conteúdo bate com a extensão", () => {
  assert.equal(contentMatches("png", new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0])), true);
  assert.equal(contentMatches("png", new TextEncoder().encode("MZ fake")), false);
  assert.equal(contentMatches("pdf", new TextEncoder().encode("%PDF-1.7")), true);
  assert.equal(contentMatches("docx", new Uint8Array([0x50, 0x4b, 3, 4])), true);
  assert.equal(contentMatches("txt", new TextEncoder().encode("qualquer")), true);
});

test("tamanho legível e nome no download", () => {
  assert.equal(formatSize(500), "500 B");
  assert.equal(formatSize(2048), "2 KB");
  assert.equal(formatSize(1.5 * 1024 * 1024), "1,5 MB");
  assert.equal(contentDisposition("ação.pdf", true), "inline; filename=\"acao.pdf\"; filename*=UTF-8''a%C3%A7%C3%A3o.pdf");
});

test("comentário: imagens são reconhecidas pela extensão", () => {
  for (const name of ["a.png", "A.JPG", "foto.jpeg", "anim.gif", "x.webp"]) assert.equal(isImageName(name), true, name);
  for (const name of ["a.pdf", "a.svg", "a.html", "sem-extensao", "a.png.exe"]) assert.equal(isImageName(name), false, name);
});

test("comentário: limite de arquivos por comentário, contando os que já estão lá", () => {
  const files = (count: number) => Array.from({ length: count }, (_, index) => ({ name: `print${index}.png`, size: 1000 }));
  assert.equal(commentFilesProblem(files(MAX_ATTACHMENTS_PER_COMMENT)), null);
  assert.match(commentFilesProblem(files(MAX_ATTACHMENTS_PER_COMMENT + 1)) ?? "", /até 10 arquivos/);
  assert.match(commentFilesProblem(files(3), MAX_ATTACHMENTS_PER_COMMENT - 2) ?? "", /até 10 arquivos/);
  assert.equal(commentFilesProblem(files(2), MAX_ATTACHMENTS_PER_COMMENT - 2), null);
});

test("comentário: cada arquivo passa pelas mesmas regras dos anexos da demanda", () => {
  assert.match(commentFilesProblem([{ name: "programa.exe", size: 10 }]) ?? "", /programa\.exe: Tipo de arquivo não aceito/);
  assert.match(commentFilesProblem([{ name: "imagem.svg", size: 10 }]) ?? "", /não aceito/);
  assert.match(commentFilesProblem([{ name: "grande.png", size: 11 * 1024 * 1024 }]) ?? "", /grande\.png: O arquivo passa de 10 MB/);
  assert.match(commentFilesProblem([{ name: "vazio.png", size: 0 }]) ?? "", /vazio/);
  assert.equal(commentFilesProblem([{ name: "relatorio.xlsx", size: 5000 }, { name: "print.png", size: 5000 }]), null);
});

test("comentário: pode ir sem texto só quando leva arquivo", () => {
  assert.equal(canSendComment("", 0), false);
  assert.equal(canSendComment("   \n ", 0), false);
  assert.equal(canSendComment("", 1), true);
  assert.equal(canSendComment("Olá", 0), true);
});

test("redução de foto: só acima do tamanho e do lado máximo, nunca GIF", () => {
  const big = SHRINK_ABOVE_BYTES + 1;
  assert.equal(shrinkTarget("print.png", 1000, 4000, 3000), null, "arquivo pequeno vai como está");
  assert.equal(shrinkTarget("print.png", big, 1800, 1200), null, "lado já cabe");
  assert.equal(shrinkTarget("anim.gif", big, 4000, 3000), null, "GIF perderia a animação");
  assert.deepEqual(shrinkTarget("foto.jpg", big, 4000, 3000), { width: SHRINK_MAX_SIDE, height: 1500 });
  assert.deepEqual(shrinkTarget("foto.jpg", big, 3000, 4000), { width: 1500, height: SHRINK_MAX_SIDE });
  assert.equal(shrinkTarget("foto.jpg", big, 0, 0), null);
});
