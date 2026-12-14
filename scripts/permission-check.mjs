// Teste de permissões das APIs, de ponta a ponta, contra o Portal rodando localmente.
// Cria dois usuários temporários ("Somente leitura" e "Membro") no banco LOCAL, chama as APIs
// com cada perfil e sem login, confere que o servidor bloqueia o que deve, e apaga tudo no fim.
//
// Uso (com o Portal rodando em outra janela: npm run dev):
//   npm run test:permissions
//   PORTAL_TEST_URL=http://127.0.0.1:5173 npm run test:permissions
import { execFileSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";

const BASE = (process.env.PORTAL_TEST_URL || "http://127.0.0.1:5173").replace(/\/$/, "");
if (!/^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/.test(BASE)) {
  console.error("Este teste mexe no banco local e só roda contra o Portal local (127.0.0.1 ou localhost).");
  process.exit(2);
}

function sql(command) {
  const output = execFileSync(process.execPath, ["--import", "./scripts/sites-env.mjs", "./node_modules/wrangler/bin/wrangler.js", "d1", "execute", "DB", "--local", "--config", "dist/server/wrangler.json", "--persist-to", ".wrangler/state", "--json", "--command", command], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  return JSON.parse(output);
}

const MARK = "teste-permissao";
const people = { viewer: { role: "viewer" }, member: { role: "member" } };
const sha256 = (value) => createHash("sha256").update(value).digest("hex");
const expires = new Date(Date.now() + 3600000).toISOString();
const now = new Date().toISOString();

function cleanup() {
  sql(`delete from time_entries where note = '${MARK}';`);
  sql(`delete from tasks where title = '${MARK}';`);
  sql(`delete from attachments where owner_type = 'portal_report' and owner_id in (select id from portal_reports where title = '${MARK}');`);
  sql(`delete from portal_reports where title = '${MARK}';`);
  sql(`delete from teams where name = '${MARK}';`);
  sql(`delete from client_systems where name = '${MARK}';`);
  sql(`delete from goals where title = '${MARK}';`);
  sql(`delete from company_systems where name = '${MARK}';`);
  sql(`delete from kb_articles where title = '${MARK}';`);
  sql(`delete from members where user_id like '${MARK}-%';`);
  sql(`delete from audit_logs where actor_user_id like '${MARK}-%';`);
}

const results = [];
async function expectStatus(label, who, method, path, body, expected, extraHeaders = {}) {
  const headers = { Origin: BASE, ...extraHeaders };
  if (who) headers.Cookie = `estoque_session=${people[who].token}`;
  if (body) headers["Content-Type"] = "application/json";
  // O servidor local às vezes derruba a conexão logo depois de o teste gravar direto no banco: tenta de novo uma vez.
  const send = () => fetch(BASE + path, { method, headers, body: body ? JSON.stringify(body) : undefined, redirect: "manual" });
  const response = await send().catch(async () => { await new Promise((resolve) => setTimeout(resolve, 1500)); return send(); });
  const ok = Array.isArray(expected) ? expected.includes(response.status) : response.status === expected;
  results.push({ ok, label, who: who ?? "sem login", got: response.status, expected });
}

try {
  cleanup();
  for (const [key, person] of Object.entries(people)) {
    person.token = randomBytes(32).toString("hex");
    sql(`insert into members (user_id, name, email, role, permissions, active) values ('${MARK}-${key}', 'Teste ${key}', '${MARK}-${key}@pendente.local', '${person.role}', '{}', 1);`);
    const [{ results: [row] }] = sql(`select id from members where user_id = '${MARK}-${key}';`);
    person.id = row.id;
    sql(`insert into sessions (member_id, token_hash, expires_at, last_seen_at, device) values (${row.id}, '${sha256(person.token)}', '${expires}', '${now}', 'Teste de permissões');`);
  }

  // Sem login: nada abre.
  for (const path of ["/api/tasks", "/api/tickets", "/api/agenda", "/api/inventory", "/api/projects", "/api/knowledge"]) await expectStatus(`ler ${path}`, null, "GET", path, null, 401);
  await expectStatus("criar demanda", null, "POST", "/api/tasks", { action: "createTask", title: "x" }, 401);
  await expectStatus("ver plano de uma demanda", null, "GET", "/api/planning?taskId=1", null, 401);
  await expectStatus("registrar ausência", null, "POST", "/api/absences", { action: "addAbsence" }, 401);

  // Pedido vindo de outro site é recusado, mesmo com login.
  await expectStatus("POST de outro site", "member", "POST", "/api/tasks", { action: "createTask", title: "x" }, 403, { Origin: "https://site-estranho.example" });

  // Somente leitura: lê, mas não altera nada.
  await expectStatus("ler demandas", "viewer", "GET", "/api/tasks", null, 200);
  for (const [path, action] of [["/api/tasks", "createTask"], ["/api/tickets", "createTicket"], ["/api/projects", "saveProject"], ["/api/knowledge", "saveArticle"], ["/api/time-entries", "addEntry"], ["/api/absences", "addAbsence"]]) {
    await expectStatus(`${action} (${path})`, "viewer", "POST", path, { action }, 403);
  }
  await expectStatus("cadastrar item do estoque", "viewer", "POST", "/api/inventory", { action: "addItem", name: "x" }, 403);

  // Só administradores (vale para leitura e membro).
  for (const who of ["viewer", "member"]) {
    await expectStatus("ver histórico e cópias", who, "GET", "/api/admin", null, 403);
    await expectStatus("ver a visão geral da administração", who, "GET", "/api/admin?view=overview", null, 403);
    await expectStatus("ver o rascunho da marca", who, "GET", "/api/brand?manage=1", null, 403);
    await expectStatus("publicar a marca", who, "POST", "/api/brand", { action: "publish" }, 403);
    await expectStatus("mudar os prazos de SLA", who, "POST", "/api/admin", { action: "saveTicketRules", rules: {} }, 403);
    await expectStatus("cadastrar sistema no catálogo", who, "POST", "/api/systems", { action: "save", name: "x", url: "https://exemplo.test", kind: "use" }, 403);
    await expectStatus("excluir sistema do catálogo", who, "POST", "/api/systems", { action: "delete", id: 1 }, 403);
    await expectStatus("mudar os tipos de chamado", who, "POST", "/api/admin", { action: "saveTicketTypes", types: [] }, 403);
    await expectStatus("restaurar versão da marca", who, "POST", "/api/brand", { action: "restore", versionId: "x" }, 403);
    await expectStatus("baixar cópia de segurança", who, "POST", "/api/admin", { action: "backup" }, 403);
    await expectStatus("adicionar usuário", who, "POST", "/api/inventory", { action: "addMember", name: "x" }, 403);
    await expectStatus("mudar permissão", who, "POST", "/api/inventory", { action: "updateMemberRole", userId: "x", role: "admin" }, 403);
    await expectStatus("desativar usuário", who, "POST", "/api/inventory", { action: "updateMemberActive", userId: "x", active: false }, 403);
    await expectStatus("desconectar outra pessoa", who, "POST", "/api/auth", { action: "endMemberSessions", memberId: 1 }, 403);
    await expectStatus("modelos de demanda", who, "POST", "/api/templates", { action: "saveTemplate" }, 403);
    await expectStatus("importar planilha", who, "POST", "/api/import", { action: "preview" }, 403);
    await expectStatus("configurar Jira", who, "GET", "/api/jira", null, 403);
    await expectStatus("salvar conexão do Jira", who, "POST", "/api/jira", { action: "saveConnection" }, 403);
    await expectStatus("gerenciar times", who, "POST", "/api/people", { action: "saveTeam", name: "x" }, 403);
    await expectStatus("editar perfil de outra pessoa", who, "POST", "/api/people", { action: "updateProfile", memberId: 1 }, 403);
  }

  // Membro: trabalha normalmente, mas não exclui nem administra.
  await expectStatus("ler demandas", "member", "GET", "/api/tasks", null, 200);
  await expectStatus("excluir demanda", "member", "POST", "/api/tasks", { action: "deleteTask", taskId: 1 }, 403);
  await expectStatus("lista de clientes", "member", "POST", "/api/tasks", { action: "saveClient", name: "x" }, 403);
  await expectStatus("excluir chamado", "member", "POST", "/api/tickets", { action: "deleteTicket", ticketId: 1 }, 403);
  await expectStatus("excluir projeto", "member", "POST", "/api/projects", { action: "deleteProject", projectId: 1 }, 403);
  await expectStatus("publicar no mural (sem ser líder)", "member", "POST", "/api/announcements", { action: "createNotice", title: "x", body: "x" }, 403);
  await expectStatus("lançar horas de outra pessoa", "member", "POST", "/api/time-entries", { action: "addEntry", memberId: 1, taskId: 1, workDate: new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date()), hours: 1 }, 403);

  // Anexos, repetição, avaliação e calendário.
  await expectStatus("ver anexos sem login", null, "GET", "/api/attachments?ownerType=task&ownerId=1", null, 401);
  await expectStatus("excluir anexo (somente leitura)", "viewer", "POST", "/api/attachments", { action: "delete", id: 1 }, 403);
  await expectStatus("repetir demanda (somente leitura)", "viewer", "POST", "/api/tasks", { action: "saveRecurrence", taskId: 1, frequency: "weekly", day: 1 }, 403);
  await expectStatus("avaliar chamado (somente leitura)", "viewer", "POST", "/api/tickets", { action: "rateTicket", ticketId: 1, rating: 5 }, 403);
  await expectStatus("calendário com link inválido", null, "GET", "/api/agenda/ics?token=1.0000000000000000000000000000000000000000000000000000000000000000", null, 404);
  await expectStatus("calendário sem link", null, "GET", "/api/agenda/ics", null, 404);

  // Respostas prontas, dependências, cronômetro, passagem de plantão.
  await expectStatus("criar resposta pronta (somente leitura)", "viewer", "POST", "/api/tickets", { action: "saveReply", title: "x", body: "x" }, 403);
  await expectStatus("ligar dependência (somente leitura)", "viewer", "POST", "/api/tasks", { action: "addDependency", taskId: 1, blockedById: 2 }, 403);
  await expectStatus("iniciar cronômetro (somente leitura)", "viewer", "POST", "/api/time-entries", { action: "startTimer", taskId: 1 }, 403);
  await expectStatus("registrar passagem de plantão (somente leitura)", "viewer", "POST", "/api/handoffs", { action: "createHandoff", body: "x" }, 403);
  await expectStatus("ver passagem de plantão sem login", null, "GET", "/api/handoffs", null, 401);

  // Clientes e acessos, sprints, retrospectivas e integração.
  for (const path of ["/api/clients", "/api/sprints", "/api/retros", "/api/onboarding"]) await expectStatus(`ler ${path}`, null, "GET", path, null, 401);
  await expectStatus("ver senha de sistema (somente leitura)", "viewer", "POST", "/api/clients", { action: "revealPassword", systemId: 1 }, 403);
  for (const who of ["viewer", "member"]) {
    await expectStatus("cadastrar acesso de sistema", who, "POST", "/api/clients", { action: "saveSystem", clientId: 1, name: "x", environment: "demo" }, 403);
    await expectStatus("editar ficha do cliente", who, "POST", "/api/clients", { action: "saveProfile", clientId: 1 }, 403);
    await expectStatus("começar integração", who, "POST", "/api/onboarding", { action: "createOnboarding", memberId: 1, startDate: "2026-01-01", steps: "x" }, 403);
  }
  await expectStatus("criar sprint (somente leitura)", "viewer", "POST", "/api/sprints", { action: "saveSprint", name: "x", startDate: "2026-01-05", endDate: "2026-01-09" }, 403);
  await expectStatus("criar retrospectiva (somente leitura)", "viewer", "POST", "/api/retros", { action: "createRetro", title: "x" }, 403);
  await expectStatus("excluir sprint (membro)", "member", "POST", "/api/sprints", { action: "deleteSprint", sprintId: 1 }, [403, 404]);
  // Avaliação trimestral e metas.
  await expectStatus("ver avaliação sem login", null, "GET", "/api/reviews", null, 401);
  await expectStatus("ver metas sem login", null, "GET", "/api/goals", null, 401);
  for (const who of ["viewer", "member"]) {
    await expectStatus("abrir ciclo de avaliação", who, "POST", "/api/reviews", { action: "openCycle", title: "x", endDate: "2099-01-01", peerCriteria: "a", companyCriteria: "a", managerCriteria: "a" }, 403);
    await expectStatus("mudar gestão avaliada", who, "POST", "/api/reviews", { action: "saveManager", name: "x" }, 403);
  }
  await expectStatus("criar meta (somente leitura)", "viewer", "POST", "/api/goals", { action: "saveGoal", year: 2026, scope: "team", teamId: 1, title: "x", target: 1 }, 403);
  await expectStatus("criar meta de time sem ser líder", "member", "POST", "/api/goals", { action: "saveGoal", year: 2026, scope: "team", teamId: 1, title: "x", target: 1 }, 403);
  await expectStatus("criar meta individual sem ser líder", "member", "POST", "/api/goals", { action: "saveGoal", year: 2026, scope: "person", memberId: 1, title: "x", target: 1 }, 403);
  // Checklist da meta: só a pessoa, quem é do time, líderes e administradores marcam.
  sql(`insert into goals (year, scope, member_id, title, target, mode) values (2026, 'person', 1, '${MARK}', 100, 'checklist'); insert into goals (year, scope, team_id, title, target, mode) select 2026, 'team', id, '${MARK}', 100, 'checklist' from teams order by id limit 1;`);
  sql(`insert into goal_items (goal_id, text) select id, 'x' from goals where title = '${MARK}';`);
  const [{ results: checklistGoals }] = sql(`select g.id, g.scope, i.id item from goals g join goal_items i on i.goal_id = g.id where g.title = '${MARK}';`);
  for (const goal of checklistGoals) {
    const what = goal.scope === "person" ? "meta individual de outra pessoa" : "meta de time de que não faz parte";
    await expectStatus(`marcar item da ${what}`, "member", "POST", "/api/goals", { action: "toggleItem", goalId: goal.id, itemId: goal.item, done: true }, [403, 404]);
    await expectStatus(`marcar item da ${what} (somente leitura)`, "viewer", "POST", "/api/goals", { action: "toggleItem", goalId: goal.id, itemId: goal.item, done: true }, 403);
  }
  await expectStatus("resultados de ciclo inexistente", "member", "GET", "/api/reviews?results=999999", null, 404);

  // Módulos opcionais: só administrador liga e desliga.
  await expectStatus("ver módulos sem login", null, "GET", "/api/modules", null, 401);
  await expectStatus("membro desligando módulo", "member", "POST", "/api/modules", { action: "save", copa: false, maintenance: false }, 403);
  await expectStatus("somente leitura desligando módulo", "viewer", "POST", "/api/modules", { action: "save", copa: false, maintenance: false }, 403);

  // 1:1 e plano de desenvolvimento, pesquisa de clima, equipamentos e incidentes.
  for (const path of ["/api/one-on-ones", "/api/pulse", "/api/assets", "/api/incidents", "/api/trends"]) await expectStatus(`ler ${path} sem login`, null, "GET", path, null, 401);
  await expectStatus("marcar 1:1 com quem não lidera", "member", "POST", "/api/one-on-ones", { action: "saveMeeting", memberId: 1, date: "2099-01-01" }, 403);
  await expectStatus("criar ação no plano de outra pessoa", "member", "POST", "/api/one-on-ones", { action: "saveAction", memberId: 1, title: "x" }, 403);
  await expectStatus("ler o próprio 1:1 e plano", "viewer", "GET", "/api/one-on-ones", null, 200);
  await expectStatus("responder a pesquisa de clima (somente leitura participa)", "viewer", "GET", "/api/pulse", null, 200);
  for (const who of ["viewer", "member"]) {
    await expectStatus("configurar a pesquisa de clima", who, "POST", "/api/pulse", { action: "saveSettings", enabled: false, questions: "x" }, 403);
    await expectStatus("cadastrar equipamento", who, "POST", "/api/assets", { action: "saveAsset", kind: "equipment", name: "x" }, 403);
  }
  await expectStatus("registrar incidente (somente leitura)", "viewer", "POST", "/api/incidents", { action: "saveIncident", title: "x", startedAt: "2026-01-01T10:00" }, 403);
  await expectStatus("excluir incidente (membro)", "member", "POST", "/api/incidents", { action: "deleteIncident", incidentId: 1 }, 403);

  // Conversas: precisa estar logado; ninguém mexe no que é dos outros (fora administradores nos canais).
  await expectStatus("ler conversas sem login", null, "GET", "/api/chat", null, 401);
  await expectStatus("enviar mensagem sem login", null, "POST", "/api/chat", { action: "send", channelId: 1, body: "x" }, 401);
  await expectStatus("ler conversas (somente leitura participa)", "viewer", "GET", "/api/chat", null, 200);
  await expectStatus("ler conversa que não existe", "member", "GET", "/api/chat?channel=999999", null, 404);
  await expectStatus("arquivar canal de outra pessoa", "member", "POST", "/api/chat", { action: "archiveChannel", channelId: 1 }, 403);
  await expectStatus("buscar GIFs sem login", null, "GET", "/api/gifs?q=oi", null, 401);
  for (const who of ["viewer", "member"]) await expectStatus("configurar a chave dos GIFs", who, "POST", "/api/gifs", { action: "saveKey", key: "abcdefghijklmnop1234" }, 403);

  // Copa: compras em lote, pedidos e avisos.
  await expectStatus("ler pedidos da Copa sem login", null, "GET", "/api/copa", null, 401);
  await expectStatus("ler pedidos da Copa (somente leitura)", "viewer", "GET", "/api/copa", null, 200);
  await expectStatus("registrar compras em lote (somente leitura)", "viewer", "POST", "/api/inventory", { action: "purchaseBatch", lines: [{ itemId: 1, quantity: 1 }] }, 403);
  await expectStatus("pedir item da Copa (somente leitura)", "viewer", "POST", "/api/copa", { action: "createRequest", title: MARK }, 403);
  await expectStatus("apoiar pedido (somente leitura)", "viewer", "POST", "/api/copa", { action: "vote", requestId: 1, on: true }, 403);
  for (const who of ["viewer", "member"]) {
    await expectStatus("decidir pedido da Copa", who, "POST", "/api/copa", { action: "decide", requestId: 1, decision: "approve" }, 403);
    await expectStatus("configurar quem cuida das compras", who, "POST", "/api/copa", { action: "saveAlerts", memberIds: [], channelId: null }, 403);
  }

  // Senha de um acesso de outro time: membro fora do time não vê.
  const [{ results: [client] }] = sql("select id from clients limit 1;");
  const [{ results: [team] }] = sql("select id from teams limit 1;");
  if (client && team) {
    sql(`insert into client_systems (client_id, team_id, name, created_by_name) values (${client.id}, ${team.id}, '${MARK}', '${MARK}');`);
    const [{ results: [system] }] = sql(`select id from client_systems where name = '${MARK}';`);
    await expectStatus("ver senha de acesso de outro time (membro)", "member", "POST", "/api/clients", { action: "revealPassword", systemId: system.id }, 403);
    const readDetail = () => fetch(`${BASE}/api/clients?clientId=${client.id}`, { headers: { Cookie: `estoque_session=${people.member.token}` } }).then((response) => response.json());
    const detail = await readDetail().catch(async () => { await new Promise((resolve) => setTimeout(resolve, 1500)); return readDetail(); });
    const leaked = detail.systems?.find((entry) => entry.id === system.id);
    results.push({ ok: Boolean(leaked) && leaked.username === null && leaked.canSeeLogin === false, label: "usuário do acesso escondido de quem não é do time", who: "member", got: leaked ? `username=${leaked.username}` : "não listado", expected: "username=null" });
  }

  // Auditoria: a tentativa barrada fica registrada (uma vez só, mesmo repetida) e ninguém apaga o histórico.
  await expectStatus("abrir a Administração de novo", "member", "GET", "/api/admin?view=audit", null, 403);
  const [{ results: [denials] }] = sql(`select count(*) as total from audit_logs where action = 'access_denied' and result = 'denied' and actor_user_id = '${MARK}-member' and details = 'Abrir a Administração';`);
  results.push({ ok: denials.total === 1, label: "tentativa barrada registrada uma vez", who: "member", got: String(denials.total), expected: "1" });
  for (const method of ["DELETE", "PUT", "PATCH"]) await expectStatus(`alterar o histórico por ${method}`, "member", method, "/api/admin", null, [401, 403, 404, 405]);

  // Catálogo: a senha só sai para time autorizado; somente leitura nunca.
  sql(`insert into company_systems (name, url, username, password_enc) values ('${MARK}', 'https://exemplo.test', 'usuario', 'x');`);
  const [{ results: [catalog] }] = sql(`select id from company_systems where name = '${MARK}';`);
  await expectStatus("ler o catálogo sem login", null, "GET", "/api/systems", null, 401);
  await expectStatus("ler o catálogo", "viewer", "GET", "/api/systems", null, 200);
  for (const who of ["viewer", "member"]) await expectStatus("ver senha de sistema sem estar no time", who, "POST", "/api/systems", { action: "revealPassword", id: catalog.id }, 403);
  const listed = await fetch(`${BASE}/api/systems`, { headers: { Cookie: `estoque_session=${people.member.token}` } }).then((response) => response.json());
  const hidden = listed.systems?.find((entry) => entry.id === catalog.id);
  results.push({ ok: Boolean(hidden) && hidden.username === null && !JSON.stringify(listed).includes("password_enc") && !("passwordEnc" in hidden), label: "usuário e senha fora da lista para quem não é do time", who: "member", got: hidden ? `username=${hidden.username}` : "não listado", expected: "username=null" });

  // Base de conhecimento: artigo restrito some para quem não é do time (lista, versões, edição, exclusão, busca); link interno é recusado; somente leitura não adiciona link.
  sql(`insert into kb_articles (title, body, visibility, created_by_name, updated_by_name) values ('${MARK}', 'Texto restrito do teste', 'teams', 'Teste', 'Teste');`);
  const [{ results: [secret] }] = sql(`select id from kb_articles where title = '${MARK}';`);
  const kbList = async (who) => { const send = () => fetch(`${BASE}/api/knowledge`, { headers: { Cookie: `estoque_session=${people[who].token}` } }); const response = await send().catch(async () => { await new Promise((resolve) => setTimeout(resolve, 2000)); return send(); }); return response.json(); };
  const seen = async (who) => ((await kbList(who)).articles ?? []).some((entry) => entry.id === secret.id);
  for (const who of ["member", "viewer"]) { const got = String(await seen(who)); results.push({ ok: got === "false", label: "artigo restrito fora da lista de quem não é do time", who, got, expected: "false" }); }
  await expectStatus("versões de artigo restrito", "member", "GET", `/api/knowledge?versions=${secret.id}`, null, 404);
  await expectStatus("editar artigo restrito", "member", "POST", "/api/knowledge", { action: "saveArticle", articleId: secret.id, title: MARK, body: "invadido invadido" }, 404);
  await expectStatus("excluir artigo restrito", "member", "POST", "/api/knowledge", { action: "deleteArticle", articleId: secret.id }, 404);
  await expectStatus("adicionar link interno", "member", "POST", "/api/knowledge", { action: "saveLink", url: "http://127.0.0.1/admin" }, 400);
  await expectStatus("adicionar link sendo somente leitura", "viewer", "POST", "/api/knowledge", { action: "saveLink", url: "https://example.com/" }, 403);
  await expectStatus("ler a base sem login", null, "GET", "/api/knowledge?versions=1", null, 401);
  await expectStatus("abrir PDF da base sem login", null, "GET", `/api/knowledge?file=${secret.id}`, null, 401);
  await expectStatus("abrir PDF de artigo restrito", "member", "GET", `/api/knowledge?file=${secret.id}`, null, 404);
  await expectStatus("AtendeChat sem login", null, "GET", "/api/atendechat", null, 401);
  await expectStatus("AtendeChat: abrir sem login", null, "POST", "/api/atendechat", { action: "open" }, 401);
  await expectStatus("membro salvar o endereço do AtendeChat", "member", "POST", "/api/atendechat", { action: "save", url: "https://a.exemplo.com.br" }, 403);
  await expectStatus("somente leitura salvar o endereço do AtendeChat", "viewer", "POST", "/api/atendechat", { action: "save", url: "https://a.exemplo.com.br" }, 403);
  await expectStatus("membro testar o AtendeChat", "member", "POST", "/api/atendechat", { action: "test" }, 403);
  const atd = await fetch(`${BASE}/api/atendechat`, { headers: { Cookie: `estoque_session=${people.member.token}` } }).then((response) => response.json()).catch(() => ({}));
  results.push({ ok: atd.admin === undefined, label: "membro não recebe a configuração nem a ponte do AtendeChat", who: "member", got: String(atd.admin === undefined), expected: "true" });
  // Login único e vínculos do AtendeChat (entrega 2).
  await expectStatus("SSO do AtendeChat sem login", null, "POST", "/api/atendechat/sso", {}, 401);
  await expectStatus("SSO do AtendeChat com origem de outro site", "member", "POST", "/api/atendechat/sso", {}, 403, { Origin: "https://outro-site.exemplo.com" });
  await expectStatus("SSO do AtendeChat de quem não tem vínculo", "member", "POST", "/api/atendechat/sso", {}, [403, 429]);
  await expectStatus("ver vínculos do AtendeChat sem login", null, "GET", "/api/atendechat/links", null, 401);
  await expectStatus("membro ver vínculos do AtendeChat", "member", "GET", "/api/atendechat/links", null, 403);
  await expectStatus("somente leitura ver vínculos do AtendeChat", "viewer", "GET", "/api/atendechat/links", null, 403);
  await expectStatus("membro ligar pessoa ao AtendeChat", "member", "POST", "/api/atendechat/links", { action: "link", memberId: 1, atendechatUserId: 1 }, 403);
  await expectStatus("membro encerrar sessões do AtendeChat", "member", "POST", "/api/atendechat/links", { action: "endSessions", memberId: 1 }, 403);
  await expectStatus("ligar pessoa ao AtendeChat sem login", null, "POST", "/api/atendechat/links", { action: "link", memberId: 1, atendechatUserId: 1 }, 401);
  await expectStatus("ver revogações do AtendeChat sem login", null, "GET", "/api/atendechat/revocations", null, 401);
  await expectStatus("membro ver revogações do AtendeChat", "member", "GET", "/api/atendechat/revocations", null, 403);
  await expectStatus("membro resolver revogação do AtendeChat", "member", "POST", "/api/atendechat/revocations", { action: "resolve", id: 1, confirm: true }, 403);
  // Rotas de servidor para servidor: só com o segredo compartilhado (sessão de pessoa não vale).
  await expectStatus("troca do código SSO sem segredo", null, "POST", "/api/atendechat/sso/exchange", { code: "a".repeat(64) }, [401, 503]);
  await expectStatus("troca do código SSO com sessão de administrador, sem segredo", "member", "POST", "/api/atendechat/sso/exchange", { code: "a".repeat(64) }, [401, 503]);
  await expectStatus("validação do SSO sem segredo", null, "POST", "/api/atendechat/sso/validate", { memberId: 1, atendechatUserId: 1, sessionId: 1 }, [401, 503]);
  await expectStatus("validação do SSO com segredo errado", null, "POST", "/api/atendechat/sso/validate", { memberId: 1, atendechatUserId: 1, sessionId: 1 }, [401, 503], { Authorization: "Bearer segredo-errado" });
  await expectStatus("perguntar à base sem login", null, "POST", "/api/ai", { action: "askKb", question: "como emitir nota fiscal" }, 401);
  await expectStatus("membro ligar o Perguntar à base", "member", "POST", "/api/ai", { action: "setKbAsk", enabled: true }, 403);
  await expectStatus("somente leitura ligar o Perguntar à base", "viewer", "POST", "/api/ai", { action: "setKbAsk", enabled: true }, 403);
  const sendPdf = async (who, bytes, name = "teste.pdf") => { const form = new FormData(); form.set("file", new File([bytes], name, { type: name.endsWith(".pdf") ? "application/pdf" : "text/markdown" })); form.set("pages", "[]"); const send = () => fetch(`${BASE}/api/knowledge`, { method: "POST", body: form, headers: { Origin: BASE, Cookie: `estoque_session=${people[who].token}` } }); const response = await send().catch(async () => { await new Promise((resolve) => setTimeout(resolve, 1500)); return send().catch(() => null); }); return response ? response.status : 0; };
  for (const [label, who, bytes, wanted, name] of [["enviar PDF sendo somente leitura", "viewer", "%PDF-1.4 teste", 403], ["enviar Markdown sendo somente leitura", "viewer", "# Titulo\n\nTexto de teste", 403, "teste.md"], ["enviar arquivo falso como PDF", "member", "<html>nao sou pdf</html>", 400], ["enviar Markdown que é binário", "member", "MZ\u0000\u0001\u0002\u0003\u0004\u0005\u0006\u0007\u0008", 400, "teste.md"]]) { const got = await sendPdf(who, bytes, name); results.push({ ok: got === wanted, label, who, got, expected: wanted }); }

  // Horas por período: quem não é líder nem administrador não recebe o nome nem a anotação de outra pessoa.
  const day = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
  sql(`insert into tasks (title) values ('${MARK}');`);
  sql(`insert into time_entries (task_id, member_id, member_name, work_date, hours, note) select id, ${people.viewer.id}, 'Teste viewer', '${day}', 1, '${MARK}' from tasks where title = '${MARK}';`);
  const period = async (who) => {
    // Mesma folga do expectStatus: o servidor local pode derrubar a conexão logo depois de o teste gravar no banco.
    const send = () => fetch(`${BASE}/api/time-entries?from=${day}&to=${day}`, { headers: { Cookie: `estoque_session=${people[who].token}` } });
    const response = await send().catch(async () => { await new Promise((resolve) => setTimeout(resolve, 2000)); return send(); });
    const entry = ((await response.json()).entries ?? []).find((row) => row.hours === 1 && row.workDate === day && (row.note === MARK || row.note === ""));
    return entry ? `${entry.memberName || "sem nome"} / ${entry.note || "sem anotação"}` : "nada";
  };
  const expect = (label, who, got, wanted) => results.push({ ok: got === wanted, label, who, got, expected: wanted });
  expect("horas do período sem nome de outra pessoa", "member", await period("member"), "sem nome / sem anotação");

  // Encaminhamentos (Painel › Modo Daily): criar e editar só administrador ou líder; o responsável muda a situação.
  const [{ results: [record] }] = sql(`select id from tasks where title = '${MARK}';`);
  const followup = { action: "followup_create", taskId: record.id, text: MARK, responsibleId: people.member.id, dueDate: day };
  await expectStatus("ler encaminhamentos sem login", null, "GET", "/api/standups?followups=1", null, 401);
  await expectStatus("ler encaminhamentos", "viewer", "GET", "/api/standups?followups=1", null, 200);
  await expectStatus("criar encaminhamento sem login", null, "POST", "/api/standups", followup, 401);
  await expectStatus("criar encaminhamento (somente leitura)", "viewer", "POST", "/api/standups", followup, 403);
  await expectStatus("criar encaminhamento sem ser líder", "member", "POST", "/api/standups", followup, 403);
  sql(`insert into teams (name) values ('${MARK}');`);
  sql(`insert into team_members (team_id, member_id, is_lead) select id, ${people.member.id}, 1 from teams where name = '${MARK}';`);
  expect("horas do período com nome para líder de time", "member", await period("member"), `Teste viewer / ${MARK}`);
  await expectStatus("criar encaminhamento de outra origem", "member", "POST", "/api/standups", followup, 403, { Origin: "https://exemplo.invalid" });
  await expectStatus("criar encaminhamento sem registro", "member", "POST", "/api/standups", { ...followup, taskId: undefined }, 400);
  await expectStatus("criar encaminhamento sem prazo", "member", "POST", "/api/standups", { ...followup, dueDate: "" }, 400);
  await expectStatus("criar encaminhamento como líder", "member", "POST", "/api/standups", followup, 200);
  const [{ results: [created] }] = sql(`select id from panel_followups where text = '${MARK}';`);
  sql(`delete from team_members where member_id = ${people.member.id};`);
  await expectStatus("responsável edita o texto sem ser líder", "member", "POST", "/api/standups", { action: "followup_update", id: created.id, text: "outro" }, 403);
  await expectStatus("responsável conclui", "member", "POST", "/api/standups", { action: "followup_update", id: created.id, status: "done" }, 200);
  await expectStatus("somente leitura reabre", "viewer", "POST", "/api/standups", { action: "followup_update", id: created.id, status: "open" }, 403);
  const [{ results: [history] }] = sql(`select count(*) as total from panel_followup_events where followup_id = ${created.id};`);
  expect("histórico do encaminhamento (criação e conclusão)", "member", String(history.total), "2");

  // Anexo de item que já não existe: mesmo que o arquivo tenha sobrado, não abre.
  const attach = async () => { const form = new FormData(); form.set("ownerType", "task"); form.set("ownerId", String(record.id)); form.set("file", new File(["registro de teste"], "teste.txt", { type: "text/plain" })); const send = () => fetch(`${BASE}/api/attachments`, { method: "POST", body: form, headers: { Origin: BASE, Cookie: `estoque_session=${people.member.token}` } }); const response = await send().catch(async () => { await new Promise((resolve) => setTimeout(resolve, 1500)); return send(); }); return (await response.json()).attachment; };
  const file = await attach();
  await expectStatus("abrir anexo de demanda que existe", "member", "GET", `/api/attachments?id=${file.id}`, null, 200);
  sql(`delete from tasks where id = ${record.id};`);
  await expectStatus("abrir anexo de demanda que já não existe", "member", "GET", `/api/attachments?id=${file.id}`, null, 404);
  await expectStatus("apagar o anexo de teste", "member", "POST", "/api/attachments", { action: "delete", id: file.id }, 200);

  // Prints de relato de problema: só quem relatou (e administradores) enviam e abrem. Aqui o dono é o "Somente leitura".
  const request = async (who, path, init) => { const send = () => fetch(BASE + path, { ...init, headers: { Origin: BASE, Cookie: `estoque_session=${people[who].token}`, ...init.headers } }); return send().catch(async () => { await new Promise((resolve) => setTimeout(resolve, 1500)); return send(); }); };
  const reported = await (await request("viewer", "/api/portal-reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "create", kind: "bug", title: MARK }) })).json();
  const reportId = reported.report.id;
  const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0];
  const print = async (who, name = "tela.png", bytes = png) => { const form = new FormData(); form.set("ownerType", "portal_report"); form.set("ownerId", String(reportId)); form.set("file", new File([new Uint8Array(bytes)], name)); const response = await request(who, "/api/attachments", { method: "POST", body: form }); return { status: response.status, data: await response.json().catch(() => ({})) }; };
  expect("outra pessoa não envia print no relato alheio", "member", String((await print("member")).status), "404");
  expect("print que não é imagem é recusado", "viewer", String((await print("viewer", "notas.txt", [1, 2, 3])).status), "400");
  expect("print com conteúdo falso é recusado", "viewer", String((await print("viewer", "falso.png", [1, 2, 3, 4])).status), "400");
  const sent = [];
  for (let index = 0; index < 5; index++) sent.push(await print("viewer"));
  expect("quem relatou envia cinco prints", "viewer", sent.map((item) => item.status).join(","), "201,201,201,201,201");
  expect("o sexto print é recusado", "viewer", String((await print("viewer")).status), "400");
  const printId = sent[0].data.attachment?.id;
  await expectStatus("quem relatou abre o print", "viewer", "GET", `/api/attachments?id=${printId}`, null, 200);
  await expectStatus("outra pessoa não abre o print", "member", "GET", `/api/attachments?id=${printId}`, null, 404);
  await expectStatus("outra pessoa não lista os prints", "member", "GET", `/api/attachments?ownerType=portal_report&ownerId=${reportId}`, null, 404);
  await expectStatus("outra pessoa não apaga o print", "member", "POST", "/api/attachments", { action: "delete", id: printId }, 404);
  await expectStatus("sem login não abre o print", null, "GET", `/api/attachments?id=${printId}`, null, 401);
  await expectStatus("quem relatou tira o relato", "viewer", "POST", "/api/portal-reports", { action: "delete", reportId }, 200);
  await expectStatus("print some junto com o relato", "viewer", "GET", `/api/attachments?id=${printId}`, null, 404);
} finally {
  cleanup();
}

const failed = results.filter((result) => !result.ok);
for (const result of results) console.log(`${result.ok ? "ok  " : "FALHOU"}  [${result.who}] ${result.label}: ${result.got}${result.ok ? "" : ` (esperado ${result.expected})`}`);
console.log(`\n${results.length - failed.length} de ${results.length} verificações de permissão passaram.`);
process.exit(failed.length ? 1 : 0);
