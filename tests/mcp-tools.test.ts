// Ferramentas do MCP de demandas e chamados, contra um "Portal" de mentira em memória (nada de banco, rede nem dados reais).
// O de mentira recusa o que as rotas de verdade recusam: pessoa inativa/inexistente, perfil Somente leitura, quem não é do time.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildTools, DUPLICATE_WINDOW_MS, type CallFn, type ToolContext } from "../app/mcp-tool-defs.ts";
import { taskCategories } from "../app/tasks.ts";
import { DEFAULT_TYPE_RULES } from "../app/ticket-types.ts";
import { DEDUPE_WINDOW_MS, holdsRequest, ticketRequestKey } from "../app/ticket-dedupe.ts";

type Json = Record<string, unknown>;
type Ticket = Json & { id: number };

const ME = { id: 1, name: "Ana Souza", username: "ana", role: "member" };
// Só pessoas ATIVAS aparecem nas listas das rotas (a Beatriz está inativa e por isso não está aqui).
const MEMBERS = [{ id: 1, name: "Ana Souza" }, { id: 2, name: "Carlos Lima" }, { id: 3, name: "Ana Paula" }, { id: 5, name: "Diego Alves" }];
const TEAMS = [{ id: 1, name: "Suporte" }, { id: 2, name: "Desenvolvimento" }];
const CLIENTS = [{ id: 7, name: "Padaria Exemplo", active: true }, { id: 8, name: "Cliente Antigo", active: false }, { id: 9, name: "Outro Inativo", active: false }];

function portal(options: { me?: Json; viewer?: boolean; failAssign?: boolean; peopleDown?: boolean; delayMs?: number; staleList?: boolean } = {}) {
  const state = {
    calls: [] as { path: string; method: string; payload?: Json; query?: string }[],
    tickets: [] as Ticket[], nextTicket: 100,
    // Como o índice único do servidor: chave do pedido -> chamado que a segura.
    keys: new Map<string, number>(),
    // Demanda 9 está com o cliente 8 (inativo); a 4 não tem cliente.
    tasks: [{ id: 9, title: "Existente", clientId: 8, owners: [1], support: [], status: "todo" }, { id: 4, title: "Outra", clientId: null, owners: [1], support: [], status: "todo" }] as Json[],
    me: options.me ?? { id: 1, isAdmin: false, canEdit: !options.viewer, teamIds: [1] },
    failAssign: Boolean(options.failAssign),
  };
  const call: CallFn = async <T = Json>(_ctx: ToolContext, path: string, method: "GET" | "POST", payload?: Json, query?: string) => {
    state.calls.push({ path, method, payload, query });
    if (path === "/api/tasks" && method === "GET") return { tasks: state.tasks, members: MEMBERS, clients: CLIENTS, teams: TEAMS, categories: [...taskCategories], me: { id: 1, teamIds: [1] } } as T;
    if (path === "/api/tasks" && method === "POST") {
      if (options.viewer) throw new Error("Seu perfil pode apenas visualizar as demandas.");
      const ids = [...((payload?.owners as number[] | undefined) ?? []), ...((payload?.support as number[] | undefined) ?? [])];
      if (ids.some((id) => !MEMBERS.some((person) => person.id === id))) throw new Error("Escolha responsáveis ativos.");
      return { task: { id: payload?.action === "updateTask" ? payload.taskId : 50, title: payload?.title ?? "", status: payload?.status ?? "todo", dueDate: null, priority: 0 } } as T;
    }
    if (path === "/api/people" && method === "GET") {
      if (options.peopleDown) throw new Error("Sem acesso.");
      return { people: MEMBERS.map((person) => ({ ...person, email: `${person.id}@exemplo.com`, phone: "11 90000-0000", birthday: "1990-01-01" })), teams: [{ id: 1, name: "Suporte", members: [{ memberId: 1 }, { memberId: 2 }] }, { id: 2, name: "Desenvolvimento", members: [{ memberId: 5 }] }] } as T;
    }
    if (path === "/api/tickets" && method === "GET") {
      // Como a rota real, devolve uma CÓPIA do que existe naquele instante. Com atraso, simula duas chamadas ao mesmo tempo:
      // as duas leem a lista antes de qualquer uma criar.
      const snapshot = options.staleList ? [] : JSON.parse(JSON.stringify(state.tickets));
      if (options.delayMs) await new Promise((resolve) => setTimeout(resolve, options.delayMs));
      return { tickets: snapshot, members: MEMBERS, teams: TEAMS, types: DEFAULT_TYPE_RULES, me: state.me } as T;
    }
    if (path === "/api/tickets" && method === "POST") {
      if (options.viewer) throw new Error("Seu perfil pode apenas visualizar os chamados.");
      if (payload?.action === "createTicket") {
        let key: string | null = null;
        if (payload.dedupe === true) {
          // Como a rota: libera a chave de chamado encerrado ou velho, e quem chegar com a chave presa recebe o chamado que a segura.
          key = await ticketRequestKey({ requesterId: ME.id, teamId: payload.teamId as number, title: String(payload.title), description: String(payload.description), type: String(payload.type), urgency: String(payload.urgency), client: String(payload.client) });
          const holderId = state.keys.get(key);
          const holder = state.tickets.find((entry) => entry.id === holderId);
          if (holder && holdsRequest(String(holder.status)) && Date.now() - Date.parse(String(holder.createdAt)) < DEDUPE_WINDOW_MS) return { ticket: JSON.parse(JSON.stringify(holder)), existing: true } as T;
          state.keys.delete(key);
        }
        const ticket: Ticket = { id: state.nextTicket++, title: payload.title, description: payload.description, status: "open", urgency: payload.urgency, type: payload.type, client: payload.client, teamId: payload.teamId, requesterId: 1, requesterName: ME.name, assigneeId: null, createdAt: new Date().toISOString(), commentCount: 0, source: "portal", externalKey: null };
        state.tickets.push(ticket);
        if (key) state.keys.set(key, ticket.id);
        return { ticket } as T;
      }
      if (payload?.action === "updateTicket") {
        const ticket = state.tickets.find((entry) => entry.id === payload.ticketId);
        if (!ticket) throw new Error("Chamado não encontrado.");
        if (state.failAssign && "assigneeId" in payload) throw new Error("Somente o time responsável pode alterar o chamado.");
        for (const key of ["assigneeId", "title", "description", "client", "status", "urgency", "type", "teamId"]) if (key in payload) ticket[key] = payload[key];
        return { ticket } as T;
      }
    }
    throw new Error(`Rota não prevista no teste: ${method} ${path}`);
  };
  const tools = buildTools({ call });
  const ctx: ToolContext = { member: ME, origin: "http://portal.teste", areas: new Set() };
  const run = (name: string, args: Json) => tools.find((tool) => tool.name === name)!.run(args, ctx);
  const posts = (path: string) => state.calls.filter((entry) => entry.method === "POST" && entry.path === path);
  return { state, tools, run, posts };
}

// ---------------------------------------------------------------------------------------------------------- demandas

test("MCP demanda 1: cria com responsáveis, apoio, time e categoria (ids certos na rota)", async () => {
  const p = portal();
  const result = await p.run("criar_demanda", { titulo: "Ajustar relatório", responsaveis: ["Ana Souza", "Carlos"], apoio: [5], time: "Suporte", categoria: "análise", cliente: "Padaria Exemplo", prioridade: "alta", prazo: "2026-12-20", status: "in_progress", descricao: "Conferir totais." }) as Json;
  const sent = p.posts("/api/tasks")[0].payload!;
  assert.deepEqual(sent, { action: "createTask", title: "Ajustar relatório", description: "Conferir totais.", status: "in_progress", priority: 2, dueDate: "2026-12-20", owners: [1, 2], clientId: 7, support: [5], teamId: 1, category: "Análise" });
  assert.deepEqual(result, { criada: "DEM-50", id: 50, titulo: "Ajustar relatório", responsaveis: ["Ana Souza", "Carlos Lima"], apoio: ["Diego Alves"], time: "Suporte", cliente: "Padaria Exemplo", categoria: "Análise" });
});

test("MCP demanda 2: atualiza os responsáveis (substitui a lista) por nome e por id", async () => {
  const p = portal();
  await p.run("atualizar_demanda", { id: "DEM-9", responsaveis: ["Carlos Lima", 5] });
  assert.deepEqual(p.posts("/api/tasks")[0].payload, { action: "updateTask", taskId: 9, owners: [2, 5] });
});

test("MCP demanda 3: atualizar o apoio não manda (nem apaga) os responsáveis", async () => {
  const p = portal();
  const result = await p.run("atualizar_demanda", { id: 9, apoio: ["Diego Alves"] }) as Json;
  const sent = p.posts("/api/tasks")[0].payload!;
  assert.deepEqual(sent, { action: "updateTask", taskId: 9, support: [5] });
  assert.equal("owners" in sent, false);
  assert.deepEqual(result.alterado, ["apoio"]);
});

test("MCP demanda 4: atualiza time, cliente e categoria; 'nenhum' tira", async () => {
  const p = portal();
  await p.run("atualizar_demanda", { id: 9, time: "Desenvolvimento", categoria: "reunião", cliente: "Padaria Exemplo" });
  await p.run("atualizar_demanda", { id: 9, time: "nenhum", cliente: "nenhum", categoria: "nenhuma" });
  assert.deepEqual(p.posts("/api/tasks")[0].payload, { action: "updateTask", taskId: 9, teamId: 2, clientId: 7, category: "Reunião" });
  assert.deepEqual(p.posts("/api/tasks")[1].payload, { action: "updateTask", taskId: 9, teamId: null, clientId: null, category: "" });
});

test("MCP demanda 5: campos omitidos não vão para a rota (nada é apagado nem trocado)", async () => {
  const p = portal();
  await p.run("atualizar_demanda", { id: 9, status: "done" });
  assert.deepEqual(p.posts("/api/tasks")[0].payload, { action: "updateTask", taskId: 9, status: "done" });
  // Só status: nem consultou pessoas, times ou clientes.
  assert.equal(p.state.calls.filter((entry) => entry.method === "GET").length, 0);
  await p.run("criar_demanda", { titulo: "Só o título" });
  const created = p.posts("/api/tasks")[1].payload!;
  assert.deepEqual(created, { action: "createTask", title: "Só o título", description: "", status: "todo", priority: 0, dueDate: null, owners: [1], clientId: null });
  for (const key of ["support", "teamId", "category"]) assert.equal(key in created, false);
  await assert.rejects(p.run("atualizar_demanda", { id: 9 }), /Diga o que mudar/);
});

test("MCP demanda 6: lista vazia de responsáveis é 'sem ninguém', não vira a própria pessoa; omitida continua sendo a própria pessoa", async () => {
  const p = portal();
  await p.run("criar_demanda", { titulo: "Sem dono", responsaveis: [] });
  await p.run("criar_demanda", { titulo: "Com dono padrão" });
  await p.run("atualizar_demanda", { id: 9, responsaveis: [], apoio: [] });
  const [empty, omitted, update] = p.posts("/api/tasks").map((entry) => entry.payload!);
  assert.deepEqual(empty.owners, []);
  assert.deepEqual(omitted.owners, [1]);
  assert.deepEqual([update.owners, update.support], [[], []]);
});

test("MCP demanda 7 e 8: pessoa inexistente ou inativa dá erro e nada é gravado", async () => {
  const p = portal();
  await assert.rejects(p.run("criar_demanda", { titulo: "X", responsaveis: ["Fulano Inexistente"] }), /Não encontrei nenhuma pessoa "Fulano Inexistente"/);
  // A Beatriz (id 4) está inativa: não consta nas listas.
  await assert.rejects(p.run("criar_demanda", { titulo: "X", responsaveis: ["Beatriz Rocha"] }), /Não encontrei nenhuma pessoa "Beatriz Rocha"/);
  await assert.rejects(p.run("criar_demanda", { titulo: "X", apoio: [4] }), /Não há nenhuma pessoa disponível com o id 4/);
  await assert.rejects(p.run("atualizar_demanda", { id: 9, responsaveis: [4] }), /Não há nenhuma pessoa disponível com o id 4/);
  assert.equal(p.posts("/api/tasks").length, 0);
});

test("MCP demanda 9 e 10: nome ambíguo e time inexistente dão erro explicativo", async () => {
  const p = portal();
  await assert.rejects(p.run("criar_demanda", { titulo: "X", responsaveis: ["Ana"] }), /Há mais de um\(a\) pessoa com "Ana": Ana Souza \(id 1\), Ana Paula \(id 3\)/);
  await assert.rejects(p.run("criar_demanda", { titulo: "X", responsaveis: ["Souza"] }), /Não encontrei nenhuma pessoa "Souza"\. Parecidos: Ana Souza/);
  await assert.rejects(p.run("criar_demanda", { titulo: "X", time: "Financeiro" }), /Não encontrei nenhum time "Financeiro"/);
  await assert.rejects(p.run("atualizar_demanda", { id: 9, time: 99 }), /Não há nenhum time disponível com o id 99/);
  await assert.rejects(p.run("criar_demanda", { titulo: "X", categoria: "Outra coisa" }), /Não conheço a categoria "Outra coisa"/);
  await assert.rejects(p.run("criar_demanda", { titulo: "X", status: "feito mesmo" }), /Não entendi o status/);
  assert.equal(p.posts("/api/tasks").length, 0);
});

// ---------------------------------------------------------------------------------------------------------- chamados

test("MCP chamado 11: abre com responsável (cria e depois atribui, uma vez cada)", async () => {
  const p = portal();
  const result = await p.run("abrir_chamado", { titulo: "Erro ao emitir nota", time: "Suporte", tipo: "Bug", urgencia: "alta", responsavel: "Carlos Lima" }) as Json;
  const [create, assign] = p.posts("/api/tickets").map((entry) => entry.payload!);
  assert.equal(create.action, "createTicket");
  assert.equal("assigneeId" in create, false);
  assert.deepEqual(assign, { action: "updateTicket", ticketId: 100, assigneeId: 2 });
  assert.equal(result.aberto, "CH-100");
  assert.equal(result.atendente, "Carlos Lima");
  assert.equal(result.atribuicao, "Atribuído a Carlos Lima.");
  // 'eu' e id também valem.
  await p.run("abrir_chamado", { titulo: "Outro", time: "Suporte", responsavel: "eu" });
  await p.run("abrir_chamado", { titulo: "Mais um", time: "Suporte", responsavel: "2" });
  assert.deepEqual(p.state.tickets.map((ticket) => ticket.assigneeId), [2, 1, 2]);
});

test("MCP chamado 12: sem responsável (omitido ou 'ninguem') abre só uma vez, sem atribuir", async () => {
  const p = portal();
  const result = await p.run("abrir_chamado", { titulo: "Sem dono", time: "Suporte" }) as Json;
  await p.run("abrir_chamado", { titulo: "Sem dono 2", time: "Suporte", responsavel: "ninguem" });
  assert.equal(p.posts("/api/tickets").every((entry) => entry.payload?.action === "createTicket"), true);
  assert.equal(result.atendente, null);
  assert.equal("atribuicao" in result, false);
});

test("MCP chamado 13: se a atribuição falha depois de abrir, avisa CRIADO SEM ATRIBUIÇÃO e a nova tentativa não duplica", async () => {
  const p = portal({ failAssign: true });
  await assert.rejects(p.run("abrir_chamado", { titulo: "Falha parcial", time: "Suporte", responsavel: "Carlos Lima" }), (error: Error) => {
    assert.match(error.message, /CRIADO SEM ATRIBUIÇÃO/);
    assert.match(error.message, /CH-100/);
    assert.match(error.message, /Não abra outro chamado/);
    return true;
  });
  assert.equal(p.state.tickets.length, 1);
  // Repetir o pedido (a IA tenta de novo): não abre o segundo; tenta só a atribuição, que ainda falha com o mesmo aviso.
  await assert.rejects(p.run("abrir_chamado", { titulo: "Falha parcial", time: "Suporte", responsavel: "Carlos Lima" }), /CRIADO SEM ATRIBUIÇÃO.*já estava aberto/);
  assert.equal(p.state.tickets.length, 1);
  // Quando a atribuição passa a funcionar, a repetição completa o que faltava, sem abrir outro.
  p.state.failAssign = false;
  const result = await p.run("abrir_chamado", { titulo: "Falha parcial", time: "Suporte", responsavel: "Carlos Lima" }) as Json;
  assert.equal(p.state.tickets.length, 1);
  assert.equal(p.state.tickets[0].assigneeId, 2);
  assert.match(String(result.aviso), /não abri outro/);
});

test("MCP chamado 13b: passou a janela de 10 minutos, o mesmo pedido abre um chamado novo; outro time também", async () => {
  const p = portal();
  await p.run("abrir_chamado", { titulo: "Duplicado?", time: "Suporte" });
  p.state.tickets[0].createdAt = new Date(Date.now() - DUPLICATE_WINDOW_MS - 1000).toISOString();
  await p.run("abrir_chamado", { titulo: "Duplicado?", time: "Suporte" });
  assert.equal(p.state.tickets.length, 2);
  await p.run("abrir_chamado", { titulo: "Duplicado?", time: "Desenvolvimento" });
  assert.equal(p.state.tickets.length, 3);
});
test("MCP chamado 14: sem permissão para atender o time, nada é aberto e a resposta explica", async () => {
  const p = portal({ me: { id: 1, isAdmin: false, canEdit: true, teamIds: [1] } });
  await assert.rejects(p.run("abrir_chamado", { titulo: "Para o Dev", time: "Desenvolvimento", responsavel: "Diego Alves" }), /Não abri o chamado: só administradores ou integrantes do time Desenvolvimento/);
  assert.equal(p.posts("/api/tickets").length, 0);
  // Sem pedir responsável, abrir para outro time continua valendo (é o uso normal).
  await p.run("abrir_chamado", { titulo: "Para o Dev", time: "Desenvolvimento" });
  assert.equal(p.state.tickets.length, 1);
  // Administrador pode atribuir em qualquer time.
  const admin = portal({ me: { id: 1, isAdmin: true, canEdit: true, teamIds: [] } });
  await admin.run("abrir_chamado", { titulo: "Admin atribui", time: "Desenvolvimento", responsavel: "Diego Alves" });
  assert.equal(admin.state.tickets[0].assigneeId, 5);
  // Somente leitura: a rota recusa.
  const viewer = portal({ viewer: true });
  await assert.rejects(viewer.run("abrir_chamado", { titulo: "X", time: "Suporte" }), /apenas visualizar/);
});

test("MCP chamado 14b: pessoa inativa, inexistente ou ambígua como responsável: erro antes de abrir", async () => {
  const p = portal();
  await assert.rejects(p.run("abrir_chamado", { titulo: "X", time: "Suporte", responsavel: "Beatriz Rocha" }), /Não encontrei nenhuma pessoa "Beatriz Rocha"/);
  await assert.rejects(p.run("abrir_chamado", { titulo: "X", time: "Suporte", responsavel: 4 }), /Não há nenhuma pessoa disponível com o id 4/);
  await assert.rejects(p.run("abrir_chamado", { titulo: "X", time: "Suporte", responsavel: "Ana" }), /Há mais de um\(a\) pessoa/);
  await assert.rejects(p.run("abrir_chamado", { titulo: "X", time: "Financeiro" }), /Não encontrei nenhum time "Financeiro"/);
  assert.equal(p.posts("/api/tickets").length, 0);
});

test("MCP chamado 15: atualiza título, descrição e cliente (e continua tratando responsável e time)", async () => {
  const p = portal();
  await p.run("abrir_chamado", { titulo: "Original", time: "Suporte" });
  const result = await p.run("atualizar_chamado", { id: "CH-100", titulo: "Novo título", descricao: "Nova descrição", cliente: "Padaria Exemplo", responsavel: "Carlos", time: "Desenvolvimento" }) as Json;
  const update = p.posts("/api/tickets").at(-1)!.payload!;
  assert.deepEqual(update, { action: "updateTicket", ticketId: 100, teamId: 2, assigneeId: 2, title: "Novo título", description: "Nova descrição", client: "Padaria Exemplo" });
  assert.equal(result.atualizado, "CH-100");
  await assert.rejects(p.run("atualizar_chamado", { id: 100, titulo: "   " }), /O título não pode ficar vazio/);
  // Mesmo valor: nada a mudar.
  const same = await p.run("atualizar_chamado", { id: 100, titulo: "Novo título" }) as Json;
  assert.equal(same.nada_mudou, true);
  await assert.rejects(p.run("atualizar_chamado", { id: 100 }), /Diga o que mudar/);
});

// ---------------------------------------------------------------------------------------------------------- opções

test("MCP opções 16: devolve pessoas (id, nome, times), times, tipos, categorias e clientes, sem dados pessoais", async () => {
  const p = portal();
  const out = await p.run("listar_opcoes", {}) as Json & { pessoas: { id: number; nome: string; times: string[] }[]; times: { id: number; nome: string }[] };
  assert.deepEqual(out.pessoas.find((person) => person.id === 2), { id: 2, nome: "Carlos Lima", times: ["Suporte"] });
  assert.deepEqual(out.times, [{ id: 1, nome: "Suporte" }, { id: 2, nome: "Desenvolvimento" }]);
  assert.deepEqual(out.eu, { id: 1, nome: "Ana Souza", times: ["Suporte"] });
  assert.deepEqual(out.categorias_de_demanda, [...taskCategories]);
  assert.deepEqual(out.clientes, [{ id: 7, nome: "Padaria Exemplo" }]);
  assert.ok((out.tipos_de_chamado as unknown[]).length >= 5);
  assert.equal("limitacoes" in out, false);
  const text = JSON.stringify(out);
  for (const secret of ["@exemplo.com", "11 90000-0000", "1990-01-01"]) assert.equal(text.includes(secret), false);
  assert.equal(p.state.calls.every((entry) => entry.method === "GET"), true);
});

test("MCP opções 16b: se os times das pessoas não puderem ser lidos, avisa a limitação e entrega o resto", async () => {
  const p = portal({ peopleDown: true });
  const out = await p.run("listar_opcoes", {}) as Json & { pessoas: { times?: string[] }[] };
  assert.match(String((out.limitacoes as string[])[0]), /times de cada pessoa/);
  assert.equal(out.pessoas.length, 4);
  assert.equal(out.pessoas[0].times, undefined);
});

test("MCP 17: Somente leitura consulta as opções, mas não cria nem altera (a rota recusa)", async () => {
  const p = portal({ viewer: true });
  const out = await p.run("listar_opcoes", {}) as Json;
  assert.ok(Array.isArray(out.pessoas));
  await assert.rejects(p.run("criar_demanda", { titulo: "X" }), /apenas visualizar as demandas/);
  await assert.rejects(p.run("atualizar_demanda", { id: 1, status: "done" }), /apenas visualizar as demandas/);
  p.state.tickets.push({ id: 1, title: "Existente", description: "", status: "open", urgency: "normal", type: "question", client: "", teamId: 1, requesterId: 9, requesterName: "Outra pessoa", assigneeId: null, createdAt: new Date().toISOString(), commentCount: 0, source: "portal", externalKey: null });
  await assert.rejects(p.run("atualizar_chamado", { id: 1, titulo: "X" }), /apenas visualizar os chamados/);
});

// ---------------------------------------------------------------------------------------------------------- regressão

test("MCP 18: as ferramentas e os parâmetros antigos continuam iguais", async () => {
  const p = portal();
  const names = p.tools.map((tool) => tool.name);
  for (const old of ["quem_sou_eu", "buscar", "listar_demandas", "ver_demanda", "criar_demanda", "atualizar_demanda", "comentar_demanda", "listar_chamados", "ver_chamado", "abrir_chamado", "comentar_chamado", "atualizar_chamado", "minha_agenda", "criar_compromisso", "meus_avisos", "ver_estoque", "registrar_no_estoque", "reportar_problema"]) assert.ok(names.includes(old), old);
  assert.ok(names.includes("listar_opcoes"));
  assert.equal(new Set(names).size, names.length);
  const schema = (name: string) => p.tools.find((tool) => tool.name === name)!.inputSchema as { properties: Json; required?: string[] };
  assert.deepEqual(schema("criar_demanda").required, ["titulo"]);
  assert.deepEqual(schema("atualizar_demanda").required, ["id"]);
  assert.deepEqual(schema("abrir_chamado").required, ["titulo", "time"]);
  assert.deepEqual(schema("atualizar_chamado").required, ["id"]);
  for (const [tool, keys] of Object.entries({
    criar_demanda: ["titulo", "descricao", "status", "prioridade", "prazo", "responsaveis", "cliente"],
    atualizar_demanda: ["id", "status", "prioridade", "prazo", "titulo"],
    abrir_chamado: ["titulo", "time", "descricao", "tipo", "urgencia", "cliente"],
    atualizar_chamado: ["id", "status", "urgencia", "tipo", "time", "responsavel"],
  })) for (const key of keys) assert.ok(key in schema(tool).properties, `${tool}.${key}`);
  // Chamadas no formato antigo seguem funcionando.
  await p.run("criar_demanda", { titulo: "Antiga", prioridade: "media", prazo: "2026-12-30", responsaveis: ["Carlos Lima"], cliente: "Padaria Exemplo" });
  assert.deepEqual(p.posts("/api/tasks")[0].payload, { action: "createTask", title: "Antiga", description: "", status: "todo", priority: 3, dueDate: "2026-12-30", owners: [2], clientId: 7 });
  await p.run("atualizar_demanda", { id: 4, prazo: "sem", prioridade: "baixa", titulo: "Novo" });
  assert.deepEqual(p.posts("/api/tasks")[1].payload, { action: "updateTask", taskId: 4, priority: 4, dueDate: null, title: "Novo" });
  await p.run("abrir_chamado", { titulo: "Velho", time: "Desenvolvimento", tipo: "Dúvida", urgencia: "critica", cliente: "Padaria" });
  assert.deepEqual(p.posts("/api/tickets")[0].payload, { action: "createTicket", title: "Velho", description: "", teamId: 2, type: "question", urgency: "critical", client: "Padaria", dedupe: true });
  await p.run("atualizar_chamado", { id: "CH-100", urgencia: "baixa", responsavel: "ninguem" });
  assert.deepEqual(p.posts("/api/tickets")[1].payload, { action: "updateTicket", ticketId: 100, urgency: "low" });
});

test("MCP descrições: deixam claro o que é demanda e o que é chamado, e como informar ausência de responsável", () => {
  const { tools } = portal();
  const text = (name: string) => tools.find((tool) => tool.name === name)!.description;
  assert.match(text("criar_demanda"), /tarefa ou atividade de trabalho/);
  assert.match(text("criar_demanda"), /\[\] = sem responsável/);
  assert.match(text("criar_demanda"), /use abrir_chamado/);
  assert.match(text("abrir_chamado"), /pedido feito a um time/);
  assert.match(text("abrir_chamado"), /use criar_demanda/);
  assert.match(text("abrir_chamado"), /'ninguem'/);
  assert.match(text("abrir_chamado"), /administrador ou integrante do time/);
  assert.match(text("abrir_chamado"), /CRIADO SEM ATRIBUIÇÃO/);
  assert.match(text("abrir_chamado"), /Duas chamadas iguais feitas ao mesmo tempo também não abrem dois chamados/);
  assert.match(text("abrir_chamado"), /um chamado aberto à mão na tela não é reconhecido/);
  assert.equal(/NÃO garante que não haja duplicidade/.test(text("abrir_chamado")), false);
  assert.match(text("abrir_chamado"), /nunca troca o responsável de outra pessoa/);
  assert.equal(/não abre um segundo chamado/.test(text("abrir_chamado")), false);
  assert.match(text("atualizar_demanda"), /SUBSTITUI a lista inteira/);
  assert.match(text("atualizar_chamado"), /use atualizar_demanda/);
  assert.match(text("listar_opcoes"), /ANTES de criar ou atualizar/);
});

// ------------------------------------------------------------------------------------------ recuperação segura (abrir_chamado)

const sample = (over: Json = {}): Ticket => ({ id: 1, title: "Impressora parada", description: "", status: "open", urgency: "normal", type: "question", client: "", teamId: 1, requesterId: 1, requesterName: "Ana Souza", assigneeId: null, createdAt: new Date().toISOString(), commentCount: 0, source: "portal", externalKey: null, ...over });
const ask = (extra: Json = {}) => ({ titulo: "Impressora parada", time: "Suporte", ...extra });

test("MCP recuperação 1: repetição idêntica de chamado aberto e sem responsável recupera e atribui (sem abrir outro)", async () => {
  const p = portal();
  p.state.tickets.push(sample());
  const result = await p.run("abrir_chamado", ask({ responsavel: "Carlos Lima" })) as Json;
  assert.equal(p.posts("/api/tickets").filter((entry) => entry.payload?.action === "createTicket").length, 0);
  assert.deepEqual(p.posts("/api/tickets").map((entry) => entry.payload), [{ action: "updateTicket", ticketId: 1, assigneeId: 2 }]);
  assert.equal(p.state.tickets.length, 1);
  assert.equal(p.state.tickets[0].assigneeId, 2);
  assert.equal(result.recuperado, true);
  assert.equal(result.atribuicao, "Atribuído a Carlos Lima.");
});

test("MCP recuperação 2: repetição com o mesmo responsável recupera sem alterar nada", async () => {
  const p = portal();
  p.state.tickets.push(sample({ assigneeId: 2 }));
  const result = await p.run("abrir_chamado", ask({ responsavel: "Carlos Lima" })) as Json;
  assert.equal(p.posts("/api/tickets").length, 0);
  assert.match(String(result.atribuicao), /Carlos Lima já era o responsável; nada foi alterado/);
  assert.equal(result.recuperado, true);
  assert.equal(p.state.tickets.length, 1);
});

test("MCP recuperação 3: chamado que já tem OUTRO responsável não é reatribuído, nada muda e não abre outro", async () => {
  const p = portal();
  p.state.tickets.push(sample({ assigneeId: 2 }));
  const result = await p.run("abrir_chamado", ask({ responsavel: "Diego Alves" })) as Json;
  assert.equal(p.posts("/api/tickets").length, 0);
  assert.equal(p.state.tickets.length, 1);
  assert.equal(p.state.tickets[0].assigneeId, 2);
  assert.match(String(result.aviso), /CH-1/);
  assert.match(String(result.aviso), /responsável: Carlos Lima/);
  assert.match(String(result.aviso), /Nada foi alterado e não abri outro/);
  assert.match(String(result.atribuicao), /Não alterada: o responsável atual é Carlos Lima/);
  // Sem pedir responsável, também não mexe em chamado que já tem dono.
  const again = await p.run("abrir_chamado", ask()) as Json;
  assert.equal(p.posts("/api/tickets").length, 0);
  assert.match(String(again.aviso), /responsável: Carlos Lima/);
});

for (const status of ["resolved", "canceled"]) {
  test(`MCP recuperação 4/5: chamado ${status === "resolved" ? "resolvido" : "cancelado"} não é recuperado nem alterado (abre um novo e avisa)`, async () => {
    const p = portal();
    p.state.tickets.push(sample({ status }));
    const result = await p.run("abrir_chamado", ask({ responsavel: "Carlos Lima" })) as Json;
    const old = p.state.tickets[0];
    assert.equal(old.status, status);
    assert.equal(old.assigneeId, null);
    assert.equal(p.posts("/api/tickets").every((entry) => entry.payload?.ticketId !== 1), true);
    assert.equal(p.state.tickets.length, 2);
    assert.equal(p.state.tickets[1].assigneeId, 2);
    assert.match(String(result.aviso), /CH-1 \((Resolvido|Cancelado)\)/);
    assert.equal("recuperado" in result, false);
  });
}

test("MCP recuperação 5b: chamado em atendimento ou aguardando é reaproveitado, sem alterar nada nele", async () => {
  for (const status of ["in_progress", "waiting"]) {
    const p = portal();
    p.state.tickets.push(sample({ status }));
    const result = await p.run("abrir_chamado", ask({ responsavel: "Carlos Lima" })) as Json;
    assert.equal(p.posts("/api/tickets").length, 0);
    assert.equal(p.state.tickets.length, 1);
    assert.equal(p.state.tickets[0].assigneeId, null);
    assert.equal(p.state.tickets[0].status, status);
    assert.equal(result.recuperado, true);
    assert.match(String(result.aviso), /CH-1.*Nada foi alterado e não abri outro/);
    assert.match(String(result.atribuicao), /Não alterada: o chamado está sem responsável/);
  }
});

for (const [label, override] of [
  ["descrição", { description: "Outro texto" }], ["tipo", { type: "bug" }], ["urgência", { urgency: "high" }],
  ["cliente", { client: "Outro cliente" }], ["time", { teamId: 2 }], ["solicitante", { requesterId: 9, requesterName: "Outra pessoa" }],
] as [string, Json][]) {
  test(`MCP recuperação 6 a 11: ${label} diferente não recupera (abre um chamado novo e deixa o outro intacto)`, async () => {
    const p = portal();
    p.state.tickets.push(sample(override));
    await p.run("abrir_chamado", ask({ responsavel: "Carlos Lima" }));
    assert.equal(p.state.tickets.length, 2);
    assert.equal(p.state.tickets[0].assigneeId, null);
    assert.equal(p.posts("/api/tickets").filter((entry) => entry.payload?.action === "createTicket").length, 1);
    assert.equal(p.posts("/api/tickets").some((entry) => entry.payload?.ticketId === 1), false);
  });
}

test("MCP recuperação: pedido criado fora do Portal (Jira) nunca é recuperado", async () => {
  const p = portal();
  p.state.tickets.push(sample({ source: "jira", externalKey: "ABC-1" }));
  await p.run("abrir_chamado", ask());
  assert.equal(p.state.tickets.length, 2);
});

test("MCP recuperação 12: se a atribuição falha depois de criar, devolve CRIADO SEM ATRIBUIÇÃO com o código", async () => {
  const p = portal({ failAssign: true });
  await assert.rejects(p.run("abrir_chamado", ask({ responsavel: "Carlos Lima" })), /CRIADO SEM ATRIBUIÇÃO: o chamado CH-100 foi aberto/);
  assert.equal(p.state.tickets.length, 1);
  assert.equal(p.state.tickets[0].assigneeId, null);
});

test("MCP recuperação 13: repetição depois de falha parcial só recupera se as condições continuarem valendo", async () => {
  // (a) continua aberto e sem responsável: recupera e atribui, sem abrir outro.
  const a = portal({ failAssign: true });
  await assert.rejects(a.run("abrir_chamado", ask({ responsavel: "Carlos Lima" })), /CRIADO SEM ATRIBUIÇÃO/);
  a.state.failAssign = false;
  const done = await a.run("abrir_chamado", ask({ responsavel: "Carlos Lima" })) as Json;
  assert.equal(a.state.tickets.length, 1);
  assert.equal(a.state.tickets[0].assigneeId, 2);
  assert.equal(done.recuperado, true);
  // (b) nesse intervalo outra pessoa assumiu: não troca e não abre outro.
  const b = portal({ failAssign: true });
  await assert.rejects(b.run("abrir_chamado", ask({ responsavel: "Carlos Lima" })), /CRIADO SEM ATRIBUIÇÃO/);
  b.state.failAssign = false;
  b.state.tickets[0].assigneeId = 5;
  const kept = await b.run("abrir_chamado", ask({ responsavel: "Carlos Lima" })) as Json;
  assert.equal(b.state.tickets.length, 1);
  assert.equal(b.state.tickets[0].assigneeId, 5);
  assert.match(String(kept.aviso), /responsável: Diego Alves/);
  // (c) nesse intervalo o chamado foi resolvido: não é recuperado nem alterado; abre outro e avisa.
  const c = portal({ failAssign: true });
  await assert.rejects(c.run("abrir_chamado", ask({ responsavel: "Carlos Lima" })), /CRIADO SEM ATRIBUIÇÃO/);
  c.state.failAssign = false;
  c.state.tickets[0].status = "resolved";
  await c.run("abrir_chamado", ask({ responsavel: "Carlos Lima" }));
  assert.equal(c.state.tickets.length, 2);
  assert.equal(c.state.tickets[0].assigneeId, null);
  assert.equal(c.state.tickets[0].status, "resolved");
});

test("MCP recuperação: o permissão da rota continua valendo (quem não atende o time é barrado antes de recuperar ou abrir)", async () => {
  const p = portal({ me: { id: 1, isAdmin: false, canEdit: true, teamIds: [2] } });
  p.state.tickets.push(sample());
  await assert.rejects(p.run("abrir_chamado", ask({ responsavel: "Carlos Lima" })), /Não abri o chamado: só administradores ou integrantes do time Suporte/);
  assert.equal(p.posts("/api/tickets").length, 0);
});

test("MCP trava 1: duas chamadas simultâneas idênticas abrem UM chamado; a segunda recebe o mesmo", async () => {
  // As duas leem a lista antes de qualquer uma criar (por isso a busca não basta); quem decide é o servidor, que segura a chave do pedido.
  const p = portal({ delayMs: 5 });
  const [first, second] = await Promise.all([p.run("abrir_chamado", ask()), p.run("abrir_chamado", ask())]) as Json[];
  assert.equal(p.state.tickets.length, 1);
  assert.equal(first.aberto, second.aberto);
  assert.equal([first, second].filter((result) => result.recuperado === true).length, 1);
});

test("MCP trava 2: simultâneas idênticas com o mesmo responsável abrem um chamado e atribuem a mesma pessoa", async () => {
  const p = portal({ delayMs: 5 });
  const results = await Promise.all([p.run("abrir_chamado", ask({ responsavel: "eu" })), p.run("abrir_chamado", ask({ responsavel: "eu" }))]) as Json[];
  assert.equal(p.state.tickets.length, 1);
  assert.equal(p.state.tickets[0].assigneeId, 1);
  assert.equal(results[0].aberto, results[1].aberto);
});

test("MCP trava 3: pedidos diferentes ao mesmo tempo seguem abrindo chamados diferentes", async () => {
  const p = portal({ delayMs: 5 });
  await Promise.all([p.run("abrir_chamado", ask()), p.run("abrir_chamado", ask({ titulo: "Outro assunto" })), p.run("abrir_chamado", ask({ urgencia: "alta" }))]);
  assert.equal(p.state.tickets.length, 3);
});

test("MCP trava 4: a trava vale mesmo com a busca desatualizada; se o chamado preso já tem outro responsável, nada muda e não abre outro", async () => {
  const p = portal({ staleList: true });
  const first = await p.run("abrir_chamado", ask()) as Json;
  p.state.tickets[0].assigneeId = 2;
  const again = await p.run("abrir_chamado", ask({ responsavel: "eu" })) as Json;
  assert.equal(p.state.tickets.length, 1);
  assert.equal(again.aberto, first.aberto);
  assert.equal(again.recuperado, true);
  assert.match(String(again.aviso), /já tem responsável: Carlos Lima/);
  assert.equal(p.state.tickets[0].assigneeId, 2);
  assert.equal(p.posts("/api/tickets").filter((entry) => entry.payload?.action === "updateTicket").length, 0);
});

test("MCP trava 5: chamado preso que já foi resolvido não segura a chave; o novo pedido abre outro", async () => {
  const p = portal({ staleList: true });
  await p.run("abrir_chamado", ask());
  p.state.tickets[0].status = "resolved";
  const again = await p.run("abrir_chamado", ask()) as Json;
  assert.equal(p.state.tickets.length, 2);
  assert.notEqual(again.recuperado, true);
});

test("MCP trava 6: chamado aberto há mais de 10 minutos não segura a chave", async () => {
  const p = portal({ staleList: true });
  await p.run("abrir_chamado", ask());
  p.state.tickets[0].createdAt = new Date(Date.now() - DEDUPE_WINDOW_MS - 1000).toISOString();
  await p.run("abrir_chamado", ask());
  assert.equal(p.state.tickets.length, 2);
});

// ------------------------------------------------------------------------------------------------- clientes inativos

test("MCP clientes 14: cliente inativo não aparece em listar_opcoes", async () => {
  const p = portal();
  const out = await p.run("listar_opcoes", {}) as Json & { clientes: { id: number; nome: string }[] };
  assert.deepEqual(out.clientes, [{ id: 7, nome: "Padaria Exemplo" }]);
  assert.equal(JSON.stringify(out).includes("Cliente Antigo"), false);
});

test("MCP clientes 15: cliente inativo não pode ser escolhido em nova demanda (nome, começo do nome ou id), e nada é gravado", async () => {
  const p = portal();
  await assert.rejects(p.run("criar_demanda", { titulo: "X", cliente: "Cliente Antigo" }), /O cliente "Cliente Antigo" está inativo e não pode ser escolhido/);
  await assert.rejects(p.run("criar_demanda", { titulo: "X", cliente: "Cliente A" }), /está inativo/);
  await assert.rejects(p.run("criar_demanda", { titulo: "X", cliente: 8 }), /está inativo/);
  await assert.rejects(p.run("criar_demanda", { titulo: "X", cliente: "Inexistente SA" }), /Não encontrei nenhum cliente "Inexistente SA"/);
  assert.equal(p.posts("/api/tasks").length, 0);
  await p.run("criar_demanda", { titulo: "Com cliente ativo", cliente: "padaria exemplo" });
  assert.equal(p.posts("/api/tasks")[0].payload?.clientId, 7);
});

test("MCP clientes 16: atualizar sem mexer no cliente preserva o vínculo (mesmo inativo); outro inativo dá erro", async () => {
  const p = portal();
  // Sem falar de cliente: a rota nem recebe o campo.
  await p.run("atualizar_demanda", { id: 9, status: "in_progress" });
  await p.run("atualizar_demanda", { id: 9, responsaveis: ["Carlos Lima"] });
  for (const entry of p.posts("/api/tasks")) assert.equal("clientId" in entry.payload!, false);
  // Citar o cliente que a demanda já tem (inativo) continua valendo, sem trocar.
  await p.run("atualizar_demanda", { id: 9, cliente: "Cliente Antigo" });
  assert.equal(p.posts("/api/tasks").at(-1)!.payload?.clientId, 8);
  // Outro cliente inativo: erro claro, nada é enviado.
  const before = p.posts("/api/tasks").length;
  await assert.rejects(p.run("atualizar_demanda", { id: 9, cliente: "Outro Inativo" }), /O cliente "Outro Inativo" está inativo e não pode ser escolhido/);
  await assert.rejects(p.run("atualizar_demanda", { id: 4, cliente: "Cliente Antigo" }), /está inativo/);
  assert.equal(p.posts("/api/tasks").length, before);
  // Trocar por cliente ativo e tirar o cliente continuam valendo.
  await p.run("atualizar_demanda", { id: 9, cliente: "Padaria Exemplo" });
  await p.run("atualizar_demanda", { id: 9, cliente: "nenhum" });
  assert.equal(p.posts("/api/tasks").at(-2)!.payload?.clientId, 7);
  assert.equal(p.posts("/api/tasks").at(-1)!.payload?.clientId, null);
  // Demanda que não existe: erro claro antes de enviar.
  await assert.rejects(p.run("atualizar_demanda", { id: 777, cliente: "Padaria Exemplo" }), /Demanda DEM-777 não encontrada/);
});
