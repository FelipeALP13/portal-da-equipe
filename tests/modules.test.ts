import assert from "node:assert/strict";
import test from "node:test";
import { ALL_MODULES, NEW_INSTALL_MODULES, parseModules } from "../app/modules.ts";

test("quem já usava o Portal continua com tudo ligado", () => {
  assert.deepEqual(parseModules(null), ALL_MODULES);
  assert.deepEqual(parseModules(""), ALL_MODULES);
  assert.deepEqual(parseModules("isto não é json"), ALL_MODULES);
});

test("o que foi desligado fica desligado", () => {
  assert.deepEqual(parseModules(JSON.stringify(NEW_INSTALL_MODULES)), { copa: false, maintenance: false });
  assert.deepEqual(parseModules('{"copa":false}'), { copa: false, maintenance: true });
});
