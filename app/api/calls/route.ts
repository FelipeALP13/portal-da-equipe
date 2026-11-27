// Chamadas do chat: entrega o bilhete de entrada na sala (WebSocket em /api/calls/socket) para quem pode
// ver a conversa. Na conversa direta, quem começa a chamada faz tocar o sino da outra pessoa.
import { and, eq, like, lt } from "drizzle-orm";
import { getDb } from "../../../db";
import { appSettings, chatChannels, chatTopics, notifications } from "../../../db/schema";
import { getSessionMember } from "../../auth-session";
import { hasTrustedOrigin } from "../../request-security";
import { readJsonBody } from "../../api-input";
import { dmMembers } from "../../social-tools";
import { CALL_TICKET_MS, callStateKey, parseCallState, ticketKey } from "../../call-rules";

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

const newTicket = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

export async function POST(request: Request) {
  try {
    if (!hasTrustedOrigin(request)) return json({ error: "Origem da solicitação não autorizada." }, 403);
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member?.active) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);
    const body = await readJsonBody(request);
    if (body instanceof Response) return body;
    if (body.action !== "ticket") return json({ error: "Ação desconhecida." }, 400);
    const topicId = Number(body.topicId);
    if (!Number.isInteger(topicId) || topicId <= 0) return json({ error: "Conversa inválida." }, 400);
    const [found] = await db.select({ channel: chatChannels }).from(chatTopics).innerJoin(chatChannels, eq(chatTopics.channelId, chatChannels.id)).where(eq(chatTopics.id, topicId)).limit(1);
    if (!found) return json({ error: "Conversa não encontrada." }, 404);
    const { channel } = found;
    const isDm = channel.kind === "dm";
    if (isDm && !dmMembers(channel.dmKey).includes(member.id)) return json({ error: "Esta conversa é privada." }, 403);
    if (channel.archived) return json({ error: "Este canal está arquivado." }, 400);

    const now = Date.now();
    const ticket = newTicket();
    const [stateRow] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, callStateKey(topicId))).limit(1);
    const active = parseCallState(stateRow?.value);
    await db.insert(appSettings).values({ key: ticketKey(ticket), value: JSON.stringify({ memberId: member.id, name: member.name, topicId, expires: now + CALL_TICKET_MS }), updatedAt: new Date(now).toISOString() });
    // Conversa direta sem ninguém na chamada: a outra pessoa recebe o aviso no sino (com som).
    if (isDm && !active) {
      const peer = dmMembers(channel.dmKey).find((id) => id !== member.id);
      if (peer) await db.insert(notifications).values({ memberId: peer, kind: "chat_message", actorName: member.name, body: "📞 Está te ligando. Abra a conversa para atender.", createdAt: new Date(now).toISOString() }).catch((error) => console.error("call notification failed", error));
    }
    // Bilhetes velhos que ninguém usou saem de vez em quando.
    if (Math.random() < 0.1) await db.delete(appSettings).where(and(like(appSettings.key, "call-ticket:%"), lt(appSettings.updatedAt, new Date(now - 10 * CALL_TICKET_MS).toISOString()))).catch(() => {});
    return json({ ticket });
  } catch (error) {
    console.error("call ticket failed", error);
    return json({ error: "Não foi possível entrar na chamada." }, 500);
  }
}
