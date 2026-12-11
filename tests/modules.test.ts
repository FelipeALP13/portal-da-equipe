import assert from "node:assert/strict";
import test from "node:test";
import { ALL_MODULES, NEW_INSTALL_MODULES, parseModules } from "../app/modules.ts";

test("quem já usava o Portal continua com tudo ligado", () => {
  assert.deepEqual(parseModules(null), ALL_MODULES);
  assert.deepEqual(parseModules(""), ALL_MODULES);
  assert.deepEqual(parseModules("isto não é json"), ALL_MODULES);
});

test("o que foi desligado fica desligado", () => {
  assert.deepEqual(parseModules(JSON.stringify(NEW_INSTALL_MODULES)), { copa: false, maintenance: false, planning: false });
  assert.deepEqual(parseModules('{"copa":false}'), { copa: false, maintenance: true, planning: false });
});

test("Planejamento Anual nasce desligado, mesmo para quem já usava o Portal, e só liga quando está escrito", () => {
  assert.equal(ALL_MODULES.planning, false);
  assert.equal(NEW_INSTALL_MODULES.planning, false);
  assert.equal(parseModules(null).planning, false);
  assert.equal(parseModules("isto não é json").planning, false);
  assert.equal(parseModules('{"copa":true,"maintenance":true}').planning, false, "gravação antiga, sem o campo");
  assert.equal(parseModules('{"planning":true}').planning, true);
  for (const value of ["true", 1, "sim", null]) assert.equal(parseModules(JSON.stringify({ planning: value })).planning, false, String(value));
});
