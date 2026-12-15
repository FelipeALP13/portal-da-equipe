"use client";

// Dados do Painel: demandas e chamados juntados em um formato só, vindos de /api/panel (já restritos ao que a pessoa pode ver).
// Atualiza ao abrir, pelo botão e a cada 5 minutos enquanto o Painel está aberto e visível (nada em segundo plano).
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { dayOf, REFRESH_MS, taskItem, ticketItem, type PanelItem, type StatusChange } from "./panel";
import { taskCode, taskStatusLabels } from "./tasks";
import type { Task } from "./task-shared";
import {
  isTicketLate, parseStoredDate, resolutionHoursOf, responseHoursOf, resolutionStatus, slaStatus, ticketCode, ticketOrigin,
  ticketStatusLabels, type JiraOrigin, type TicketStatus, type TicketType, type TicketUrgency,
} from "./tickets";
import { isActiveTicket } from "./tickets";
import type { ProjectFarol } from "./projects";
import type { MonthTicket } from "./monthly-report";
import type { QualityTicket } from "./support-quality";
import { canRate, type RatedTicket } from "./ticket-rating";
import { DEFAULT_TYPE_RULES, typeLabels, type TypeRule } from "./ticket-types";
import type { TaskStatus } from "./tasks";

export type PanelPerson = { id: number; name: string };
export type PanelTeam = { id: number; name: string; color: string };
export type PanelProject = { id: number; name: string; status: TaskStatus; phase: string; farol: ProjectFarol; endForecast: string | null };
/** O Painel recebe o chamado inteiro (os relatórios do mês e da qualidade usam avaliação, prazos e cliente), sem a chave de avaliação nem a de duplicidade. */
export type PanelTicket = {
  id: number; title: string; description: string; status: TicketStatus; urgency: TicketUrgency; type: TicketType; teamId: number | null; client: string;
  requesterId: number | null; requesterName: string; assigneeId: number | null; createdAt: string; updatedAt: string; resolvedAt: string | null; firstResponseAt: string | null;
  responseHours: number | null; resolutionHours: number | null;
  source: "portal" | "jira" | "atendechat"; externalKey: string | null; externalAssignee: string | null; externalDueDate: string | null; jiraConnectionId: number | null;
} & MonthTicket & QualityTicket & RatedTicket;
/** A demanda do Painel traz também o primeiro responsável (para a Minha rotina). */
type PanelTask = Task & { assigneeId?: number | null };
export type JiraHealth = { name: string; lastSyncAt: string | null; failing: boolean };

export type PanelData = {
  tasks: PanelTask[]; tickets: PanelTicket[]; people: PanelPerson[]; teams: PanelTeam[]; clients: PanelPerson[]; projects: PanelProject[];
  jiraOrigins: JiraOrigin[]; jiraHealth: JiraHealth[]; types: TypeRule[];
  taskHistory: TaskHistory; ticketHistory: TicketHistory;
  me: { id: number; isAdmin: boolean; isLead: boolean };
};

export type TaskHistory = { status: StatusChange[]; imported: number[]; last: (readonly [number, string])[] };
export type TicketHistory = { status: StatusChange[]; last: (readonly [number, string])[] };

async function load<T>(url: string, fallback: string): Promise<T> {
  const response = await fetch(url, { cache: "no-store" });
  const json = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(json.error || fallback);
  return json;
}

/** Quando o prazo (SLA) que está correndo vence: o da primeira resposta e, depois dela, o da solução. */
function slaDueDay(ticket: PanelTicket) {
  if (!isActiveTicket(ticket.status)) return null;
  const hours = ticket.firstResponseAt ? resolutionHoursOf(ticket) : responseHoursOf(ticket);
  return dayOf(new Date(parseStoredDate(ticket.createdAt).getTime() + hours * 3600000).toISOString());
}

export function toItems(data: PanelData, today: string, now = new Date()): PanelItem[] {
  const clients = new Map(data.clients.map((client) => [client.id, client.name]));
  const projects = new Map(data.projects.map((project) => [project.id, project.name]));
  const names = { code: taskCode, status: taskStatusLabels, client: (id: number | null) => (id ? clients.get(id) ?? "" : ""), project: (id: number | null) => (id ? projects.get(id) ?? "" : "") };
  // Entrada no status atual: a última mudança registrada; sem nenhuma, a criação (menos demanda importada, que não dá para saber).
  const lastChange = (changes: readonly StatusChange[]) => new Map(changes.map(([id, , at]) => [id, at] as const));
  const taskSince = lastChange(data.taskHistory.status), taskLast = new Map(data.taskHistory.last), imported = new Set(data.taskHistory.imported);
  const ticketSince = lastChange(data.ticketHistory.status), ticketLast = new Map(data.ticketHistory.last);
  const types = typeLabels(data.types);
  return [
    ...data.tasks.map((task) => {
      const main = task.assigneeId ?? task.owners[0] ?? null;
      return { ...taskItem(task, today, names, { since: taskSince.get(task.id) ?? (imported.has(task.id) ? null : task.createdAt), last: taskLast.get(task.id) }), mainOwnerId: main, participantIds: [...task.owners, ...task.support].filter((id) => id !== main) };
    }),
    ...data.tickets.map((ticket) => {
      const response = slaStatus(ticket, now).state;
      const solution = resolutionStatus(ticket, now)?.state;
      // Chamado do Jira fica com o cliente ligado ao projeto (Contas do Jira), como nas abas de Chamados.
      const client = ticket.source === "jira" ? ticketOrigin(ticket, data.jiraOrigins).label : ticket.client;
      return {
        ...ticketItem(ticket, today,
          { late: isTicketLate(ticket, now), warning: (!ticket.firstResponseAt && response === "warning") || solution === "warning", dueDay: slaDueDay(ticket), solutionDay: dayOf(new Date(parseStoredDate(ticket.createdAt).getTime() + resolutionHoursOf(ticket) * 3600000).toISOString()) },
          { code: ticketCode, status: ticketStatusLabels, client, type: types[ticket.type] ?? ticket.type }, { since: ticketSince.get(ticket.id) ?? ticket.createdAt, last: ticketLast.get(ticket.id) }),
        mainOwnerId: ticket.assigneeId, participantIds: [] as number[], awaitingMyRating: canRate(ticket, data.me.id),
      };
    }),
  ];
}

export function usePanelData() {
  const [data, setData] = useState<PanelData | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [updatedAt, setUpdatedAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const running = useRef(false);
  const lastLoad = useRef(0);

  const refresh = useCallback(async () => {
    if (running.current) return;
    running.current = true;
    setLoading(true);
    try {
      // Uma busca só, sempre restrita pelo servidor ao que esta pessoa pode ver.
      const panel = await load<Omit<PanelData, "types"> & { types?: TypeRule[] }>("/api/panel", "Não foi possível carregar o Painel.");
      setData({ ...panel, types: panel.types ?? DEFAULT_TYPE_RULES });
      setUpdatedAt(Date.now());
      setError("");
    } catch (err) {
      // Os dados anteriores continuam na tela, com o horário deles e o aviso.
      // Falha de rede vem em inglês do navegador (TypeError): troca por uma frase clara.
      setError(err instanceof Error && !(err instanceof TypeError) ? err.message : "Sem conexão: não foi possível atualizar.");
    } finally {
      lastLoad.current = Date.now();
      running.current = false;
      setLoading(false);
      setNow(Date.now());
    }
  }, []);

  useEffect(() => {
    const first = window.setTimeout(() => { void refresh(); }, 0);
    // A cada minuto só o relógio anda (para o "atualizado há"); a busca é a cada 5 minutos.
    const clock = window.setInterval(() => {
      setNow(Date.now());
      if (document.visibilityState === "visible" && Date.now() - lastLoad.current >= REFRESH_MS) void refresh();
    }, 60000);
    const onVisible = () => { if (document.visibilityState === "visible" && Date.now() - lastLoad.current >= REFRESH_MS) void refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearTimeout(first); window.clearInterval(clock); document.removeEventListener("visibilitychange", onVisible); };
  }, [refresh]);

  const today = dayOf(new Date(now).toISOString())!;
  const items = useMemo(() => (data ? toItems(data, today, new Date(now)) : []), [data, today, now]);
  return { data, items, error, loading, updatedAt, now, today, refresh };
}
