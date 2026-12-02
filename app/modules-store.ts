// Módulos ligados, guardados em app_settings ("modules"). Se o banco falhar, o Portal segue com tudo ligado.
import { eq } from "drizzle-orm";
import { getDb } from "../db";
import { appSettings } from "../db/schema";
import { ALL_MODULES, parseModules, type Modules } from "./modules";

const KEY = "modules";
type Db = ReturnType<typeof getDb>;

export async function loadModules(db?: Db): Promise<Modules> {
  try {
    const [row] = await (db ?? getDb()).select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, KEY)).limit(1);
    return parseModules(row?.value);
  } catch (error) {
    console.error("modules load failed", error);
    return ALL_MODULES;
  }
}

export async function saveModules(db: Db, modules: Modules) {
  const now = new Date().toISOString();
  const value = JSON.stringify(modules);
  await db.insert(appSettings).values({ key: KEY, value, updatedAt: now }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: now } });
  return modules;
}
