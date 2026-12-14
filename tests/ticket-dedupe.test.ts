// Trava contra chamado duplicado aberto pela IA: a chave do pedido (regra pura) e o índice único da migração 0054 num banco de verdade (node:sqlite).
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { DEDUPE_WINDOW_MS, dedupeCutoff, ticketRequestKey, type RequestFields } from "../app/ticket-dedupe.ts";

const base: RequestFields = { requesterId: 1, teamId: 1, title: "Impressora parada", description: "Não imprime.", type: "question", urgency: "normal", client: "Padaria Exemplo" };

test("chave: o mesmo pedido gera sempre a mesma chave, com 64 letras e números", async () => {
  const key = await ticketRequestKey(base);
  assert.match(key, /^[0-9a-f]{64}$/);
  assert.equal(await ticketRequestKey({ ...base }), key);
});

test("chave: ignora acento, caixa e espaços repetidos no título, espaços nas pontas e quebra de linha da descrição", async () => {
  const key = await ticketRequestKey(base);
  assert.equal(await ticketRequestKey({ ...base, title: "  IMPRESSORA   Pàrada " }), key);
  assert.equal(await ticketRequestKey({ ...base, description: "  Não imprime.\r\n" }), key);
  assert.equal(await ticketRequestKey({ ...base, client: "Padaria   Exemplo " }), key);
  assert.equal(await ticketRequestKey({ ...base, description: "Linha um\r\nLinha dois  " }), await ticketRequestKey({ ...base, description: "Linha um\nLinha dois" }));
});

test("chave: qualquer diferença de verdade no pedido muda a chave", async () => {
  const key = await ticketRequestKey(base);
  const changes: Partial<RequestFields>[] = [
    { requesterId: 2 }, { teamId: 2 }, { teamId: null }, { title: "Impressora quebrada" }, { description: "Não liga." },
    { type: "bug" }, { urgency: "high" }, { client: "Clínica Modelo" },
  ];
  for (const change of changes) assert.notEqual(await ticketRequestKey({ ...base, ...change }), key, JSON.stringify(change));
});

test("chave: campos que se parecem mas são diferentes não colidem (separação entre campos)", async () => {
  assert.notEqual(
    await ticketRequestKey({ ...base, title: "a", description: "b c" }),
    await ticketRequestKey({ ...base, title: "a b", description: "c" }),
  );
});

test("janela: o corte é 10 minutos antes do instante pedido", () => {
  const now = Date.parse("2026-12-11T12:00:00Z");
  assert.equal(DEDUPE_WINDOW_MS, 600000);
  assert.equal(dedupeCutoff(now), "2026-12-11T11:50:00.000Z");
});

// ---------------------------------------------------------------------------------------------- banco de verdade

function makeDb() {
  const raw = new DatabaseSync(":memory:");
  // Só o que a trava usa da tabela de chamados; a coluna e o índice vêm da migração de verdade.
  raw.exec("CREATE TABLE tickets (id integer primary key autoincrement, title text not null, status text not null default 'open', created_at text not null)");
  for (const part of readFileSync(new URL("../drizzle/0054_ticket_request_key.sql", import.meta.url), "utf8").split("--> statement-breakpoint")) raw.exec(part);
  return raw;
}
// Os mesmos dois comandos que a rota dá (liberar a chave de quem já não a segura; inserir sem estourar em caso de conflito).
const release = (raw: DatabaseSync, key: string, cutoff: string) => raw.prepare("UPDATE tickets SET request_key = NULL WHERE request_key = ? AND (status NOT IN ('open', 'in_progress', 'waiting') OR created_at < ?)").run(key, cutoff);
const claim = (raw: DatabaseSync, key: string | null, at: string) => raw.prepare("INSERT INTO tickets (title, created_at, request_key) VALUES ('x', ?, ?) ON CONFLICT (request_key) DO NOTHING RETURNING id").all(at, key);
const rows = (raw: DatabaseSync) => Number((raw.prepare("SELECT count(*) AS n FROM tickets").get() as { n: number }).n);

test("banco: dois pedidos com a mesma chave criam um chamado só; o segundo não recebe linha", () => {
  const raw = makeDb();
  const at = "2026-12-11T12:00:00.000Z";
  assert.equal(claim(raw, "k1", at).length, 1);
  assert.equal(claim(raw, "k1", at).length, 0);
  assert.equal(rows(raw), 1);
});

test("banco: chamados sem chave (tela, Jira) não se bloqueiam, em qualquer quantidade", () => {
  const raw = makeDb();
  for (let i = 0; i < 5; i += 1) assert.equal(claim(raw, null, "2026-12-11T12:00:00.000Z").length, 1);
  assert.equal(rows(raw), 5);
});

test("banco: chaves diferentes convivem", () => {
  const raw = makeDb();
  assert.equal(claim(raw, "k1", "2026-12-11T12:00:00.000Z").length, 1);
  assert.equal(claim(raw, "k2", "2026-12-11T12:00:00.000Z").length, 1);
});

test("banco: chamado resolvido solta a chave e o mesmo pedido pode abrir outro", () => {
  const raw = makeDb();
  const at = "2026-12-11T12:00:00.000Z";
  claim(raw, "k1", at);
  raw.exec("UPDATE tickets SET status = 'resolved'");
  assert.equal(claim(raw, "k1", at).length, 0, "sem liberar, a chave segue presa");
  release(raw, "k1", dedupeCutoff(Date.parse(at)));
  assert.equal(claim(raw, "k1", at).length, 1);
});

test("banco: chamado aberto há mais de 10 minutos solta a chave; um aberto há 5 minutos não", () => {
  const raw = makeDb();
  const now = Date.parse("2026-12-11T12:30:00.000Z");
  claim(raw, "velho", "2026-12-11T12:00:00.000Z");
  claim(raw, "novo", "2026-12-11T12:25:00.000Z");
  release(raw, "velho", dedupeCutoff(now));
  release(raw, "novo", dedupeCutoff(now));
  assert.equal(claim(raw, "velho", "2026-12-11T12:30:00.000Z").length, 1);
  assert.equal(claim(raw, "novo", "2026-12-11T12:30:00.000Z").length, 0);
});

test("migração 0054 é aditiva: só uma coluna e um índice único", () => {
  const sql = readFileSync(new URL("../drizzle/0054_ticket_request_key.sql", import.meta.url), "utf8");
  const statements = sql.split("--> statement-breakpoint").map((part) => part.replace(/--.*$/gm, "").trim()).filter(Boolean);
  assert.equal(statements.length, 2);
  assert.match(statements[0], /^ALTER TABLE `tickets` ADD `request_key` text;?$/);
  assert.match(statements[1], /^CREATE UNIQUE INDEX `tickets_request_key_unique` ON `tickets` \(`request_key`\);?$/);
  assert.equal(/DROP|DELETE|UPDATE/i.test(statements.join(" ")), false);
});

test("banco: chamado em atendimento ou aguardando continua segurando a chave dentro da janela", () => {
  for (const status of ["in_progress", "waiting"]) {
    const raw = makeDb();
    const at = "2026-12-11T12:00:00.000Z";
    claim(raw, "k1", at);
    raw.exec(`UPDATE tickets SET status = '${status}'`);
    release(raw, "k1", dedupeCutoff(Date.parse(at)));
    assert.equal(claim(raw, "k1", at).length, 0, status);
  }
});
