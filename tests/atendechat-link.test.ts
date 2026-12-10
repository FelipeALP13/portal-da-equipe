import { test } from "node:test";
import assert from "node:assert/strict";
import { atendechatFeatureOn, canOpenAtendechat, canTestFromServer, hostLabel, judgeTest, parseAccess, parseAtendechatUrl, parseTeamIds, parseTestResult } from "../app/atendechat-link.ts";

test("atendechat: aceita endereço com ou sem https e tira o trecho #", () => {
  assert.equal(parseAtendechatUrl("https://atendimento.exemplo.com.br/").url, "https://atendimento.exemplo.com.br/");
  assert.equal(parseAtendechatUrl("atendimento.exemplo.com.br").url, "https://atendimento.exemplo.com.br/");
  assert.equal(parseAtendechatUrl("http://192.168.0.10:8080/app#x").url, "http://192.168.0.10:8080/app");
});

test("atendechat: recusa o que não é um endereço seguro", () => {
  for (const bad of ["", "   ", "javascript:alert(1)", "ftp://exemplo.com", "https://ana:senha@exemplo.com", "data:text/html,x", `https://${"a".repeat(300)}.com`]) {
    assert.ok(parseAtendechatUrl(bad).error, `deveria recusar: ${bad.slice(0, 30)}`);
  }
});

test("atendechat: quem vê o item do menu", () => {
  const base = { url: "https://a.exemplo.com.br/", access: "all" as const, teamIds: [] as number[] };
  const admin = { role: "admin", teamIds: [] }, member = { role: "member", teamIds: [2] }, viewer = { role: "viewer", teamIds: [] };
  assert.equal(canOpenAtendechat({ ...base, url: "" }, admin), false);
  assert.equal(canOpenAtendechat(base, viewer), true);
  assert.equal(canOpenAtendechat({ ...base, access: "admin" }, member), false);
  assert.equal(canOpenAtendechat({ ...base, access: "admin" }, admin), true);
  assert.equal(canOpenAtendechat({ ...base, access: "teams", teamIds: [2, 5] }, member), true);
  assert.equal(canOpenAtendechat({ ...base, access: "teams", teamIds: [5] }, member), false);
  assert.equal(canOpenAtendechat({ ...base, access: "teams", teamIds: [5] }, admin), true);
});

test("atendechat: lê o modo de acesso e os times", () => {
  assert.equal(parseAccess("admin"), "admin");
  assert.equal(parseAccess("qualquer"), "all");
  assert.deepEqual(parseTeamIds("3, 5,3,x,-1,0"), [3, 5]);
  assert.deepEqual(parseTeamIds([4, "4", 9]), [4, 9]);
});

test("atendechat: o teste só vale para endereço público na porta padrão", () => {
  assert.equal(canTestFromServer("https://atendimento.exemplo.com.br/"), true);
  assert.equal(canTestFromServer("http://192.168.0.10/"), false);
  assert.equal(canTestFromServer("https://atendimento.exemplo.com.br:8443/"), false);
  assert.equal(canTestFromServer("http://localhost:3000/"), false);
});

test("atendechat: julga a resposta do teste", () => {
  const at = "2026-12-09T12:00:00.000Z";
  assert.equal(judgeTest(200, 120, at).ok, true);
  assert.equal(judgeTest(302, 80, at).ok, true);
  assert.equal(judgeTest(401, 90, at).ok, true);
  assert.equal(judgeTest(404, 90, at).ok, false);
  assert.equal(judgeTest(502, 90, at).ok, false);
  assert.equal(judgeTest(null, 8000, at).ok, false);
  assert.match(judgeTest(null, 8000, at).message, /fora do ar/);
});

test("atendechat: lê o resultado guardado e ignora lixo", () => {
  const saved = JSON.stringify(judgeTest(200, 50, "2026-12-09T12:00:00.000Z"));
  assert.equal(parseTestResult(saved)?.ok, true);
  assert.equal(parseTestResult("não é json"), null);
  assert.equal(parseTestResult(JSON.stringify({ ok: true })), null);
  assert.equal(parseTestResult(null), null);
});

test("atendechat: auditoria guarda só o site, sem caminho", () => {
  assert.equal(hostLabel("https://atendimento.exemplo.com.br/login?token=abc"), "atendimento.exemplo.com.br");
  assert.equal(hostLabel("lixo"), "");
});

test("atendechat: o interruptor só liga com o texto true (qualquer outra coisa deixa desligado)", () => {
  assert.equal(atendechatFeatureOn("true"), true);
  assert.equal(atendechatFeatureOn(" TRUE "), true);
  for (const value of [undefined, null, "", "false", "0", "1", "sim", 1]) assert.equal(atendechatFeatureOn(value), false);
});
