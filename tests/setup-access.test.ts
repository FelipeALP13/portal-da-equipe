import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { setupAllowed } from "../app/auth-policy.ts";

const token = "codigo-de-instalacao-de-teste-123456";

test("primeiro administrador só com o código de instalação certo", async () => {
  assert.equal(await setupAllowed({ devLocal: false, expected: token, given: token }), true);
  assert.equal(await setupAllowed({ devLocal: false, expected: token, given: "" }), false);
  assert.equal(await setupAllowed({ devLocal: false, expected: token, given: `${token}x` }), false);
});

test("sem código definido (ou curto demais), ninguém cria o administrador no Portal publicado", async () => {
  assert.equal(await setupAllowed({ devLocal: false, expected: "", given: "" }), false);
  assert.equal(await setupAllowed({ devLocal: false, expected: "curto", given: "curto" }), false);
});

test("a rota de login não confia em identidade vinda de cabeçalho", () => {
  const route = readFileSync(new URL("../app/api/auth/route.ts", import.meta.url), "utf8");
  assert.doesNotMatch(route, /getChatGPTUser|oai-authenticated/);
});
