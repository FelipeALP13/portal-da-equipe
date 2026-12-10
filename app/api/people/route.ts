import { and, asc, eq, inArray } from "drizzle-orm";
import { getDb } from "../../../db";
import { items, members, teamMembers, teams } from "../../../db/schema";
import { getSessionMember } from "../../auth-session";
import { auditDenied, writeAudit } from "../../audit";
import { afterRevocation, afterRevocationMany, revocationItems, revocationItemsMany, runWithRevocation } from "../../atendechat-server";
import type { AuditValues } from "../../audit-change";
import { hasTrustedOrigin } from "../../request-security";
import { cleanPhone, cleanText, isTeamColor, normalizeMembership } from "../../teams";
import { readJsonBody } from "../../api-input";
import { isBirthday, isStartDate } from "../../team-tools";

const todayInSaoPaulo = () => new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

function failure(error: unknown) {
  console.error("people request failed", error);
  const message = error instanceof Error ? error.message : "";
  if (message.includes("no such table") || message.includes("no such column")) return json({ error: "O banco ainda não tem as tabelas de times. Publique novamente para aplicar a migração." }, 500);
  return json({ error: "Não foi possível concluir esta operação agora." }, 500);
}

export async function GET() {
  try {
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member?.active) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);
    const isAdmin = member.role === "admin";

    const [people, teamRows, memberships] = await Promise.all([
      db.select({ id: members.id, name: members.name, email: members.email, role: members.role, active: members.active, avatarIcon: members.avatarIcon, avatarKey: members.avatarKey, jobTitle: members.jobTitle, phone: members.phone, birthday: members.birthday, startedOn: members.startedOn })
        .from(members).orderBy(asc(members.name)),
      db.select().from(teams).orderBy(asc(teams.name)),
      db.select().from(teamMembers),
    ]);

    return json({
      // Pessoas desativadas só aparecem para administradores.
      people: people.filter((person) => person.active || isAdmin),
      teams: teamRows.map((team) => ({ ...team, members: memberships.filter((row) => row.teamId === team.id).map((row) => ({ memberId: row.memberId, isLead: row.isLead })) })),
      me: { id: member.id, isAdmin },
    });
  } catch (error) {
    return failure(error);
  }
}

/** Retrato de um time para o histórico: nome, descrição, cor e quem faz parte (com a liderança). */
async function teamValues(db: ReturnType<typeof getDb>, teamId: number): Promise<AuditValues | null> {
  const [team] = await db.select().from(teams).where(eq(teams.id, teamId)).limit(1);
  if (!team) return null;
  const people = await db.select({ name: members.name, isLead: teamMembers.isLead }).from(teamMembers).innerJoin(members, eq(members.id, teamMembers.memberId)).where(eq(teamMembers.teamId, teamId));
  return { Nome: team.name, "Descrição": team.description, Cor: team.color, Integrantes: people.map((row) => row.name).sort().join(", "), "Liderança": people.filter((row) => row.isLead).map((row) => row.name).sort().join(", ") };
}

export async function POST(request: Request) {
  try {
    if (!hasTrustedOrigin(request)) return json({ error: "Origem da solicitação não autorizada." }, 403);
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member?.active) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);
    const isAdmin = member.role === "admin";
    const body = await readJsonBody(request);
    if (body instanceof Response) return body;
    const action = String(body.action ?? "");
    const audit = (action: string, targetId: number, details: string, before: AuditValues | null = null, after: AuditValues | null = null, targetType = "team") => writeAudit(db, { actorUserId: member.userId, actorName: member.name, action, targetType, targetId, details, before, after }).catch((error) => console.error("audit log failed", error));

    if (action === "updatePerson") {
      const personId = Number(body.memberId);
      if (personId !== member.id && !isAdmin) {
        await auditDenied(db, member, "Editar o perfil de outra pessoa");
        return json({ error: "Você só pode editar o seu próprio perfil." }, 403);
      }
      const [person] = await db.select({ id: members.id }).from(members).where(eq(members.id, personId)).limit(1);
      if (!person) return json({ error: "Pessoa não encontrada." }, 404);
      const changes: Partial<typeof members.$inferInsert> = { jobTitle: cleanText(body.jobTitle, 60), phone: cleanPhone(body.phone) };
      // Aniversário (sem o ano) e data de entrada: opcionais; vazio apaga.
      if ("birthday" in body) {
        if (body.birthday === null || body.birthday === "") changes.birthday = null;
        else if (isBirthday(body.birthday)) changes.birthday = body.birthday;
        else return json({ error: "Informe o dia e o mês do aniversário." }, 400);
      }
      if ("startedOn" in body) {
        if (body.startedOn === null || body.startedOn === "") changes.startedOn = null;
        else if (isStartDate(body.startedOn, todayInSaoPaulo())) changes.startedOn = body.startedOn;
        else return json({ error: "Informe uma data de entrada válida (não pode ser no futuro)." }, 400);
      }
      await db.update(members).set(changes).where(eq(members.id, personId));

      // Só administradores mudam os times de alguém.
      if (isAdmin && Array.isArray(body.teamIds)) {
        const validTeams = new Set((await db.select({ id: teams.id }).from(teams)).map((team) => team.id));
        const wanted = new Set(body.teamIds.map(Number).filter((id) => validTeams.has(id)));
        const current = await db.select().from(teamMembers).where(eq(teamMembers.memberId, personId));
        const toRemove = current.filter((row) => !wanted.has(row.teamId));
        const toAdd = [...wanted].filter((teamId) => !current.some((row) => row.teamId === teamId));
        const removals = toRemove.map((row) => db.delete(teamMembers).where(and(eq(teamMembers.teamId, row.teamId), eq(teamMembers.memberId, personId))));
        const additions = toAdd.length ? [db.insert(teamMembers).values(toAdd.map((teamId) => ({ teamId, memberId: personId, isLead: false })))] : [];
        // AtendeChat: se sair de um time tira o acesso ao item, o pedido de encerrar as sessões entra no MESMO lote da mudança.
        const lossItems = toRemove.length ? await revocationItems(db, personId, "access_removed", member.name, { teamIds: [...wanted] }) : [];
        if (lossItems.length) {
          await db.batch([...lossItems, ...removals, ...additions] as unknown as [(typeof removals)[number], ...(typeof removals)[number][]]);
          await afterRevocation(db, personId, member.name, member.userId);
        } else {
          for (const removal of removals) await removal;
          for (const addition of additions) await addition;
        }
      }
      return json({ ok: true });
    }

    if (!isAdmin) {
      await auditDenied(db, member, "Gerenciar times");
      return json({ error: "Somente administradores podem gerenciar os times." }, 403);
    }

    if (action === "saveTeam") {
      const teamId = Number(body.teamId) || 0;
      const name = cleanText(body.name, 40);
      const color = String(body.color ?? "blue");
      if (!name) return json({ error: "Informe o nome do time." }, 400);
      if (!isTeamColor(color)) return json({ error: "Escolha uma cor válida." }, 400);
      const activeIds = new Set((await db.select({ id: members.id }).from(members).where(eq(members.active, true))).map((row) => row.id));
      const membership = normalizeMembership(body.members, activeIds);
      const values = { name, color, description: cleanText(body.description, 200) };
      const before = teamId ? await teamValues(db, teamId) : null;
      const [team] = teamId
        ? await db.update(teams).set(values).where(eq(teams.id, teamId)).returning()
        : await db.insert(teams).values(values).returning();
      if (!team) return json({ error: "Time não encontrado." }, 404);
      // AtendeChat: quem SAI do time e perde o acesso ao item tem a revogação gravada no mesmo lote da troca de integrantes.
      const staying = new Set(membership.map((row) => row.memberId));
      const leaving = teamId ? (await db.select({ memberId: teamMembers.memberId }).from(teamMembers).where(eq(teamMembers.teamId, team.id))).map((row) => row.memberId).filter((id) => !staying.has(id)) : [];
      const otherTeams = leaving.length ? await db.select().from(teamMembers).where(inArray(teamMembers.memberId, leaving)) : [];
      const lossItems = await revocationItemsMany(db, leaving.map((memberId) => ({ memberId, change: { teamIds: otherTeams.filter((row) => row.memberId === memberId && row.teamId !== team.id).map((row) => row.teamId) } })), "access_removed", member.name);
      const replaceMembers = [db.delete(teamMembers).where(eq(teamMembers.teamId, team.id)), ...(membership.length ? [db.insert(teamMembers).values(membership.map((row) => ({ teamId: team.id, ...row })))] : [])];
      if (lossItems.length) await db.batch([...lossItems, ...replaceMembers] as unknown as [(typeof replaceMembers)[number], ...(typeof replaceMembers)[number][]]);
      else for (const step of replaceMembers) await step;
      if (lossItems.length) await afterRevocationMany(db, leaving, member.name, member.userId);
      await audit(teamId ? "team_updated" : "team_created", team.id, `${name}: ${membership.length} integrantes`, before, await teamValues(db, team.id));
      return json({ team }, teamId ? 200 : 201);
    }

    if (action === "deleteTeam") {
      const teamId = Number(body.teamId);
      // O estoque da Copa é por time: com itens, apagar o time deixaria o estoque sem dono.
      const [stockItem] = await db.select({ id: items.id }).from(items).where(eq(items.teamId, teamId)).limit(1);
      if (stockItem) return json({ error: "Este time tem itens no estoque da Copa. Exclua os itens do estoque dele antes de excluir o time." }, 409);
      const before = await teamValues(db, teamId);
      // AtendeChat: quem perde o acesso ao item por causa do time apagado tem a revogação gravada no mesmo lote.
      const teamPeople = (await db.select({ memberId: teamMembers.memberId }).from(teamMembers).where(eq(teamMembers.teamId, teamId))).map((row) => row.memberId);
      const otherTeams = teamPeople.length ? await db.select().from(teamMembers).where(inArray(teamMembers.memberId, teamPeople)) : [];
      const lossItems = await revocationItemsMany(db, teamPeople.map((memberId) => ({ memberId, change: { teamIds: otherTeams.filter((row) => row.memberId === memberId && row.teamId !== teamId).map((row) => row.teamId) } })), "access_removed", member.name);
      const [deleted] = await runWithRevocation(db, lossItems, db.delete(teams).where(eq(teams.id, teamId)).returning());
      if (!deleted) return json({ error: "Time não encontrado." }, 404);
      await audit("team_deleted", deleted.id, deleted.name, before);
      if (lossItems.length) await afterRevocationMany(db, teamPeople, member.name, member.userId);
      return json({ ok: true });
    }

    return json({ error: "Ação desconhecida." }, 400);
  } catch (error) {
    return failure(error);
  }
}
