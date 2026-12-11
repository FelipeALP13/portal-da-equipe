// Ferramentas do MCP: o que uma IA conectada pode consultar e fazer no Portal.
// As definições (descrições, parâmetros e regras de cada ferramenta) ficam em app/mcp-tool-defs.ts, que é puro e testado.
// Aqui fica só a ligação com as rotas de verdade: cada ferramenta chama a MESMA rota que as telas usam, como a pessoa dona
// da chave (actingMember): valem as permissões, as regras, os avisos e o registro de auditoria de sempre.
import { actingMember, type SessionMember } from "./auth-session";
import * as tasksRoute from "./api/tasks/route";
import * as ticketsRoute from "./api/tickets/route";
import * as agendaRoute from "./api/agenda/route";
import * as notificationsRoute from "./api/notifications/route";
import * as inventoryRoute from "./api/inventory/route";
import * as searchRoute from "./api/search/route";
import * as reportsRoute from "./api/portal-reports/route";
import * as peopleRoute from "./api/people/route";
import { buildTools, type CallFn, type Tool } from "./mcp-tool-defs";

export type { Tool };

type Handler = (request: Request) => Promise<Response> | Response;
type Route = { GET?: Handler; POST?: Handler };
const routes: Record<string, Route> = {
  "/api/tasks": tasksRoute as Route, "/api/tickets": ticketsRoute as Route, "/api/agenda": agendaRoute as Route,
  "/api/notifications": notificationsRoute as Route, "/api/inventory": inventoryRoute as Route,
  "/api/search": searchRoute as Route, "/api/portal-reports": reportsRoute as Route,
  // Só leitura, para a ferramenta listar_opcoes saber a que times cada pessoa pertence (a ferramenta devolve só id, nome e times).
  "/api/people": peopleRoute as Route,
};

export type ToolContext = { member: SessionMember; origin: string; areas: Set<string> };
type Json = Record<string, unknown>;

/** Chama uma rota do Portal como a pessoa dona da chave. Erro da rota vira erro da ferramenta (com a mesma mensagem). */
const call: CallFn = async <T = Json>(ctx: { member: unknown; origin: string; areas: Set<string> }, path: string, method: "GET" | "POST", payload?: Json, query = "") => {
  const handler = routes[path]?.[method];
  if (!handler) throw new Error("Rota indisponível.");
  const request = new Request(ctx.origin + path + query, {
    method,
    headers: { origin: ctx.origin, "content-type": "application/json", accept: "application/json" },
    body: method === "POST" ? JSON.stringify(payload ?? {}) : undefined,
  });
  const response = await actingMember.run(ctx.member as SessionMember, () => handler(request));
  const data = await response.json().catch(() => ({})) as Json;
  if (!response.ok) throw new Error(String(data.error ?? `O Portal recusou (código ${response.status}).`));
  // Alteração: a tela de quem está com o Portal aberto atualiza (mesma área da rota).
  if (method === "POST") ctx.areas.add(path.split("/")[2]);
  return data as T;
};

export const tools: Tool[] = buildTools({ call });
