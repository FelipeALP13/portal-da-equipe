// Escopo do Painel: a regra pura contra a consulta de verdade, num banco EM MEMÓRIA (node:sqlite) com as migrações do projeto.
// Nada aqui toca o banco local de sempre nem o publicado: o banco nasce vazio dentro do teste e some com ele.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { drizzle } from "drizzle-orm/sqlite-proxy";
import * as schema from "../db/schema.ts";
import { canSeeFollowup, canSeeTask, canSeeTicket, type ScopeViewer } from "../app/activity-scope.ts";
import { TICKET_LIMIT, loadPanel, loadPanelEvents, loadPanelHours, loadScopedFollowups, loadScopeViewer, type ScopeDb } from "../app/activity-scope-store.ts";
import { COMMENT_MARK, FOLLOWUPS, TASKS, TICKETS, TIME_ENTRIES, VIEWERS, fixtureStatements } from "./fixtures/panel-scope.ts";

const NOW = Date.parse("2026-12-14T12:00:00.000Z");

function memoryDb() {
  const raw = new DatabaseSync(":memory:");
  const dir = new URL("../drizzle/", import.meta.url);
  for (const file of readdirSync(dir).filter((name) => name.endsWith(".sql")).sort()) {
    for (const part of readFileSync(new URL(file, dir), "utf8").split("--> statement-breakpoint")) if (part.trim()) raw.exec(part);
  }
  for (const statement of fixtureStatements((token) => createHash("sha256").update(token).digest("hex"))) raw.exec(statement);
  const db = drizzle(async (sqlText, params, method) => {
    const statement = raw.prepare(sqlText);
    if (method === "run") { statement.run(...params as never[]); return { rows: [] }; }
    const rows = statement.all(...params as never[]).map((row) => Object.values(row as Record<string, unknown>));
    return { rows: method === "get" ? (rows[0] ?? []) : rows };
  }, { schema }) as unknown as ScopeDb;
  return { raw, db };
}

const { db } = memoryDb();

async function viewerOf(id: number): Promise<ScopeViewer> {
  const person = VIEWERS.find((entry) => entry.id === id)!;
  return loadScopeViewer(db, person);
}

/** Regra pura aplicada à massa de teste: o que cada perfil deve ver. */
async function expectedTaskIds(viewer: ScopeViewer) {
  return TASKS.filter((task) => canSeeTask(viewer, { teamId: task.teamId, assigneeId: task.assigneeId, createdById: task.createdById, ownerIds: task.owners, supportIds: task.support })).map((task) => task.id);
}
const expectedTicketIds = (viewer: ScopeViewer) => TICKETS.filter((ticket) => canSeeTicket(viewer, ticket)).map((ticket) => ticket.id);
function expectedFollowupIds(viewer: ScopeViewer) {
  const visibleTasks = new Set(TASKS.filter((task) => canSeeTask(viewer, { teamId: task.teamId, assigneeId: task.assigneeId, createdById: task.createdById, ownerIds: task.owners, supportIds: task.support })).map((task) => task.id));
  const visibleTickets = new Set(expectedTicketIds(viewer));
  const since = new Date(NOW - 30 * 86400000).toISOString();
  return FOLLOWUPS.filter((followup) => (followup.status === "open" || followup.updatedAt >= since)
    && canSeeFollowup(viewer, { responsibleId: followup.responsibleId, createdById: followup.createdById, recordVisible: (followup.taskId !== null && visibleTasks.has(followup.taskId)) || (followup.ticketId !== null && visibleTickets.has(followup.ticketId)) })).map((followup) => followup.id);
}
const sorted = (list: readonly number[]) => [...list].sort((a, b) => a - b);

test("escopo: a consulta devolve exatamente o que a regra manda, para cada perfil (demandas, chamados e encaminhamentos)", async () => {
  for (const person of VIEWERS) {
    const viewer = await viewerOf(person.id);
    const panel = await loadPanel(db, viewer, NOW);
    assert.deepEqual(sorted(panel.tasks.map((task) => task.id)), sorted(await expectedTaskIds(viewer)), `demandas de ${person.name}`);
    assert.deepEqual(sorted(panel.tickets.map((ticket) => ticket.id)), sorted(expectedTicketIds(viewer)), `chamados de ${person.name}`);
    const followups = await loadScopedFollowups(db, viewer, NOW);
    assert.deepEqual(sorted(followups.map((followup) => followup.id)), sorted(expectedFollowupIds(viewer)), `encaminhamentos de ${person.name}`);
  }
});

test("escopo: detalhes — cada registro, para cada perfil, só abre se a regra permite; fora do escopo é igual a não existir", async () => {
  for (const person of VIEWERS) {
    const viewer = await viewerOf(person.id);
    const visibleTasks = new Set(await expectedTaskIds(viewer));
    const visibleTickets = new Set(expectedTicketIds(viewer));
    for (const task of TASKS) {
      const events = await loadPanelEvents(db, viewer, "task", task.id);
      assert.equal(events !== null, visibleTasks.has(task.id), `${person.name} × demanda ${task.id}`);
      if (events) assert.ok(events.length > 0 && events.every((event) => event.kind !== "comment" && event.body !== COMMENT_MARK), "sem comentários no histórico");
    }
    for (const ticket of TICKETS) {
      const events = await loadPanelEvents(db, viewer, "ticket", ticket.id);
      assert.equal(events !== null, visibleTickets.has(ticket.id), `${person.name} × chamado ${ticket.id}`);
    }
    assert.equal(await loadPanelEvents(db, viewer, "task", 99999), null, "número que não existe");
  }
});

test("escopo: casos de borda da regra (colaborador, fila, líder, sem time, Somente leitura, desativado)", async () => {
  const ids = async (id: number) => sorted((await loadPanel(db, await viewerOf(id), NOW)).tasks.map((task) => task.id));
  // Carla: as dela (1, 10), apoio em 2 e 9, e a fila do Suporte (3, 11). Não vê o que é do colega Diego (8) nem de outro time (4, 5, 12, 13).
  assert.deepEqual(await ids(3), [1, 2, 3, 9, 10, 11]);
  // Fábio (sem time): só o que é dele.
  assert.deepEqual(await ids(6), [6]);
  // Gil (Somente leitura, Suporte): criou a 10 e vê a fila do Suporte; o resto não.
  assert.deepEqual(await ids(7), [3, 10, 11]);
  // Bruno lidera o Suporte: o time (1, 2, 3, 8, 11), quem é do Suporte como responsável ou apoio (9, 10, 12) e o que criou. Não vê 4, 5, 6, 7, 13.
  assert.deepEqual(await ids(2), [1, 2, 3, 8, 9, 10, 11, 12]);
  // Helena lidera o Desenvolvimento e é colaboradora do Suporte: vê o time dela (4, 5, 9, 12), o que é de gente do time dela (nada mais) e a fila do Suporte (3, 11).
  assert.deepEqual(await ids(8), [3, 4, 5, 9, 11, 12]);
  // Marketing/Design: ninguém é do time, então a 13 (sem responsável) só o administrador vê.
  for (const id of [2, 3, 4, 5, 6, 7, 8, 10]) assert.ok(!(await ids(id)).includes(13), `pessoa ${id}`);
  // Registro sem time e sem ligação com ninguém: só o administrador.
  for (const id of [2, 3, 4, 5, 6, 7, 8, 10]) assert.ok(!(await ids(id)).includes(7), `pessoa ${id}`);
  assert.equal((await ids(1)).length, TASKS.length, "administrador vê tudo");
  // Pessoa desativada: nada, mesmo sendo do Suporte.
  assert.deepEqual(await ids(9), []);
  assert.deepEqual((await loadPanel(db, await viewerOf(9), NOW)).tickets, []);
});

test("dados de apoio: pessoas, times, clientes, projetos e contas do Jira também seguem o escopo", async () => {
  const carla = await loadPanel(db, await viewerOf(3), NOW);
  const names = (list: { name: string }[]) => list.map((entry) => entry.name);
  // Pessoas: ela mesma e quem aparece nos registros que ela vê. Não entra gente de fora (Eva, Ivo, Fábio sem ligação).
  assert.ok(carla.people.some((person) => person.id === 3));
  assert.ok(!carla.people.some((person) => person.id === 9), "desativado nunca aparece");
  assert.ok(!names(carla.people).includes("Eva Desenvolvimento") || carla.tasks.some((task) => task.owners.includes(5) || task.assigneeId === 5) || carla.tickets.some((ticket) => ticket.assigneeId === 5), "só quem aparece nos registros dela");
  // Times: o dela e os que aparecem nos registros dela; Marketing/Design não.
  assert.ok(names(carla.teams).includes("Suporte"));
  assert.ok(!names(carla.teams).includes("Marketing/Design"));
  // Clientes: só os das demandas que ela vê. O "Cliente Reservado" é da demanda 4 (não vê).
  assert.deepEqual(names(carla.clients), ["Padaria Exemplo"]);
  // Projetos: os das demandas dela e os que ela participa; "Projeto Alheio" nunca.
  assert.deepEqual(names(carla.projects).sort(), ["Projeto Aberto", "Projeto Reservado"]);
  // Jira: ela vê o chamado HER-1 (fila do Suporte); a conta reservada e o projeto ZZZ não aparecem.
  assert.deepEqual(carla.jiraOrigins.map((origin) => origin.key), ["HER"]);
  assert.deepEqual(carla.jiraHealth.map((entry) => entry.name), ["Conta Exemplo"]);
  // Quem segura a demanda 2 (a 4) é de outro time: nem o número aparece. A 3 é segurada pela 1, que ela vê: conta.
  assert.equal(carla.tasks.find((task) => task.id === 2)?.waitingOn, 0);
  assert.equal(carla.tasks.find((task) => task.id === 3)?.waitingOn, 1);
  assert.ok(!carla.tasks.some((task) => task.id === 4));

  const fabio = await loadPanel(db, await viewerOf(6), NOW);
  assert.deepEqual(fabio.clients, []);
  assert.deepEqual(fabio.projects, []);
  assert.deepEqual(fabio.jiraHealth, []);
  assert.deepEqual(fabio.jiraOrigins, []);
  // Os chamados 4 e 6 foram abertos por ele (times Desenvolvimento e Suporte): só esses dois times aparecem. Marketing/Design não.
  assert.deepEqual(names(fabio.teams), ["Desenvolvimento", "Suporte"]);

  const admin = await loadPanel(db, await viewerOf(1), NOW);
  assert.equal(admin.clients.length, 2);
  assert.equal(admin.projects.length, 3);
  assert.equal(admin.jiraHealth.length, 2);
  assert.equal(admin.teams.length, 3);
  assert.equal(admin.people.length, VIEWERS.filter((person) => person.active).length);
  assert.deepEqual({ isAdmin: admin.me.isAdmin, isLead: admin.me.isLead }, { isAdmin: true, isLead: false });
  assert.equal((await loadPanel(db, await viewerOf(2), NOW)).me.isLead, true);
});

test("escopo: nenhuma resposta leva comentários, chaves internas ou dados de registros fora do escopo", async () => {
  for (const person of VIEWERS) {
    const viewer = await viewerOf(person.id);
    const text = JSON.stringify({ panel: await loadPanel(db, viewer, NOW), followups: await loadScopedFollowups(db, viewer, NOW) });
    assert.ok(!text.includes(COMMENT_MARK), `${person.name}: comentário vazou`);
    assert.ok(!text.includes("surveyToken\":\"") && !text.includes("requestKey\":\""), `${person.name}: chave interna vazou`);
    assert.ok(!text.includes("api_token") && !text.includes("apiToken"), `${person.name}: chave do Jira`);
  }
  // Os encaminhamentos de um registro que a pessoa não vê só chegam a quem é responsável ou criou: o 4 é do Fábio, sobre a demanda 7 (que ele
  // não vê); o 3 é sobre o chamado 6, que ele abriu. O 1, o 2 e o 6 são de registros que ele não vê e dos quais não é responsável.
  const fabio = await loadScopedFollowups(db, await viewerOf(6), NOW);
  assert.deepEqual(fabio.map((followup) => followup.id), [3, 4]);
  // Encerrado há mais de 30 dias não volta (o 5).
  assert.ok(!(await loadScopedFollowups(db, await viewerOf(1), NOW)).some((followup) => followup.id === 5));
});

test("bloqueios: a contagem só considera pendências que a própria pessoa vê (administrador vê todas)", async () => {
  const waiting = async (id: number, taskId: number) => (await loadPanel(db, await viewerOf(id), NOW)).tasks.find((task) => task.id === taskId)?.waitingOn;
  assert.equal(await waiting(1, 2), 1, "administrador conta a da outra equipe");
  assert.equal(await waiting(3, 2), 0, "Carla não vê a 4");
  assert.equal(await waiting(4, 2), 0, "Diego também não");
  // Bruno lidera o Suporte e não é do Desenvolvimento: a 4 continua escondida dele.
  assert.equal(await waiting(2, 2), 0);
  assert.equal(await waiting(2, 3), 1);
  // Para todos os perfis, a contagem nunca passa do número de pendências abertas entre os registros que a pessoa vê.
  for (const person of VIEWERS) {
    const panel = await loadPanel(db, await viewerOf(person.id), NOW);
    const seen = new Set(panel.tasks.map((task) => task.id));
    for (const task of panel.tasks) {
      const real = { 2: [4], 3: [1] }[task.id as 2 | 3] ?? [];
      assert.equal(task.waitingOn, real.filter((id) => seen.has(id)).length, `${person.name} × demanda ${task.id}`);
    }
  }
});

test("horas por período: só das demandas visíveis; nome e anotação só de quem a pessoa pode acompanhar", async () => {
  const hours = async (id: number) => loadPanelHours(db, await viewerOf(id), "2026-12-01", "2026-12-31");
  const visibleOf = async (id: number) => new Set(await expectedTaskIds(await viewerOf(id)));
  for (const person of VIEWERS) {
    const viewer = await viewerOf(person.id);
    const visible = await visibleOf(person.id);
    const entries = await hours(person.id);
    const expected = viewer.active ? TIME_ENTRIES.filter((entry) => entry.workDate >= "2026-12-01" && visible.has(entry.taskId)).map((entry) => entry.id) : [];
    assert.deepEqual(sorted(entries.map((entry) => entry.id)), sorted(expected), `lançamentos de ${person.name}`);
    for (const entry of entries) {
      const source = TIME_ENTRIES.find((item) => item.id === entry.id)!;
      const named = person.role === "admin" || source.memberId === person.id || viewer.ledPeopleIds.has(source.memberId);
      assert.equal(entry.memberName !== "", named, `${person.name}: nome do lançamento ${entry.id}`);
      assert.equal(entry.note !== "", named, `${person.name}: anotação do lançamento ${entry.id}`);
      assert.equal(entry.memberId !== null, named);
    }
  }
  // Fábio só tem a demanda 6 (sem horas); Gil nunca vê horas de quem não é da lista dele.
  assert.deepEqual(await hours(6), []);
  // Período fora: nada. Administrador: todas as do mês.
  assert.deepEqual(await loadPanelHours(db, await viewerOf(1), "2027-01-01", "2027-01-31"), []);
  assert.equal((await hours(1)).length, 7);
  assert.equal((await hours(9)).length, 0, "pessoa desativada");
});

test("vários times: quem lidera um time e colabora em outro só acompanha pessoas do time que lidera", async () => {
  // Helena lidera o Desenvolvimento (Eva, Helena, Júlia) e colabora no Suporte.
  const helena = await viewerOf(8);
  assert.deepEqual(helena.ledTeamIds, [2]);
  assert.deepEqual(sorted(helena.teamIds), [1, 2]);
  assert.deepEqual(sorted([...helena.ledPeopleIds]), [5, 8, 10]);
  const entries = await loadPanelHours(db, helena, "2026-12-01", "2026-12-31");
  const byId = new Map(entries.map((entry) => [entry.id, entry]));
  assert.equal(byId.get(3)?.memberName, "Eva Desenvolvimento", "da equipe que ela lidera");
  assert.equal(byId.get(5)?.memberName, "Júlia Desenvolvimento");
  assert.equal(byId.get(4)?.memberName, "", "Carla é do Suporte: a Helena é só colaboradora lá, as horas vão sem nome");
  assert.equal(byId.get(4)?.note, "");
  assert.ok(!byId.has(1) && !byId.has(2) && !byId.has(6), "demandas de colegas do Suporte não aparecem");
  // Chamados: Helena vê os do Desenvolvimento (time que lidera) e a fila do Suporte, mas não os atribuídos a colegas do Suporte.
  const tickets = sorted((await loadPanel(db, helena, NOW)).tickets.map((ticket) => ticket.id));
  assert.deepEqual(tickets, sorted(expectedTicketIds(helena)));
  assert.ok(tickets.includes(2) && tickets.includes(8), "fila do Suporte");
  assert.ok(!tickets.includes(1) && !tickets.includes(6) && !tickets.includes(11), "chamados atribuídos a colegas do Suporte");
  assert.ok(tickets.includes(3) && tickets.includes(10), "time que ela lidera");
  // Pessoas: só as que aparecem nos registros dela, ela mesma e o time que lidera (Fábio, Gil e Ivo não têm registro em comum).
  const people = (await loadPanel(db, helena, NOW)).people.map((person) => person.id);
  assert.deepEqual(sorted(people), [2, 3, 4, 5, 8, 10], "Bruno entra pelo encaminhamento 6, da fila do Suporte que ela vê");
});

test("limite de 3.000 chamados: a restrição vale antes do corte (volume de outros times não esconde os da pessoa)", async () => {
  const { raw, db: big } = memoryDb();
  // 3.100 chamados MAIS NOVOS que os da massa, todos do Desenvolvimento e sem ligação com a Carla (Suporte).
  const rows = Array.from({ length: 3100 }, (_, index) => `('Volume ${index}', 2, 5, 5, 'portal', 'open', '2026-12-15T10:00:00.000Z', '2026-12-15T10:00:00.000Z')`);
  raw.exec("BEGIN");
  for (let start = 0; start < rows.length; start += 500) raw.exec(`INSERT INTO tickets (title, team_id, assignee_id, requester_id, source, status, created_at, updated_at) VALUES ${rows.slice(start, start + 500).join(",")}`);
  raw.exec("COMMIT");
  const person = (id: number) => loadScopeViewer(big, VIEWERS.find((entry) => entry.id === id)!);
  const carla = await loadPanel(big, await person(3), NOW);
  assert.deepEqual(sorted(carla.tickets.map((ticket) => ticket.id)), sorted(expectedTicketIds(await person(3))), "Carla recebe exatamente os dela, sem sobras do volume");
  assert.ok(carla.tickets.length > 0 && carla.tickets.length < 20);
  const admin = await loadPanel(big, await person(1), NOW);
  assert.equal(admin.tickets.length, TICKET_LIMIT, "o administrador continua com o teto");
  // Quem lidera o Desenvolvimento enxerga o volume (é do time dele), limitado ao teto, e ainda assim recebe só chamados do escopo dele.
  const helena = await loadPanel(big, await person(8), NOW);
  assert.equal(helena.tickets.length, TICKET_LIMIT);
  const helenaViewer = await person(8);
  assert.ok(helena.tickets.every((ticket) => canSeeTicket(helenaViewer, { teamId: ticket.teamId, assigneeId: ticket.assigneeId, requesterId: ticket.requesterId })));
});

test("trava: as rotas do Painel não leem demandas e chamados por conta própria (só pela função do escopo)", () => {
  const routes = ["../app/api/panel/route.ts", "../app/api/panel/events/route.ts", "../app/api/panel/followups/route.ts", "../app/api/panel/hours/route.ts"];
  for (const path of routes) {
    const code = readFileSync(new URL(path, import.meta.url), "utf8");
    assert.ok(!/db\/schema/.test(code), `${path}: não importa as tabelas`);
    assert.ok(!/\.(select|selectDistinct|update|insert|delete)\(/.test(code), `${path}: não monta consulta própria`);
    assert.ok(/activity-scope-store/.test(code), `${path}: usa a leitura restrita`);
    assert.ok(!/export (async )?function (POST|PUT|PATCH|DELETE)/.test(code), `${path}: só leitura`);
    // O escopo nunca olha para o que vem no endereço: só `kind` e `id` do detalhe, e nenhum outro parâmetro.
    assert.ok(!/searchParams\.get\("(scope|team|member|all|panel|person|viewer)"\)/.test(code), `${path}: parâmetro que amplia o acesso`);
  }
});
