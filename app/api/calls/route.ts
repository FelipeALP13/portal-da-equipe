// Chamadas do chat: entrega o bilhete de entrada na sala (WebSocket em /api/calls/socket) para quem pode
// ver a conversa. Na conversa direta, quem começa a chamada faz tocar a outra pessoa (janela com toque,
// sino e celular); sem resposta, a conversa registra "Chamada perdida".
import { and, eq, inArray, like, lt } from "drizzle-orm";
import { getDb } from "../../../db";
import { appSettings, chatChannels, chatMessages, chatTopics, notifications } from "../../../db/schema";
import { getSessionMember } from "../../auth-session";
import { hasTrustedOrigin } from "../../request-security";
import { readJsonBody } from "../../api-input";
import { dmMembers } from "../../social-tools";
import { flushPush } from "../../web-push";
import { env } from "cloudflare:workers";
import { CALL_STATE_PREFIX, CALL_TICKET_MS, LOBBY_ROOM, MISSED_CALL_TEXT, RING_MS, callStateKey, parseCallState, ticketKey, type LobbyMessage } from "../../call-rules";

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

const newTicket = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};

/** Avisa na hora, pela portaria, quem está com o Portal aberto (sem portaria, o aviso chega pela consulta). */
async function notifyLobby(to: number[], message: LobbyMessage) {
  const calls = (env as unknown as Cloudflare.Env).CALLS;
  if (!calls) return;
  try { await calls.get(calls.idFromName(LOBBY_ROOM)).fetch("https://lobby/notify", { method: "POST", headers: { "X-Call-Lobby": "1", "Content-Type": "application/json" }, body: JSON.stringify({ to, message }) }); }
  catch (error) { console.error("call lobby notify failed", error); }
}

type Db = ReturnType<typeof getDb>;
async function conversation(db: Db, topicId: number) {
  const [found] = await db.select({ channel: chatChannels }).from(chatTopics).innerJoin(chatChannels, eq(chatTopics.channelId, chatChannels.id)).where(eq(chatTopics.id, topicId)).limit(1);
  return found?.channel ?? null;
}

/** Ligações tocando para mim agora: conversas diretas comigo, com alguém na chamada e começadas há pouco. */
export async function GET() {
  try {
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member?.active) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);
    const rows = await db.select({ key: appSettings.key, value: appSettings.value }).from(appSettings).where(like(appSettings.key, `${CALL_STATE_PREFIX}%`));
    const now = Date.now();
    const live = rows.map((row) => ({ topicId: Number(row.key.slice(CALL_STATE_PREFIX.length)), state: parseCallState(row.value) }))
      .filter((entry): entry is { topicId: number; state: NonNullable<typeof entry.state> } => Number.isInteger(entry.topicId) && Boolean(entry.state) && now - Date.parse(entry.state!.since) < RING_MS && !entry.state!.memberIds.includes(member.id));
    if (!live.length) return json({ ringing: [] });
    const topics = await db.select({ topicId: chatTopics.id, kind: chatChannels.kind, dmKey: chatChannels.dmKey }).from(chatTopics).innerJoin(chatChannels, eq(chatTopics.channelId, chatChannels.id)).where(inArray(chatTopics.id, live.map((entry) => entry.topicId)));
    const mine = new Set(topics.filter((topic) => topic.kind === "dm" && dmMembers(topic.dmKey).includes(member.id)).map((topic) => topic.topicId));
    return json({ ringing: live.filter((entry) => mine.has(entry.topicId)).map((entry) => ({ topicId: entry.topicId, callerName: entry.state.names[0] ?? "Alguém", since: entry.state.since })) });
  } catch (error) {
    console.error("call ringing failed", error);
    return json({ ringing: [] });
  }
}

export async function POST(request: Request) {
  try {
    if (!hasTrustedOrigin(request)) return json({ error: "Origem da solicitação não autorizada." }, 403);
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member?.active) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);
    const body = await readJsonBody(request);
    if (body instanceof Response) return body;
    if (body.action !== "ticket" && body.action !== "missed" && body.action !== "lobby") return json({ error: "Ação desconhecida." }, 400);
    // Bilhete da portaria: a conexão parada que recebe "está te ligando" na hora.
    if (body.action === "lobby") {
      const ticket = newTicket();
      await db.insert(appSettings).values({ key: ticketKey(ticket), value: JSON.stringify({ memberId: member.id, name: member.name, topicId: 0, lobby: true, expires: Date.now() + CALL_TICKET_MS }), updatedAt: new Date().toISOString() });
      return json({ ticket });
    }
    const topicId = Number(body.topicId);
    if (!Number.isInteger(topicId) || topicId <= 0) return json({ error: "Conversa inválida." }, 400);
    const channel = await conversation(db, topicId);
    if (!channel) return json({ error: "Conversa não encontrada." }, 404);
    const isDm = channel.kind === "dm";
    if (isDm && !dmMembers(channel.dmKey).includes(member.id)) return json({ error: "Esta conversa é privada." }, 403);
    if (channel.archived) return json({ error: "Este canal está arquivado." }, 400);
    const peer = isDm ? dmMembers(channel.dmKey).find((id) => id !== member.id) ?? null : null;
    const now = Date.now();
    const stamp = new Date(now).toISOString();

    // Ninguém atendeu: fica na conversa direta e no sino de quem não atendeu.
    if (body.action === "missed") {
      if (!isDm || !peer) return json({ error: "Chamada perdida só vale para conversa direta." }, 400);
      await db.insert(chatMessages).values({ channelId: channel.id, topicId, memberId: member.id, authorName: member.name, body: MISSED_CALL_TEXT, attachments: "[]", replyToId: null, createdAt: stamp });
      await notifyLobby([peer], { type: "stop", topicId });
      await db.insert(notifications).values({ memberId: peer, kind: "chat_message", actorName: member.name, body: "📞 Chamada perdida. Abra a conversa para ligar de volta.", createdAt: stamp }).catch((error) => console.error("missed call notification failed", error));
      await flushPush(db, new URL(request.url).origin).catch((error) => console.error("push flush failed", error));
      return json({ ok: true });
    }

    const ticket = newTicket();
    const [stateRow] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, callStateKey(topicId))).limit(1);
    const active = parseCallState(stateRow?.value);
    await db.insert(appSettings).values({ key: ticketKey(ticket), value: JSON.stringify({ memberId: member.id, name: member.name, topicId, expires: now + CALL_TICKET_MS }), updatedAt: stamp });
    // Conversa direta sem ninguém na chamada: a outra pessoa recebe o aviso no sino e no celular.
    if (isDm && !active && peer) {
      // Primeiro o toque na hora (portaria); depois o sino e o celular.
      await notifyLobby([peer], { type: "ring", topicId, callerName: member.name, since: stamp });
      await db.insert(notifications).values({ memberId: peer, kind: "chat_message", actorName: member.name, body: "📞 Está te ligando. Abra o Portal para atender.", createdAt: stamp }).catch((error) => console.error("call notification failed", error));
      await flushPush(db, new URL(request.url).origin).catch((error) => console.error("push flush failed", error));
    }
    // Bilhetes velhos que ninguém usou saem de vez em quando.
    if (Math.random() < 0.1) await db.delete(appSettings).where(and(like(appSettings.key, "call-ticket:%"), lt(appSettings.updatedAt, new Date(now - 10 * CALL_TICKET_MS).toISOString()))).catch(() => {});
    return json({ ticket, ringTo: active ? null : peer });
  } catch (error) {
    console.error("call ticket failed", error);
    return json({ error: "Não foi possível entrar na chamada." }, 500);
  }
}
