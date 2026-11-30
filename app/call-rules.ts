// Chamadas de voz, vídeo e tela no chat (como no Discord): regras puras, usadas no navegador, nas rotas e
// na sala do servidor (worker/call-room.ts). As pessoas se conectam direto entre si (WebRTC, até 6 por sala);
// o servidor só apresenta uma à outra. Sem retransmissor pago: só servidores STUN públicos e gratuitos.

export const MAX_CALL_PEERS = 6;
/** Bilhete de entrada: vale uma vez, por pouco tempo, e só para quem pediu. */
export const CALL_TICKET_MS = 60_000;
export const CALL_TICKET_PREFIX = "call-ticket:";
/** Quem está em cada chamada (atualizado pela sala do servidor; lido junto com as mensagens). */
export const CALL_STATE_PREFIX = "call:";
/** Tamanho máximo de uma mensagem de sinalização (oferta/resposta de vídeo cabe com folga). */
export const MAX_SIGNAL_BYTES = 64 * 1024;

export const ICE_SERVERS: RTCIceServer[] = [
  { urls: "stun:stun.cloudflare.com:3478" },
  { urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"] },
];

export type CallMedia = { mic: boolean; cam: boolean; screen: boolean };
export type CallPeer = { peerId: string; memberId: number; name: string; media: CallMedia };
/** O que a sala grava para o chat mostrar "Chamada em andamento". */
export type CallState = { count: number; names: string[]; memberIds: number[]; since: string };
/** Por quanto tempo uma ligação numa conversa direta toca para a outra pessoa; sem resposta, vira chamada perdida. */
export const RING_MS = 45_000;
/** Texto da mensagem que fica na conversa direta quando ninguém atende. */
export const MISSED_CALL_TEXT = "📞 Chamada perdida";

/** Mensagens do navegador para a sala. */
export type ClientMessage =
  | { type: "signal"; to: string; data: unknown }
  | { type: "media"; media: CallMedia };

/** Mensagens da sala para o navegador. */
export type ServerMessage =
  | { type: "welcome"; you: string; peers: CallPeer[] }
  | { type: "joined"; peer: CallPeer }
  | { type: "left"; peerId: string }
  | { type: "media"; peerId: string; media: CallMedia }
  | { type: "signal"; from: string; data: unknown }
  | { type: "full" };

export const ticketKey = (ticket: string) => `${CALL_TICKET_PREFIX}${ticket}`;
export const callStateKey = (topicId: number) => `${CALL_STATE_PREFIX}${topicId}`;

export const isTicket = (value: unknown): value is string => typeof value === "string" && /^[A-Za-z0-9_-]{32,64}$/.test(value);

const media = (value: unknown): CallMedia | null => {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  return { mic: raw.mic === true, cam: raw.cam === true, screen: raw.screen === true };
};

/** Lê com cuidado o que um navegador mandou para a sala (nada de confiar no formato). */
export function parseClientMessage(text: string): ClientMessage | null {
  if (text.length > MAX_SIGNAL_BYTES) return null;
  try {
    const value = JSON.parse(text) as Record<string, unknown>;
    if (value.type === "signal" && typeof value.to === "string" && value.to.length <= 64 && value.data && typeof value.data === "object") return { type: "signal", to: value.to, data: value.data };
    if (value.type === "media") { const next = media(value.media); return next ? { type: "media", media: next } : null; }
  } catch { /* ignora */ }
  return null;
}

/** Bilhete gravado pela rota /api/calls: ainda vale? */
export function readTicket(stored: string | null | undefined, now: number): { memberId: number; name: string; topicId: number; lobby: boolean } | null {
  if (!stored) return null;
  try {
    const value = JSON.parse(stored) as Record<string, unknown>;
    const memberId = Number(value.memberId), topicId = Number(value.topicId), expires = Number(value.expires);
    const lobby = value.lobby === true;
    if (!Number.isInteger(memberId) || memberId <= 0 || !Number.isInteger(topicId) || (lobby ? topicId !== 0 : topicId <= 0) || !(expires > now) || typeof value.name !== "string") return null;
    return { memberId, name: value.name.slice(0, 80), topicId, lobby };
  } catch { return null; }
}

/**
 * Portaria das ligações: cada pessoa com o Portal aberto fica conectada (WebSocket parado, sem custo) e
 * recebe na hora "está te ligando" e "parou de tocar". O nome da sala no servidor é fixo.
 */
export const LOBBY_ROOM = "lobby";
/** O navegador manda "ping" a cada tanto para a conexão não cair; a sala responde "pong" sem acordar. */
export const LOBBY_PING = "ping";
export const LOBBY_PONG = "pong";
export const LOBBY_PING_MS = 30_000;
export type LobbyMessage =
  | { type: "ring"; topicId: number; callerName: string; since: string }
  | { type: "stop"; topicId: number };

export function parseLobbyMessage(text: string): LobbyMessage | null {
  try {
    const value = JSON.parse(text) as Record<string, unknown>;
    const topicId = Number(value.topicId);
    if (!Number.isInteger(topicId) || topicId <= 0) return null;
    if (value.type === "stop") return { type: "stop", topicId };
    if (value.type === "ring" && typeof value.callerName === "string" && typeof value.since === "string") return { type: "ring", topicId, callerName: value.callerName.slice(0, 80), since: value.since };
  } catch { /* ignora */ }
  return null;
}

export function parseCallState(stored: string | null | undefined): CallState | null {
  if (!stored) return null;
  try {
    const value = JSON.parse(stored) as Record<string, unknown>;
    const count = Number(value.count);
    if (!Number.isInteger(count) || count <= 0) return null;
    return { count, names: Array.isArray(value.names) ? value.names.filter((name): name is string => typeof name === "string").slice(0, MAX_CALL_PEERS) : [], memberIds: Array.isArray(value.memberIds) ? value.memberIds.filter((id): id is number => Number.isInteger(id)).slice(0, MAX_CALL_PEERS) : [], since: typeof value.since === "string" ? value.since : "" };
  } catch { return null; }
}

/** Na conexão entre duas pessoas, quem "cede" quando as duas mandam oferta ao mesmo tempo (negociação educada). */
export const isPolite = (me: string, other: string) => me > other;
