// Banco de verdade (node:sqlite) com a migração 0053: lote atômico, índice parcial, reserva, uso único.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import {
  consumeCode, decideSso, dueRevocationIds, hasPendingRevocation, insertCodeStatement, linkStatement, listRevocations, markStalled, processRevocation,
  relinkStatements, resolveManually, retryDueRevocations, revocationStatements, unlinkStatements, type RevokeClient, type SqlDb, type SqlStatement,
} from "../app/atendechat-store.ts";
import type { RevokeOutcome } from "../app/atendechat-revocations.ts";

const T0 = Date.parse("2026-12-09T12:00:00Z");
const iso = (ms: number) => new Date(ms).toISOString();

function makeDb() {
  const raw = new DatabaseSync(":memory:");
  raw.exec("PRAGMA foreign_keys = ON");
  raw.exec(`CREATE TABLE members (id integer primary key autoincrement, name text not null, role text not null default 'member', active integer not null default 1);
    CREATE TABLE team_members (team_id integer not null, member_id integer not null references members(id) on delete cascade);
    CREATE TABLE sessions (id integer primary key autoincrement, member_id integer not null references members(id) on delete cascade, created_at text not null, expires_at text not null, last_seen_at text);
    CREATE TABLE app_settings (key text primary key, value text not null default '');`);
  for (const part of readFileSync(new URL("../drizzle/0053_atendechat_sso.sql", import.meta.url), "utf8").split("--> statement-breakpoint")) raw.exec(part);
  const sql: SqlDb = {
    async all<T>(text: string, params: unknown[] = []) { return raw.prepare(text).all(...(params as never[])) as T[]; },
    async run(text: string, params: unknown[] = []) { return { changes: Number(raw.prepare(text).run(...(params as never[])).changes) }; },
    async batch(statements: SqlStatement[]) {
      raw.exec("BEGIN");
      try { for (const item of statements) raw.prepare(item.sql).run(...(item.params as never[])); raw.exec("COMMIT"); } catch (error) { raw.exec("ROLLBACK"); throw error; }
    },
  };
  raw.exec(`INSERT INTO members (name) VALUES ('Ana Souza'), ('Bia Lima'), ('Caio Reis');
    INSERT INTO app_settings (key, value) VALUES ('atendechat_url', 'http://localhost:3000/'), ('atendechat_access', 'all');
    INSERT INTO sessions (member_id, created_at, expires_at, last_seen_at) VALUES (1, '${iso(T0 - 3600000)}', '${iso(T0 + 86400000)}', '${iso(T0 - 60000)}');`);
  return { raw, sql };
}
const count = (raw: DatabaseSync, table: string, where = "1=1") => Number((raw.prepare(`SELECT count(*) AS n FROM ${table} WHERE ${where}`).get() as { n: number }).n);
const client = (outcomes: RevokeOutcome[], calls: unknown[] = []): RevokeClient => ({ async revoke(input) { calls.push(input); return outcomes.shift() ?? { kind: "ok" }; } });

test("migração 0053 cria as três tabelas e o índice parcial", () => {
  const { raw } = makeDb();
  const names = (raw.prepare("SELECT name FROM sqlite_master WHERE name LIKE 'atendechat_%'").all() as { name: string }[]).map((row) => row.name);
  for (const name of ["atendechat_links", "atendechat_sso_codes", "atendechat_revocations", "atendechat_revocations_pending_user", "atendechat_links_member_unique", "atendechat_links_user_unique"]) assert.ok(names.includes(name), name);
});

test("vínculo: uma pessoa, um usuário (únicos nos dois lados)", async () => {
  const { sql } = makeDb();
  await sql.batch([linkStatement(1, { id: 7, name: "Ana no chat" }, "Admin", T0)]);
  await assert.rejects(sql.batch([linkStatement(1, { id: 8, name: "Outro" }, "Admin", T0)]));
  await assert.rejects(sql.batch([linkStatement(2, { id: 7, name: "Ana no chat" }, "Admin", T0)]));
});

test("desvincular: guarda o usuário antigo, apaga códigos e vínculo no mesmo lote", async () => {
  const { sql, raw } = makeDb();
  await sql.batch([linkStatement(1, { id: 7, name: "Ana" }, "Admin", T0), insertCodeStatement({ codeHash: "h1", memberId: 1, sessionId: 1, atendechatUserId: 7, now: T0, expiresAt: iso(T0 + 60000) })]);
  await sql.batch(unlinkStatements(1, "Admin", T0));
  assert.equal(count(raw, "atendechat_links"), 0);
  assert.equal(count(raw, "atendechat_sso_codes"), 0);
  const row = raw.prepare("SELECT atendechat_user_id AS u, reason, status, scope, member_name AS n FROM atendechat_revocations").get() as Record<string, unknown>;
  assert.deepEqual({ ...row }, { u: 7, reason: "unlinked", status: "pending", scope: "sso", n: "Ana Souza" });
});

test("trocar: revoga o usuário antigo e o vínculo passa a apontar para o novo", async () => {
  const { sql, raw } = makeDb();
  await sql.batch([linkStatement(1, { id: 7, name: "Ana" }, "Admin", T0)]);
  await sql.batch(relinkStatements(1, { id: 9, name: "Ana nova" }, "Admin", T0));
  assert.equal((raw.prepare("SELECT atendechat_user_id AS u FROM atendechat_links WHERE member_id = 1").get() as { u: number }).u, 9);
  assert.equal((raw.prepare("SELECT atendechat_user_id AS u, reason FROM atendechat_revocations").get() as { u: number }).u, 7);
});

test("lote atômico: falha no meio não muda nada (vínculo, códigos e pendência)", async () => {
  const { sql, raw } = makeDb();
  await sql.batch([linkStatement(1, { id: 7, name: "Ana" }, "Admin", T0), linkStatement(2, { id: 8, name: "Bia" }, "Admin", T0),
    insertCodeStatement({ codeHash: "h1", memberId: 1, sessionId: 1, atendechatUserId: 7, now: T0, expiresAt: iso(T0 + 60000) })]);
  // Trocar a Ana para o usuário 8 (da Bia) viola a unicidade na última instrução do lote.
  await assert.rejects(sql.batch(relinkStatements(1, { id: 8, name: "Bia" }, "Admin", T0)));
  assert.equal((raw.prepare("SELECT atendechat_user_id AS u FROM atendechat_links WHERE member_id = 1").get() as { u: number }).u, 7);
  assert.equal(count(raw, "atendechat_sso_codes"), 1);
  assert.equal(count(raw, "atendechat_revocations"), 0);
});

test("excluir a pessoa: a revogação sobrevive à exclusão (sem chave para members)", async () => {
  const { sql, raw } = makeDb();
  await sql.batch([linkStatement(3, { id: 12, name: "Caio" }, "Admin", T0)]);
  await sql.batch([...revocationStatements(3, { reason: "member_deleted", scope: "sso", actorName: "Admin", now: T0 }), { sql: "DELETE FROM members WHERE id = ?", params: [3] }]);
  assert.equal(count(raw, "members", "id = 3"), 0);
  assert.equal(count(raw, "atendechat_links"), 0);
  const row = raw.prepare("SELECT atendechat_user_id AS u, member_name AS n, reason FROM atendechat_revocations").get() as Record<string, unknown>;
  assert.deepEqual({ ...row }, { u: 12, n: "Caio Reis", reason: "member_deleted" });
});

test("no máximo uma pendente por usuário; \"all\" sobe a pendente, nunca o contrário", async () => {
  const { sql, raw } = makeDb();
  await sql.batch([linkStatement(1, { id: 7, name: "Ana" }, "Admin", T0)]);
  await sql.batch(revocationStatements(1, { reason: "manual", scope: "sso", actorName: "Admin", now: T0 }));
  await sql.batch(revocationStatements(1, { reason: "manual", scope: "sso", actorName: "Admin", now: T0 }));
  assert.equal(count(raw, "atendechat_revocations"), 1);
  await sql.batch(revocationStatements(1, { reason: "manual", scope: "all", actorName: "Admin", now: T0 }));
  assert.equal(count(raw, "atendechat_revocations"), 1);
  assert.equal((raw.prepare("SELECT scope FROM atendechat_revocations").get() as { scope: string }).scope, "all");
  await sql.batch(revocationStatements(1, { reason: "manual", scope: "sso", actorName: "Admin", now: T0 }));
  assert.equal((raw.prepare("SELECT scope FROM atendechat_revocations").get() as { scope: string }).scope, "all");
});

test("código: uso único, inclusive em disputa, e vencido não serve", async () => {
  const { sql } = makeDb();
  await sql.batch([insertCodeStatement({ codeHash: "abc", memberId: 1, sessionId: 1, atendechatUserId: 7, now: T0, expiresAt: iso(T0 + 60000) })]);
  const results = await Promise.all([consumeCode(sql, "abc", T0 + 1000), consumeCode(sql, "abc", T0 + 1000), consumeCode(sql, "abc", T0 + 1000)]);
  assert.equal(results.filter(Boolean).length, 1);
  assert.deepEqual({ ...results.find(Boolean)! }, { memberId: 1, sessionId: 1, atendechatUserId: 7 });
  assert.equal(await consumeCode(sql, "abc", T0 + 2000), null);
  await sql.batch([insertCodeStatement({ codeHash: "old", memberId: 1, sessionId: 1, atendechatUserId: 7, now: T0, expiresAt: iso(T0 + 60000) })]);
  assert.equal(await consumeCode(sql, "old", T0 + 60001), null);
  assert.equal(await consumeCode(sql, "nunca-existiu", T0), null);
});

test("decisão do SSO com o banco: vínculo, sessão, acesso e pendência", async () => {
  const { sql, raw } = makeDb();
  const ask = (extra = {}) => decideSso(sql, { memberId: 1, sessionId: 1, now: T0, ...extra }).then((r) => (r.decision.ok ? "ok" : r.decision.reason));
  assert.equal(await ask(), "no_link");
  await sql.batch([linkStatement(1, { id: 7, name: "Ana" }, "Admin", T0)]);
  assert.equal(await ask(), "ok");
  assert.equal(await ask({ expectedAtendechatUserId: 99 }), "link_mismatch");
  assert.equal(await ask({ sessionId: 999 }), "session_invalid");
  raw.exec("UPDATE members SET active = 0 WHERE id = 1");
  assert.equal(await ask(), "member_inactive");
  raw.exec("UPDATE members SET active = 1 WHERE id = 1; UPDATE app_settings SET value = 'admin' WHERE key = 'atendechat_access'");
  assert.equal(await ask(), "no_access");
  raw.exec("UPDATE app_settings SET value = 'all' WHERE key = 'atendechat_access'");
  await sql.batch(revocationStatements(1, { reason: "manual", scope: "sso", actorName: "Admin", now: T0 }));
  assert.equal(await ask(), "pending_revocation");
  assert.equal(await hasPendingRevocation(sql, 7), true);
});

test("reserva: duas tentativas simultâneas, só uma envia", async () => {
  const { sql } = makeDb();
  await sql.batch([linkStatement(1, { id: 7, name: "Ana" }, "Admin", T0)]);
  await sql.batch(revocationStatements(1, { reason: "manual", scope: "sso", actorName: "Admin", now: T0 }));
  const calls: unknown[] = [];
  const c = client([{ kind: "ok" }, { kind: "ok" }], calls);
  const out = await Promise.all([processRevocation(sql, c, 1, { now: T0, timeoutMs: 100 }), processRevocation(sql, c, 1, { now: T0, timeoutMs: 100 })]);
  assert.equal(calls.length, 1);
  assert.ok(out.some((r) => r.result === "done"));
  assert.ok(out.some((r) => r.result === "busy" || r.result === "missing"));
});

test("AtendeChat fora do ar: fica pendente, espera cresce e, ao voltar, conclui", async () => {
  const { sql, raw } = makeDb();
  await sql.batch([linkStatement(1, { id: 7, name: "Ana" }, "Admin", T0)]);
  await sql.batch(revocationStatements(1, { reason: "manual", scope: "sso", actorName: "Admin", now: T0 }));
  const down: RevokeOutcome = { kind: "unavailable", error: "ECONNREFUSED" };
  const c = client([down, down, { kind: "ok" }]);
  const r = await processRevocation(sql, c, 1, { now: T0, timeoutMs: 100 });
  assert.equal(r.result, "failed");
  let row = raw.prepare("SELECT attempts, next_attempt_at AS n, last_error AS e, status FROM atendechat_revocations").get() as { attempts: number; n: string; e: string; status: string };
  assert.equal(row.status, "pending"); assert.equal(row.attempts, 1); assert.equal(row.e, "ECONNREFUSED");
  const wait1 = Date.parse(row.n) - T0;
  assert.ok(wait1 >= 27000 && wait1 <= 33000, String(wait1));
  // Ainda dentro da espera: ninguém tenta.
  assert.deepEqual(await dueRevocationIds(sql, T0 + 1000, 5), []);
  assert.equal((await processRevocation(sql, c, 1, { now: T0 + 1000, timeoutMs: 100 })).result, "busy");
  // Passada a espera: tenta (falha de novo, espera maior).
  await retryDueRevocations(sql, c, { now: T0 + 40000, limit: 5, timeoutMs: 100 });
  row = raw.prepare("SELECT attempts, next_attempt_at AS n FROM atendechat_revocations").get() as typeof row;
  assert.equal(row.attempts, 2);
  assert.ok(Date.parse(row.n) - (T0 + 40000) >= 54000);
  // Volta ao ar: conclui.
  const results = await retryDueRevocations(sql, c, { now: T0 + 200000, limit: 5, timeoutMs: 100 });
  assert.equal(results[0].result, "done");
  const done = raw.prepare("SELECT status, completed_by AS by FROM atendechat_revocations").get() as { status: string; by: string };
  assert.deepEqual({ ...done }, { status: "done", by: "atendechat" });
  assert.equal(await hasPendingRevocation(sql, 7), false);
});

test("usuário inexistente no AtendeChat (404) conclui; segredo recusado espera o máximo e avisa", async () => {
  const { sql, raw } = makeDb();
  await sql.batch([linkStatement(1, { id: 7, name: "Ana" }, "Admin", T0), linkStatement(2, { id: 8, name: "Bia" }, "Admin", T0)]);
  await sql.batch([...revocationStatements(1, { reason: "manual", scope: "sso", actorName: "Admin", now: T0 }), ...revocationStatements(2, { reason: "manual", scope: "sso", actorName: "Admin", now: T0 })]);
  assert.equal((await processRevocation(sql, client([{ kind: "gone" }]), 1, { now: T0, timeoutMs: 100 })).result, "gone");
  const r = await processRevocation(sql, client([{ kind: "config", error: "segredo recusado" }]), 2, { now: T0, timeoutMs: 100 });
  assert.equal(r.result, "failed");
  const row = raw.prepare("SELECT next_attempt_at AS n, last_error AS e FROM atendechat_revocations WHERE id = 2").get() as { n: string; e: string };
  assert.equal(Date.parse(row.n) - T0, 3600000);
  assert.equal(row.e, "segredo recusado");
});

test("falha persistente vira parada uma vez só; marcar como resolvida conclui como manual", async () => {
  const { sql, raw } = makeDb();
  await sql.batch([linkStatement(1, { id: 7, name: "Ana" }, "Admin", T0)]);
  await sql.batch(revocationStatements(1, { reason: "manual", scope: "sso", actorName: "Admin", now: T0 }));
  assert.equal((await markStalled(sql, T0 + 60000)).length, 0);
  raw.exec("UPDATE atendechat_revocations SET attempts = 8");
  const first = await markStalled(sql, T0 + 60000);
  assert.equal(first.length, 1);
  assert.equal((await markStalled(sql, T0 + 120000)).length, 0);
  assert.equal(await resolveManually(sql, 1, T0 + 130000), true);
  assert.equal(await resolveManually(sql, 1, T0 + 130000), false);
  const { pending, done } = await listRevocations(sql, T0 + 140000);
  assert.equal(pending.length, 0);
  assert.equal(done[0].completedBy, "manual");
  assert.equal(await hasPendingRevocation(sql, 7), false);
});

test("sem pendência não há revogação duplicada para quem não tem vínculo", async () => {
  const { sql, raw } = makeDb();
  await sql.batch(revocationStatements(1, { reason: "manual", scope: "sso", actorName: "Admin", now: T0 }));
  assert.equal(count(raw, "atendechat_revocations"), 0);
});
