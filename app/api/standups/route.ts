// Daily assíncrona: só na segunda-feira, cada pessoa responde "semana passada / esta semana / bloqueios";
// cada time (Suporte, Desenvolvimento...) vê a sua daily separada, numa aba. Nos outros dias não há daily (nem consulta ao banco).
// Bloqueio novo avisa os líderes dos times da pessoa (ou os administradores, se não houver líder).
// Também guarda os encaminhamentos do Painel › Modo Daily (qualquer dia da semana): ver app/followups.ts.
import { and, asc, desc, eq, gte, inArray, lt, ne, or } from "drizzle-orm";
import { getDb } from "../../../db";
import { members, notifications, panelFollowupEvents, panelFollowups, standups, tasks, teamMembers, teams, tickets } from "../../../db/schema";
import { getSessionMember } from "../../auth-session";
import { hasTrustedOrigin } from "../../request-security";
import { isDailyDay, nextDailyDay } from "../../standup-rules";
import { z } from "zod";
import { check, fields, readJsonBody } from "../../api-input";
import { canManageFollowups, canSetFollowupStatus, followupChanges, followupStatuses, MAX_FOLLOWUP_TEXT } from "../../followups";

type Db = ReturnType<typeof getDb>;
const MAX_STANDUP_TEXT = 600;

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

const todayInSaoPaulo = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const clean = (value: unknown) => String(value ?? "").replace(/\r\n/g, "\n").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, MAX_STANDUP_TEXT);

async function leadsOf(db: Db, memberId: number) {
  const teams = await db.select({ teamId: teamMembers.teamId }).from(teamMembers).where(eq(teamMembers.memberId, memberId));
  const leads = teams.length ? await db.selectDistinct({ id: teamMembers.memberId }).from(teamMembers).where(and(inArray(teamMembers.teamId, teams.map((row) => row.teamId)), eq(teamMembers.isLead, true))) : [];
  const ids = leads.map((row) => row.id).filter((id) => id !== memberId);
  if (ids.length) return ids;
  const admins = await db.select({ id: members.id }).from(members).where(and(eq(members.role, "admin"), eq(members.active, true), ne(members.id, memberId)));
  return admins.map((row) => row.id);
}

async function followupPerson(db: Db, member: { id: number; role: string }) {
  const [lead] = await db.select({ teamId: teamMembers.teamId }).from(teamMembers).where(and(eq(teamMembers.memberId, member.id), eq(teamMembers.isLead, true))).limit(1);
  return { id: member.id, role: member.role, isLead: Boolean(lead) };
}

/** Em aberto e os encerrados nos últimos 30 dias, cada um com o histórico. */
async function followupList(db: Db, member: { id: number; role: string }) {
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const wanted = or(eq(panelFollowups.status, "open"), gte(panelFollowups.updatedAt, since));
  const rows = await db.select().from(panelFollowups).where(wanted).orderBy(asc(panelFollowups.dueDate), asc(panelFollowups.id));
  const events = await db.select({ id: panelFollowupEvents.id, followupId: panelFollowupEvents.followupId, actorName: panelFollowupEvents.actorName, body: panelFollowupEvents.body, createdAt: panelFollowupEvents.createdAt })
    .from(panelFollowupEvents).innerJoin(panelFollowups, eq(panelFollowups.id, panelFollowupEvents.followupId)).where(wanted).orderBy(asc(panelFollowupEvents.id));
  const person = await followupPerson(db, member);
  return {
    me: person.id,
    canManage: canManageFollowups(person),
    followups: rows.map((row) => ({ id: row.id, taskId: row.taskId, ticketId: row.ticketId, text: row.text, responsibleId: row.responsibleId, dueDate: row.dueDate, status: row.status, createdByName: row.createdByName, createdAt: row.createdAt, updatedAt: row.updatedAt, events: events.filter((event) => event.followupId === row.id) })),
  };
}

const followupText = fields.requiredText(MAX_FOLLOWUP_TEXT, `Escreva o encaminhamento (até ${MAX_FOLLOWUP_TEXT} letras).`);
const newFollowup = z.object({
  taskId: fields.id().optional(), ticketId: fields.id().optional(), text: followupText,
  responsibleId: fields.id("Escolha o responsável."), dueDate: fields.day("Informe o prazo."),
});
const followupEdit = z.object({
  id: fields.id(), text: followupText.optional(), responsibleId: fields.id("Escolha o responsável.").optional(),
  dueDate: fields.day("Informe o prazo.").optional(), status: z.enum(followupStatuses, { message: "Situação inválida." }).optional(),
});

async function activeMember(db: Db, id: number) {
  const [row] = await db.select({ name: members.name }).from(members).where(and(eq(members.id, id), eq(members.active, true))).limit(1);
  return row ?? null;
}

async function saveFollowup(db: Db, member: { id: number; name: string; role: string }, body: Record<string, unknown>) {
  const person = await followupPerson(db, member);
  const now = new Date().toISOString();
  if (body.action === "followup_create") {
    if (!canManageFollowups(person)) return json({ error: "Somente administradores e líderes de time registram encaminhamentos." }, 403);
    const input = check(newFollowup, body);
    if (!input.ok) return json({ error: input.error }, 400);
    const { taskId, ticketId, text, responsibleId, dueDate } = input.data;
    if (Boolean(taskId) === Boolean(ticketId)) return json({ error: "Escolha uma demanda ou um chamado." }, 400);
    const [record] = taskId ? await db.select({ id: tasks.id }).from(tasks).where(eq(tasks.id, taskId)).limit(1) : await db.select({ id: tickets.id }).from(tickets).where(eq(tickets.id, ticketId!)).limit(1);
    if (!record) return json({ error: "Registro não encontrado." }, 404);
    const responsible = await activeMember(db, responsibleId);
    if (!responsible) return json({ error: "Escolha um responsável ativo." }, 400);
    const [created] = await db.insert(panelFollowups).values({ taskId: taskId ?? null, ticketId: ticketId ?? null, text, responsibleId, dueDate, createdById: member.id, createdByName: member.name, createdAt: now, updatedAt: now }).returning({ id: panelFollowups.id });
    await db.insert(panelFollowupEvents).values({ followupId: created.id, actorId: member.id, actorName: member.name, body: `criou o encaminhamento, com ${responsible.name} como responsável`, createdAt: now });
    return json({ ok: true, id: created.id });
  }
  const input = check(followupEdit, body);
  if (!input.ok) return json({ error: input.error }, 400);
  const [before] = await db.select().from(panelFollowups).where(eq(panelFollowups.id, input.data.id)).limit(1);
  if (!before) return json({ error: "Encaminhamento não encontrado." }, 404);
  const { text, responsibleId, dueDate, status } = input.data;
  const onlyStatus = text === undefined && responsibleId === undefined && dueDate === undefined;
  if (!(onlyStatus ? canSetFollowupStatus(person, before) : canManageFollowups(person))) return json({ error: "Você não pode alterar este encaminhamento." }, 403);
  const after = { text: text ?? before.text, responsibleId: responsibleId ?? before.responsibleId, dueDate: dueDate ?? before.dueDate, status: status ?? before.status };
  if (after.responsibleId !== before.responsibleId && after.responsibleId && !(await activeMember(db, after.responsibleId))) return json({ error: "Escolha um responsável ativo." }, 400);
  const ids = [before.responsibleId, after.responsibleId].filter((id): id is number => id !== null);
  const names = ids.length ? await db.select({ id: members.id, name: members.name }).from(members).where(inArray(members.id, ids)) : [];
  const changes = followupChanges(before, after, (id) => names.find((row) => row.id === id)?.name ?? "ninguém");
  if (!changes.length) return json({ ok: true });
  await db.update(panelFollowups).set({ ...after, updatedAt: now }).where(eq(panelFollowups.id, before.id));
  await db.insert(panelFollowupEvents).values(changes.map((change) => ({ followupId: before.id, actorId: member.id, actorName: member.name, body: change, createdAt: now })));
  return json({ ok: true });
}

export async function GET(request: Request) {
  try {
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member?.active) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);
    if (new URL(request.url).searchParams.has("followups")) return json(await followupList(db, member));
    const day = todayInSaoPaulo();
    if (!isDailyDay(day)) return json({ day, isDailyDay: false, nextDay: nextDailyDay(day) });
    const entries = await db.select({ memberId: standups.memberId, yesterday: standups.yesterday, today: standups.today, blockers: standups.blockers, updatedAt: standups.updatedAt, name: members.name })
      .from(standups).innerJoin(members, eq(members.id, standups.memberId)).where(eq(standups.day, day)).orderBy(desc(standups.updatedAt));
    const team = await db.select({ id: members.id, name: members.name, role: members.role }).from(members).where(eq(members.active, true));
    // Times de cada pessoa, para separar a daily por time.
    const memberships = await db.select({ teamId: teamMembers.teamId, memberId: teamMembers.memberId, name: teams.name }).from(teamMembers).innerJoin(teams, eq(teams.id, teamMembers.teamId));
    const teamsOf = (id: number) => memberships.filter((row) => row.memberId === id).map((row) => row.teamId);
    const people = new Set(team.filter((person) => person.role !== "viewer").map((person) => person.id));
    const usedTeams = [...new Map(memberships.filter((row) => people.has(row.memberId)).map((row) => [row.teamId, { id: row.teamId, name: row.name }])).values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
    // Para preencher "ontem": o que a pessoa disse que faria na última daily.
    const [previous] = await db.select({ today: standups.today, day: standups.day }).from(standups).where(and(eq(standups.memberId, member.id), lt(standups.day, day))).orderBy(desc(standups.day)).limit(1);
    return json({
      day,
      isDailyDay: true,
      canWrite: member.role !== "viewer",
      teams: usedTeams,
      myTeams: teamsOf(member.id),
      mine: entries.find((entry) => entry.memberId === member.id) ?? null,
      previousPlan: previous?.today ?? "",
      entries: entries.map((entry) => ({ ...entry, teamIds: teamsOf(entry.memberId) })),
      missing: team.filter((person) => person.role !== "viewer" && !entries.some((entry) => entry.memberId === person.id)).map((person) => ({ id: person.id, name: person.name, teamIds: teamsOf(person.id) })),
    });
  } catch (error) {
    console.error("standups request failed", error);
    const message = error instanceof Error ? error.message : "";
    if (message.includes("no such table")) return json({ error: "O banco ainda não tem a daily. Publique novamente para aplicar as migrações." }, 500);
    return json({ error: "Não foi possível carregar a daily agora." }, 500);
  }
}

export async function POST(request: Request) {
  try {
    if (!hasTrustedOrigin(request)) return json({ error: "Origem da solicitação não autorizada." }, 403);
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member?.active) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);
    if (member.role === "viewer") return json({ error: "Seu perfil pode apenas visualizar." }, 403);
    const body = await readJsonBody(request);
    if (body instanceof Response) return body;
    if (body.action === "followup_create" || body.action === "followup_update") return await saveFollowup(db, member, body);
    if (body.action !== "save") return json({ error: "Ação desconhecida." }, 400);
    const entry = { yesterday: clean(body.yesterday), today: clean(body.today), blockers: clean(body.blockers) };
    if (!entry.today) return json({ error: "Conte o que você vai fazer esta semana." }, 400);
    const day = todayInSaoPaulo();
    if (!isDailyDay(day)) return json({ error: "A daily é só na segunda-feira." }, 400);
    const now = new Date().toISOString();
    const [before] = await db.select({ blockers: standups.blockers }).from(standups).where(and(eq(standups.memberId, member.id), eq(standups.day, day))).limit(1);
    await db.insert(standups).values({ memberId: member.id, day, ...entry, createdAt: now, updatedAt: now })
      .onConflictDoUpdate({ target: [standups.memberId, standups.day], set: { ...entry, updatedAt: now } });
    // Bloqueio novo (ou mudado): avisa quem pode ajudar a destravar.
    if (entry.blockers && entry.blockers !== (before?.blockers ?? "")) {
      const ids = await leadsOf(db, member.id);
      if (ids.length) await db.insert(notifications).values(ids.map((memberId) => ({ memberId, kind: "standup_blocker" as const, actorName: member.name, body: `${member.name} está com um bloqueio: ${entry.blockers.slice(0, 200)}`, createdAt: now }))).catch((error) => console.error("standup notify failed", error));
    }
    return json({ ok: true });
  } catch (error) {
    console.error("standups request failed", error);
    return json({ error: "Não foi possível salvar a daily agora." }, 500);
  }
}
