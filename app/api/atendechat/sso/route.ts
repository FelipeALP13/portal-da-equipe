import { getDb } from "../../../../db";
import { atendechatOff, auditSafe, atendechatSql, attemptRevocationNow, retryDue } from "../../../atendechat-server";
import { hashSsoCode, newSsoCode, ssoCodeExpiry, SSO_CODE_TTL_MS, SSO_DENIAL_MESSAGES } from "../../../atendechat-sso";
import { decideSso, deleteOldCodes, insertCodeStatement } from "../../../atendechat-store";
import { checkRateLimit, currentSessionId, getSessionMember, rateLimitKey, recordRateLimitFailure } from "../../../auth-session";
import { hasTrustedOrigin } from "../../../request-security";

/**
 * POST → emite o código de uso único do login único (SSO) do AtendeChat para a pessoa logada.
 * O código vale 60 segundos, é guardado só como resumo e amarrado à sessão do Portal e ao usuário do AtendeChat
 * do vínculo de agora. Recusa: pessoa inativa, sem acesso, sem vínculo ou com revogação pendente.
 */
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
const EMISSIONS_PER_HOUR = 40;
let lastRetry = 0;

export async function POST(request: Request) {
  const off = atendechatOff();
  if (off) return off;
  try {
    if (!hasTrustedOrigin(request)) return json({ error: "Origem da solicitação não autorizada." }, 403);
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member?.active) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);
    const sessionId = await currentSessionId(db);
    if (!sessionId) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);

    const limitKey = await rateLimitKey("atendechat-sso", String(member.id), "any");
    if ((await checkRateLimit(limitKey, db)).blocked) return json({ error: "Muitos pedidos de abertura do AtendeChat. Tente de novo em alguns minutos." }, 429);
    await recordRateLimitFailure(limitKey, { maxAttempts: EMISSIONS_PER_HOUR, windowMinutes: 60, blockMinutes: 10 }, db);

    const sql = atendechatSql();
    const now = Date.now();
    // Revogações atrasadas de qualquer pessoa: no máximo uma verificação por minuto neste servidor.
    if (now - lastRetry > 60_000) { lastRetry = now; await retryDue(db, sql, 2, 4000); }

    let { decision, link } = await decideSso(sql, { memberId: member.id, sessionId, now });
    if (!decision.ok && decision.reason === "pending_revocation" && link) {
      // Tenta concluir a pendência desta pessoa agora; se der certo, o SSO segue.
      await attemptRevocationNow(db, sql, link);
      ({ decision, link } = await decideSso(sql, { memberId: member.id, sessionId, now: Date.now() }));
    }
    if (!decision.ok) {
      await auditSafe(db, { actorUserId: member.userId, actorName: member.name, action: "atendechat_sso_denied", targetType: "member", targetId: member.id, details: decision.reason, result: "denied" });
      return json({ error: SSO_DENIAL_MESSAGES[decision.reason], reason: decision.reason }, decision.reason === "session_invalid" || decision.reason === "member_inactive" ? 401 : 403);
    }
    if (!link) return json({ error: SSO_DENIAL_MESSAGES.no_link, reason: "no_link" }, 403);

    const code = newSsoCode();
    await sql.batch([insertCodeStatement({ codeHash: await hashSsoCode(code), memberId: member.id, sessionId, atendechatUserId: link.atendechatUserId, now, expiresAt: ssoCodeExpiry(now) })]);
    await deleteOldCodes(sql, now).catch(() => undefined);
    await auditSafe(db, { actorUserId: member.userId, actorName: member.name, action: "atendechat_sso_issued", targetType: "member", targetId: member.id, details: `usuário ${link.atendechatUserId} do AtendeChat` });
    return json({ code, expiresInSeconds: SSO_CODE_TTL_MS / 1000 });
  } catch (error) {
    console.error("atendechat sso failed", error);
    return json({ error: "Não foi possível abrir o AtendeChat agora." }, 500);
  }
}
