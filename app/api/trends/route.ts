import { and, desc, eq, gte, inArray, or } from "drizzle-orm";
import { getDb } from "../../../db";
import { appSettings, taskEvents, tasks, teams, ticketEvents, tickets } from "../../../db/schema";
import { getSessionMember } from "../../auth-session";
import { describeTaskEvent, taskCode, type TaskEventKind } from "../../tasks";
import { describeTicketEvent, ticketCode, type TicketEventKind } from "../../tickets";
import { localDay, weekStarts, type TrendsPayload } from "../../trends";

const ACTIVITY = 8;
// O resultado é igual para todos: calculado no máximo a cada 10 minutos e guardado (poupa linhas lidas no banco).
const CACHE_KEY = "cache:trends";
const CACHE_MS = 10 * 60 * 1000;
// Só o que não expõe texto de comentário: quem fez o quê e em qual registro.
const TASK_KINDS = ["created", "status", "assignee", "comment"] as const;
const TICKET_KINDS = ["created", "status", "assignee", "comment"] as const;

/**
 * Tendências e atividade recente da Visão geral. Todos os perfis veem demandas e chamados, então basta estar
 * logado. Pedido uma vez ao abrir a tela, sem atualização automática (limite diário da Cloudflare).
 */
export async function GET() {
  try {
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member?.active) return Response.json({ error: "Entre com seu usuário e senha." }, { status: 401 });
    const [cached] = await db.select({ value: appSettings.value, updatedAt: appSettings.updatedAt }).from(appSettings).where(eq(appSettings.key, CACHE_KEY)).limit(1);
    if (cached && Date.now() - Date.parse(cached.updatedAt) < CACHE_MS) {
      return new Response(cached.value, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
    }
    const weeks = weekStarts(localDay(new Date().toISOString())!);
    // Um dia de folga antes: o carimbo está em UTC e o corte final é feito no horário de Brasília.
    const from = new Date(Date.parse(`${weeks[0]}T00:00:00Z`) - 86400000).toISOString().slice(0, 10);

    const [teamRows, ticketRows, taskRows, taskActivity, ticketActivity] = await Promise.all([
      db.select({ id: teams.id, name: teams.name }).from(teams),
      db.select({ createdAt: tickets.createdAt, resolvedAt: tickets.resolvedAt, status: tickets.status, teamId: tickets.teamId }).from(tickets)
        .where(or(gte(tickets.createdAt, from), gte(tickets.resolvedAt, from))),
      db.select({ completedOn: tasks.completedOn, completedAt: tasks.completedAt, teamId: tasks.teamId }).from(tasks)
        .where(and(eq(tasks.status, "done"), or(gte(tasks.completedOn, from), gte(tasks.completedAt, from)))),
      // Pelos últimos ids (chave primária): não percorre o histórico inteiro.
      db.select({ eventId: taskEvents.id, id: tasks.id, title: tasks.title, kind: taskEvents.kind, body: taskEvents.body, actor: taskEvents.actorName, at: taskEvents.createdAt })
        .from(taskEvents).innerJoin(tasks, eq(taskEvents.taskId, tasks.id)).where(inArray(taskEvents.kind, [...TASK_KINDS])).orderBy(desc(taskEvents.id)).limit(ACTIVITY),
      db.select({ eventId: ticketEvents.id, id: tickets.id, title: tickets.title, kind: ticketEvents.kind, body: ticketEvents.body, actor: ticketEvents.actorName, at: ticketEvents.createdAt })
        .from(ticketEvents).innerJoin(tickets, eq(ticketEvents.ticketId, tickets.id)).where(inArray(ticketEvents.kind, [...TICKET_KINDS])).orderBy(desc(ticketEvents.id)).limit(ACTIVITY),
    ]);

    const stamp = (value: string) => Date.parse(value.includes("T") ? value : `${value.replace(" ", "T")}Z`);
    const activity: TrendsPayload["activity"] = [
      ...taskActivity.map((row) => ({ key: `t${row.eventId}`, kind: "task" as const, id: row.id, code: taskCode(row.id), title: row.title, actor: row.actor, at: row.at, text: row.kind === "comment" ? "comentou" : describeTaskEvent(row.kind as TaskEventKind, row.body) })),
      ...ticketActivity.map((row) => ({ key: `c${row.eventId}`, kind: "ticket" as const, id: row.id, code: ticketCode(row.id), title: row.title, actor: row.actor, at: row.at, text: row.kind === "comment" ? "comentou" : describeTicketEvent(row.kind as TicketEventKind, row.body) })),
    ].sort((a, b) => stamp(b.at) - stamp(a.at)).slice(0, ACTIVITY);

    const payload: TrendsPayload = {
      weeks,
      teams: teamRows,
      opened: ticketRows.filter((row) => row.status !== "canceled").map((row) => ({ day: localDay(row.createdAt), teamId: row.teamId })),
      resolved: ticketRows.filter((row) => row.status === "resolved").map((row) => ({ day: localDay(row.resolvedAt), teamId: row.teamId })),
      done: taskRows.map((row) => ({ day: row.completedOn ?? localDay(row.completedAt), teamId: row.teamId })),
      activity,
    };
    const now = new Date().toISOString();
    const value = JSON.stringify(payload);
    await db.insert(appSettings).values({ key: CACHE_KEY, value, updatedAt: now }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: now } });
    return new Response(value, { headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("trends failed", error);
    return Response.json({ error: "Não foi possível carregar as tendências agora." }, { status: 500 });
  }
}
