// Catálogo de sistemas. Todos veem a lista e abrem o endereço; só administradores cadastram; usuário e senha
// só para administradores e times autorizados. A senha fica criptografada e só sai quando alguém pede para vê-la.
import { asc, eq } from "drizzle-orm";
import { getDb } from "../../../db";
import { companySystems, companySystemTeams, teamMembers, teams } from "../../../db/schema";
import { getSessionMember, type SessionMember } from "../../auth-session";
import { hasTrustedOrigin } from "../../request-security";
import { readJsonBody } from "../../api-input";
import { auditDenied, writeAudit } from "../../audit";
import { fileStore, fileStoreOrNull } from "../../file-store";
import { openSecret, sealSecret } from "../../secret-key";
import { canSeeSystemLogin, isSystemKind, SYSTEM_LIMITS, systemLinkError, type SystemEntry } from "../../systems";

type Db = ReturnType<typeof getDb>;
type Row = typeof companySystems.$inferSelect;

const MAX_ICON_BYTES = 300 * 1024;
const ICON_TYPES: Record<string, { extension: string; valid: (b: Uint8Array) => boolean }> = {
  "image/png": { extension: "png", valid: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  "image/jpeg": { extension: "jpg", valid: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  "image/webp": { extension: "webp", valid: (b) => String.fromCharCode(...b.slice(0, 4)) === "RIFF" && String.fromCharCode(...b.slice(8, 12)) === "WEBP" },
};

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const clean = (value: unknown, max: number) => String(value ?? "").replace(/[\u0000-\u001f]/g, " ").replace(/\s+/g, " ").trim().slice(0, max);

function failure(error: unknown) {
  console.error("systems request failed", error);
  const message = error instanceof Error ? error.message : "";
  if (message.includes("no such table")) return json({ error: "O banco ainda não tem o catálogo de sistemas. Publique novamente para aplicar a migração." }, 500);
  return json({ error: "Não foi possível concluir esta operação agora." }, 500);
}

async function viewerOf(db: Db, member: SessionMember) {
  const rows = await db.select({ teamId: teamMembers.teamId }).from(teamMembers).where(eq(teamMembers.memberId, member.id));
  return { role: member.role, teamIds: rows.map((row) => row.teamId) };
}

const allowedTeams = async (db: Db, systemId: number) => (await db.select({ teamId: companySystemTeams.teamId }).from(companySystemTeams).where(eq(companySystemTeams.systemId, systemId))).map((row) => row.teamId);

function publicSystem(row: Row, teamIds: number[], viewer: { role: string; teamIds: number[] }): SystemEntry {
  const allowed = canSeeSystemLogin(viewer, teamIds);
  return {
    id: row.id, name: row.name, description: row.description, url: row.url, category: row.category, kind: row.kind, ownerName: row.ownerName, ownerTeamId: row.ownerTeamId,
    active: row.active, iconUrl: row.iconKey ? `/api/systems?icon=${row.id}&v=${encodeURIComponent(row.iconKey.slice(14, 22))}` : null,
    teamIds: viewer.role === "admin" ? teamIds : [], canSeeLogin: allowed, username: allowed ? row.username : null, hasPassword: Boolean(row.passwordEnc),
  };
}

export async function GET(request: Request) {
  try {
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member?.active) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);

    const icon = new URL(request.url).searchParams.get("icon");
    if (icon !== null) {
      const [row] = await db.select({ iconKey: companySystems.iconKey }).from(companySystems).where(eq(companySystems.id, Number(icon))).limit(1);
      const object = row?.iconKey ? await fileStoreOrNull()?.get(row.iconKey) : null;
      if (!object) return new Response(null, { status: 404 });
      return new Response(object.body, { headers: { "Content-Type": object.contentType ?? "application/octet-stream", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; sandbox", "Cache-Control": "private, max-age=86400" } });
    }

    const [rows, links, teamRows, viewer] = await Promise.all([
      db.select().from(companySystems).orderBy(asc(companySystems.name)),
      db.select().from(companySystemTeams),
      db.select({ id: teams.id, name: teams.name }).from(teams).orderBy(asc(teams.name)),
      viewerOf(db, member),
    ]);
    return json({
      systems: rows.map((row) => publicSystem(row, links.filter((link) => link.systemId === row.id).map((link) => link.teamId), viewer)),
      teams: teamRows,
      canManage: member.role === "admin",
    });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: Request) {
  try {
    if (!hasTrustedOrigin(request)) return json({ error: "Origem da solicitação não autorizada." }, 403);
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member?.active) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);
    const audit = (action: string, id: number, details: string) => writeAudit(db, { actorUserId: member.userId, actorName: member.name, action, targetType: "company_system", targetId: id, details }).catch((error) => console.error("audit log failed", error));
    const find = async (id: unknown) => (await db.select().from(companySystems).where(eq(companySystems.id, Number(id))).limit(1))[0];
    const adminOnly = async (what: string) => {
      if (member.role === "admin") return null;
      await auditDenied(db, member, what);
      return json({ error: "Só administradores cadastram e alteram sistemas." }, 403);
    };

    // Ícone (formulário com o arquivo).
    if ((request.headers.get("content-type") ?? "").includes("multipart/form-data")) {
      const refused = await adminOnly("Trocar o ícone de um sistema");
      if (refused) return refused;
      if (Number(request.headers.get("content-length") ?? 0) > MAX_ICON_BYTES + 64 * 1024) return json({ error: "O ícone pode ter até 300 KB." }, 413);
      const form = await request.formData();
      const row = await find(form.get("id"));
      const file = form.get("file");
      if (!row) return json({ error: "Sistema não encontrado." }, 404);
      if (!(file instanceof File)) return json({ error: "Escolha uma imagem." }, 400);
      const type = ICON_TYPES[file.type];
      if (!type) return json({ error: "Use uma imagem em PNG, JPG ou WebP." }, 400);
      if (file.size > MAX_ICON_BYTES) return json({ error: "O ícone pode ter até 300 KB." }, 400);
      const bytes = new Uint8Array(await file.arrayBuffer());
      if (!type.valid(bytes)) return json({ error: "O conteúdo do arquivo não é uma imagem válida." }, 400);
      const key = `media/systems/${crypto.randomUUID()}.${type.extension}`;
      await fileStore().put(key, bytes, file.type);
      await db.update(companySystems).set({ iconKey: key, updatedAt: new Date().toISOString() }).where(eq(companySystems.id, row.id));
      if (row.iconKey) await fileStoreOrNull()?.delete(row.iconKey).catch(() => undefined);
      await audit("company_system_saved", row.id, `${row.name} (ícone)`);
      return json({ ok: true });
    }

    const body = await readJsonBody(request);
    if (body instanceof Response) return body;

    if (body.action === "open") {
      const row = await find(body.id);
      if (!row?.active) return json({ error: "Sistema não encontrado ou inativo." }, 404);
      await audit("company_system_opened", row.id, row.name);
      return json({ ok: true });
    }

    if (body.action === "revealPassword") {
      const row = await find(body.id);
      if (!row) return json({ error: "Sistema não encontrado." }, 404);
      if (!canSeeSystemLogin(await viewerOf(db, member), await allowedTeams(db, row.id))) {
        await auditDenied(db, member, `Ver a senha de ${row.name}`);
        return json({ error: "Só os times autorizados e os administradores veem a senha." }, 403);
      }
      if (!row.passwordEnc) return json({ error: "Este sistema não tem senha cadastrada." }, 404);
      const password = await openSecret(row.passwordEnc);
      await audit(body.purpose === "copy" ? "system_password_copied" : "system_password_viewed", row.id, `Sistemas · ${row.name}`);
      return json({ password });
    }

    if (body.action === "save") {
      const refused = await adminOnly("Cadastrar ou editar um sistema");
      if (refused) return refused;
      const current = body.id ? await find(body.id) : undefined;
      if (body.id && !current) return json({ error: "Sistema não encontrado." }, 404);
      const name = clean(body.name, SYSTEM_LIMITS.name);
      const url = String(body.url ?? "").trim().slice(0, SYSTEM_LIMITS.url);
      if (!name) return json({ error: "Informe o nome do sistema." }, 400);
      const problem = systemLinkError(url);
      if (problem) return json({ error: problem }, 400);
      if (!isSystemKind(body.kind)) return json({ error: "Escolha se a equipe usa ou atende este sistema." }, 400);
      const allTeams = new Set((await db.select({ id: teams.id }).from(teams)).map((row) => row.id));
      const ownerTeamId = Number(body.ownerTeamId) || null;
      if (ownerTeamId && !allTeams.has(ownerTeamId)) return json({ error: "Escolha um time válido." }, 400);
      const teamIds = [...new Set((Array.isArray(body.teamIds) ? body.teamIds : []).map(Number))].filter((id) => allTeams.has(id));
      const password = typeof body.password === "string" ? body.password : "";
      if (password.length > SYSTEM_LIMITS.password) return json({ error: "Senha longa demais." }, 400);
      const now = new Date().toISOString();
      const values = {
        name, url, kind: body.kind, ownerTeamId,
        description: clean(body.description, SYSTEM_LIMITS.description), category: clean(body.category, SYSTEM_LIMITS.category), ownerName: clean(body.ownerName, SYSTEM_LIMITS.ownerName),
        username: clean(body.username, SYSTEM_LIMITS.username), active: body.active !== false, updatedAt: now,
        ...(password ? { passwordEnc: await sealSecret(password) } : body.clearPassword === true ? { passwordEnc: null } : {}),
      };
      const [saved] = current
        ? await db.update(companySystems).set(values).where(eq(companySystems.id, current.id)).returning()
        : await db.insert(companySystems).values({ ...values, createdByName: member.name, createdAt: now }).returning();
      const previousTeams = current ? await allowedTeams(db, saved.id) : [];
      await db.delete(companySystemTeams).where(eq(companySystemTeams.systemId, saved.id));
      if (teamIds.length) await db.insert(companySystemTeams).values(teamIds.map((teamId) => ({ systemId: saved.id, teamId })));
      const teamNames = async (ids: number[]) => (await db.select({ id: teams.id, name: teams.name }).from(teams)).filter((row) => ids.includes(row.id)).map((row) => row.name).sort().join(", ");
      const snapshot = async (row: Row, ids: number[]) => ({ Nome: row.name, "Endereço": row.url, Categoria: row.category, Ativo: row.active, "Usuário": row.username, "Times com acesso": await teamNames(ids) });
      await writeAudit(db, { actorUserId: member.userId, actorName: member.name, action: "company_system_saved", targetType: "company_system", targetId: saved.id, details: `${name}${password ? " (senha nova)" : body.clearPassword === true ? " (senha apagada)" : ""}`, before: current ? await snapshot(current, previousTeams) : null, after: await snapshot(saved, teamIds) }).catch((error) => console.error("audit log failed", error));
      return json({ id: saved.id }, current ? 200 : 201);
    }

    if (body.action === "removeIcon" || body.action === "delete") {
      const refused = await adminOnly(body.action === "delete" ? "Excluir um sistema" : "Trocar o ícone de um sistema");
      if (refused) return refused;
      const row = await find(body.id);
      if (!row) return json({ error: "Sistema não encontrado." }, 404);
      if (body.action === "delete") await db.delete(companySystems).where(eq(companySystems.id, row.id));
      else await db.update(companySystems).set({ iconKey: null, updatedAt: new Date().toISOString() }).where(eq(companySystems.id, row.id));
      if (row.iconKey) await fileStoreOrNull()?.delete(row.iconKey).catch(() => undefined);
      await audit(body.action === "delete" ? "company_system_deleted" : "company_system_saved", row.id, body.action === "delete" ? row.name : `${row.name} (ícone removido)`);
      return json({ ok: true });
    }

    return json({ error: "Ação desconhecida." }, 400);
  } catch (error) {
    return failure(error);
  }
}
