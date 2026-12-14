import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanReport, reportImageProblem, sortReports, MAX_REPORT_IMAGE_BYTES, MAX_REPORT_IMAGES, MAX_REPORT_TOTAL_BYTES } from "../app/portal-reports.ts";

test("relato: limpa o texto e exige um título", () => {
  const { report, error } = cleanReport({ kind: "idea", title: "  Botão   cortado  ", details: "linha 1\r\n\n\n\nlinha 2  ", screen: "Demandas" });
  assert.equal(error, null);
  assert.equal(report.kind, "idea");
  assert.equal(report.title, "Botão cortado");
  assert.equal(report.details, "linha 1\n\nlinha 2", "sem linhas em branco sobrando");
  assert.equal(cleanReport({ title: "ab" }).error !== null, true, "título curto demais");
  assert.equal(cleanReport({ kind: "hack", title: "Tela branca" }).report.kind, "bug", "tipo desconhecido vira erro");
});

test("relato: abertos primeiro (mais antigos no topo), depois os decididos mais recentes", () => {
  const rows = [
    { id: 1, status: "done" as const, createdAt: "2026-11-01", updatedAt: "2026-11-03" },
    { id: 2, status: "open" as const, createdAt: "2026-11-05", updatedAt: "2026-11-05" },
    { id: 3, status: "doing" as const, createdAt: "2026-11-02", updatedAt: "2026-11-06" },
    { id: 4, status: "declined" as const, createdAt: "2026-11-01", updatedAt: "2026-11-07" },
  ];
  assert.deepEqual(sortReports(rows).map((row) => row.id), [3, 2, 4, 1]);
});

test("relato: prints têm limite de formato, tamanho, quantidade e total", () => {
  const empty = { count: 0, bytes: 0 };
  for (const name of ["tela.png", "Tela.JPG", "a.jpeg", "b.gif", "c.webp"]) assert.equal(reportImageProblem(name, 1000, empty), null, name);
  assert.match(reportImageProblem("virus.exe", 1000, empty) ?? "", /PNG, JPG/);
  assert.match(reportImageProblem("desenho.svg", 1000, empty) ?? "", /PNG, JPG/);
  assert.match(reportImageProblem("vazio.png", 0, empty) ?? "", /vazio/);
  assert.equal(reportImageProblem("no-limite.png", MAX_REPORT_IMAGE_BYTES, empty), null);
  assert.match(reportImageProblem("grande.png", MAX_REPORT_IMAGE_BYTES + 1, empty) ?? "", /grande\.png: a imagem passa de 8 MB/);
  assert.match(reportImageProblem("sexta.png", 10, { count: MAX_REPORT_IMAGES, bytes: 50 }) ?? "", /até 5 imagens/);
  assert.match(reportImageProblem("soma.png", 2, { count: 2, bytes: MAX_REPORT_TOTAL_BYTES - 1 }) ?? "", /20 MB/);
});
