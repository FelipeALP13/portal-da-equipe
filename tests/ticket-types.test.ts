import { test } from "node:test";
import assert from "node:assert/strict";
import { canUseType, DEFAULT_TYPE_RULES, mergeTypeRules, parseTypeRules, selectableTypes, typeLabels } from "../app/ticket-types.ts";

const key = () => "c_abc12345";

test("tipos: sem nada salvo, os cinco de sempre", () => {
  assert.deepEqual(parseTypeRules(""), DEFAULT_TYPE_RULES);
  assert.deepEqual(parseTypeRules("{}").map((rule) => rule.label), ["Bug", "Dúvida", "Melhoria", "Acesso", "Outro"]);
});

test("tipos: dúvida nunca desativa e chave estranha é ignorada", () => {
  const rules = parseTypeRules(JSON.stringify([{ key: "question", active: false }, { key: "bug", label: "Erro", active: false }, { key: "c_xyz12345", label: "Instalação" }, { key: "../x", label: "x" }]));
  assert.deepEqual(rules.map((rule) => [rule.key, rule.label, rule.active]).slice(0, 2), [["bug", "Erro", false], ["question", "Dúvida", true]]);
  assert.equal(rules.length, 6);
});

test("tipos: criar e renomear sem perder nenhum", () => {
  const merged = mergeTypeRules(DEFAULT_TYPE_RULES, [{ key: "bug", label: "Falha", active: true }, { key: "", label: "Instalação", active: true }], key);
  assert.ok("rules" in merged);
  assert.equal(merged.rules.length, 6);
  assert.equal(typeLabels(merged.rules).bug, "Falha");
  assert.equal(typeLabels(merged.rules).c_abc12345, "Instalação");
  // Enviar lista vazia não apaga nada.
  assert.deepEqual(mergeTypeRules(merged.rules, [], key), { rules: merged.rules });
});

test("tipos: nome vazio, repetido ou desativar o padrão é recusado", () => {
  const error = (input: unknown) => { const result = mergeTypeRules(DEFAULT_TYPE_RULES, input, key); return "error" in result ? result.error : ""; };
  assert.match(error([{ key: "bug", label: "  " }]), /nome/);
  assert.match(error([{ key: "", label: "duvida" }]), /dois tipos/);
  assert.match(error([{ key: "question", label: "Dúvida", active: false }]), /desativado/);
  assert.match(error("x"), /inválidos/);
});

test("tipos: desativado não vale para chamado novo, mas continua no antigo", () => {
  const rules = parseTypeRules(JSON.stringify([{ key: "access", active: false }]));
  assert.equal(canUseType(rules, "access"), false);
  assert.equal(canUseType(rules, "bug"), true);
  assert.equal(selectableTypes(rules).some((rule) => rule.key === "access"), false);
  assert.equal(selectableTypes(rules, "access").some((rule) => rule.key === "access"), true);
  assert.equal(typeLabels(rules).access, "Acesso");
});
