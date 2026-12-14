// Apaga os anexos (banco e arquivos) quando a demanda ou o chamado é excluído.
import { and, eq, inArray } from "drizzle-orm";
import { fileStoreOrNull } from "./file-store";
import type { getDb } from "../db";
import { attachments } from "../db/schema";

/** Apaga os arquivos dos comentários (banco e armazenamento): quando o comentário ou a demanda é excluído. */
export async function removeCommentAttachments(db: ReturnType<typeof getDb>, eventIds: number[]) {
  if (!eventIds.length) return;
  try {
    const bucket = fileStoreOrNull();
    // O banco aceita poucos valores por consulta: vai em lotes.
    for (let start = 0; start < eventIds.length; start += 50) {
      const rows = await db.delete(attachments).where(and(eq(attachments.ownerType, "task_comment"), inArray(attachments.ownerId, eventIds.slice(start, start + 50)))).returning({ key: attachments.storageKey });
      if (bucket && rows.length) await bucket.delete(rows.map((row) => row.key));
    }
  } catch (error) {
    console.error("comment attachments cleanup failed", error);
  }
}

export async function removeAttachmentsOf(db: ReturnType<typeof getDb>, ownerType: "task" | "ticket" | "plan" | "portal_report", ownerId: number) {
  try {
    const rows = await db.delete(attachments).where(and(eq(attachments.ownerType, ownerType), eq(attachments.ownerId, ownerId))).returning({ key: attachments.storageKey });
    const bucket = fileStoreOrNull();
    if (bucket && rows.length) await bucket.delete(rows.map((row) => row.key));
  } catch (error) {
    console.error("attachments cleanup failed", error);
  }
}
