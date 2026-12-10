import { getDb } from "../../../../db";
import { auditDenied } from "../../../audit";
import { readJsonBody } from "../../../api-input";
import { FIRST_ATTEMPT_TIMEOUT_MS, isStalled, REVOCATION_REASONS } from "../../../atendechat-revocations";
import { atendechatOff, atendechatRevokeClient, atendechatSql, auditAttempt, auditNewlyStalled, auditSafe, retryDue, sweepLostAccess } from "../../../atendechat-server";
import { positiveInt } from "../../../atendechat-sso";
import { listRevocations, processRevocation, resolveManually } from "../../../atendechat-store";
import { getSessionMember } from "../../../auth-session";
import { hasTrustedOrigin } from "../../../request-security";

/**
 * Revogações pendentes do AtendeChat (só administradores).
 * GET                                  → pendentes e as 20 últimas concluídas; antes, tenta de novo as que já podem.
 * POST { action: "retry", id }         → "Tentar agora".
 * POST { action: "resolve", id, confirm: true } → "Marcar como resolvida" (as sessões foram encerradas pelo próprio AtendeChat).
 */
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  const off = atendechatOff();
  if (off) return off;
  try {
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member?.active) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);
    if (member.role !== "admin") return json({ error: "Só administradores veem as revogações do AtendeChat." }, 403);
    const sql = atendechatSql();
    // Recuperação: perda de direito que não tenha gravado revogação (mudança por outro caminho) ganha uma agora.
    await sweepLostAccess(db, member.name, member.userId).catch((error) => console.error("atendechat sweep failed", error));
    await retryDue(db, sql, 3, FIRST_ATTEMPT_TIMEOUT_MS);
    await auditNewlyStalled(db, sql);
    const now = Date.now();
    const { pending, done } = await listRevocations(sql, now);
    const view = (row: (typeof pending)[number]) => ({ ...row, reasonLabel: REVOCATION_REASONS[row.reason as keyof typeof REVOCATION_REASONS] ?? row.reason, stalled: isStalled({ status: row.status, attempts: row.attempts, createdAt: row.createdAt }, now) });
    return json({ pending: pending.map(view), done: done.map(view) });
  } catch (error) {
    console.error("atendechat revocations failed", error);
    return json({ error: "Não foi possível carregar as revogações." }, 500);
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
    const body = await readJsonBody(request, 2048);
    if (body instanceof Response) return body;
    const action = String(body.action ?? "");
    if (action !== "retry" && action !== "resolve") return json({ error: "Ação desconhecida." }, 400);
    if (member.role !== "admin") {
      await auditDenied(db, member, "Gerenciar as revogações do AtendeChat");
      return json({ error: "Só administradores gerenciam as revogações do AtendeChat." }, 403);
    }
    const id = positiveInt(body.id);
    if (!id) return json({ error: "Revogação inválida." }, 400);
    const sql = atendechatSql();
    if (action === "retry") {
      const result = await processRevocation(sql, atendechatRevokeClient(), id, { now: Date.now(), timeoutMs: 10_000, force: true });
      await auditAttempt(db, sql, [result]);
      if (result.result === "missing") return json({ error: "Esta revogação não está mais pendente." }, 404);
      if (result.result === "busy") return json({ error: "Uma tentativa acabou de começar. Aguarde alguns segundos." }, 409);
      return json({ ok: result.result === "done" || result.result === "gone", result: result.result, error: result.result === "failed" ? result.error : undefined });
    }
    if (body.confirm !== true) return json({ error: "Confirme que as sessões foram encerradas pelo próprio AtendeChat." }, 400);
    if (!(await resolveManually(sql, id, Date.now()))) return json({ error: "Esta revogação não está mais pendente." }, 404);
    await auditSafe(db, { actorUserId: member.userId, actorName: member.name, action: "atendechat_revocation_resolved", targetType: "atendechat_revocation", targetId: id, details: "Marcada como resolvida por um administrador" });
    return json({ ok: true });
  } catch (error) {
    console.error("atendechat revocations request failed", error);
    return json({ error: "Não foi possível concluir esta operação agora." }, 500);
  }
}
