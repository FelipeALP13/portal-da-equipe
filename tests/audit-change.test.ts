import { test } from "node:test";
import assert from "node:assert/strict";
import { auditChange, auditRows } from "../app/audit-change.ts";

test("auditoria: guarda só o que mudou", () => {
  const change = auditChange({ Nome: "Ana", Perfil: "Membro", Ativo: true }, { Nome: "Ana", Perfil: "Administrador", Ativo: false });
  assert.deepEqual(auditRows(change.before, change.after), [{ field: "Perfil", before: "Membro", after: "Administrador" }, { field: "Ativo", before: "Sim", after: "Não" }]);
  assert.deepEqual(auditChange({ Nome: "Ana" }, { Nome: "Ana" }), { before: "", after: "" });
});

test("auditoria: senhas, chaves e tokens nunca entram", () => {
  const change = auditChange(null, { Nome: "Conta", Senha: "x", "Chave de API": "y", apiToken: "z", passwordHash: "w" });
  assert.equal(change.after, JSON.stringify({ Nome: "Conta" }));
});

test("auditoria: criação só tem depois, exclusão só tem antes", () => {
  assert.equal(auditChange(null, { Nome: "Time" }).before, "");
  assert.equal(auditChange({ Nome: "Time" }, null).after, "");
  assert.deepEqual(auditRows("lixo", ""), []);
});
