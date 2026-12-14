import assert from "node:assert/strict";
import test from "node:test";
import { planImport, readPlanSheet } from "../app/planning-import.ts";
import { planDueStage } from "../app/planning.ts";

const context = { teams: [{ id: 1, name: "Suporte" }], people: [{ id: 7, name: "Ana Souza", email: "ana@exemplo.test" }], objectives: [], initiatives: [], items: [] };
const header = ["Objetivo", "Time", "Iniciativa", "Responsável", "Início", "Prazo", "Item do checklist"];

test("lê a planilha pelos títulos e pula linhas vazias", () => {
  const { rows, error } = readPlanSheet([header, ["Atender melhor", "suporte", "Treinar", "ana souza", "", "31/03/2027", "Roteiro"], ["", "", "", "", "", "", ""]]);
  assert.equal(error, null);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].line, 2);
  assert.match(readPlanSheet([["Nome"]]).error!, /colunas/);
  assert.match(readPlanSheet([header]).error!, /linhas/);
});

test("junta os itens no mesmo objetivo e iniciativa, sem duplicar", () => {
  const { rows } = readPlanSheet([header, ["Atender melhor", "Suporte", "Treinar", "Ana Souza", "", "31/03/2027", "Roteiro"], ["atender  melhor", "", "Treinar", "", "", "", "Primeira turma"], ["Atender melhor", "", "Treinar", "", "", "", "Roteiro"]]);
  const plan = planImport(rows, context);
  assert.deepEqual(plan.errors, []);
  assert.deepEqual(plan.summary, { objectives: 1, initiatives: 1, items: 2 });
  assert.equal(plan.steps[0].initiative!.ownerId, 7);
  assert.equal(plan.steps[0].initiative!.dueDate, "2027-03-31");
  assert.equal(plan.steps[0].objective.teamId, 1);
  // O que já está no banco não é criado de novo.
  const again = planImport(rows, { ...context, objectives: [{ id: 3, title: "Atender melhor" }], initiatives: [{ id: 9, objectiveId: 3, title: "Treinar" }], items: [{ initiativeId: 9, text: "Roteiro" }] });
  assert.deepEqual(again.summary, { objectives: 0, initiatives: 0, items: 1 });
});

test("aponta a linha com time, pessoa ou data que não existem", () => {
  const { rows } = readPlanSheet([header, ["A", "Vendas", "Fazer", "Zé", "", "31/02/2027", ""]]);
  const plan = planImport(rows, context);
  assert.equal(plan.errors.length, 1);
  assert.match(plan.errors[0].message, /Time não encontrado.*Responsável não encontrado.*Prazo inválido/);
});

test("aviso de prazo: até 7 dias antes e depois de vencido", () => {
  assert.equal(planDueStage({ status: "in_progress", dueDate: "2027-01-20" }, "2027-01-10"), null);
  assert.equal(planDueStage({ status: "not_started", dueDate: "2027-01-17" }, "2027-01-10"), "soon");
  assert.equal(planDueStage({ status: "in_progress", dueDate: "2027-01-10" }, "2027-01-10"), "soon");
  assert.equal(planDueStage({ status: "in_progress", dueDate: "2027-01-09" }, "2027-01-10"), "late");
  assert.equal(planDueStage({ status: "done", dueDate: "2027-01-01" }, "2027-01-10"), null);
  assert.equal(planDueStage({ status: "in_progress", dueDate: null }, "2027-01-10"), null);
});
