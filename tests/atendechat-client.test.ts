import { test } from "node:test";
import assert from "node:assert/strict";
import { atendechatApiFromEnv, fetchAtendechatUsers, revokeSessions, type Fetcher } from "../app/atendechat-client.ts";
import { backoffMs, isStalled, revokeOutcome, STALL_AGE_MS } from "../app/atendechat-revocations.ts";

const SECRET = "k".repeat(40);
const api = { base: "http://localhost:8080", secret: SECRET };
const reply = (status: number, body: unknown): Fetcher => async () => new Response(JSON.stringify(body), { status });

test("cliente: configuração só com segredo de 32+ letras e endereço http(s) sem senha", () => {
  assert.deepEqual(atendechatApiFromEnv({ PORTAL_SSO_SECRET: SECRET, ATENDECHAT_API_URL: "http://localhost:8080/qualquer/coisa" }), api);
  assert.equal(atendechatApiFromEnv({ PORTAL_SSO_SECRET: "curto", ATENDECHAT_API_URL: "http://localhost:8080" }), null);
  assert.equal(atendechatApiFromEnv({ PORTAL_SSO_SECRET: SECRET, ATENDECHAT_API_URL: "ftp://x" }), null);
  assert.equal(atendechatApiFromEnv({ PORTAL_SSO_SECRET: SECRET, ATENDECHAT_API_URL: "http://a:b@x" }), null);
  assert.equal(atendechatApiFromEnv({ PORTAL_SSO_SECRET: SECRET }), null);
});

test("cliente: revogar manda o segredo no cabeçalho, sem redirecionar, e interpreta a resposta", async () => {
  let seen: { url: string; init: RequestInit } | null = null;
  const spy: Fetcher = async (url, init) => { seen = { url, init }; return new Response(JSON.stringify({ ok: true }), { status: 200 }); };
  assert.deepEqual(await revokeSessions(api, { userId: 7, scope: "sso", requestId: 3 }, 1000, spy), { kind: "ok" });
  assert.equal(seen!.url, "http://localhost:8080/portal/revoke");
  assert.equal((seen!.init.headers as Record<string, string>).Authorization, `Bearer ${SECRET}`);
  assert.equal(seen!.init.redirect, "manual");
  assert.deepEqual(JSON.parse(String(seen!.init.body)), { userId: 7, scope: "sso", requestId: 3 });
  assert.deepEqual(await revokeSessions(api, { userId: 7, scope: "all" }, 1000, reply(404, {})), { kind: "gone" });
  assert.equal((await revokeSessions(api, { userId: 7, scope: "sso" }, 1000, reply(401, {}))).kind, "config");
  assert.equal((await revokeSessions(api, { userId: 7, scope: "sso" }, 1000, reply(503, {}))).kind, "config");
  assert.equal((await revokeSessions(api, { userId: 7, scope: "sso" }, 1000, reply(500, {}))).kind, "unavailable");
  assert.equal((await revokeSessions(api, { userId: 7, scope: "sso" }, 1000, reply(200, { ok: false }))).kind, "unavailable");
  const down: Fetcher = async () => { throw new Error("ECONNREFUSED"); };
  assert.equal((await revokeSessions(api, { userId: 7, scope: "sso" }, 1000, down)).kind, "unavailable");
  assert.equal((await revokeSessions(null, { userId: 7, scope: "sso" })).kind, "config");
});

test("cliente: lista de usuários ignora itens fora do contrato e trata falhas", async () => {
  const ok = await fetchAtendechatUsers(api, undefined, 1000, reply(200, { users: [{ id: 1, name: "Ana", email: "a@x", profile: "admin" }, { id: "x" }, { id: -2 }] }));
  assert.deepEqual(ok, { kind: "ok", users: [{ id: 1, name: "Ana", email: "a@x", profile: "admin" }] });
  assert.equal((await fetchAtendechatUsers(api, 5, 1000, reply(401, {}))).kind, "config");
  assert.equal((await fetchAtendechatUsers(api, 5, 1000, reply(200, {}))).kind, "unavailable");
  const down: Fetcher = async () => { throw new Error("x"); };
  assert.equal((await fetchAtendechatUsers(api, 5, 1000, down)).kind, "unavailable");
});

test("revogações: espera cresce de 30 s até 1 h", () => {
  const fixed = () => 0.5;
  assert.equal(backoffMs(1, fixed), 30000);
  assert.equal(backoffMs(2, fixed), 60000);
  assert.equal(backoffMs(3, fixed), 120000);
  assert.equal(backoffMs(30, fixed), 3600000);
  assert.ok(backoffMs(1, () => 0) >= 27000 && backoffMs(1, () => 1) <= 33000);
});

test("revogações: fica parada com 8 tentativas ou 1 hora", () => {
  const now = Date.parse("2026-12-09T12:00:00Z");
  const row = (attempts: number, createdAt: string, status = "pending") => ({ status, attempts, createdAt });
  assert.equal(isStalled(row(7, "2026-12-09T11:30:00Z"), now), false);
  assert.equal(isStalled(row(8, "2026-12-09T11:59:00Z"), now), true);
  assert.equal(isStalled(row(1, new Date(now - STALL_AGE_MS).toISOString()), now), true);
  assert.equal(isStalled(row(20, "2026-12-09T00:00:00Z", "done"), now), false);
  assert.equal(revokeOutcome(200, { ok: true }).kind, "ok");
});
