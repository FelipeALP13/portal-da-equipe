// Sala de uma chamada (Durable Object, uma por conversa): apresenta as pessoas umas às outras e repassa as
// mensagens de conexão (oferta, resposta, caminhos de rede). Áudio, vídeo e tela vão direto entre os
// navegadores; nada disso passa por aqui. Usa a hibernação de WebSocket: sala parada não custa nada.
import { DurableObject } from "cloudflare:workers";
import { callStateKey, LOBBY_PING, LOBBY_PONG, MAX_CALL_PEERS, parseClientMessage, type CallPeer, type LobbyMessage, type ServerMessage } from "../app/call-rules";

type Attachment = CallPeer & { topicId: number };

type LobbyAttachment = { lobby: true; memberId: number };

export class CallRoom extends DurableObject<Cloudflare.Env> {
  async fetch(request: Request) {
    // Portaria (instância "lobby"): conexões paradas de quem está com o Portal aberto, para tocar na hora.
    if (request.headers.get("X-Call-Lobby") === "1") return this.lobby(request);
    const memberId = Number(request.headers.get("X-Call-Member"));
    const topicId = Number(request.headers.get("X-Call-Topic"));
    const name = decodeURIComponent(request.headers.get("X-Call-Name") ?? "").slice(0, 80);
    if (request.headers.get("Upgrade") !== "websocket" || !memberId || !topicId) return new Response("Pedido inválido.", { status: 400 });

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    // A mesma pessoa entrando de novo (outra aba ou reconexão): a conexão antiga sai.
    for (const socket of this.ctx.getWebSockets()) if (this.info(socket)?.memberId === memberId) { this.drop(socket); }
    const current = this.peers();
    if (current.length >= MAX_CALL_PEERS) {
      this.ctx.acceptWebSocket(server);
      server.send(JSON.stringify({ type: "full" } satisfies ServerMessage));
      server.close(4001, "Sala cheia");
      return new Response(null, { status: 101, webSocket: client });
    }
    const peer: Attachment = { peerId: crypto.randomUUID(), memberId, name, media: { mic: true, cam: false, screen: false }, topicId };
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(peer);
    server.send(JSON.stringify({ type: "welcome", you: peer.peerId, peers: current.map(publicPeer) } satisfies ServerMessage));
    this.broadcast({ type: "joined", peer: publicPeer(peer) }, peer.peerId);
    await this.saveState(topicId);
    return new Response(null, { status: 101, webSocket: client });
  }

  private async lobby(request: Request) {
    const url = new URL(request.url);
    // Aviso vindo da rota /api/calls (só código do próprio Portal chega aqui): manda para as pessoas certas.
    if (url.pathname === "/notify" && request.method === "POST") {
      const { to, message } = await request.json() as { to: number[]; message: LobbyMessage };
      const text = JSON.stringify(message);
      let sent = 0;
      for (const socket of this.ctx.getWebSockets()) {
        const who = this.lobbyInfo(socket);
        if (who && to.includes(who.memberId)) { try { socket.send(text); sent += 1; } catch { /* caiu */ } }
      }
      return Response.json({ sent });
    }
    const memberId = Number(request.headers.get("X-Call-Member"));
    if (request.headers.get("Upgrade") !== "websocket" || !memberId) return new Response("Pedido inválido.", { status: 400 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment({ lobby: true, memberId } satisfies LobbyAttachment);
    // "ping" do navegador é respondido sem acordar a sala (não custa nada).
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(LOBBY_PING, LOBBY_PONG));
    return new Response(null, { status: 101, webSocket: client });
  }

  private lobbyInfo(socket: WebSocket) {
    try { const value = socket.deserializeAttachment() as LobbyAttachment | null; return value?.lobby ? value : null; } catch { return null; }
  }

  async webSocketMessage(socket: WebSocket, raw: string | ArrayBuffer) {
    if (this.lobbyInfo(socket)) return;
    const me = this.info(socket);
    if (!me || typeof raw !== "string") return;
    const message = parseClientMessage(raw);
    if (!message) return;
    if (message.type === "media") {
      socket.serializeAttachment({ ...me, media: message.media });
      this.broadcast({ type: "media", peerId: me.peerId, media: message.media }, me.peerId);
      return;
    }
    const target = this.ctx.getWebSockets().find((other) => this.info(other)?.peerId === message.to);
    target?.send(JSON.stringify({ type: "signal", from: me.peerId, data: message.data } satisfies ServerMessage));
  }

  async webSocketClose(socket: WebSocket) { await this.leave(socket); }
  async webSocketError(socket: WebSocket) { await this.leave(socket); }

  private async leave(socket: WebSocket) {
    if (this.lobbyInfo(socket)) { try { socket.close(1000, "Saiu"); } catch { /* já fechada */ } return; }
    const me = this.info(socket);
    if (!me) return;
    socket.serializeAttachment(null);
    try { socket.close(1000, "Saiu"); } catch { /* já fechada */ }
    this.broadcast({ type: "left", peerId: me.peerId }, me.peerId);
    await this.saveState(me.topicId);
  }

  private drop(socket: WebSocket) {
    const me = this.info(socket);
    socket.serializeAttachment(null);
    try { socket.close(4000, "Entrou de outro lugar"); } catch { /* já fechada */ }
    if (me) this.broadcast({ type: "left", peerId: me.peerId }, me.peerId);
  }

  private info(socket: WebSocket) {
    try { const value = socket.deserializeAttachment() as Attachment | null; return value && "peerId" in value ? value : null; } catch { return null; }
  }

  private peers() {
    return this.ctx.getWebSockets().map((socket) => this.info(socket)).filter((peer): peer is Attachment => Boolean(peer));
  }

  private broadcast(message: ServerMessage, except?: string) {
    const text = JSON.stringify(message);
    for (const socket of this.ctx.getWebSockets()) {
      const peer = this.info(socket);
      if (peer && peer.peerId !== except) { try { socket.send(text); } catch { /* caiu: o close limpa */ } }
    }
  }

  /** Anota no banco quem está na chamada, para o chat mostrar "Chamada em andamento · Entrar". */
  private async saveState(topicId: number) {
    const db = this.env.DB;
    if (!db) return;
    const peers = this.peers();
    const key = callStateKey(topicId);
    try {
      if (!peers.length) { await db.prepare("delete from app_settings where key = ?").bind(key).run(); return; }
      const previous = await db.prepare("select value from app_settings where key = ?").bind(key).first<{ value: string }>();
      let since = new Date().toISOString();
      try { const old = previous ? JSON.parse(previous.value) as { since?: string } : null; if (old?.since) since = old.since; } catch { /* novo */ }
      const value = JSON.stringify({ count: peers.length, names: [...new Set(peers.map((peer) => peer.name))], memberIds: [...new Set(peers.map((peer) => peer.memberId))], since });
      await db.prepare("insert into app_settings (key, value, updated_at) values (?, ?, ?) on conflict(key) do update set value = excluded.value, updated_at = excluded.updated_at").bind(key, value, new Date().toISOString()).run();
    } catch (error) { console.error("call state save failed", error); }
  }
}

const publicPeer = (peer: Attachment): CallPeer => ({ peerId: peer.peerId, memberId: peer.memberId, name: peer.name, media: peer.media });
