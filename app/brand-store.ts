// Marca da empresa guardada em app_settings ("brand"). Se o banco falhar, o Portal segue com a marca padrão.
import { eq } from "drizzle-orm";
import { getDb } from "../db";
import { appSettings } from "../db/schema";
import { DEFAULT_BRAND, MAX_VERSIONS, parseBrand, parseVersions, type Brand, type BrandVersion } from "./brand-theme";

export const BRAND_SETTING = "brand";
type Db = ReturnType<typeof getDb>;

export async function loadBrand(db?: Db): Promise<Brand> {
  try {
    const [row] = await (db ?? getDb()).select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, BRAND_SETTING)).limit(1);
    return parseBrand(row?.value);
  } catch (error) {
    console.error("brand load failed", error);
    return DEFAULT_BRAND;
  }
}

export async function saveBrand(db: Db, brand: Brand) {
  const now = new Date().toISOString();
  const value = JSON.stringify({ ...brand, updatedAt: now });
  await db.insert(appSettings).values({ key: BRAND_SETTING, value, updatedAt: now }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: now } });
  return parseBrand(value);
}

// Rascunho e versões publicadas, também em app_settings.
const DRAFT_SETTING = "brand_draft";
const HISTORY_SETTING = "brand_history";

async function readSetting(db: Db, key: string) {
  const [row] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, key)).limit(1);
  return row?.value ?? "";
}

async function writeSetting(db: Db, key: string, value: string) {
  const now = new Date().toISOString();
  await db.insert(appSettings).values({ key, value, updatedAt: now }).onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: now } });
}

/** Rascunho ainda não publicado, ou null. */
export async function loadDraft(db: Db): Promise<Brand | null> {
  const value = await readSetting(db, DRAFT_SETTING);
  return value ? parseBrand(value) : null;
}

export const saveDraft = (db: Db, brand: Brand | null) => writeSetting(db, DRAFT_SETTING, brand ? JSON.stringify(brand) : "");
export const loadVersions = async (db: Db): Promise<BrandVersion[]> => parseVersions(await readSetting(db, HISTORY_SETTING));
export const saveVersions = (db: Db, versions: BrandVersion[]) => writeSetting(db, HISTORY_SETTING, JSON.stringify(versions.slice(0, MAX_VERSIONS)));
