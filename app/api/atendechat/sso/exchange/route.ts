import { getDb } from "../../../../../db";
import { readJsonBody } from "../../../../api-input";
import { atendechatOff, atendechatSql, auditSafe, requireAtendechatServer } from "../../../../atendechat-server";
import { hashSsoCode, isSsoCodeShape } from "../../../../atendechat-sso";
import { codeFailure, consumeCode, decideSso } from "../../../../atendechat-store";

/**
 * POST (servidor a servidor, segredo compartilhado) → o AtendeChat troca o código do login único por quem é a pessoa.
 * O código é marcado como usado numa única instrução (uso único, também em disputa) e só então tudo é conferido de novo
 * com o estado de agora: pessoa ativa, sessão do Portal viva, acesso, vínculo igual ao do código e sem revogação pendente.
 * Qualquer falha de código responde igual (401), para não revelar se existiu, venceu ou já foi usado.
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
    const sql = atendechatSql();
    const now = Date.now();

    if (!isSsoCodeShape(body.code)) {
      await auditSafe(db, { actorName: "AtendeChat", action: "atendechat_sso_denied", targetType: "sso_code", details: "código malformado", result: "denied" });
      return json({ ok: false, error: "invalid_code" }, 401);
    }
    const codeHash = await hashSsoCode(body.code);
    const consumed = await consumeCode(sql, codeHash, now);
    if (!consumed) {
      await auditSafe(db, { actorName: "AtendeChat", action: "atendechat_sso_denied", targetType: "sso_code", details: `código ${await codeFailure(sql, codeHash, now)}`, result: "denied" });
      return json({ ok: false, error: "invalid_code" }, 401);
    }

    const { decision } = await decideSso(sql, { memberId: consumed.memberId, sessionId: consumed.sessionId, expectedAtendechatUserId: consumed.atendechatUserId, now });
    if (!decision.ok) {
      await auditSafe(db, { actorName: "AtendeChat", action: "atendechat_sso_denied", targetType: "member", targetId: consumed.memberId, details: `troca recusada: ${decision.reason}`, result: "denied" });
      return json({ ok: false, error: "denied", reason: decision.reason }, 403);
    }
    const [member] = await sql.all<{ name: string }>(`SELECT name FROM members WHERE id = ?`, [consumed.memberId]);
    return json({ ok: true, memberId: consumed.memberId, atendechatUserId: consumed.atendechatUserId, sessionId: consumed.sessionId, name: member?.name ?? "" });
  } catch (error) {
    console.error("atendechat sso exchange failed", error);
    return json({ ok: false, error: "unavailable" }, 500);
  }
}
