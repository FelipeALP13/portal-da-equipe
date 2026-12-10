import { getDb } from "../../../../db";
import { auditDenied } from "../../../audit";
import { readJsonBody } from "../../../api-input";
import { REVOCATION_REASONS, isRevokeScope } from "../../../atendechat-revocations";
import { atendechatOff, atendechatApi, atendechatSql, attemptRevocationNow, auditSafe, lookupAtendechatUsers } from "../../../atendechat-server";
import { positiveInt } from "../../../atendechat-sso";
import { getLink, hasPendingRevocation, linkStatement, listLinks, relinkStatements, revocationStatements, unlinkStatements } from "../../../atendechat-store";
import { getSessionMember } from "../../../auth-session";
import { hasTrustedOrigin } from "../../../request-security";

/**
 * Vínculos entre pessoas do Portal e usuários do AtendeChat (só administradores). O Portal é a fonte única:
 * nunca se liga por coincidência de e-mail; o administrador escolhe cada par.
 * GET                                        → pessoas, vínculos e usuários do AtendeChat (comparados ao vivo).
 * POST { action: "link", memberId, atendechatUserId }   → liga (ou troca) o usuário da pessoa.
 * POST { action: "unlink", memberId }                   → desfaz o vínculo e pede a revogação do usuário antigo.
 * POST { action: "endSessions", memberId, scope?, confirm? } → encerra sessões (padrão: só as do Portal; "all" exige confirm).
 */
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

type PersonRow = { id: number; name: string; role: string; active: number };

export async function GET() {
  const off = atendechatOff();
  if (off) return off;
  try {
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member?.active) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);
    if (member.role !== "admin") return json({ error: "Só administradores veem os vínculos do AtendeChat." }, 403);
    const sql = atendechatSql();
    const [people, links, users] = await Promise.all([
      sql.all<PersonRow>(`SELECT id, name, role, active FROM members ORDER BY name COLLATE NOCASE`),
      listLinks(sql),
      lookupAtendechatUsers(),
    ]);
    const known = users.kind === "ok" ? new Map(users.users.map((user) => [user.id, user])) : null;
    const pending = await sql.all<{ id: number }>(`SELECT atendechat_user_id AS id FROM atendechat_revocations WHERE status = 'pending'`);
    const pendingUsers = new Set(pending.map((row) => row.id));
    return json({
      configured: Boolean(atendechatApi()),
      atendechatError: users.kind === "ok" ? null : users.error,
      atendechatUsers: users.kind === "ok" ? users.users : null,
      people: people.map((person) => ({ id: person.id, name: person.name, role: person.role, active: Boolean(person.active) })),
      links: links.map((link) => ({
        ...link,
        // "ok": o usuário existe, está ativo e é da empresa certa; "missing": sumiu ou saiu da empresa; null: o AtendeChat não respondeu.
        status: known ? (known.has(link.atendechatUserId) ? "ok" : "missing") : null,
        currentName: known?.get(link.atendechatUserId)?.name ?? null,
        pendingRevocation: pendingUsers.has(link.atendechatUserId),
      })),
    });
  } catch (error) {
    console.error("atendechat links failed", error);
    return json({ error: "Não foi possível carregar os vínculos do AtendeChat." }, 500);
  }
}

export async function POST(request: Request) {
  const off = atendechatOff();
  if (off) return off;
  try {
    if (!hasTrustedOrigin(request)) return json({ error: "Origem da solicitação não autorizada." }, 403);
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member?.active) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);
    const body = await readJsonBody(request, 4096);
    if (body instanceof Response) return body;
    const action = String(body.action ?? "");
    if (!["link", "unlink", "endSessions"].includes(action)) return json({ error: "Ação desconhecida." }, 400);
    if (member.role !== "admin") {
      await auditDenied(db, member, "Gerenciar os vínculos do AtendeChat");
      return json({ error: "Só administradores gerenciam os vínculos do AtendeChat." }, 403);
    }
    const memberId = positiveInt(body.memberId);
    if (!memberId) return json({ error: "Escolha a pessoa." }, 400);
    const sql = atendechatSql();
    const now = Date.now();
    const [person] = await sql.all<PersonRow>(`SELECT id, name, role, active FROM members WHERE id = ?`, [memberId]);
    if (!person) return json({ error: "Pessoa não encontrada." }, 404);
    const current = await getLink(sql, memberId);

    if (action === "link") {
      const userId = positiveInt(body.atendechatUserId);
      if (!userId) return json({ error: "Escolha o usuário do AtendeChat." }, 400);
      if (!person.active) return json({ error: "Esta pessoa está desativada no Portal." }, 400);
      if (current?.atendechatUserId === userId) return json({ error: "Esta pessoa já está ligada a esse usuário." }, 400);
      // Confirma com o AtendeChat (ao vivo): existe, está na empresa certa e não é "super". Fora do ar: nada é gravado.
      const found = await lookupAtendechatUsers(userId);
      if (found.kind === "config") return json({ error: found.error }, 503);
      if (found.kind === "unavailable") return json({ error: "Não consegui falar com o AtendeChat agora. Nada foi alterado; tente de novo quando ele estiver no ar." }, 503);
      const user = found.users.find((item) => item.id === userId);
      if (!user) return json({ error: "Esse usuário não existe no AtendeChat, é de outra empresa ou não pode ser ligado." }, 400);
      const [taken] = await sql.all<{ memberId: number }>(`SELECT member_id AS memberId FROM atendechat_links WHERE atendechat_user_id = ?`, [userId]);
      if (taken && taken.memberId !== memberId) return json({ error: "Esse usuário do AtendeChat já está ligado a outra pessoa." }, 409);
      try {
        await sql.batch(current ? relinkStatements(memberId, { id: user.id, name: user.name }, member.name, now) : [linkStatement(memberId, { id: user.id, name: user.name }, member.name, now)]);
      } catch (error) {
        console.error("atendechat link batch failed", error);
        return json({ error: "Não foi possível gravar o vínculo (talvez outro administrador acabou de ligar esse usuário). Nada foi alterado." }, 409);
      }
      await auditSafe(db, { actorUserId: member.userId, actorName: member.name, action: "atendechat_link_changed", targetType: "member", targetId: memberId, details: `${person.name} → usuário ${user.id} (${user.name})${current ? ` · trocou o usuário ${current.atendechatUserId}` : ""}` });
      if (current) await attemptRevocationNow(db, sql, { atendechatUserId: current.atendechatUserId });
      return json({ ok: true, pendingRevocation: current ? await hasPendingRevocation(sql, current.atendechatUserId) : false });
    }

    if (!current) return json({ error: "Esta pessoa não está ligada a nenhum usuário do AtendeChat." }, 404);

    if (action === "unlink") {
      await sql.batch(unlinkStatements(memberId, member.name, now));
      await auditSafe(db, { actorUserId: member.userId, actorName: member.name, action: "atendechat_link_changed", targetType: "member", targetId: memberId, details: `${person.name} · desfez o vínculo com o usuário ${current.atendechatUserId}` });
      await attemptRevocationNow(db, sql, { atendechatUserId: current.atendechatUserId });
      return json({ ok: true, pendingRevocation: await hasPendingRevocation(sql, current.atendechatUserId) });
    }

    // endSessions
    const scope = body.scope === undefined ? "sso" : body.scope;
    if (!isRevokeScope(scope)) return json({ error: "Escopo inválido." }, 400);
    if (scope === "all" && body.confirm !== true) return json({ error: "Encerrar todas as sessões, inclusive o login próprio no AtendeChat, exige confirmação." }, 400);
    await sql.batch(revocationStatements(memberId, { reason: "manual", scope, actorName: member.name, now }));
    await auditSafe(db, { actorUserId: member.userId, actorName: member.name, action: "atendechat_revoked", targetType: "member", targetId: memberId, details: `${person.name} · ${scope === "all" ? "todas as sessões" : "sessões do Portal"} (${REVOCATION_REASONS.manual})` });
    await attemptRevocationNow(db, sql, { atendechatUserId: current.atendechatUserId });
    return json({ ok: true, pendingRevocation: await hasPendingRevocation(sql, current.atendechatUserId) });
  } catch (error) {
    console.error("atendechat links request failed", error);
    return json({ error: "Não foi possível concluir esta operação agora." }, 500);
  }
}
