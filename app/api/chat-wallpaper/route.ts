// Fundo das conversas de cada pessoa, guardado no servidor: a escolha acompanha a pessoa em qualquer
// computador ou celular. Só a própria pessoa lê e muda o seu.
import { eq } from "drizzle-orm";
import { getDb } from "../../../db";
import { appSettings } from "../../../db/schema";
import { getSessionMember } from "../../auth-session";
import { hasTrustedOrigin } from "../../request-security";
import { readJsonBody } from "../../api-input";
import { DEFAULT_WALLPAPER, parseSeasonWallpaper, parseWallpaper } from "../../chat-wallpaper";

const key = (memberId: number) => `chat-wallpaper:${memberId}`;
// Escolha feita durante o tema de Natal: guardada à parte, para não apagar a de sempre.
const seasonKey = (memberId: number) => `chat-wallpaper-season:${memberId}`;

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  try {
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member?.active) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);
    const [row] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, key(member.id))).limit(1);
    const [season] = await db.select({ value: appSettings.value }).from(appSettings).where(eq(appSettings.key, seasonKey(member.id))).limit(1);
    return json({ wallpaper: row ? parseWallpaper(row.value) : null, season: parseSeasonWallpaper(season?.value) });
  } catch (error) {
    console.error("chat wallpaper load failed", error);
    return json({ wallpaper: null });
  }
}

export async function POST(request: Request) {
  try {
    if (!hasTrustedOrigin(request)) return json({ error: "Origem da solicitação não autorizada." }, 403);
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member?.active) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);
    const body = await readJsonBody(request, 4000);
    if (body instanceof Response) return body;
    // Qualquer coisa fora do formato (ou foto que não é do próprio Portal) volta ao fundo padrão.
    const wallpaper = parseWallpaper(JSON.stringify(body.wallpaper ?? DEFAULT_WALLPAPER));
    const season = body.season === undefined ? null : parseSeasonWallpaper(JSON.stringify({ cycle: body.season, wallpaper }));
    if (body.season !== undefined && !season) return json({ error: "Período inválido." }, 400);
    const value = JSON.stringify(season ?? wallpaper);
    await db.insert(appSettings).values({ key: season ? seasonKey(member.id) : key(member.id), value, updatedAt: new Date().toISOString() })
      .onConflictDoUpdate({ target: appSettings.key, set: { value, updatedAt: new Date().toISOString() } });
    return json({ wallpaper });
  } catch (error) {
    console.error("chat wallpaper save failed", error);
    return json({ error: "Não foi possível salvar o fundo." }, 500);
  }
}
