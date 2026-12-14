// Definição das ferramentas do MCP (o que uma IA conectada pode consultar e fazer no Portal), em arquivo puro: nada de
// banco nem de rotas aqui. Quem liga isto às rotas de verdade é app/mcp-tools.ts (que entrega a função `call`);
// os testes entregam uma `call` de mentira. Cada ferramenta chama a MESMA rota que as telas usam, como a pessoa dona
// da chave: valem as permissões, as regras, os avisos e o registro de auditoria de sempre.
//
// Duas coisas que não se misturam:
//  - DEMANDA (DEM-número): tarefa ou atividade de trabalho. Tem responsáveis, apoio, time, categoria, prioridade e prazo.
//  - CHAMADO (CH-número): pedido a um time. Tem urgência, tipo e time responsável; nasce sem responsável e quem atende assume.
import { taskCategories, taskStatusLabels, taskStatuses, taskPriorityLabels, type TaskPriority } from "./tasks.ts";
import { canHandleTicket, ticketCode, ticketStatusLabels, ticketStatuses, ticketUrgencies, ticketUrgencyLabels } from "./tickets.ts";
import { holdsRequest } from "./ticket-dedupe.ts";
import { selectableTypes, typeLabels, type TypeRule } from "./ticket-types.ts";
import { CLIENT, dayInput, demandId, findTicket, isNoneWord, PERSON, plainName, resolveCategory, resolveList, resolveOptionalRef, resolveRef, statusWords, TEAM, typeWords, urgencyWords, word } from "./mcp-input.ts";

type Json = Record<string, unknown>;
export type ToolMember = { id: number; name: string; username: string | null; role: string };
export type ToolContext = { member: ToolMember; origin: string; areas: Set<string> };
/** Chama uma rota do Portal como a pessoa dona da chave. Erro da rota vira erro (com a mesma mensagem). */
export type CallFn = <T = Json>(ctx: ToolContext, path: string, method: "GET" | "POST", payload?: Json, query?: string) => Promise<T>;
export type Tool = { name: string; description: string; inputSchema: Json; run: (args: Json, ctx: ToolContext) => Promise<unknown> };

const fold = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR").trim();
const str = (value: unknown, max = 2000) => String(value ?? "").trim().slice(0, max);
const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
/** Valor enviado de verdade (nem omitido, nem null). */
const given = (value: unknown) => value !== undefined && value !== null;

/** Pessoas: nome inteiro, ou primeiro nome quando só uma pessoa tem esse primeiro nome. Times e clientes: nome inteiro ou começo único. */
const PEOPLE_MATCH = { firstName: true } as const;
const LIST_MATCH = { prefix: true } as const;

/** Acha um item (de estoque...) pelo nome: igual, depois "começa com", depois "contém". Ambíguo = erro claro. Só o estoque ainda usa. */
function byName<T extends { id: number; name: string }>(list: readonly T[], name: unknown, what: string): T {
  const wanted = fold(str(name, 120));
  if (!wanted) throw new Error(`Informe o nome d${what === "pessoa" ? "a" : "o"} ${what}.`);
  for (const match of [(x: T) => fold(x.name) === wanted, (x: T) => fold(x.name).startsWith(wanted), (x: T) => fold(x.name).includes(wanted)]) {
    const found = list.filter(match);
    if (found.length === 1) return found[0];
    if (found.length > 1) throw new Error(`Há mais de um(a) ${what} com "${name}": ${found.slice(0, 6).map((x) => x.name).join(", ")}. Seja mais específico.`);
  }
  throw new Error(`Não encontrei ${what} "${name}".`);
}

const priorityByWord: Record<string, TaskPriority> = { critica: 1, alta: 2, media: 3, baixa: 4, sem: 0, nenhuma: 0 };
/** Status de demanda: aceita o valor interno (in_progress) ou o nome na tela (Fazendo). */
const taskStatusWords: Record<string, string> = { ...Object.fromEntries(taskStatuses.map((status) => [status, status])), ...Object.fromEntries(taskStatuses.map((status) => [taskStatusLabels[status], status])) };

type Viewer = { id: number; isAdmin: boolean; canEdit: boolean; teamIds: number[] };
type TicketRow = { id: number; title: string; description: string; status: keyof typeof ticketStatusLabels; urgency: keyof typeof ticketUrgencyLabels; type: string; client: string; teamId: number | null; requesterId: number | null; requesterName: string; assigneeId: number | null; createdAt: string; commentCount: number; source: string; externalKey: string | null };
type TicketsData = { tickets: TicketRow[]; members: { id: number; name: string }[]; teams: { id: number; name: string }[]; types: TypeRule[]; me?: Viewer };

/** Palavras aceitas para o tipo: as de sempre mais o nome de cada tipo ativo da empresa. */
const typeOptions = (data: TicketsData): Record<string, string> => ({ ...typeWords, ...Object.fromEntries(selectableTypes(data.types).map((rule) => [rule.label, rule.key])) });

function ticketSummary(ticket: TicketRow, data: TicketsData) {
  return {
    codigo: ticketCode(ticket.id), id: ticket.id, titulo: ticket.title, status: ticketStatusLabels[ticket.status] ?? ticket.status,
    urgencia: ticketUrgencyLabels[ticket.urgency] ?? ticket.urgency, tipo: typeLabels(data.types)[ticket.type] ?? ticket.type, cliente: ticket.client || null,
    time: data.teams.find((team) => team.id === ticket.teamId)?.name ?? null, aberto_por: ticket.requesterName,
    atendente: data.members.find((person) => person.id === ticket.assigneeId)?.name ?? null, chave_jira: ticket.externalKey,
  };
}
const taskStatusEnum = [...taskStatuses];

type Task = { id: number; title: string; description: string; status: string; priority: TaskPriority; dueDate: string | null; owners: number[]; support: number[]; clientId: number | null; teamId: number | null; category: string; commentCount: number; updatedAt: string };
type ClientRow = { id: number; name: string; active?: boolean };
type TasksData = { tasks: Task[]; members: { id: number; name: string }[]; clients?: ClientRow[]; teams?: { id: number; name: string }[]; categories?: string[]; me: { id: number; teamIds?: number[] } };

function taskSummary(task: Task, data: TasksData) {
  const name = (id: number) => data.members.find((person) => person.id === id)?.name ?? `#${id}`;
  return {
    codigo: `DEM-${task.id}`, id: task.id, titulo: task.title,
    status: taskStatusLabels[task.status as keyof typeof taskStatusLabels] ?? task.status,
    prioridade: taskPriorityLabels[task.priority] ?? "",
    prazo: task.dueDate, responsaveis: task.owners.map(name), apoio: task.support.map(name),
    cliente: data.clients?.find((client) => client.id === task.clientId)?.name ?? null,
    time: data.teams?.find((team) => team.id === task.teamId)?.name ?? null,
    categoria: task.category || null, comentarios: task.commentCount,
  };
}

/**
 * Janela em que uma nova tentativa do MESMO pedido pode reaproveitar o chamado que já foi aberto (nova tentativa depois de erro ou
 * timeout). A trava contra duas chamadas simultâneas está no servidor (`request_key` em `tickets`, `app/ticket-dedupe.ts`); esta busca
 * cobre o caso comum, sem disputa, e a trava cobre a corrida.
 */
export const DUPLICATE_WINDOW_MS = 10 * 60 * 1000;

const line = (value: unknown) => String(value ?? "").replace(/\s+/g, " ").trim();
const block = (value: unknown) => String(value ?? "").replace(/\r\n/g, "\n").split("\n").map((row) => row.replace(/\s+$/g, "")).join("\n").trim();
/** O chamado existente é o MESMO pedido: mesmo solicitante, time, título, descrição, tipo, urgência e cliente, criado pelo Portal. */
function sameRequest(ticket: TicketRow, wanted: { requesterId: number; teamId: number; title: string; description: string; type: string; urgency: string; client: string }) {
  return ticket.source === "portal" && ticket.requesterId === wanted.requesterId && ticket.teamId === wanted.teamId
    && fold(line(ticket.title)) === fold(line(wanted.title)) && block(ticket.description) === block(wanted.description)
    && ticket.type === wanted.type && ticket.urgency === wanted.urgency && line(ticket.client) === line(wanted.client);
}
function inRecoveryWindow(ticket: TicketRow, now: number) {
  const created = Date.parse(ticket.createdAt);
  return Number.isFinite(created) && now - created < DUPLICATE_WINDOW_MS && now >= created - 60_000;
}

/**
 * Cliente da demanda: só os ativos podem ser escolhidos (a tela também esconde os inativos). `keepId` é o cliente que a demanda já tem:
 * pode continuar sendo citado mesmo inativo. Cliente inativo que a pessoa tenta escolher dá erro claro.
 */
function resolveClient(clients: readonly ClientRow[], value: unknown, keepId: number | null = null): ClientRow | null | undefined {
  try {
    return resolveOptionalRef(clients.filter((client) => client.active !== false || client.id === keepId), value, CLIENT, LIST_MATCH);
  } catch (error) {
    let inactive: ClientRow | null | undefined;
    try { inactive = resolveOptionalRef(clients.filter((client) => client.active === false && client.id !== keepId), value, CLIENT, LIST_MATCH); } catch { inactive = undefined; }
    if (inactive) throw new Error(`O cliente "${inactive.name}" está inativo e não pode ser escolhido. Use um cliente ativo (veja listar_opcoes).`);
    throw error;
  }
}

const PERSON_PARAM = "Nome da pessoa (inteiro; o primeiro nome só vale se for único) ou o id que o listar_opcoes devolve (pode ser enviado como texto).";

export function buildTools({ call }: { call: CallFn }): Tool[] {
  return [
    {
      name: "quem_sou_eu",
      description: "Mostra quem está conectado (a pessoa dona da chave) e o perfil de acesso. As ações da IA valem como dessa pessoa.",
      inputSchema: { type: "object", properties: {} },
      run: async (_args, ctx) => ({ nome: ctx.member.name, usuario: ctx.member.username, perfil: ({ admin: "Administrador", member: "Membro", viewer: "Somente leitura" } as Record<string, string>)[ctx.member.role], hoje: today() }),
    },
    {
      name: "listar_opcoes",
      description: "Mostra os valores válidos para preencher demandas e chamados: pessoas ativas (com id e times), times (com id), tipos de chamado ativos, categorias de demanda, clientes cadastrados, status, prioridades e urgências. Use ANTES de criar ou atualizar, para não adivinhar nomes. Só leitura; vale para qualquer perfil (alguma parte pode vir vazia, e então vem avisada em 'limitacoes').",
      inputSchema: { type: "object", properties: {} },
      run: async (_args, ctx) => {
        const limitations: string[] = [];
        const [tasks, tickets, people] = await Promise.allSettled([
          call<TasksData>(ctx, "/api/tasks", "GET"),
          call<TicketsData>(ctx, "/api/tickets", "GET"),
          call<{ teams?: { id: number; name: string; members?: { memberId: number }[] }[] }>(ctx, "/api/people", "GET"),
        ]);
        const tasksData = tasks.status === "fulfilled" ? tasks.value : null;
        const ticketsData = tickets.status === "fulfilled" ? tickets.value : null;
        if (!tasksData) limitations.push(`Demandas (pessoas, clientes e categorias) indisponíveis: ${tasks.status === "rejected" ? (tasks.reason as Error).message : ""}`.trim());
        if (!ticketsData) limitations.push(`Chamados (tipos e times) indisponíveis: ${tickets.status === "rejected" ? (tickets.reason as Error).message : ""}`.trim());
        const peopleData = people.status === "fulfilled" ? people.value : null;
        if (!peopleData) limitations.push("Os times de cada pessoa não puderam ser consultados; a lista de pessoas vem sem times.");
        const members = tasksData?.members ?? ticketsData?.members ?? [];
        const teamsList = tasksData?.teams ?? ticketsData?.teams ?? [];
        const teamsOf = (personId: number) => (peopleData?.teams ?? []).filter((team) => (team.members ?? []).some((row) => row.memberId === personId)).map((team) => team.name);
        const myTeamIds = tasksData?.me.teamIds ?? ticketsData?.me?.teamIds ?? [];
        return {
          eu: { id: ctx.member.id, nome: ctx.member.name, times: teamsList.filter((team) => myTeamIds.includes(team.id)).map((team) => team.name) },
          pessoas: members.map((person) => ({ id: person.id, nome: person.name, times: peopleData ? teamsOf(person.id) : undefined })),
          times: teamsList.map((team) => ({ id: team.id, nome: team.name })),
          tipos_de_chamado: ticketsData ? selectableTypes(ticketsData.types).map((rule) => ({ valor: rule.key, nome: rule.label })) : [],
          categorias_de_demanda: tasksData?.categories ?? [...taskCategories],
          clientes: (tasksData?.clients ?? []).filter((client) => client.active !== false).map((client) => ({ id: client.id, nome: client.name })),
          status_de_demanda: taskStatuses.map((status) => ({ valor: status, nome: taskStatusLabels[status] })),
          prioridades_de_demanda: ["critica", "alta", "media", "baixa", "sem"],
          status_de_chamado: ticketStatuses.map((status) => ({ valor: status, nome: ticketStatusLabels[status] })),
          urgencias_de_chamado: ticketUrgencies.map((urgency) => ({ valor: urgency, nome: ticketUrgencyLabels[urgency] })),
          como_usar: "Em pessoas, times e clientes envie o nome inteiro ou o id. Para tirar o responsável, o time ou o cliente use 'nenhum' (no chamado, responsavel: 'ninguem').",
          ...(limitations.length ? { limitacoes: limitations } : {}),
        };
      },
    },
    {
      name: "buscar",
      description: "Busca no Portal (demandas, chamados, pessoas, clientes, artigos da base de conhecimento...). Use para achar códigos e nomes antes de agir.",
      inputSchema: { type: "object", properties: { texto: { type: "string", description: "O que procurar (2+ letras)." } }, required: ["texto"] },
      run: async (args, ctx) => (await call<{ results: unknown[] }>(ctx, "/api/search", "GET", undefined, `?q=${encodeURIComponent(str(args.texto, 80))}`)).results,
    },
    {
      name: "listar_demandas",
      description: "Lista DEMANDAS (tarefas de trabalho, DEM-número). Por padrão, as abertas em que a pessoa é responsável ou apoio. Para pedidos a um time, veja listar_chamados.",
      inputSchema: { type: "object", properties: {
        escopo: { type: "string", enum: ["minhas", "todas"], description: "minhas (padrão) ou todas." },
        status: { type: "string", enum: [...taskStatusEnum, "abertas"], description: "Filtra por status. 'abertas' (padrão) = tudo menos concluído e cancelado." },
        texto: { type: "string", description: "Filtra pelo título." },
        vencidas: { type: "boolean", description: "Só as com prazo vencido." },
        limite: { type: "number", description: "Máximo de resultados (padrão 30, até 100)." },
      } },
      run: async (args, ctx) => {
        const data = await call<TasksData>(ctx, "/api/tasks", "GET");
        const status = str(args.status) || "abertas";
        const text = fold(str(args.texto, 80));
        const now = today();
        const list = data.tasks.filter((task) =>
          (args.escopo === "todas" || task.owners.includes(data.me.id) || task.support.includes(data.me.id))
          && (status === "abertas" ? !["done", "canceled"].includes(task.status) : task.status === status)
          && (!text || fold(task.title).includes(text))
          && (!args.vencidas || Boolean(task.dueDate && task.dueDate < now && !["done", "canceled"].includes(task.status))));
        const limit = Math.min(100, Math.max(1, Number(args.limite) || 30));
        return { total: list.length, demandas: list.slice(0, limit).map((task) => taskSummary(task, data)) };
      },
    },
    {
      name: "ver_demanda",
      description: "Detalhes de uma DEMANDA: descrição, checklist e comentários recentes.",
      inputSchema: { type: "object", properties: { id: { type: "number", description: "Número da demanda (DEM-123 → 123)." } }, required: ["id"] },
      run: async (args, ctx) => {
        const id = demandId(args.id);
        const data = await call<TasksData>(ctx, "/api/tasks", "GET");
        const task = data.tasks.find((entry) => entry.id === id);
        if (!task) throw new Error(`Demanda DEM-${id} não encontrada.`);
        const detail = await call<{ events: { kind: string; body: string; actorName: string; createdAt: string }[]; checklist: { text: string; done: boolean }[] }>(ctx, "/api/tasks", "GET", undefined, `?taskId=${id}`);
        return {
          ...taskSummary(task, data), descricao: task.description,
          checklist: (detail.checklist ?? []).map((item) => `${item.done ? "[x]" : "[ ]"} ${item.text}`),
          comentarios_recentes: (detail.events ?? []).filter((event) => event.kind === "comment").slice(-10).map((event) => ({ de: event.actorName, quando: event.createdAt, texto: event.body })),
        };
      },
    },
    {
      name: "criar_demanda",
      description: "Cria uma DEMANDA: uma tarefa ou atividade de trabalho (código DEM-número). NÃO é um pedido a outro time: para isso use abrir_chamado. "
        + "Obrigatório: titulo. Opcionais: descricao, status (padrão: todo), prioridade, prazo (AAAA-MM-DD; demanda sem urgência pode ficar sem prazo), "
        + "responsaveis (lista de pessoas; se NÃO enviar, fica com a própria pessoa; lista vazia [] = sem responsável), apoio (lista de pessoas), time, cliente, categoria. "
        + "Pessoas, time e cliente: nome inteiro ou id (veja listar_opcoes). Nome inexistente, ambíguo ou de pessoa inativa dá erro, e nada é gravado. "
        + "Perfil Somente leitura não cria. Depois de criada, dá para mudar tudo isso com atualizar_demanda.",
      inputSchema: { type: "object", properties: {
        titulo: { type: "string" }, descricao: { type: "string" },
        status: { type: "string", enum: taskStatusEnum, description: "Padrão: todo (A Fazer)." },
        prioridade: { type: "string", enum: ["critica", "alta", "media", "baixa", "sem"] },
        prazo: { type: "string", description: "AAAA-MM-DD (opcional)." },
        responsaveis: { type: "array", items: { type: "string" }, description: `Pessoas responsáveis. ${PERSON_PARAM} Omitido = a própria pessoa. [] = sem responsável.` },
        apoio: { type: "array", items: { type: "string" }, description: `Pessoas de apoio (opcional). ${PERSON_PARAM}` },
        time: { type: "string", description: "Time da demanda (opcional): nome ou id. 'nenhum' = sem time." },
        cliente: { type: "string", description: "Cliente/projeto (opcional): nome ou id." },
        categoria: { type: "string", description: `Categoria (opcional): ${taskCategories.join(", ")}.` },
      }, required: ["titulo"] },
      run: async (args, ctx) => {
        const data = await call<TasksData>(ctx, "/api/tasks", "GET");
        // Confere tudo antes de gravar: nada é trocado por um padrão sem avisar.
        const status = given(args.status) && str(args.status) ? word(args.status, taskStatusWords, "o status") : "todo";
        const owners = resolveList(data.members, args.responsaveis, PERSON, PEOPLE_MATCH);
        const support = resolveList(data.members, args.apoio, PERSON, PEOPLE_MATCH);
        const team = resolveOptionalRef(data.teams ?? [], args.time, TEAM, LIST_MATCH);
        const client = resolveClient(data.clients ?? [], args.cliente);
        const category = resolveCategory(args.categoria, data.categories ?? taskCategories);
        const payload: Json = {
          action: "createTask", title: str(args.titulo, 200), description: str(args.descricao, 5000), status,
          priority: word(args.prioridade, priorityByWord, "a prioridade") ?? 0, dueDate: dayInput(args.prazo) ?? null,
          owners: owners ? owners.map((person) => person.id) : [data.me.id], clientId: client ? client.id : null,
        };
        if (support) payload.support = support.map((person) => person.id);
        if (team !== undefined) payload.teamId = team ? team.id : null;
        if (category !== undefined) payload.category = category;
        const result = await call<{ task: Task }>(ctx, "/api/tasks", "POST", payload);
        const ownerList = owners ?? data.members.filter((person) => person.id === data.me.id);
        return {
          criada: `DEM-${result.task.id}`, id: result.task.id, titulo: result.task.title,
          responsaveis: ownerList.map((person) => person.name), apoio: (support ?? []).map((person) => person.name),
          time: team ? team.name : null, cliente: client ? client.name : null, categoria: category || null,
        };
      },
    },
    {
      name: "atualizar_demanda",
      description: "Muda uma DEMANDA (tarefa de trabalho, DEM-número). Obrigatório: id. Pode mudar: titulo, descricao, status, prioridade, prazo ('sem' tira o prazo), "
        + "responsaveis e apoio (cada um SUBSTITUI a lista inteira; [] deixa sem ninguém; o que você não enviar não muda), time, cliente, categoria ('nenhum'/'nenhuma' tira). "
        + "Pessoas, time e cliente: nome inteiro ou id (veja listar_opcoes). Pausar apaga o prazo (regra do Portal). Perfil Somente leitura não altera. Para chamados use atualizar_chamado.",
      inputSchema: { type: "object", properties: {
        id: { type: "number" }, status: { type: "string", enum: taskStatusEnum },
        prioridade: { type: "string", enum: ["critica", "alta", "media", "baixa", "sem"] },
        prazo: { type: "string", description: "AAAA-MM-DD, ou 'sem' para tirar o prazo." }, titulo: { type: "string" },
        descricao: { type: "string", description: "Novo texto da descrição (substitui o atual; vazio apaga)." },
        responsaveis: { type: "array", items: { type: "string" }, description: `Substitui os responsáveis. ${PERSON_PARAM} [] = sem responsável.` },
        apoio: { type: "array", items: { type: "string" }, description: `Substitui as pessoas de apoio. ${PERSON_PARAM} [] = sem apoio.` },
        time: { type: "string", description: "Time da demanda: nome ou id. 'nenhum' = sem time." },
        cliente: { type: "string", description: "Cliente/projeto: nome ou id. 'nenhum' = sem cliente." },
        categoria: { type: "string", description: `Categoria: ${taskCategories.join(", ")}. 'nenhuma' = sem categoria.` },
      }, required: ["id"] },
      run: async (args, ctx) => {
        const taskId = demandId(args.id);
        const changes: Json = { action: "updateTask", taskId };
        const changed: string[] = [];
        if (args.status) { changes.status = word(args.status, taskStatusWords, "o status"); changed.push("status"); }
        if (args.prioridade) { changes.priority = word(args.prioridade, priorityByWord, "a prioridade") ?? 0; changed.push("prioridade"); }
        if (args.prazo) { changes.dueDate = fold(str(args.prazo)) === "sem" ? null : dayInput(args.prazo); changed.push("prazo"); }
        if (args.titulo) { changes.title = str(args.titulo, 200); changed.push("titulo"); }
        if (given(args.descricao)) { changes.description = str(args.descricao, 5000); changed.push("descricao"); }
        // Só consulta pessoas, times e clientes quando a chamada pede algum deles.
        const needsLookup = [args.responsaveis, args.apoio, args.time, args.cliente].some(given) || given(args.categoria);
        const data = needsLookup ? await call<TasksData>(ctx, "/api/tasks", "GET") : null;
        if (data) {
          const owners = resolveList(data.members, args.responsaveis, PERSON, PEOPLE_MATCH);
          const support = resolveList(data.members, args.apoio, PERSON, PEOPLE_MATCH);
          const team = resolveOptionalRef(data.teams ?? [], args.time, TEAM, LIST_MATCH);
          // O cliente que a demanda já tem continua valendo mesmo inativo; outro cliente inativo não.
          const current = data.tasks.find((task) => task.id === taskId);
          if (given(args.cliente) && !current) throw new Error(`Demanda DEM-${taskId} não encontrada.`);
          const client = resolveClient(data.clients ?? [], args.cliente, current?.clientId ?? null);
          const category = resolveCategory(args.categoria, data.categories ?? taskCategories);
          if (owners) { changes.owners = owners.map((person) => person.id); changed.push("responsaveis"); }
          if (support) { changes.support = support.map((person) => person.id); changed.push("apoio"); }
          if (team !== undefined) { changes.teamId = team ? team.id : null; changed.push("time"); }
          if (client !== undefined) { changes.clientId = client ? client.id : null; changed.push("cliente"); }
          if (category !== undefined) { changes.category = category; changed.push("categoria"); }
        }
        if (!changed.length) throw new Error("Diga o que mudar: titulo, descricao, status, prioridade, prazo, responsaveis, apoio, time, cliente ou categoria.");
        const result = await call<{ task: Task }>(ctx, "/api/tasks", "POST", changes);
        return { atualizada: `DEM-${result.task.id}`, alterado: changed, status: taskStatusLabels[result.task.status as keyof typeof taskStatusLabels], prazo: result.task.dueDate, prioridade: taskPriorityLabels[result.task.priority] };
      },
    },
    {
      name: "comentar_demanda",
      description: "Escreve um comentário numa DEMANDA (quem acompanha recebe aviso). Use @Nome para mencionar.",
      inputSchema: { type: "object", properties: { id: { type: "number" }, texto: { type: "string" } }, required: ["id", "texto"] },
      run: async (args, ctx) => { await call(ctx, "/api/tasks", "POST", { action: "addComment", taskId: demandId(args.id), body: str(args.texto, 4000) }); return { ok: true }; },
    },
    {
      name: "listar_chamados",
      description: "Lista CHAMADOS (pedidos feitos a um time; código CH-número; os do Jira têm também a chave de lá). Por padrão, os abertos que a pessoa abriu ou atende. Para tarefas de trabalho, veja listar_demandas.",
      inputSchema: { type: "object", properties: {
        escopo: { type: "string", enum: ["meus", "todos"] }, status: { type: "string", enum: [...ticketStatuses, "abertos"] },
        texto: { type: "string", description: "Filtra por título, cliente, código CH ou chave do Jira." }, limite: { type: "number" },
      } },
      run: async (args, ctx) => {
        const data = await call<TicketsData>(ctx, "/api/tickets", "GET");
        const status = fold(str(args.status)) === "abertos" || !str(args.status) ? "abertos" : word(args.status, statusWords, "o status")!;
        const text = fold(str(args.texto, 80));
        const list = data.tickets.filter((ticket) => (args.escopo === "todos" || ticket.requesterId === ctx.member.id || ticket.assigneeId === ctx.member.id)
          && (status === "abertos" ? !["resolved", "canceled"].includes(ticket.status) : ticket.status === status)
          && (!text || fold(`${ticketCode(ticket.id)} ${ticket.externalKey ?? ""} ${ticket.title} ${ticket.client}`).includes(text)));
        const limit = Math.min(100, Math.max(1, Number(args.limite) || 30));
        return { total: list.length, chamados: list.slice(0, limit).map((ticket) => ({ ...ticketSummary(ticket, data), aberto_em: ticket.createdAt, comentarios: ticket.commentCount })) };
      },
    },
    {
      name: "ver_chamado",
      description: "Detalhes de um CHAMADO: descrição e comentários recentes.",
      inputSchema: { type: "object", properties: { id: { type: "string", description: "CH-123, só o número, ou a chave do Jira." } }, required: ["id"] },
      run: async (args, ctx) => {
        const data = await call<TicketsData>(ctx, "/api/tickets", "GET");
        const ticket = findTicket(data.tickets, args.id);
        const detail = await call<{ events: { kind: string; body: string; actorName: string; createdAt: string }[] }>(ctx, "/api/tickets", "GET", undefined, `?ticketId=${ticket.id}`);
        return {
          ...ticketSummary(ticket, data), descricao: ticket.description,
          comentarios_recentes: detail.events.filter((event) => event.kind === "comment").slice(-10).map((event) => ({ de: event.actorName, quando: event.createdAt, texto: event.body })),
        };
      },
    },
    {
      name: "abrir_chamado",
      description: "Abre um CHAMADO: um pedido feito a um time (ex.: Suporte, Desenvolvimento), código CH-número. NÃO é uma tarefa de trabalho: para isso use criar_demanda. "
        + "Obrigatórios: titulo e time. Opcionais: descricao, tipo (pelo nome, ex.: Bug, Dúvida), urgencia, cliente (texto) e responsavel. "
        + "Por regra do Portal o chamado nasce SEM responsável e quem atende assume; se você informar responsavel (nome, id, 'eu'), ele é atribuído logo depois de abrir, "
        + "mas só quem pode alterar o chamado consegue: administrador ou integrante do time escolhido (Somente leitura nunca). Sem essa permissão, nada é aberto e a resposta explica. "
        + "'ninguem' (ou omitir) deixa na fila do time. Se o chamado abrir e a atribuição falhar, a resposta diz CRIADO SEM ATRIBUIÇÃO: não abra outro, use atualizar_chamado. "
        + "Nova tentativa do MESMO pedido (mesmo solicitante, título, time, descrição, tipo, urgência e cliente, em até 10 minutos) reaproveita o chamado enquanto ele estiver Aberto, Em atendimento ou Aguardando; "
        + "nunca troca o responsável de outra pessoa nem altera chamado em atendimento ou aguardando (só devolve e avisa); resolvido ou cancelado não é reaproveitado (abre um novo e avisa). "
        + "Duas chamadas iguais feitas ao mesmo tempo também não abrem dois chamados: o servidor deixa só um e a outra recebe o mesmo. "
        + "ATENÇÃO: qualquer diferença nesses campos (ou passar de 10 minutos) abre outro chamado, e um chamado aberto à mão na tela não é reconhecido.",
      inputSchema: { type: "object", properties: {
        titulo: { type: "string" }, time: { type: "string", description: "Time que recebe: nome ou id (veja listar_opcoes)." }, descricao: { type: "string" },
        tipo: { type: "string", description: "Tipo do chamado, pelo nome (ex.: Bug, Dúvida)." }, urgencia: { type: "string", enum: [...ticketUrgencies] }, cliente: { type: "string" },
        responsavel: { type: "string", description: `Quem atende: ${PERSON_PARAM} Também 'eu' ou 'ninguem' (padrão).` },
      }, required: ["titulo", "time"] },
      run: async (args, ctx) => {
        // Confere tudo antes de gravar: nada é trocado por um padrão sem avisar.
        const urgency = word(args.urgencia, urgencyWords, "a urgência") ?? "normal";
        const data = await call<TicketsData>(ctx, "/api/tickets", "GET");
        const type = word(args.tipo, typeOptions(data), "o tipo") ?? "question";
        const team = resolveRef(data.teams, args.time, TEAM, LIST_MATCH);
        const title = str(args.titulo, 200);
        // Responsável pedido: resolvido e conferido ANTES de abrir (pessoa ativa; quem pede precisa poder atender este time).
        let assignee: { id: number; name: string } | null = null;
        if (given(args.responsavel) && str(args.responsavel)) {
          const who = plainName(args.responsavel);
          if (!isNoneWord(who)) {
            assignee = who === "eu" ? { id: ctx.member.id, name: ctx.member.name } : resolveRef(data.members, args.responsavel, PERSON, PEOPLE_MATCH);
            if (!data.me || !canHandleTicket(data.me, team.id)) {
              throw new Error(`Não abri o chamado: só administradores ou integrantes do time ${team.name} podem atribuir responsável (e o perfil Somente leitura não altera). Abra o chamado sem responsável, para o time assumir, ou peça a alguém do time.`);
            }
          }
        }
        const wanted = { requesterId: ctx.member.id, teamId: team.id, title, description: str(args.descricao, 5000), type, urgency, client: str(args.cliente, 80) };
        // Nova tentativa do MESMO pedido: um chamado ativo (Aberto, Em atendimento ou Aguardando), do mesmo solicitante e com os mesmos
        // dados, dentro da janela, é reaproveitado. Nada é trocado em silêncio: outro responsável e chamado já em andamento nunca são alterados.
        const now = Date.now();
        const same = data.tickets.filter((candidate) => sameRequest(candidate, wanted) && inRecoveryWindow(candidate, now));
        const open = same.filter((candidate) => candidate.status === "open").sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
        const others = same.filter((candidate) => !holdsRequest(candidate.status));
        const ongoing = same.filter((candidate) => candidate.status !== "open" && holdsRequest(candidate.status)).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0];
        const holder = (candidate: TicketRow) => data.members.find((person) => person.id === candidate.assigneeId)?.name ?? `a pessoa de id ${candidate.assigneeId}`;
        if (open && open.assigneeId !== null && !(assignee && open.assigneeId === assignee.id)) {
          // Já tem outro responsável: não muda nada e não abre outro.
          return {
            aberto: ticketCode(open.id), ...ticketSummary(open, data), recuperado: true,
            aviso: `Este pedido já foi registrado como ${ticketCode(open.id)} há poucos minutos e o chamado já tem responsável: ${holder(open)}. Nada foi alterado e não abri outro chamado.`,
            ...(assignee ? { atribuicao: `Não alterada: o responsável atual é ${holder(open)}.` } : {}),
          };
        }
        // Já em andamento: devolve o mesmo chamado, sem tocar em nada (nem atribuir).
        const untouched = (ticket: TicketRow) => ({
          aberto: ticketCode(ticket.id), ...ticketSummary(ticket, data), recuperado: true,
          aviso: `Este pedido já foi registrado como ${ticketCode(ticket.id)} há poucos minutos e está em "${ticketStatusLabels[ticket.status] ?? ticket.status}". Nada foi alterado e não abri outro chamado.`,
          ...(assignee ? { atribuicao: ticket.assigneeId === assignee.id ? `${assignee.name} já era o responsável; nada foi alterado.` : ticket.assigneeId === null ? "Não alterada: o chamado está sem responsável. Use atualizar_chamado se quiser atribuir." : `Não alterada: o responsável atual é ${holder(ticket)}.` } : {}),
        });
        if (!open && ongoing) return untouched(ongoing);
        let recovered = Boolean(open);
        // Guardado antes de qualquer alteração: é o que vale para a mensagem final.
        let alreadyHadAssignee = Boolean(open && assignee && open.assigneeId === assignee.id);
        let ticket: TicketRow;
        if (open) {
          ticket = open;
        } else {
          // `dedupe`: o servidor guarda um resumo do pedido com índice único; se outra chamada igual chegou antes (ou no mesmo instante),
          // devolve o chamado dela (`existing`) em vez de abrir outro.
          const created = await call<{ ticket: TicketRow; existing?: boolean }>(ctx, "/api/tickets", "POST", {
            action: "createTicket", title, description: wanted.description, teamId: team.id, type, urgency, client: wanted.client, dedupe: true,
          });
          ticket = created.ticket;
          if (created.existing) {
            // A trava devolveu um chamado que já saiu de "Aberto": não se mexe nele.
            if (ticket.status !== "open") return untouched(ticket);
            recovered = true;
            if (ticket.assigneeId !== null && !(assignee && ticket.assigneeId === assignee.id)) {
              return {
                aberto: ticketCode(ticket.id), ...ticketSummary(ticket, data), recuperado: true,
                aviso: `Este pedido já foi registrado como ${ticketCode(ticket.id)} neste instante e o chamado já tem responsável: ${holder(ticket)}. Nada foi alterado e não abri outro chamado.`,
                ...(assignee ? { atribuicao: `Não alterada: o responsável atual é ${holder(ticket)}.` } : {}),
              };
            }
            alreadyHadAssignee = Boolean(assignee && ticket.assigneeId === assignee.id);
          }
        }
        let assigned: string | null = null;
        if (assignee && ticket.assigneeId !== assignee.id) {
          try {
            ticket = (await call<{ ticket: TicketRow }>(ctx, "/api/tickets", "POST", { action: "updateTicket", ticketId: ticket.id, assigneeId: assignee.id })).ticket;
            assigned = assignee.name;
          } catch (error) {
            throw new Error(`CRIADO SEM ATRIBUIÇÃO: o chamado ${ticketCode(ticket.id)} foi ${recovered ? "encontrado (já estava aberto)" : "aberto"} para o time ${team.name}, mas a atribuição a ${assignee.name} falhou: ${error instanceof Error ? error.message : "erro"}. Ele continua sem responsável, na fila do time. Não abra outro chamado: use atualizar_chamado com id "${ticketCode(ticket.id)}" para tentar atribuir de novo.`);
          }
        } else if (assignee) assigned = assignee.name;
        return {
          aberto: ticketCode(ticket.id), ...ticketSummary(ticket, data),
          ...(assignee ? { atribuicao: assigned ? (alreadyHadAssignee ? `${assigned} já era o responsável; nada foi alterado.` : `Atribuído a ${assigned}.`) : "" } : {}),
          ...(recovered ? { recuperado: true, aviso: `Este pedido já tinha sido registrado como ${ticketCode(ticket.id)} há poucos minutos (aberto, com os mesmos dados); não abri outro.` } : {}),
          ...(!recovered && others.length ? { aviso: `Já havia ${others.map((other) => `${ticketCode(other.id)} (${ticketStatusLabels[other.status] ?? other.status})`).join(", ")} com os mesmos dados, mas já encerrado; ele não foi alterado e este é um chamado novo.` } : {}),
        };
      },
    },
    {
      name: "comentar_chamado",
      description: "Escreve um comentário num CHAMADO. Em chamado do Jira, fica como nota interna (o cliente não vê).",
      inputSchema: { type: "object", properties: { id: { type: "string", description: "CH-123, só o número, ou a chave do Jira." }, texto: { type: "string" } }, required: ["id", "texto"] },
      run: async (args, ctx) => {
        const data = await call<TicketsData>(ctx, "/api/tickets", "GET");
        const ticket = findTicket(data.tickets, args.id);
        await call(ctx, "/api/tickets", "POST", { action: "addComment", ticketId: ticket.id, body: str(args.texto, 4000) });
        return { comentado: ticketCode(ticket.id), titulo: ticket.title, ...(ticket.source === "jira" ? { aviso: "Ficou como nota interna; não foi enviado ao cliente no Jira." } : {}) };
      },
    },
    {
      name: "atualizar_chamado",
      description: "Muda um CHAMADO (pedido a um time, CH-número). Obrigatório: id. Pode mudar: status, responsavel (nome, id, 'eu' ou 'ninguem'), urgencia, tipo, time (que passa a atender), titulo, descricao e cliente. "
        + "Só quem atende o chamado altera (administrador ou integrante do time do chamado); quem abriu só muda o status em alguns casos; Somente leitura nunca. Para tarefas de trabalho use atualizar_demanda.",
      inputSchema: { type: "object", properties: {
        id: { type: "string", description: "CH-123, só o número, ou a chave do Jira." },
        status: { type: "string", enum: [...ticketStatuses] }, urgencia: { type: "string", enum: [...ticketUrgencies] }, tipo: { type: "string", description: "Tipo do chamado, pelo nome." },
        time: { type: "string", description: "Time que passa a atender: nome ou id." },
        responsavel: { type: "string", description: `Quem atende: ${PERSON_PARAM} Também 'eu' ou 'ninguem'.` },
        titulo: { type: "string" }, descricao: { type: "string", description: "Novo texto da descrição (substitui o atual)." }, cliente: { type: "string", description: "Cliente (texto livre); vazio apaga." },
      }, required: ["id"] },
      run: async (args, ctx) => {
        const status = word(args.status, statusWords, "o status");
        const urgency = word(args.urgencia, urgencyWords, "a urgência");
        const data = await call<TicketsData>(ctx, "/api/tickets", "GET");
        const type = word(args.tipo, typeOptions(data), "o tipo");
        const ticket = findTicket(data.tickets, args.id);
        const wanted: Json = {};
        if (status) wanted.status = status;
        if (urgency) wanted.urgency = urgency;
        if (type) wanted.type = type;
        if (str(args.time)) wanted.teamId = resolveRef(data.teams, args.time, TEAM, LIST_MATCH).id;
        if (str(args.responsavel)) {
          const who = plainName(args.responsavel);
          wanted.assigneeId = isNoneWord(who) ? null : who === "eu" ? ctx.member.id : resolveRef(data.members, args.responsavel, PERSON, PEOPLE_MATCH).id;
        }
        if (given(args.titulo)) {
          const title = str(args.titulo, 200);
          if (!title) throw new Error("O título não pode ficar vazio.");
          wanted.title = title;
        }
        if (given(args.descricao)) wanted.description = str(args.descricao, 5000);
        if (given(args.cliente)) wanted.client = str(args.cliente, 80);
        if (!Object.keys(wanted).length) throw new Error("Diga o que mudar: status, urgência, tipo, time, responsável, título, descrição ou cliente.");
        const changes = Object.fromEntries(Object.entries(wanted).filter(([key, value]) => ticket[key as keyof TicketRow] !== value));
        if (!Object.keys(changes).length) return { nada_mudou: true, motivo: "O chamado já estava assim.", ...ticketSummary(ticket, data) };
        const result = await call<{ ticket: TicketRow; jiraWarning?: string | null }>(ctx, "/api/tickets", "POST", { action: "updateTicket", ticketId: ticket.id, ...changes });
        return { atualizado: ticketCode(ticket.id), ...ticketSummary(result.ticket, data), ...(result.jiraWarning ? { aviso_jira: result.jiraWarning } : {}) };
      },
    },
    {
      name: "minha_agenda",
      description: "Compromissos da pessoa nas próximas 24 horas.",
      inputSchema: { type: "object", properties: {} },
      run: async (_args, ctx) => (await call<{ events: unknown[] }>(ctx, "/api/agenda", "GET", undefined, "?upcoming=1")).events,
    },
    {
      name: "criar_compromisso",
      description: "Anota um compromisso ou reunião na agenda da pessoa.",
      inputSchema: { type: "object", properties: {
        titulo: { type: "string" }, dia: { type: "string", description: "AAAA-MM-DD" }, hora: { type: "string", description: "HH:MM" },
        fim: { type: "string", description: "HH:MM (opcional)" }, tipo: { type: "string", enum: ["anotacao", "reuniao"] }, observacoes: { type: "string" },
        avisar_minutos_antes: { type: "number", description: "Ex.: 10, 30, 60 (opcional)." },
      }, required: ["titulo", "dia", "hora"] },
      run: async (args, ctx) => {
        await call(ctx, "/api/agenda", "POST", {
          action: "saveEvent", kind: args.tipo === "reuniao" ? "meeting" : "note", title: str(args.titulo, 140), notes: str(args.observacoes, 2000),
          day: str(args.dia, 10), time: str(args.hora, 5), endTime: str(args.fim, 5), remindBefore: args.avisar_minutos_antes == null ? null : Number(args.avisar_minutos_antes),
          teamsUrl: "", attendees: [], repeat: "", repeatUntil: "",
        });
        return { ok: true };
      },
    },
    {
      name: "meus_avisos",
      description: "Avisos do sino da pessoa (os mais recentes) e prazos de demandas próximos.",
      inputSchema: { type: "object", properties: { so_nao_lidos: { type: "boolean" } } },
      run: async (args, ctx) => {
        const data = await call<{ items: { body: string; actorName: string; readAt: string | null; createdAt: string; taskTitle: string | null; ticketTitle: string | null }[]; unread: number; due: unknown[] }>(ctx, "/api/notifications", "GET");
        return { nao_lidos: data.unread, prazos: data.due, avisos: data.items.filter((item) => !args.so_nao_lidos || !item.readAt).map((item) => ({ de: item.actorName, texto: item.body, demanda: item.taskTitle, chamado: item.ticketTitle, lido: Boolean(item.readAt), quando: item.createdAt })) };
      },
    },
    {
      name: "ver_estoque",
      description: "Itens do estoque da Copa do time da pessoa, com saldo e o que está abaixo do mínimo.",
      inputSchema: { type: "object", properties: {} },
      run: async (_args, ctx) => {
        const data = await call<{ items: { name: string; unit: string; unopenedQty: number; openedQty: number; minimumQty: number }[]; stockTeams?: { id: number; name: string }[]; stockTeamId?: number | null }>(ctx, "/api/inventory", "GET");
        return {
          time: data.stockTeams?.find((team) => team.id === data.stockTeamId)?.name ?? null,
          itens: data.items.map((item) => ({ item: item.name, fechado: item.unopenedQty, aberto: item.openedQty, minimo: item.minimumQty, unidade: item.unit, precisa_comprar: item.unopenedQty + item.openedQty <= item.minimumQty })),
        };
      },
    },
    {
      name: "registrar_no_estoque",
      description: "Registra compra, abertura ou consumo de um item do estoque da Copa do time da pessoa.",
      inputSchema: { type: "object", properties: {
        item: { type: "string", description: "Nome do item." }, tipo: { type: "string", enum: ["compra", "abertura", "consumo"] }, quantidade: { type: "number" },
      }, required: ["item", "tipo", "quantidade"] },
      run: async (args, ctx) => {
        const data = await call<{ items: { id: number; name: string }[] }>(ctx, "/api/inventory", "GET");
        const item = byName(data.items, args.item, "item");
        const type = ({ compra: "purchase", abertura: "open", consumo: "consume" } as Record<string, string>)[str(args.tipo)] ?? "";
        if (!type) throw new Error("Tipo deve ser compra, abertura ou consumo.");
        await call(ctx, "/api/inventory", "POST", { action: "movement", itemId: item.id, type, quantity: Number(args.quantidade), note: "Registrado pela IA" });
        return { ok: true, item: item.name };
      },
    },
    {
      name: "reportar_problema",
      description: "Relata um erro ou sugestão sobre o próprio Portal (vai para os administradores).",
      inputSchema: { type: "object", properties: { tipo: { type: "string", enum: ["erro", "sugestao"] }, titulo: { type: "string" }, detalhes: { type: "string" } }, required: ["titulo"] },
      run: async (args, ctx) => { await call(ctx, "/api/portal-reports", "POST", { action: "create", kind: args.tipo === "sugestao" ? "idea" : "bug", title: str(args.titulo, 120), details: str(args.detalhes, 3000), screen: "IA (MCP)" }); return { ok: true }; },
    },
  ];
}
