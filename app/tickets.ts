import type { BulkItem } from "./bulk";

export const ticketTypes = ["bug", "question", "improvement", "access", "other"] as const;
/** Os cinco do Portal; o administrador pode criar outros (ver ticket-types.ts). */
export type BuiltInTicketType = (typeof ticketTypes)[number];
export type TicketType = BuiltInTicketType | (string & {});
export const ticketTypeLabels: Record<BuiltInTicketType, string> = { bug: "Bug", question: "Dúvida", improvement: "Melhoria", access: "Acesso", other: "Outro" };

export const ticketUrgencies = ["critical", "high", "normal", "low"] as const;
export type TicketUrgency = (typeof ticketUrgencies)[number];
export const ticketUrgencyLabels: Record<TicketUrgency, string> = { critical: "Crítica", high: "Alta", normal: "Normal", low: "Baixa" };

export const ticketStatuses = ["open", "in_progress", "waiting", "resolved", "canceled"] as const;
export type TicketStatus = (typeof ticketStatuses)[number];
export const ticketStatusLabels: Record<TicketStatus, string> = { open: "Aberto", in_progress: "Em atendimento", waiting: "Aguardando", resolved: "Resolvido", canceled: "Cancelado" };

/** Prazos padrão de primeira resposta, em horas, por urgência (a regra editável está em ticket-rules.ts). */
export const firstResponseHours: Record<TicketUrgency, number> = { critical: 2, high: 8, normal: 24, low: 72 };

/** Prazos guardados no chamado. Sem eles (null), valem os padrão. */
export type SlaHours = { urgency: TicketUrgency; responseHours: number | null; resolutionHours: number | null };
export const responseHoursOf = (ticket: SlaHours) => ticket.responseHours ?? firstResponseHours[ticket.urgency];
export const resolutionHoursOf = (ticket: SlaHours) => ticket.resolutionHours ?? resolutionHours[ticket.urgency];

export const isTicketUrgency = (value: unknown): value is TicketUrgency => typeof value === "string" && (ticketUrgencies as readonly string[]).includes(value);
export const isTicketStatus = (value: unknown): value is TicketStatus => typeof value === "string" && (ticketStatuses as readonly string[]).includes(value);

export function ticketCode(id: number) {
  return `CH-${id}`;
}

export function isActiveTicket(status: TicketStatus) {
  return status === "open" || status === "in_progress" || status === "waiting";
}

/** O banco guarda datas como ISO ou no formato do SQLite (UTC, sem fuso). */
export function parseStoredDate(value: string) {
  return new Date(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(value) ? `${value.replace(" ", "T")}Z` : value);
}

export type SlaState = "ok" | "warning" | "breached" | "met" | "late";

/**
 * Situação do prazo de primeira resposta.
 * Sem resposta: ok, warning (último quarto do prazo) ou breached. Com resposta: met (no prazo) ou late.
 */
export function slaStatus(ticket: SlaHours & { createdAt: string; firstResponseAt: string | null }, now = new Date()) {
  const created = parseStoredDate(ticket.createdAt).getTime();
  const limitMinutes = responseHoursOf(ticket) * 60;
  const due = created + limitMinutes * 60000;
  if (ticket.firstResponseAt) {
    const answered = parseStoredDate(ticket.firstResponseAt).getTime();
    return { state: (answered <= due ? "met" : "late") as SlaState, minutesLeft: 0 };
  }
  const minutesLeft = Math.round((due - now.getTime()) / 60000);
  const state: SlaState = minutesLeft < 0 ? "breached" : minutesLeft <= limitMinutes / 4 ? "warning" : "ok";
  return { state, minutesLeft };
}

/** Quanto do prazo já passou, de 0 a 100, para a barra da lateral. Com a etapa cumprida (no prazo ou não), a barra fica cheia. */
export function slaProgress(status: { state: SlaState; minutesLeft: number }, limitMinutes: number) {
  if (status.state === "met" || status.state === "late") return 100;
  return Math.min(100, Math.max(0, Math.round(((limitMinutes - status.minutesLeft) / limitMinutes) * 100)));
}

/** Prazo de solução, em horas corridas, por urgência: Crítica 8 h, Alta 2 dias, Normal 5 dias, Baixa 10 dias. */
export const resolutionHours: Record<TicketUrgency, number> = { critical: 8, high: 48, normal: 120, low: 240 };

/**
 * Situação do prazo de solução. Ativo: ok, warning (último quarto) ou breached.
 * Resolvido: met (no prazo) ou late. Cancelado não tem prazo (null).
 */
export function resolutionStatus(ticket: SlaHours & { createdAt: string; resolvedAt: string | null; status: TicketStatus }, now = new Date()) {
  if (ticket.status === "canceled") return null;
  const created = parseStoredDate(ticket.createdAt).getTime();
  const limitMinutes = resolutionHoursOf(ticket) * 60;
  const due = created + limitMinutes * 60000;
  if (ticket.status === "resolved") {
    const resolved = ticket.resolvedAt ? parseStoredDate(ticket.resolvedAt).getTime() : due;
    return { state: (resolved <= due ? "met" : "late") as SlaState, minutesLeft: 0 };
  }
  const minutesLeft = Math.round((due - now.getTime()) / 60000);
  const state: SlaState = minutesLeft < 0 ? "breached" : minutesLeft <= limitMinutes / 4 ? "warning" : "ok";
  return { state, minutesLeft };
}

/** Chamado ativo fora do prazo: sem primeira resposta no prazo ou sem solução no prazo. */
export function isTicketLate(ticket: SlaHours & { createdAt: string; firstResponseAt: string | null; resolvedAt: string | null; status: TicketStatus }, now = new Date()) {
  if (!isActiveTicket(ticket.status)) return false;
  return slaStatus(ticket, now).state === "breached" || resolutionStatus(ticket, now)?.state === "breached";
}

export type JourneyStep = { key: "open" | "response" | "end"; label: string; at: string | null; done: boolean; minutes: number | null; limitMinutes: number | null; state: SlaState | null };

/**
 * Etapas do chamado para a linha do tempo: aberto, primeira resposta e solução (ou cancelamento),
 * com quanto tempo levou desde a abertura e se ficou dentro do prazo.
 */
export function ticketJourney(ticket: SlaHours & { createdAt: string; firstResponseAt: string | null; resolvedAt: string | null; status: TicketStatus }, now = new Date()): JourneyStep[] {
  const created = parseStoredDate(ticket.createdAt).getTime();
  const since = (value: string | null) => (value ? Math.max(0, Math.round((parseStoredDate(value).getTime() - created) / 60000)) : null);
  const response = slaStatus(ticket, now);
  const canceled = ticket.status === "canceled";
  const resolution = resolutionStatus(ticket, now);
  return [
    { key: "open", label: "Aberto", at: ticket.createdAt, done: true, minutes: 0, limitMinutes: null, state: null },
    { key: "response", label: "Primeira resposta", at: ticket.firstResponseAt, done: Boolean(ticket.firstResponseAt), minutes: since(ticket.firstResponseAt), limitMinutes: responseHoursOf(ticket) * 60, state: canceled && !ticket.firstResponseAt ? null : response.state },
    canceled
      ? { key: "end", label: "Cancelado", at: ticket.resolvedAt, done: true, minutes: since(ticket.resolvedAt), limitMinutes: null, state: null }
      : { key: "end", label: "Resolvido", at: ticket.status === "resolved" ? ticket.resolvedAt : null, done: ticket.status === "resolved", minutes: ticket.status === "resolved" ? since(ticket.resolvedAt) : null, limitMinutes: resolutionHoursOf(ticket) * 60, state: resolution?.state ?? null },
  ];
}

export function formatMinutes(total: number) {
  const minutes = Math.abs(Math.round(total));
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
  const days = Math.floor(hours / 24);
  return hours % 24 ? `${days} d ${hours % 24} h` : `${days} d`;
}

/** Atende o chamado quem é do time de destino, ou administrador. Sem time, qualquer membro que edita. */
export function canHandleTicket(viewer: { isAdmin: boolean; canEdit: boolean; teamIds: readonly number[] }, teamId: number | null) {
  if (viewer.isAdmin) return true;
  if (!viewer.canEdit) return false;
  return teamId === null || viewer.teamIds.includes(teamId);
}

/** Quem abriu pode cancelar um chamado ativo ou reabrir um resolvido. */
export function requesterCanSetStatus(from: TicketStatus, to: TicketStatus) {
  return (to === "canceled" && isActiveTicket(from)) || (to === "open" && from === "resolved");
}

export type TicketEventKind = "comment" | "created" | "status" | "assignee" | "urgency" | "team" | "task";

export function describeTicketEvent(kind: TicketEventKind, body: string) {
  if (kind === "created") return "abriu o chamado";
  if (kind === "status") return `mudou o status para ${isTicketStatus(body) ? ticketStatusLabels[body] : body}`;
  if (kind === "assignee") return body ? `atribuiu a ${body}` : "removeu o responsável";
  if (kind === "urgency") return `mudou a urgência para ${isTicketUrgency(body) ? ticketUrgencyLabels[body] : body}`;
  if (kind === "team") return body ? `encaminhou para o time ${body}` : "removeu o time";
  if (kind === "task") return `criou a demanda ${body} a partir deste chamado`;
  return body;
}

const statusOrder: Record<TicketStatus, number> = { open: 0, in_progress: 1, waiting: 2, resolved: 3, canceled: 4 };
const urgencyOrder: Record<TicketUrgency, number> = { critical: 0, high: 1, normal: 2, low: 3 };

/** Fila: ativos primeiro, depois por urgência e pelo mais antigo. */
export function compareTickets(a: { status: TicketStatus; urgency: TicketUrgency; createdAt: string }, b: typeof a) {
  const activeA = isActiveTicket(a.status) ? 0 : 1;
  const activeB = isActiveTicket(b.status) ? 0 : 1;
  if (activeA !== activeB) return activeA - activeB;
  if (activeA === 1) return parseStoredDate(b.createdAt).getTime() - parseStoredDate(a.createdAt).getTime() || statusOrder[a.status] - statusOrder[b.status];
  return urgencyOrder[a.urgency] - urgencyOrder[b.urgency] || parseStoredDate(a.createdAt).getTime() - parseStoredDate(b.createdAt).getTime();
}

/* ---- Movimentação em lote ---- */

/** Destino escolhido: só o que vier é alterado. `assigneeId: null` tira o responsável. */
export type BulkMove = { status?: TicketStatus; teamId?: number | null; assigneeId?: number | null };
export type BulkTicket = { id: number; status: TicketStatus; teamId: number | null; assigneeId: number | null; requesterId: number | null };

/**
 * O que vai acontecer com cada chamado, com as mesmas regras do servidor (que confere tudo de novo):
 * o time do chamado muda status, time e responsável; quem abriu só cancela ou reabre.
 */
export function planBulkMove(tickets: readonly BulkTicket[], move: BulkMove, viewer: { id: number; isAdmin: boolean; canEdit: boolean; teamIds: readonly number[] }): BulkItem<BulkMove>[] {
  return tickets.map((ticket) => {
    const changes: BulkMove = {};
    if (move.status !== undefined && move.status !== ticket.status) changes.status = move.status;
    if (move.teamId !== undefined && move.teamId !== ticket.teamId) changes.teamId = move.teamId;
    if (move.assigneeId !== undefined && move.assigneeId !== ticket.assigneeId) changes.assigneeId = move.assigneeId;
    if (!Object.keys(changes).length) return { id: ticket.id, kind: "same", changes, reason: "Já está assim." };
    if (!canHandleTicket(viewer, ticket.teamId)) {
      const asRequester = ticket.requesterId === viewer.id && viewer.canEdit && changes.teamId === undefined && changes.assigneeId === undefined && changes.status !== undefined && requesterCanSetStatus(ticket.status, changes.status);
      if (!asRequester) return { id: ticket.id, kind: "blocked", changes: {}, reason: "Só o time responsável pode mudar este chamado." };
    }
    return { id: ticket.id, kind: "move", changes, reason: "" };
  });
}

/* ---- Origem dos chamados (separação por sistema ou empresa) ---- */

export type JiraOrigin = { connectionId: number; key: string; label: string };
export type TicketOrigin = { key: string; label: string };
export const PORTAL_ORIGIN: TicketOrigin = { key: "portal", label: "Portal" };

const originKey = (label: string) => `jira:${label.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim()}`;

/**
 * De onde veio o chamado. Chamado do Jira: o cliente ligado ao projeto (Contas do Jira); dois projetos
 * do mesmo cliente ficam juntos. Os demais (abertos aqui ou pelo atendimento): "Portal".
 */
export function ticketOrigin(ticket: { source: string; externalKey: string | null; jiraConnectionId: number | null; client: string }, origins: readonly JiraOrigin[]): TicketOrigin {
  if (ticket.source !== "jira") return PORTAL_ORIGIN;
  const project = (ticket.externalKey ?? "").split("-")[0].toUpperCase();
  const sameKey = origins.filter((origin) => origin.key.toUpperCase() === project);
  // Conta removida depois: vale o projeto de mesma chave só se não houver dúvida de qual é.
  const match = sameKey.find((origin) => origin.connectionId === ticket.jiraConnectionId) ?? (ticket.jiraConnectionId === null && sameKey.length === 1 ? sameKey[0] : undefined);
  const label = match?.label || ticket.client || project || "Jira";
  return { key: originKey(label), label };
}

/** Abas de origem com a contagem. Sem nenhum chamado do Jira, não há o que separar (lista vazia). */
export function originTabs<T extends { source: string }>(all: readonly T[], shown: readonly T[], originOf: (ticket: T) => TicketOrigin) {
  if (!all.some((ticket) => ticket.source === "jira")) return [];
  const known = new Map<string, TicketOrigin>();
  for (const ticket of all) { const origin = originOf(ticket); known.set(origin.key, origin); }
  return [...known.values()]
    .sort((a, b) => Number(a.key === PORTAL_ORIGIN.key) - Number(b.key === PORTAL_ORIGIN.key) || a.label.localeCompare(b.label, "pt-BR"))
    .map((origin) => ({ ...origin, count: shown.filter((ticket) => originOf(ticket).key === origin.key).length }));
}
