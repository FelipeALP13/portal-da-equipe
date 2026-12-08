// Histórico de ações. Só se acrescenta: nenhuma rota do Portal edita ou apaga linhas de audit_logs.
import { and, eq, gte } from "drizzle-orm";
import { headers } from "next/headers";
import type { getDb } from "../db";
import { auditLogs } from "../db/schema";
import { auditChange, type AuditValues } from "./audit-change";
import { deviceLabel } from "./session-policy";

type Db = ReturnType<typeof getDb>;

// Um identificador por pedido: as linhas gravadas na mesma ação ficam ligadas entre si.
const requestIds = new WeakMap<object, string>();

/** Endereço, aparelho e identificador do pedido atual (vazios fora de um pedido). */
async function requestOrigin() {
  try {
    const incoming = await headers();
    const ip = incoming.get("cf-connecting-ip") ?? "";
    const agent = incoming.get("user-agent");
    let requestId = incoming.get("cf-ray") ?? requestIds.get(incoming);
    if (!requestId) {
      requestId = crypto.randomUUID().slice(0, 18);
      requestIds.set(incoming, requestId);
    }
    return { origin: [ip && `IP ${ip}`, agent && deviceLabel(agent)].filter(Boolean).join(" · "), requestId };
  } catch {
    return { origin: "", requestId: "" };
  }
}

export async function writeAudit(db: Db, entry: {
  actorUserId?: string | null;
  actorName?: string;
  action: string;
  targetType: string;
  targetId?: string | number | null;
  details?: string;
  /** Valores antes e depois; só o que mudou é guardado, e segredos ficam de fora. */
  before?: AuditValues | null;
  after?: AuditValues | null;
  result?: "ok" | "denied";
}) {
  const change = auditChange(entry.before ?? null, entry.after ?? null);
  const where = await requestOrigin();
  await db.insert(auditLogs).values({
    actorUserId: entry.actorUserId ?? null,
    actorName: entry.actorName ?? "Sistema",
    action: entry.action,
    targetType: entry.targetType,
    targetId: entry.targetId === null || entry.targetId === undefined ? null : String(entry.targetId),
    details: entry.details ?? "",
    beforeValue: change.before,
    afterValue: change.after,
    result: entry.result ?? (entry.action === "login_failed" || entry.action === "login_blocked" ? "denied" : "ok"),
    origin: where.origin,
    requestId: where.requestId,
  });
}

/**
 * Alguém com sessão tentou algo que o perfil não permite. A mesma tentativa repetida em menos de
 * 5 minutos é gravada uma vez só, para ninguém encher o banco insistindo.
 */
export async function auditDenied(db: Db, member: { userId: string; name: string }, what: string) {
  try {
    const since = new Date(Date.now() - 5 * 60000).toISOString().slice(0, 19).replace("T", " ");
    const [repeated] = await db.select({ id: auditLogs.id }).from(auditLogs)
      .where(and(eq(auditLogs.action, "access_denied"), eq(auditLogs.actorUserId, member.userId), eq(auditLogs.details, what), gte(auditLogs.createdAt, since))).limit(1);
    if (!repeated) await writeAudit(db, { actorUserId: member.userId, actorName: member.name, action: "access_denied", targetType: "access", details: what, result: "denied" });
  } catch (error) {
    console.error("audit log failed", error);
  }
}
