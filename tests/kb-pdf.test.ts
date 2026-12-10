import { test } from "node:test";
import assert from "node:assert/strict";
import { buildPdfBody, isPdfBytes, PDF_BODY_LIMIT, pdfFileName, pdfProblem, splitPdfPages } from "../app/kb-pdf.ts";

const bytes = (text: string) => new TextEncoder().encode(text);

test("pdf: reconhece o cabeçalho e recusa o resto", () => {
  assert.equal(isPdfBytes(bytes("%PDF-1.7\n...")), true);
  assert.equal(isPdfBytes(bytes("<html>%PDF</html>")), false);
  assert.equal(isPdfBytes(bytes("MZ\x90\x00 programa")), false);
  assert.equal(isPdfBytes(new Uint8Array()), false);
});

test("pdf: nome sem caminho nem símbolos, sempre .pdf", () => {
  assert.equal(pdfFileName("C:\\Users\\Ana\\Manual de Uso.pdf"), "Manual de Uso.pdf");
  assert.equal(pdfFileName("../../etc/passwd"), "passwd.pdf");
  assert.equal(pdfFileName('a"b<c>.PDF'), "a b c .PDF");
  assert.equal(pdfFileName(""), "documento.pdf");
});

test("pdf: recusa tipo errado, vazio, grande e falso", () => {
  const ok = { name: "a.pdf", type: "application/pdf", size: 100, bytes: bytes("%PDF-1.4") };
  assert.equal(pdfProblem(ok), "");
  assert.match(pdfProblem({ ...ok, name: "a.exe", type: "application/octet-stream" }), /Envie um arquivo PDF/);
  assert.match(pdfProblem({ ...ok, size: 0 }), /vazio/);
  assert.match(pdfProblem({ ...ok, size: 11 * 1024 * 1024 }), /até 10 MB/);
  assert.match(pdfProblem({ ...ok, bytes: bytes("<script>alert(1)</script>") }), /não é um PDF válido/);
});

test("pdf: texto por página com marcador, pulando páginas vazias, e volta a dividir", () => {
  const { body, truncated, pagesWithText } = buildPdfBody(["Primeira  página\n\n\n\ncom texto", "   ", "Terceira"]);
  assert.equal(truncated, false);
  assert.equal(pagesWithText, 2);
  assert.match(body, /=== Página 1 ===\nPrimeira página\n\ncom texto/);
  assert.equal(body.includes("Página 2"), false);
  assert.deepEqual(splitPdfPages(body).map((p) => p.page), [1, 3]);
  assert.equal(splitPdfPages(body)[1].text, "Terceira");
});

test("pdf: PDF só de imagem vira texto vazio; PDF enorme é cortado no limite", () => {
  assert.equal(buildPdfBody(["", " ", "\n"]).body, "");
  const long = buildPdfBody(Array.from({ length: 200 }, () => "palavra ".repeat(200)));
  assert.equal(long.truncated, true);
  assert.ok(long.body.length <= PDF_BODY_LIMIT);
});
