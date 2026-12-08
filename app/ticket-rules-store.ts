// Regra de SLA vigente, guardada em app_settings ("ticket_sla").
import { eq } from "drizzle-orm";
import type { getDb } from "../db";
import { appSettings } from "../db/schema";
import { parseSlaRules, type SlaRules } from "./ticket-rules";
import { parseTypeRules, type TypeRule } from "./ticket-types";

type Db = ReturnType<typeof getDb>;
const SETTING = "ticket_sla";

export async function loadSlaRules(db: Db) {
  const [row] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, SETTING)).limit(1);
  return parseSlaRules(row?.value);
}

export async function saveSlaRules(db: Db, rules: SlaRules) {
  const now = new Date().toISOString();
  const value = JSON.stringify(rules);
  await db.insert(appSettings).values({ key: SETTING, value, updatedAt: now }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: now } });
}

// Tipos de chamado, também em app_settings ("ticket_types").
const TYPES_SETTING = "ticket_types";

export async function loadTypeRules(db: Db) {
  const [row] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, TYPES_SETTING)).limit(1);
  return parseTypeRules(row?.value);
}

export async function saveTypeRules(db: Db, rules: TypeRule[]) {
  const now = new Date().toISOString();
  const value = JSON.stringify(rules);
  await db.insert(appSettings).values({ key: TYPES_SETTING, value, updatedAt: now }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: now } });
}
