// Planejamento Anual: o que as rotas dividem (quem a pessoa é no planejamento e o histórico). Com banco; as regras puras estão em planning.ts.
import { and, eq } from "drizzle-orm";
import type { getDb } from "../db";
import { planEvents, teamMembers } from "../db/schema";
import { planningScope, type PlanningScope } from "./planning";

type Db = ReturnType<typeof getDb>;

/** Quem a pessoa é no planejamento: administrador, líder de quais times, ou ninguém (não vê o módulo). */
export async function loadPlanningScope(db: Db, member: { id: number; role: string }): Promise<PlanningScope> {
  const led = member.role === "admin" ? [] : (await db.select({ teamId: teamMembers.teamId }).from(teamMembers).where(and(eq(teamMembers.memberId, member.id), eq(teamMembers.isLead, true)))).map((row) => row.teamId);
  return planningScope({ id: member.id, role: member.role }, led);
}

export type PlanEventInput = {
  planId: number;
  teamId?: number | null;
  entityType: "plan" | "objective" | "initiative" | "checklist" | "link" | "document";
  entityId?: number | null;
  action: string;
  summary: string;
  before?: unknown;
  after?: unknown;
  actor: { id: number; name: string };
  now: string;
};

const json = (value: unknown) => (value === undefined || value === null ? null : JSON.stringify(value).slice(0, 2000));

/** Registra no histórico do plano quem mudou o quê (antes e depois resumidos). Falha no histórico nunca derruba a alteração. */
export async function logPlanEvent(db: Db, event: PlanEventInput) {
  try {
    await db.insert(planEvents).values({
      planId: event.planId, teamId: event.teamId ?? null, entityType: event.entityType, entityId: event.entityId ?? null, action: event.action,
      summary: event.summary.slice(0, 300), beforeValue: json(event.before), afterValue: json(event.after), actorId: event.actor.id, actorName: event.actor.name, createdAt: event.now,
    });
  } catch (error) {
    console.error("plan event failed", error);
  }
}

/** O banco aceita poucos valores por consulta: divide uma lista de ids em lotes. */
export function inBatches<T>(values: readonly T[], size = 50): T[][] {
  const batches: T[][] = [];
  for (let start = 0; start < values.length; start += size) batches.push(values.slice(start, start + size));
  return batches;
}
