// Entrada na sala de chamada (WebSocket). Quem pode entrar já foi conferido pela rota /api/calls, que
// deixou um bilhete de uso único no banco; aqui o bilhete é gasto e a conexão segue para a sala da conversa.
import { LOBBY_ROOM, readTicket, isTicket, ticketKey } from "../app/call-rules";

export const CALL_SOCKET_PATH = "/api/calls/socket";

export async function callSocket(request: Request, env: Cloudflare.Env, url: URL) {
  if (request.headers.get("Upgrade") !== "websocket") return new Response("Use WebSocket.", { status: 426 });
  // Só o próprio Portal abre a conexão (o navegador sempre manda a origem num WebSocket).
  const origin = request.headers.get("Origin");
  if (!origin || new URL(origin).host !== url.host) return new Response("Origem não autorizada.", { status: 403 });
  if (!env.CALLS || !env.DB) return new Response("Chamadas indisponíveis.", { status: 503 });
  const ticket = url.searchParams.get("ticket");
  if (!isTicket(ticket)) return new Response("Bilhete inválido.", { status: 401 });
  const key = ticketKey(ticket);
  // Gasta o bilhete na mesma consulta em que lê: não dá para usar duas vezes.
  const row = await env.DB.prepare("delete from app_settings where key = ? returning value").bind(key).first<{ value: string }>();
  const pass = readTicket(row?.value, Date.now());
  if (!pass) return new Response("Bilhete vencido. Tente entrar de novo.", { status: 401 });
  const headers = new Headers({ Upgrade: "websocket", "X-Call-Member": String(pass.memberId), "X-Call-Topic": String(pass.topicId), "X-Call-Name": encodeURIComponent(pass.name) });
  if (pass.lobby) headers.set("X-Call-Lobby", "1");
  const room = env.CALLS.get(env.CALLS.idFromName(pass.lobby ? LOBBY_ROOM : `topic:${pass.topicId}`));
  return room.fetch(new Request("https://call-room/connect", { headers }));
}
