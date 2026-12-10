import { test } from "node:test";
import assert from "node:assert/strict";
import { canIssueSso, hashSsoCode, isSsoCodeShape, newSsoCode, positiveInt, sharedSecretMatches, SSO_CODE_TTL_MS, ssoCodeExpiry, type SsoContext } from "../app/atendechat-sso.ts";

const NOW = Date.parse("2026-12-09T12:00:00Z");
const base = (extra: Partial<SsoContext> = {}): SsoContext => ({
  member: { active: true, role: "member", teamIds: [] },
  config: { url: "http://localhost:3000/", access: "all", teamIds: [] },
  link: { atendechatUserId: 7 },
  pendingRevocation: false,
  now: NOW,
  ...extra,
});
const session = (extra = {}) => ({ memberId: 1, createdAt: "2026-12-09T10:00:00Z", expiresAt: "2027-01-08T10:00:00Z", lastSeenAt: "2026-12-09T11:50:00Z", ...extra });

test("sso: código tem 64 letras hex, é único e só o resumo é guardado", async () => {
  const a = newSsoCode(), b = newSsoCode();
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.notEqual(a, b);
  assert.equal(isSsoCodeShape(a), true);
  for (const bad of ["", "abc", a.toUpperCase(), `${a}0`, null, 5, undefined]) assert.equal(isSsoCodeShape(bad), false);
  const hash = await hashSsoCode(a);
  assert.match(hash, /^[0-9a-f]{64}$/);
  assert.notEqual(hash, a);
  assert.equal(hash, await hashSsoCode(a));
});

test("sso: o código vale 60 segundos", () => {
  assert.equal(SSO_CODE_TTL_MS, 60000);
  assert.equal(Date.parse(ssoCodeExpiry(NOW)) - NOW, 60000);
});

test("sso: emite para pessoa ativa, com acesso, com vínculo e sem pendência", () => {
  assert.deepEqual(canIssueSso(base({ session: session() }), 1), { ok: true });
});

test("sso: recusa cada condição que falta", () => {
  const reason = (c: SsoContext, id = 1) => { const r = canIssueSso(c, id); return r.ok ? "ok" : r.reason; };
  assert.equal(reason(base({ config: { url: "", access: "all", teamIds: [] } })), "not_configured");
  assert.equal(reason(base({ member: null })), "member_inactive");
  assert.equal(reason(base({ member: { active: false, role: "admin", teamIds: [] } })), "member_inactive");
  assert.equal(reason(base({ config: { url: "http://x/", access: "admin", teamIds: [] } })), "no_access");
  assert.equal(reason(base({ config: { url: "http://x/", access: "teams", teamIds: [4] }, member: { active: true, role: "member", teamIds: [5] } })), "no_access");
  assert.equal(reason(base({ link: null })), "no_link");
  assert.equal(reason(base({ pendingRevocation: true })), "pending_revocation");
  assert.equal(reason(base({ expectedAtendechatUserId: 8 })), "link_mismatch");
});

test("sso: sessão do Portal inexistente, vencida, parada ou de outra pessoa recusa", () => {
  const reason = (s: SsoContext["session"]) => { const r = canIssueSso(base({ session: s }), 1); return r.ok ? "ok" : r.reason; };
  assert.equal(reason(null), "session_invalid");
  assert.equal(reason(session({ expiresAt: "2026-12-09T11:00:00Z" })), "session_invalid");
  assert.equal(reason(session({ lastSeenAt: "2026-12-08T10:00:00Z" })), "session_invalid");
  assert.equal(reason(session({ memberId: 2 })), "session_invalid");
  assert.equal(reason(session()), "ok");
});

test("sso: com vínculo igual ao esperado, passa", () => {
  assert.deepEqual(canIssueSso(base({ expectedAtendechatUserId: 7, session: session() }), 1), { ok: true });
});

test("sso: segredo compartilhado (Bearer), mínimo de 32 letras e comparação exata", async () => {
  const secret = "s".repeat(40);
  assert.equal(await sharedSecretMatches(`Bearer ${secret}`, secret), true);
  assert.equal(await sharedSecretMatches(`Bearer ${secret}x`, secret), false);
  assert.equal(await sharedSecretMatches(`bearer ${secret}`, secret), false);
  assert.equal(await sharedSecretMatches(secret, secret), false);
  assert.equal(await sharedSecretMatches(`Bearer ${secret} extra`, secret), false);
  assert.equal(await sharedSecretMatches(null, secret), false);
  assert.equal(await sharedSecretMatches("Bearer curto", "curto"), false);
  assert.equal(await sharedSecretMatches(`Bearer ${secret}`, undefined), false);
});

test("sso: números de fora só valem inteiros positivos", () => {
  assert.equal(positiveInt(5), 5);
  assert.equal(positiveInt("12"), 12);
  for (const bad of [0, -1, 1.5, "1.5", "abc", "", null, undefined, "1e3", 2 ** 60, {}, [1]]) assert.equal(positiveInt(bad), null);
});
