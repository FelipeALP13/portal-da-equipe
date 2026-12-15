// Teste de acessos diretos do Painel (rotas /api/panel*) contra um servidor ISOLADO (banco temporário com dados fictícios).
// Nada é gravado no banco local de sempre nem no publicado. Uso: npm run test:panel-scope (demora ~1 minuto: sobe um servidor próprio na porta 5199).
import { canSeeFollowup, canSeeTask, canSeeTicket } from "../app/activity-scope.ts";
import { FOLLOWUPS, MEMBERSHIPS, TASKS, TICKETS, TIME_ENTRIES, TOKENS, VIEWERS } from "../tests/fixtures/panel-scope.ts";
import { startIsolatedPortal } from "./isolated-portal.mjs";

const results = [];
const check = (label, ok, extra = "") => results.push({ ok: Boolean(ok), label, extra });
const sorted = (list) => [...list].sort((a, b) => a - b);

/** O perfil montado direto da massa de teste, sem passar pelo código do Portal. */
function viewerOf(person) {
  const mine = MEMBERSHIPS.filter((row) => row.memberId === person.id);
  const led = mine.filter((row) => row.isLead).map((row) => row.teamId);
  return { id: person.id, role: person.role, active: person.active, teamIds: mine.map((row) => row.teamId), ledTeamIds: led, ledPeopleIds: new Set(MEMBERSHIPS.filter((row) => led.includes(row.teamId)).map((row) => row.memberId)) };
}
const taskScope = (task) => ({ teamId: task.teamId, assigneeId: task.assigneeId, createdById: task.createdById, ownerIds: task.owners, supportIds: task.support });

const portal = await startIsolatedPortal({ port: 5199 });
try {
  const get = async (path, who, headers = {}) => {
    const response = await fetch(portal.base + path, { redirect: "manual", headers: { ...(who ? { Cookie: `estoque_session=${TOKENS[who]}` } : {}), ...headers } });
    const text = await response.text();
    let json = null; try { json = JSON.parse(text); } catch { /* não é JSON */ }
    return { status: response.status, text, json, headers: response.headers };
  };

  // Sem login.
  for (const path of ["/api/panel", "/api/panel/events?kind=task&id=1", "/api/panel/followups", "/api/panel/hours?from=2026-12-01&to=2026-12-31"]) check(`sem login: ${path} → 401`, (await get(path, null)).status === 401);

  // Pessoa desativada.
  for (const path of ["/api/panel", "/api/panel/followups", "/api/panel/hours?from=2026-12-01&to=2026-12-31"]) check(`desativado: ${path} → 403`, (await get(path, 9)).status === 403);

  // Cada perfil: lista, detalhe de cada registro e encaminhamentos.
  const nonexistent = await get("/api/panel/events?kind=task&id=99999", 1);
  for (const person of VIEWERS.filter((entry) => entry.active)) {
    const viewer = viewerOf(person);
    const panel = await get("/api/panel", person.id);
    const visibleTasks = TASKS.filter((task) => canSeeTask(viewer, taskScope(task))).map((task) => task.id);
    const visibleTickets = TICKETS.filter((ticket) => canSeeTicket(viewer, ticket)).map((ticket) => ticket.id);
    check(`${person.name}: lista de demandas e de chamados`, panel.status === 200 && JSON.stringify(sorted(panel.json.tasks.map((task) => task.id))) === JSON.stringify(sorted(visibleTasks)) && JSON.stringify(sorted(panel.json.tickets.map((ticket) => ticket.id))) === JSON.stringify(sorted(visibleTickets)), `esperado ${visibleTasks.length} demandas e ${visibleTickets.length} chamados`);
    check(`${person.name}: resposta sem cache e sem comentários`, panel.headers.get("cache-control") === "no-store" && !panel.text.includes("COMENTARIO-SECRETO") && !panel.text.includes('"surveyToken":"'));

    // Acesso direto a cada registro (inclusive os que não existem): fora do escopo é igual a não existir.
    let direct = true, detail = "";
    for (const task of TASKS) {
      const response = await get(`/api/panel/events?kind=task&id=${task.id}`, person.id);
      const expected = visibleTasks.includes(task.id);
      const ok = expected ? response.status === 200 && !response.text.includes("COMENTARIO-SECRETO") : response.status === 404 && response.text === nonexistent.text;
      if (!ok) { direct = false; detail = `demanda ${task.id} → ${response.status}`; }
    }
    for (const ticket of TICKETS) {
      const response = await get(`/api/panel/events?kind=ticket&id=${ticket.id}`, person.id);
      const expected = visibleTickets.includes(ticket.id);
      const ok = expected ? response.status === 200 && !response.text.includes("COMENTARIO-SECRETO") : response.status === 404 && response.text === (await get("/api/panel/events?kind=ticket&id=99999", person.id)).text;
      if (!ok) { direct = false; detail = `chamado ${ticket.id} → ${response.status}`; }
    }
    check(`${person.name}: acesso direto a cada registro (fora do escopo = "não encontrado", igual a número inexistente)`, direct, detail);

    const followups = await get("/api/panel/followups", person.id);
    const visibleKeys = new Set([...visibleTasks.map((id) => `t${id}`), ...visibleTickets.map((id) => `c${id}`)]);
    const expectedFollowups = FOLLOWUPS.filter((followup) => followup.status === "open" || followup.updatedAt >= new Date(Date.now() - 30 * 86400000).toISOString())
      .filter((followup) => canSeeFollowup(viewer, { responsibleId: followup.responsibleId, createdById: followup.createdById, recordVisible: visibleKeys.has(followup.taskId ? `t${followup.taskId}` : `c${followup.ticketId}`) })).map((followup) => followup.id);
    check(`${person.name}: encaminhamentos`, followups.status === 200 && JSON.stringify(sorted(followups.json.followups.map((entry) => entry.id))) === JSON.stringify(sorted(expectedFollowups)), `esperado ${JSON.stringify(sorted(expectedFollowups))}`);

    // Horas do período: só as das demandas visíveis; nome e anotação só de quem a pessoa acompanha.
    const hours = await get("/api/panel/hours?from=2026-12-01&to=2026-12-31", person.id);
    const expectedHours = TIME_ENTRIES.filter((entry) => entry.workDate >= "2026-12-01" && visibleTasks.includes(entry.taskId)).map((entry) => entry.id);
    const namesOk = hours.status === 200 && hours.json.entries.every((entry) => {
      const source = TIME_ENTRIES.find((item) => item.id === entry.id);
      const named = person.role === "admin" || source.memberId === person.id || viewer.ledPeopleIds.has(source.memberId);
      return (entry.memberName !== "") === named && (entry.note !== "") === named;
    });
    check(`${person.name}: horas do período`, hours.status === 200 && JSON.stringify(sorted(hours.json.entries.map((entry) => entry.id))) === JSON.stringify(sorted(expectedHours)) && namesOk && hours.headers.get("cache-control") === "no-store", `esperado ${JSON.stringify(sorted(expectedHours))}`);
    // Bloqueios: só pendências que a pessoa vê.
    const seen = new Set(panel.json.tasks.map((task) => task.id));
    const waiting = (id) => panel.json.tasks.find((task) => task.id === id)?.waitingOn;
    check(`${person.name}: contagem de bloqueios só do que ela vê`, (!seen.has(2) || waiting(2) === (seen.has(4) ? 1 : 0)) && (!seen.has(3) || waiting(3) === (seen.has(1) ? 1 : 0)));
  }

  // Horas: pedido sem período, período ruim ou longo demais → 400; nenhum parâmetro amplia o acesso.
  for (const path of ["/api/panel/hours", "/api/panel/hours?from=2026-12-01", "/api/panel/hours?from=abc&to=2026-12-31", "/api/panel/hours?from=2026-12-31&to=2026-12-01", "/api/panel/hours?from=2020-01-01&to=2026-12-31"]) check(`horas: "${path.replace("/api/panel/hours", "") || "(sem período)"}" → 400`, (await get(path, 1)).status === 400);
  const hoursPlain = await get("/api/panel/hours?from=2026-12-01&to=2026-12-31", 3);
  const hoursWide = await get("/api/panel/hours?from=2026-12-01&to=2026-12-31&taskId=4&memberId=5&all=1&scope=all", 3, { "X-User-Id": "1" });
  check("horas: parâmetros e cabeçalhos que ampliam o acesso são ignorados", hoursWide.status === 200 && hoursWide.text === hoursPlain.text);

  // Parâmetros e cabeçalhos que tentam ampliar o acesso não mudam nada (Carla é colaboradora do Suporte).
  const plain = await get("/api/panel", 3);
  const widened = await get("/api/panel?scope=all&team=2&member=1&panel=1&all=1&viewer=1&viewerId=1&person=1&role=admin", 3, { "X-User-Id": "1", "X-Role": "admin" });
  check("parâmetros e cabeçalhos que tentam ampliar o acesso são ignorados", widened.status === 200 && widened.text === plain.text);
  const plainEvents = await get("/api/panel/events?kind=task&id=4", 3);
  const wideEvents = await get("/api/panel/events?kind=task&id=4&scope=all&role=admin&member=1", 3, { "X-User-Id": "1" });
  check("detalhe de demanda de outro time continua negado com parâmetros extras", plainEvents.status === 404 && wideEvents.status === 404);
  check("detalhe com tipo ou número inválido → 400", (await get("/api/panel/events?kind=coisa&id=1", 1)).status === 400 && (await get("/api/panel/events?kind=task&id=0", 1)).status === 400 && (await get("/api/panel/events?kind=task", 1)).status === 400);

  // Só leitura: nenhuma escrita nas rotas novas.
  for (const path of ["/api/panel", "/api/panel/events", "/api/panel/followups", "/api/panel/hours"]) {
    const response = await fetch(portal.base + path, { method: "POST", headers: { Origin: portal.base, "Content-Type": "application/json", Cookie: `estoque_session=${TOKENS[1]}` }, body: "{}" });
    check(`POST em ${path} não é aceito`, response.status === 405 || response.status === 404, String(response.status));
  }

  // As rotas e telas antigas continuam como eram: leitura aberta a todos (lacuna conhecida, é a fase 1B).
  const legacyTasks = await get("/api/tasks", 3);
  const legacyTickets = await get("/api/tickets", 3);
  const legacyHours = await get("/api/time-entries?from=2026-12-01&to=2026-12-31", 3);
  check("rota antiga de horas inalterada (lacuna da 1B): /api/time-entries segue devolvendo as horas de todas as demandas", legacyHours.status === 200 && legacyHours.json.entries.length === TIME_ENTRIES.filter((entry) => entry.workDate >= "2026-12-01").length, `${legacyHours.json?.entries?.length} lançamentos`);
  check("rotas antigas inalteradas: /api/tasks e /api/tickets seguem devolvendo tudo (lacuna que a 1B fecha)", legacyTasks.status === 200 && legacyTasks.json.tasks.length === TASKS.length && legacyTickets.status === 200 && legacyTickets.json.tickets.length === TICKETS.length, `${legacyTasks.json?.tasks?.length} demandas, ${legacyTickets.json?.tickets?.length} chamados`);
} finally {
  await portal.stop();
}

const failed = results.filter((result) => !result.ok);
for (const result of results) console.log(`${result.ok ? "ok    " : "FALHOU"} ${result.label}${result.extra && !result.ok ? ` (${result.extra})` : ""}`);
console.log(`\n${results.length - failed.length} de ${results.length} verificações do Painel passaram (servidor isolado, banco temporário apagado).`);
process.exit(failed.length ? 1 : 0);
