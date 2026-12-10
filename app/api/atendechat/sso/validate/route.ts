import { getDb } from "../../../../../db";
import { readJsonBody } from "../../../../api-input";
import { atendechatOff, atendechatSql, auditSafe, requireAtendechatServer } from "../../../../atendechat-server";
import { positiveInt } from "../../../../atendechat-sso";
import { decideSso } from "../../../../atendechat-store";

/**
 * POST (servidor a servidor, segredo compartilhado) → o AtendeChat pergunta, a cada renovação da sessão do Portal,
 * se ela ainda pode continuar. "Sim" só se TUDO valer agora: a sessão do Portal existe, não venceu e é da pessoa;
 * a pessoa está ativa; o vínculo existe e aponta para o mesmo usuário; ela ainda pode abrir o AtendeChat; e não há
 * revogação pendente para esse usuário. Não renova a sessão do Portal (só lê).
 */
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(request: Request) {
  const off = atendechatOff();
  if (off) return off;
  try {
    const db = getDb();
    const refused = await requireAtendechatServer(request, db);
    if (refused) return refused;
    const body = await readJsonBody(request, 2048);
    if (body instanceof Response) return body;
    const memberId = positiveInt(body.memberId), atendechatUserId = positiveInt(body.atendechatUserId), sessionId = positiveInt(body.sessionId);
    if (!memberId || !atendechatUserId || !sessionId) return json({ ok: false, error: "invalid_request" }, 400);
    const sql = atendechatSql();
    const { decision } = await decideSso(sql, { memberId, sessionId, expectedAtendechatUserId: atendechatUserId, now: Date.now() });
    if (!decision.ok) {
      await auditSafe(db, { actorName: "AtendeChat", action: "atendechat_sso_denied", targetType: "member", targetId: memberId, details: `renovação recusada: ${decision.reason}`, result: "denied" });
      return json({ ok: false, reason: decision.reason });
    }
    return json({ ok: true });
  } catch (error) {
    // Erro do Portal nunca vira "sim": o AtendeChat só renova com ok === true.
    console.error("atendechat sso validate failed", error);
    return json({ ok: false, error: "unavailable" }, 500);
  }
}
