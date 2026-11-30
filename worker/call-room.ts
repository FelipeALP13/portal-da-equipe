// Sala de uma chamada (Durable Object, uma por conversa): apresenta as pessoas umas às outras e repassa as
// mensagens de conexão (oferta, resposta, caminhos de rede). Áudio, vídeo e tela vão direto entre os
// navegadores; nada disso passa por aqui. Usa a hibernação de WebSocket: sala parada não custa nada.
import { DurableObject } from "cloudflare:workers";
import { callStateKey, MAX_CALL_PEERS, parseClientMessage, type CallPeer, type ServerMessage } from "../app/call-rules";

type Attachment = CallPeer & { topicId: number };

export class CallRoom extends DurableObject<Cloudflare.Env> {
  async fetch(request: Request) {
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

  async webSocketMessage(socket: WebSocket, raw: string | ArrayBuffer) {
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
    try { return socket.deserializeAttachment() as Attachment | null; } catch { return null; }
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
