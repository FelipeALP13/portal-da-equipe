import { test } from "node:test";
import assert from "node:assert/strict";
import { canSeeSystemLogin, filterSystems, systemLinkError } from "../app/systems.ts";

test("sistemas: só endereço http(s), sem usuário e senha dentro", () => {
  assert.equal(systemLinkError("https://exemplo.test/login"), null);
  assert.equal(systemLinkError("http://192.168.0.10:8080/"), null, "rede interna vale: quem abre é o navegador da pessoa");
  for (const bad of ["", "exemplo.test", "javascript:alert(1)", "data:text/html,x", "ftp://x.test", "https://ana:senha@exemplo.test"]) assert.notEqual(systemLinkError(bad), null, bad);
});

test("sistemas: quem vê o acesso", () => {
  assert.equal(canSeeSystemLogin({ role: "admin", teamIds: [] }, []), true);
  assert.equal(canSeeSystemLogin({ role: "member", teamIds: [2] }, [1, 2]), true);
  assert.equal(canSeeSystemLogin({ role: "member", teamIds: [3] }, [1, 2]), false);
  assert.equal(canSeeSystemLogin({ role: "member", teamIds: [1] }, []), false, "sem time autorizado, só administrador");
  assert.equal(canSeeSystemLogin({ role: "viewer", teamIds: [1] }, [1]), false);
});

test("sistemas: busca, filtros e inativos", () => {
  const base = { description: "", url: "https://x.test", ownerName: "", kind: "use" as const, active: true };
  const list = [{ ...base, name: "Financeiro", category: "Gestão" }, { ...base, name: "Agenda", category: "Clínica", kind: "support" as const }, { ...base, name: "Antigo", category: "Gestão", active: false }];
  const none = { search: "", category: "", kind: "" as const, inactive: false };
  assert.deepEqual(filterSystems(list, none).map((entry) => entry.name), ["Financeiro", "Agenda"]);
  assert.deepEqual(filterSystems(list, { ...none, search: "gestao", inactive: true }).map((entry) => entry.name), ["Financeiro", "Antigo"]);
  assert.deepEqual(filterSystems(list, { ...none, kind: "support" }).map((entry) => entry.name), ["Agenda"]);
});
