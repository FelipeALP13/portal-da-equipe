import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb } from "../../../db";
import { attachments, goals, members, planChecklistItems, planEvents, planInitiatives, planLinks, planObjectives, plans, projectMilestones, projects, tasks, teams } from "../../../db/schema";
import { getSessionMember } from "../../auth-session";
import { hasTrustedOrigin } from "../../request-security";
import { readJsonBody } from "../../api-input";
import { auditDenied, writeAudit } from "../../audit";
import { removeAttachmentsOf } from "../../attachments-store";
import { cleanMultiline, cleanTitle, parseDueDate, taskCode } from "../../tasks";
import { goalProgress } from "../../review-tools";
import { MODULE_OFF_MESSAGE } from "../../modules";
import { loadModules } from "../../modules-store";
import { inBatches, loadPlanningScope, logPlanEvent } from "../../planning-store";
import { MAX_PLAN_IMPORT_ROWS, PLAN_COLUMNS, PLAN_IMPORT_CHUNK, planImport, type PlanRow } from "../../planning-import";
import {
  averagePercent, initiativeFlags, initiativeProgress, initiativeStatusLabels, isInitiativeStatus, isLinkKind, isPlanStatus, MAX_CHECKLIST_ITEMS, MAX_CHECKLIST_TEXT,
  MAX_DESCRIPTION, MAX_INITIATIVES_PER_OBJECTIVE, MAX_LINKS_PER_INITIATIVE, MAX_OBJECTIVES_PER_PLAN, MAX_TITLE, objectiveFlags, parseYear, planStatusLabels, summarizeByTeam,
  type InitiativeStatus, type LinkKind, type PlanningScope,
} from "../../planning";

type Db = ReturnType<typeof getDb>;
type Member = NonNullable<Awaited<ReturnType<typeof getSessionMember>>>;

/** O que uma iniciativa tem ligado, já resolvido para a tela (demanda, projeto ou meta). */
type LinkView =
  | { id: number; kind: "task"; refId: number; label: string; status: string; dueDate: string | null }
  | { id: number; kind: "project"; refId: number; label: string; farol: string; phase: string; milestonesDone: number; milestonesTotal: number }
  | { id: number; kind: "goal"; refId: number; label: string; percent: number };

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

function failure(error: unknown) {
  console.error("planning request failed", error);
  const message = error instanceof Error ? error.message : "";
  if (message.includes("no such table") || message.includes("no such column")) return json({ error: "O banco ainda não tem o Planejamento Anual. Publique novamente para aplicar a migração." }, 500);
  return json({ error: "Não foi possível concluir esta operação agora." }, 500);
}

const todayInSaoPaulo = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
const idOf = (value: unknown) => { const number = Number(value); return Number.isInteger(number) && number > 0 ? number : null; };
const teamOrNull = (value: unknown) => (value === null || value === undefined || value === "" ? null : idOf(value));

/** Sessão, módulo ligado e permissão de ver o planejamento. Devolve a resposta de erro, ou a pessoa e o que ela pode. */
async function enter(db: Db): Promise<Response | { member: Member; scope: PlanningScope }> {
  const member = await getSessionMember(db);
  if (!member?.active) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);
  if (!(await loadModules(db)).planning) return json({ error: MODULE_OFF_MESSAGE }, 403);
  const scope = await loadPlanningScope(db, member);
  if (!scope.canView) {
    await auditDenied(db, member, "Planejamento Anual").catch(() => undefined);
    return json({ error: "Só administradores e líderes de time acompanham o Planejamento Anual." }, 403);
  }
  return { member, scope };
}

async function activePerson(db: Db, id: number | null) {
  if (id === null) return true;
  const [row] = await db.select({ id: members.id }).from(members).where(and(eq(members.id, id), eq(members.active, true))).limit(1);
  return Boolean(row);
}
async function teamExists(db: Db, id: number | null) {
  if (id === null) return true;
  const [row] = await db.select({ id: teams.id }).from(teams).where(eq(teams.id, id)).limit(1);
  return Boolean(row);
}

// ------------------------------------------------------------------------------------------------------------------ leitura

/** As iniciativas do plano em que uma demanda está ligada, só as que a pessoa pode ver. */
async function plansOfTask(db: Db, member: Member, taskId: number | null) {
  if (!taskId || !(await loadModules(db)).planning) return { items: [] };
  const scope = await loadPlanningScope(db, member);
  if (!scope.canView) return { items: [] };
  const rows = await db.select({ year: plans.year, objective: planObjectives, initiative: planInitiatives }).from(planLinks)
    .innerJoin(planInitiatives, eq(planInitiatives.id, planLinks.initiativeId))
    .innerJoin(planObjectives, eq(planObjectives.id, planInitiatives.objectiveId))
    .innerJoin(plans, eq(plans.id, planObjectives.planId))
    .where(and(eq(planLinks.kind, "task"), eq(planLinks.refId, taskId))).limit(10);
  return { items: rows.filter((row) => scope.canSeeObjective(row.objective) && scope.canSeeInitiative(row.initiative, row.objective)).map((row) => ({ year: row.year, objective: row.objective.title, initiative: row.initiative.title })) };
}

/** Importa linhas da planilha (só administrador). Sem `commit`, só confere; com, grava um lote pequeno. */
async function importPlan(db: Db, member: Member, planId: number, body: Record<string, unknown>, now: string) {
  const commit = body.commit === true;
  const list = Array.isArray(body.rows) ? (body.rows as Record<string, unknown>[]) : [];
  if (!list.length || list.length > (commit ? PLAN_IMPORT_CHUNK : MAX_PLAN_IMPORT_ROWS)) return json({ error: "Envie as linhas da planilha em lotes." }, 400);
  const rows: PlanRow[] = list.map((row) => ({ line: Number(row?.line) || 0, ...(Object.fromEntries(PLAN_COLUMNS.map((column) => [column.key, String(row?.[column.key] ?? "").trim().slice(0, 200)])) as Omit<PlanRow, "line">) }));

  const [teamRows, people, objectiveRows] = await Promise.all([
    db.select({ id: teams.id, name: teams.name }).from(teams),
    db.select({ id: members.id, name: members.name, email: members.email }).from(members).where(eq(members.active, true)),
    db.select({ id: planObjectives.id, title: planObjectives.title, sortOrder: planObjectives.sortOrder }).from(planObjectives).where(eq(planObjectives.planId, planId)),
  ]);
  const initiativeRows = (await Promise.all(inBatches(objectiveRows.map((row) => row.id)).map((ids) => db.select({ id: planInitiatives.id, objectiveId: planInitiatives.objectiveId, title: planInitiatives.title }).from(planInitiatives).where(inArray(planInitiatives.objectiveId, ids))))).flat();
  const itemRows = (await Promise.all(inBatches(initiativeRows.map((row) => row.id)).map((ids) => db.select({ initiativeId: planChecklistItems.initiativeId, text: planChecklistItems.text }).from(planChecklistItems).where(inArray(planChecklistItems.initiativeId, ids))))).flat();

  const plan = planImport(rows, { teams: teamRows, people, objectives: objectiveRows, initiatives: initiativeRows, items: itemRows });
  if (!commit || plan.errors.length) return json({ summary: plan.summary, errors: plan.errors.slice(0, 30), totalErrors: plan.errors.length }, commit ? 409 : 200);

  const created = new Map<string, number>();
  let order = Math.max(0, ...objectiveRows.map((row) => row.sortOrder));
  for (const step of plan.steps) {
    let objectiveId = step.objective.id ?? created.get(step.objective.key);
    if (!objectiveId) {
      const [saved] = await db.insert(planObjectives).values({ planId, title: step.objective.title, description: "", teamId: step.objective.teamId, ownerId: step.objective.ownerId, dueDate: step.objective.dueDate, sortOrder: ++order, createdAt: now, updatedAt: now }).returning({ id: planObjectives.id });
      objectiveId = saved.id;
      created.set(step.objective.key, objectiveId);
    }
    if (!step.initiative) continue;
    let initiativeId = step.initiative.id ?? created.get(step.initiative.key);
    if (!initiativeId) {
      const [saved] = await db.insert(planInitiatives).values({ objectiveId, title: step.initiative.title, description: "", teamId: null, ownerId: step.initiative.ownerId, startDate: step.initiative.startDate, dueDate: step.initiative.dueDate, status: "not_started", sortOrder: step.line, createdAt: now, updatedAt: now }).returning({ id: planInitiatives.id });
      initiativeId = saved.id;
      created.set(step.initiative.key, initiativeId);
    }
    if (step.item?.create) await db.insert(planChecklistItems).values({ initiativeId, text: step.item.text, sortOrder: step.line });
  }
  await db.update(plans).set({ updatedAt: now }).where(eq(plans.id, planId));
  const { objectives: o, initiatives: i, items: c } = plan.summary;
  if (o + i + c) await logPlanEvent(db, { planId, entityType: "plan", entityId: planId, action: "imported", summary: `Importou da planilha: ${o} objetivo(s), ${i} iniciativa(s) e ${c} item(ns)`, actor: { id: member.id, name: member.name }, now });
  return json({ summary: plan.summary, errors: [], totalErrors: 0 });
}

async function loadPlan(db: Db, scope: PlanningScope, year: number) {
  const [plan] = await db.select().from(plans).where(eq(plans.year, year)).limit(1);
  const [teamRows, people, years] = await Promise.all([
    db.select({ id: teams.id, name: teams.name, color: teams.color }).from(teams).orderBy(asc(teams.name)),
    db.select({ id: members.id, name: members.name }).from(members).where(eq(members.active, true)).orderBy(asc(members.name)),
    db.select({ year: plans.year, status: plans.status }).from(plans).orderBy(desc(plans.year)),
  ]);
  const base = { year, years, teams: teamRows, people, me: { isAdmin: scope.isAdmin, canManagePlan: scope.canManagePlan, canManageDocuments: scope.canManageDocuments, ledTeamIds: scope.ledTeamIds } };
  if (!plan) return { ...base, plan: null, objectives: [], initiatives: [], documents: [], summary: summarizeByTeam([]) };

  const objectiveRows = await db.select().from(planObjectives).where(eq(planObjectives.planId, plan.id)).orderBy(asc(planObjectives.sortOrder), asc(planObjectives.id));
  const objectiveIds = objectiveRows.map((row) => row.id);
  const initiativeRows = (await Promise.all(inBatches(objectiveIds).map((ids) => db.select().from(planInitiatives).where(inArray(planInitiatives.objectiveId, ids)).orderBy(asc(planInitiatives.sortOrder), asc(planInitiatives.id))))).flat();
  const initiativeIds = initiativeRows.map((row) => row.id);
  const [itemRows, linkRows] = await Promise.all([
    Promise.all(inBatches(initiativeIds).map((ids) => db.select().from(planChecklistItems).where(inArray(planChecklistItems.initiativeId, ids)).orderBy(asc(planChecklistItems.sortOrder), asc(planChecklistItems.id)))).then((lists) => lists.flat()),
    Promise.all(inBatches(initiativeIds).map((ids) => db.select().from(planLinks).where(inArray(planLinks.initiativeId, ids)).orderBy(asc(planLinks.id)))).then((lists) => lists.flat()),
  ]);

  // O que está ligado: demanda, projeto e meta (só leitura, buscados uma vez cada). O que sumiu é ignorado.
  const refs = (kind: LinkKind) => [...new Set(linkRows.filter((link) => link.kind === kind).map((link) => link.refId))];
  const [taskRows, projectRows, milestoneRows, goalRows] = await Promise.all([
    Promise.all(inBatches(refs("task")).map((ids) => db.select({ id: tasks.id, title: tasks.title, status: tasks.status, dueDate: tasks.dueDate }).from(tasks).where(inArray(tasks.id, ids)))).then((lists) => lists.flat()),
    Promise.all(inBatches(refs("project")).map((ids) => db.select({ id: projects.id, name: projects.name, farol: projects.farol, phase: projects.phase }).from(projects).where(inArray(projects.id, ids)))).then((lists) => lists.flat()),
    Promise.all(inBatches(refs("project")).map((ids) => db.select({ projectId: projectMilestones.projectId, done: projectMilestones.done }).from(projectMilestones).where(inArray(projectMilestones.projectId, ids)))).then((lists) => lists.flat()),
    Promise.all(inBatches(refs("goal")).map((ids) => db.select().from(goals).where(and(inArray(goals.id, ids), eq(goals.scope, "team"))))).then((lists) => lists.flat()),
  ]);
  const taskById = new Map(taskRows.map((row) => [row.id, row]));
  const projectById = new Map(projectRows.map((row) => [row.id, { ...row, milestonesDone: milestoneRows.filter((m) => m.projectId === row.id && m.done).length, milestonesTotal: milestoneRows.filter((m) => m.projectId === row.id).length }]));
  const goalById = new Map(goalRows.map((row) => [row.id, { id: row.id, title: row.title, year: row.year, percent: row.mode === "checklist" ? Math.round(row.current) : goalProgress(row) }]));

  const now = Date.now();
  const today = todayInSaoPaulo();
  const computed = initiativeRows.map((initiative) => {
    const checklist = itemRows.filter((item) => item.initiativeId === initiative.id);
    const links = linkRows.filter((link) => link.initiativeId === initiative.id).flatMap((link): LinkView[] => {
      if (link.kind === "task") { const task = taskById.get(link.refId); return task ? [{ id: link.id, kind: "task" as const, refId: task.id, label: `${taskCode(task.id)} · ${task.title}`, status: task.status, dueDate: task.dueDate }] : []; }
      if (link.kind === "project") { const project = projectById.get(link.refId); return project ? [{ id: link.id, kind: "project" as const, refId: project.id, label: project.name, farol: project.farol, phase: project.phase, milestonesDone: project.milestonesDone, milestonesTotal: project.milestonesTotal }] : []; }
      const goal = goalById.get(link.refId);
      return goal ? [{ id: link.id, kind: "goal" as const, refId: goal.id, label: goal.title, percent: goal.percent }] : [];
    });
    const status = initiative.status as InitiativeStatus;
    const percent = initiativeProgress({
      status,
      checklist: checklist.map((item) => ({ done: item.done })),
      tasks: links.flatMap((link) => (link.kind === "task" ? [{ status: link.status }] : [])),
      projects: links.flatMap((link) => (link.kind === "project" ? [{ milestonesDone: link.milestonesDone, milestonesTotal: link.milestonesTotal }] : [])),
      goals: links.flatMap((link) => (link.kind === "goal" ? [{ percent: link.percent }] : [])),
    });
    const flags = initiativeFlags({ status, ownerId: initiative.ownerId, dueDate: initiative.dueDate, hasWork: checklist.length > 0 || links.length > 0, updatedAt: initiative.updatedAt }, today, now);
    return { ...initiative, status, percent, flags, checklist: checklist.map((item) => ({ id: item.id, text: item.text, done: item.done, doneByName: item.doneByName, doneAt: item.doneAt, taskId: item.taskId })), links };
  });

  // O percentual e os avisos do objetivo contam TODAS as iniciativas dele; a lista mostrada é só a que a pessoa pode ver.
  const objectives = objectiveRows.map((objective) => {
    const own = computed.filter((initiative) => initiative.objectiveId === objective.id);
    const percent = averagePercent(own.map((initiative) => initiative.percent));
    return { ...objective, percent, initiativeCount: own.length, flags: objectiveFlags({ ownerId: objective.ownerId, dueDate: objective.dueDate, initiativeCount: own.length, percent }, today), canManage: scope.canManageObjective(objective) };
  }).filter((objective) => scope.canSeeObjective(objective));
  const objectiveById = new Map(objectiveRows.map((row) => [row.id, row]));
  const visibleInitiatives = computed.filter((initiative) => { const objective = objectiveById.get(initiative.objectiveId); return Boolean(objective) && scope.canSeeInitiative(initiative, objective!) && scope.canSeeObjective(objective!); })
    .map((initiative) => ({ ...initiative, canManage: scope.canManageInitiative(initiative, objectiveById.get(initiative.objectiveId)!) }));

  const summary = summarizeByTeam(visibleInitiatives.map((initiative) => ({ teamId: initiative.teamId ?? objectiveById.get(initiative.objectiveId)!.teamId, status: initiative.status, percent: initiative.percent, flags: initiative.flags })));
  const planPercent = averagePercent(objectives.map((objective) => objective.percent));
  const documents = scope.canViewDocuments ? (await db.select().from(attachments).where(and(eq(attachments.ownerType, "plan"), eq(attachments.ownerId, plan.id))).orderBy(desc(attachments.createdAt), desc(attachments.id)))
    .map((row) => ({ id: row.id, fileName: row.fileName, contentType: row.contentType, size: row.size, uploadedByName: row.uploadedByName, createdAt: row.createdAt, url: `/api/attachments?id=${row.id}` })) : [];
  return { ...base, plan: { ...plan, statusLabel: planStatusLabels[plan.status], percent: planPercent }, objectives, initiatives: visibleInitiatives, documents, summary };
}

export async function GET(request: Request) {
  try {
    const db = getDb();
    const params = new URL(request.url).searchParams;
    // Indicação na demanda: quem não vê o planejamento recebe uma lista vazia (sem registrar tentativa barrada).
    if (params.has("taskId")) {
      const viewer = await getSessionMember(db);
      if (!viewer?.active) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);
      return json(await plansOfTask(db, viewer, idOf(params.get("taskId"))));
    }
    const entered = await enter(db);
    if (entered instanceof Response) return entered;
    const { scope } = entered;
    const year = parseYear(params.get("year")) ?? Number(todayInSaoPaulo().slice(0, 4));

    // Listas para ligar uma iniciativa (buscadas só quando a pessoa vai ligar): demandas em aberto ou concluídas, projetos e metas de time.
    if (params.get("options") === "1") {
      const [taskRows, projectRows, goalRows] = await Promise.all([
        db.select({ id: tasks.id, title: tasks.title }).from(tasks).where(sql`${tasks.status} != 'canceled'`).orderBy(desc(tasks.id)).limit(600),
        db.select({ id: projects.id, title: projects.name }).from(projects).orderBy(asc(projects.name)).limit(300),
        db.select({ id: goals.id, title: goals.title }).from(goals).where(eq(goals.scope, "team")).orderBy(desc(goals.id)).limit(300),
      ]);
      return json({ task: taskRows.map((row) => ({ id: row.id, label: `${taskCode(row.id)} · ${row.title}` })), project: projectRows.map((row) => ({ id: row.id, label: row.title })), goal: goalRows.map((row) => ({ id: row.id, label: row.title })) });
    }

    // Histórico do plano do ano: o líder só vê o que é do time dele e o que é geral.
    if (params.get("history") === "1") {
      const [plan] = await db.select({ id: plans.id }).from(plans).where(eq(plans.year, year)).limit(1);
      if (!plan) return json({ events: [] });
      const rows = await db.select().from(planEvents).where(eq(planEvents.planId, plan.id)).orderBy(desc(planEvents.createdAt), desc(planEvents.id)).limit(300);
      return json({ events: rows.filter((event) => scope.canSeeEvent(event)).slice(0, 200).map((event) => ({ id: event.id, entityType: event.entityType, entityId: event.entityId, action: event.action, summary: event.summary, before: event.beforeValue, after: event.afterValue, actorName: event.actorName, createdAt: event.createdAt })) });
    }
    return json(await loadPlan(db, scope, year));
  } catch (error) {
    return failure(error);
  }
}

// ---------------------------------------------------------------------------------------------------------------- alterações

export async function POST(request: Request) {
  try {
    if (!hasTrustedOrigin(request)) return json({ error: "Origem da solicitação não autorizada." }, 403);
    const db = getDb();
    const entered = await enter(db);
    if (entered instanceof Response) return entered;
    const { member, scope } = entered;
    const body = await readJsonBody(request, 400 * 1024);
    if (body instanceof Response) return body;
    const action = String(body.action ?? "");
    const now = new Date().toISOString();
    const actor = { id: member.id, name: member.name };
    const denied = (message = "Você não tem permissão para esta alteração.") => json({ error: message }, 403);

    const objectiveWithPlan = async (objectiveId: number | null) => {
      if (objectiveId === null) return null;
      const [row] = await db.select({ objective: planObjectives, plan: plans }).from(planObjectives).innerJoin(plans, eq(plans.id, planObjectives.planId)).where(eq(planObjectives.id, objectiveId)).limit(1);
      return row ?? null;
    };
    const initiativeWithContext = async (initiativeId: number | null) => {
      if (initiativeId === null) return null;
      const [row] = await db.select({ initiative: planInitiatives, objective: planObjectives, plan: plans }).from(planInitiatives).innerJoin(planObjectives, eq(planObjectives.id, planInitiatives.objectiveId)).innerJoin(plans, eq(plans.id, planObjectives.planId)).where(eq(planInitiatives.id, initiativeId)).limit(1);
      return row ?? null;
    };
    const archived = (plan: { status: string }) => (plan.status === "archived" ? json({ error: "Este plano está arquivado. Um administrador pode reabri-lo." }, 409) : null);
    const touchPlan = (planId: number) => db.update(plans).set({ updatedAt: now }).where(eq(plans.id, planId));

    // ---- Plano (administrador)
    if (action === "createPlan") {
      if (!scope.canManagePlan) return denied("Só administradores criam o plano do ano.");
      const year = parseYear(body.year);
      if (year === null) return json({ error: "Informe um ano válido (2000 a 2100)." }, 400);
      const [existing] = await db.select({ id: plans.id }).from(plans).where(eq(plans.year, year)).limit(1);
      if (existing) return json({ error: `Já existe um plano de ${year}.` }, 409);
      const title = cleanTitle(body.title).slice(0, MAX_TITLE);
      const [plan] = await db.insert(plans).values({ year, title, status: "draft", createdById: member.id, createdByName: member.name, createdAt: now, updatedAt: now }).returning();
      await logPlanEvent(db, { planId: plan.id, entityType: "plan", entityId: plan.id, action: "created", summary: `Criou o plano de ${year}`, actor, now });
      return json({ plan }, 201);
    }
    if (action === "updatePlan") {
      if (!scope.canManagePlan) return denied("Só administradores alteram o plano.");
      const planId = idOf(body.planId);
      const [plan] = planId ? await db.select().from(plans).where(eq(plans.id, planId)).limit(1) : [];
      if (!plan) return json({ error: "Plano não encontrado." }, 404);
      const changes: Partial<typeof plans.$inferInsert> = { updatedAt: now };
      if (body.title !== undefined) changes.title = cleanTitle(body.title).slice(0, MAX_TITLE);
      if (body.status !== undefined) {
        if (!isPlanStatus(body.status)) return json({ error: "Situação do plano inválida." }, 400);
        changes.status = body.status;
        if (body.status === "published" && !plan.publishedAt) changes.publishedAt = now;
      }
      const [saved] = await db.update(plans).set(changes).where(eq(plans.id, plan.id)).returning();
      if (saved.status !== plan.status) await logPlanEvent(db, { planId: plan.id, entityType: "plan", entityId: plan.id, action: "status", summary: `Plano de ${plan.year}: ${planStatusLabels[plan.status]} → ${planStatusLabels[saved.status]}`, before: { status: plan.status }, after: { status: saved.status }, actor, now });
      else if (saved.title !== plan.title) await logPlanEvent(db, { planId: plan.id, entityType: "plan", entityId: plan.id, action: "updated", summary: "Mudou o título do plano", before: { title: plan.title }, after: { title: saved.title }, actor, now });
      return json({ plan: saved });
    }
    if (action === "deletePlan") {
      if (!scope.canManagePlan) return denied("Só administradores excluem o plano.");
      const planId = idOf(body.planId);
      const [deleted] = planId ? await db.delete(plans).where(eq(plans.id, planId)).returning() : [];
      if (!deleted) return json({ error: "Plano não encontrado." }, 404);
      await removeAttachmentsOf(db, "plan", deleted.id);
      await writeAudit(db, { actorUserId: member.userId, actorName: member.name, action: "plan_deleted", targetType: "plan", targetId: deleted.id, details: `Plano de ${deleted.year}` }).catch((error) => console.error("audit log failed", error));
      return json({ ok: true });
    }

    if (action === "importPlan") {
      if (!scope.canManagePlan) return denied("Só administradores importam o plano.");
      const planId = idOf(body.planId);
      const [plan] = planId ? await db.select().from(plans).where(eq(plans.id, planId)).limit(1) : [];
      if (!plan) return json({ error: "Plano não encontrado." }, 404);
      return archived(plan) ?? importPlan(db, member, plan.id, body, now);
    }

    // ---- Objetivos
    if (action === "saveObjective") {
      const objectiveId = idOf(body.objectiveId);
      const title = cleanTitle(body.title).slice(0, MAX_TITLE);
      if (!title) return json({ error: "Dê um título ao objetivo." }, 400);
      const teamId = teamOrNull(body.teamId);
      if (body.teamId !== null && body.teamId !== undefined && body.teamId !== "" && teamId === null) return json({ error: "Escolha um time válido." }, 400);
      const ownerId = teamOrNull(body.ownerId);
      const dueDate = parseDueDate(body.dueDate);
      if (dueDate === undefined) return json({ error: "Prazo inválido." }, 400);
      if (!(await teamExists(db, teamId))) return json({ error: "Escolha um time válido." }, 400);
      if (!(await activePerson(db, ownerId))) return json({ error: "Escolha um responsável ativo." }, 400);
      const description = cleanMultiline(body.description, MAX_DESCRIPTION);
      if (objectiveId) {
        const found = await objectiveWithPlan(objectiveId);
        if (!found) return json({ error: "Objetivo não encontrado." }, 404);
        const blocked = archived(found.plan);
        if (blocked) return blocked;
        if (!scope.canManageObjective(found.objective)) return denied("Você só altera os objetivos do seu time.");
        if (teamId !== found.objective.teamId && !scope.canAssignTeam(teamId)) return denied("Você só escolhe times que lidera.");
        const [saved] = await db.update(planObjectives).set({ title, description, teamId, ownerId, dueDate, updatedAt: now }).where(eq(planObjectives.id, objectiveId)).returning();
        await touchPlan(found.plan.id);
        await logPlanEvent(db, { planId: found.plan.id, teamId: saved.teamId, entityType: "objective", entityId: saved.id, action: "updated", summary: `Alterou o objetivo “${saved.title}”`, before: { title: found.objective.title, teamId: found.objective.teamId, ownerId: found.objective.ownerId, dueDate: found.objective.dueDate }, after: { title: saved.title, teamId: saved.teamId, ownerId: saved.ownerId, dueDate: saved.dueDate }, actor, now });
        return json({ objective: saved });
      }
      const planId = idOf(body.planId);
      const [plan] = planId ? await db.select().from(plans).where(eq(plans.id, planId)).limit(1) : [];
      if (!plan) return json({ error: "Plano não encontrado." }, 404);
      const blocked = archived(plan);
      if (blocked) return blocked;
      if (!scope.canAssignTeam(teamId)) return denied(scope.isAdmin ? undefined : "Você só cria objetivos para os times que lidera.");
      const [{ total, last }] = await db.select({ total: sql<number>`count(*)`, last: sql<number>`coalesce(max(${planObjectives.sortOrder}), 0)` }).from(planObjectives).where(eq(planObjectives.planId, plan.id));
      if (Number(total) >= MAX_OBJECTIVES_PER_PLAN) return json({ error: `Limite de ${MAX_OBJECTIVES_PER_PLAN} objetivos por plano.` }, 400);
      const [saved] = await db.insert(planObjectives).values({ planId: plan.id, title, description, teamId, ownerId, dueDate, sortOrder: Number(last) + 1, createdAt: now, updatedAt: now }).returning();
      await touchPlan(plan.id);
      await logPlanEvent(db, { planId: plan.id, teamId: saved.teamId, entityType: "objective", entityId: saved.id, action: "created", summary: `Criou o objetivo “${saved.title}”`, actor, now });
      return json({ objective: saved }, 201);
    }
    if (action === "deleteObjective") {
      if (!scope.isAdmin) return denied("Só administradores excluem objetivos.");
      const found = await objectiveWithPlan(idOf(body.objectiveId));
      if (!found) return json({ error: "Objetivo não encontrado." }, 404);
      await db.delete(planObjectives).where(eq(planObjectives.id, found.objective.id));
      await touchPlan(found.plan.id);
      await logPlanEvent(db, { planId: found.plan.id, teamId: found.objective.teamId, entityType: "objective", entityId: found.objective.id, action: "deleted", summary: `Excluiu o objetivo “${found.objective.title}” e suas iniciativas`, actor, now });
      return json({ ok: true });
    }

    // ---- Iniciativas
    if (action === "saveInitiative") {
      const initiativeId = idOf(body.initiativeId);
      const title = cleanTitle(body.title).slice(0, MAX_TITLE);
      if (!title) return json({ error: "Dê um título à iniciativa." }, 400);
      const teamId = teamOrNull(body.teamId);
      if (body.teamId !== null && body.teamId !== undefined && body.teamId !== "" && teamId === null) return json({ error: "Escolha um time válido." }, 400);
      const ownerId = teamOrNull(body.ownerId);
      const startDate = parseDueDate(body.startDate);
      const dueDate = parseDueDate(body.dueDate);
      if (startDate === undefined || dueDate === undefined) return json({ error: "Data inválida." }, 400);
      if (startDate && dueDate && startDate > dueDate) return json({ error: "O início não pode ser depois do prazo." }, 400);
      if (body.status !== undefined && !isInitiativeStatus(body.status)) return json({ error: "Situação da iniciativa inválida." }, 400);
      if (!(await teamExists(db, teamId))) return json({ error: "Escolha um time válido." }, 400);
      if (!(await activePerson(db, ownerId))) return json({ error: "Escolha um responsável ativo." }, 400);
      const description = cleanMultiline(body.description, MAX_DESCRIPTION);
      if (initiativeId) {
        const found = await initiativeWithContext(initiativeId);
        if (!found) return json({ error: "Iniciativa não encontrada." }, 404);
        const blocked = archived(found.plan);
        if (blocked) return blocked;
        if (!scope.canManageInitiative(found.initiative, found.objective)) return denied("Você só altera as iniciativas do seu time.");
        if (!scope.canManageInitiative({ teamId }, found.objective)) return denied("Você só escolhe times que lidera.");
        const status = (body.status ?? found.initiative.status) as InitiativeStatus;
        const [saved] = await db.update(planInitiatives).set({ title, description, teamId, ownerId, startDate, dueDate, status, updatedAt: now }).where(eq(planInitiatives.id, initiativeId)).returning();
        await touchPlan(found.plan.id);
        const team = saved.teamId ?? found.objective.teamId;
        await logPlanEvent(db, { planId: found.plan.id, teamId: team, entityType: "initiative", entityId: saved.id, action: status !== found.initiative.status ? "status" : "updated", summary: status !== found.initiative.status ? `Iniciativa “${saved.title}”: ${initiativeStatusLabels[found.initiative.status as InitiativeStatus]} → ${initiativeStatusLabels[status]}` : `Alterou a iniciativa “${saved.title}”`, before: { title: found.initiative.title, teamId: found.initiative.teamId, ownerId: found.initiative.ownerId, startDate: found.initiative.startDate, dueDate: found.initiative.dueDate, status: found.initiative.status }, after: { title: saved.title, teamId: saved.teamId, ownerId: saved.ownerId, startDate: saved.startDate, dueDate: saved.dueDate, status: saved.status }, actor, now });
        return json({ initiative: saved });
      }
      const found = await objectiveWithPlan(idOf(body.objectiveId));
      if (!found) return json({ error: "Objetivo não encontrado." }, 404);
      const blocked = archived(found.plan);
      if (blocked) return blocked;
      if (!scope.canManageInitiative({ teamId }, found.objective)) return denied(scope.isAdmin ? undefined : "Você só cria iniciativas para os times que lidera.");
      const [{ total, last }] = await db.select({ total: sql<number>`count(*)`, last: sql<number>`coalesce(max(${planInitiatives.sortOrder}), 0)` }).from(planInitiatives).where(eq(planInitiatives.objectiveId, found.objective.id));
      if (Number(total) >= MAX_INITIATIVES_PER_OBJECTIVE) return json({ error: `Limite de ${MAX_INITIATIVES_PER_OBJECTIVE} iniciativas por objetivo.` }, 400);
      const status = (body.status ?? "not_started") as InitiativeStatus;
      const [saved] = await db.insert(planInitiatives).values({ objectiveId: found.objective.id, title, description, teamId, ownerId, startDate, dueDate, status, sortOrder: Number(last) + 1, createdAt: now, updatedAt: now }).returning();
      await touchPlan(found.plan.id);
      await logPlanEvent(db, { planId: found.plan.id, teamId: saved.teamId ?? found.objective.teamId, entityType: "initiative", entityId: saved.id, action: "created", summary: `Criou a iniciativa “${saved.title}” em “${found.objective.title}”`, actor, now });
      return json({ initiative: saved }, 201);
    }
    if (action === "deleteInitiative") {
      const found = await initiativeWithContext(idOf(body.initiativeId));
      if (!found) return json({ error: "Iniciativa não encontrada." }, 404);
      const blocked = archived(found.plan);
      if (blocked) return blocked;
      if (!scope.canManageInitiative(found.initiative, found.objective)) return denied("Você só exclui as iniciativas do seu time.");
      await db.delete(planInitiatives).where(eq(planInitiatives.id, found.initiative.id));
      await touchPlan(found.plan.id);
      await logPlanEvent(db, { planId: found.plan.id, teamId: found.initiative.teamId ?? found.objective.teamId, entityType: "initiative", entityId: found.initiative.id, action: "deleted", summary: `Excluiu a iniciativa “${found.initiative.title}”`, actor, now });
      return json({ ok: true });
    }

    // ---- Checklist e ligações da iniciativa (todas exigem poder alterar a iniciativa)
    const manageInitiative = async (initiativeId: number | null) => {
      const found = await initiativeWithContext(initiativeId);
      if (!found) return { error: json({ error: "Iniciativa não encontrada." }, 404) } as const;
      const blocked = archived(found.plan);
      if (blocked) return { error: blocked } as const;
      if (!scope.canManageInitiative(found.initiative, found.objective)) return { error: denied("Você só altera as iniciativas do seu time.") } as const;
      return { found } as const;
    };
    const touchInitiative = async (found: { initiative: { id: number }; plan: { id: number } }) => {
      await db.update(planInitiatives).set({ updatedAt: now }).where(eq(planInitiatives.id, found.initiative.id));
      await touchPlan(found.plan.id);
    };
    const itemWithContext = async (itemId: number | null) => {
      if (itemId === null) return null;
      const [row] = await db.select({ item: planChecklistItems }).from(planChecklistItems).where(eq(planChecklistItems.id, itemId)).limit(1);
      return row ? { item: row.item, ...(await initiativeWithContext(row.item.initiativeId))! } : null;
    };

    if (action === "addChecklistItem") {
      const result = await manageInitiative(idOf(body.initiativeId));
      if ("error" in result) return result.error;
      const { found } = result;
      const text = cleanTitle(body.text).slice(0, MAX_CHECKLIST_TEXT);
      if (!text) return json({ error: "Escreva o item do checklist." }, 400);
      const [{ total, last }] = await db.select({ total: sql<number>`count(*)`, last: sql<number>`coalesce(max(${planChecklistItems.sortOrder}), 0)` }).from(planChecklistItems).where(eq(planChecklistItems.initiativeId, found.initiative.id));
      if (Number(total) >= MAX_CHECKLIST_ITEMS) return json({ error: `Limite de ${MAX_CHECKLIST_ITEMS} itens por iniciativa.` }, 400);
      const [item] = await db.insert(planChecklistItems).values({ initiativeId: found.initiative.id, text, sortOrder: Number(last) + 1 }).returning();
      await touchInitiative(found);
      await logPlanEvent(db, { planId: found.plan.id, teamId: found.initiative.teamId ?? found.objective.teamId, entityType: "checklist", entityId: item.id, action: "created", summary: `Adicionou o item “${text}” em “${found.initiative.title}”`, actor, now });
      return json({ item }, 201);
    }
    if (action === "toggleChecklistItem" || action === "deleteChecklistItem") {
      const context = await itemWithContext(idOf(body.itemId));
      if (!context) return json({ error: "Item não encontrado." }, 404);
      const result = await manageInitiative(context.item.initiativeId);
      if ("error" in result) return result.error;
      const { found } = result;
      const team = found.initiative.teamId ?? found.objective.teamId;
      if (action === "deleteChecklistItem") {
        await db.delete(planChecklistItems).where(eq(planChecklistItems.id, context.item.id));
        await touchInitiative(found);
        await logPlanEvent(db, { planId: found.plan.id, teamId: team, entityType: "checklist", entityId: context.item.id, action: "deleted", summary: `Tirou o item “${context.item.text}” de “${found.initiative.title}”`, actor, now });
        return json({ ok: true });
      }
      if (typeof body.done !== "boolean") return json({ error: "Informe se o item está concluído." }, 400);
      const [item] = await db.update(planChecklistItems).set({ done: body.done, doneByName: body.done ? member.name : null, doneAt: body.done ? now : null }).where(eq(planChecklistItems.id, context.item.id)).returning();
      await touchInitiative(found);
      await logPlanEvent(db, { planId: found.plan.id, teamId: team, entityType: "checklist", entityId: item.id, action: body.done ? "checked" : "unchecked", summary: `${body.done ? "Concluiu" : "Reabriu"} o item “${item.text}” de “${found.initiative.title}”`, actor, now });
      return json({ item });
    }
    if (action === "linkItem") {
      const result = await manageInitiative(idOf(body.initiativeId));
      if ("error" in result) return result.error;
      const { found } = result;
      const refId = idOf(body.refId);
      if (!isLinkKind(body.kind) || refId === null) return json({ error: "Escolha o que ligar." }, 400);
      let label = "";
      if (body.kind === "task") { const [row] = await db.select({ id: tasks.id, title: tasks.title }).from(tasks).where(eq(tasks.id, refId)).limit(1); label = row ? `${taskCode(row.id)} · ${row.title}` : ""; }
      else if (body.kind === "project") { const [row] = await db.select({ name: projects.name }).from(projects).where(eq(projects.id, refId)).limit(1); label = row?.name ?? ""; }
      // Só metas do time: meta individual é privada de quem a recebeu e de quem lidera a pessoa, e não pode aparecer no planejamento.
      else { const [row] = await db.select({ title: goals.title }).from(goals).where(and(eq(goals.id, refId), eq(goals.scope, "team"))).limit(1); label = row?.title ?? ""; }
      if (!label) return json({ error: body.kind === "goal" ? "Meta não encontrada (só metas de time podem ser ligadas)." : body.kind === "task" ? "Demanda não encontrada." : "Projeto não encontrado." }, 404);
      const [{ total }] = await db.select({ total: sql<number>`count(*)` }).from(planLinks).where(eq(planLinks.initiativeId, found.initiative.id));
      if (Number(total) >= MAX_LINKS_PER_INITIATIVE) return json({ error: `Limite de ${MAX_LINKS_PER_INITIATIVE} ligações por iniciativa.` }, 400);
      const [link] = await db.insert(planLinks).values({ initiativeId: found.initiative.id, kind: body.kind, refId, createdAt: now }).onConflictDoNothing().returning();
      if (!link) return json({ error: "Isto já está ligado a esta iniciativa." }, 409);
      await touchInitiative(found);
      await logPlanEvent(db, { planId: found.plan.id, teamId: found.initiative.teamId ?? found.objective.teamId, entityType: "link", entityId: link.id, action: "linked", summary: `Ligou ${label} a “${found.initiative.title}”`, after: { kind: body.kind, refId }, actor, now });
      return json({ link }, 201);
    }
    if (action === "unlinkItem") {
      const linkId = idOf(body.linkId);
      const [link] = linkId ? await db.select().from(planLinks).where(eq(planLinks.id, linkId)).limit(1) : [];
      if (!link) return json({ error: "Ligação não encontrada." }, 404);
      const result = await manageInitiative(link.initiativeId);
      if ("error" in result) return result.error;
      const { found } = result;
      await db.delete(planLinks).where(eq(planLinks.id, link.id));
      await touchInitiative(found);
      await logPlanEvent(db, { planId: found.plan.id, teamId: found.initiative.teamId ?? found.objective.teamId, entityType: "link", entityId: link.id, action: "unlinked", summary: `Desligou uma ${link.kind === "task" ? "demanda" : link.kind === "project" ? "projeto" : "meta"} de “${found.initiative.title}”`, before: { kind: link.kind, refId: link.refId }, actor, now });
      return json({ ok: true });
    }

    return json({ error: "Ação desconhecida." }, 400);
  } catch (error) {
    return failure(error);
  }
}

