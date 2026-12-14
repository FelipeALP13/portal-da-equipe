// Arquivos que estão no Jira, mostrados no chamado. Nada é copiado para o Portal: a lista e o arquivo são lidos
// do Jira na hora, com a chave da conta (que não sai do servidor). Vê quem vê o chamado: qualquer pessoa logada.
import { eq } from "drizzle-orm";
import { getDb } from "../../../db";
import { jiraConnections, tickets } from "../../../db/schema";
import { getSessionMember } from "../../auth-session";
import { ATTACHMENT_TYPES, contentDisposition, extensionOf } from "../../attachments";
import { parseAttachments } from "../../jira";
import { jiraDownload, jiraFetch } from "../../jira-sync";

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: Request) {
  try {
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member?.active) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);
    const params = new URL(request.url).searchParams;
    const ticketId = Number(params.get("ticketId"));
    if (!Number.isInteger(ticketId) || ticketId <= 0) return json({ error: "Informe o chamado." }, 400);
    const [ticket] = await db.select({ source: tickets.source, connectionId: tickets.jiraConnectionId, key: tickets.externalKey }).from(tickets).where(eq(tickets.id, ticketId)).limit(1);
    if (!ticket) return json({ error: "Chamado não encontrado." }, 404);
    if (ticket.source !== "jira" || !ticket.key) return json({ attachments: [] });
    const [connection] = ticket.connectionId ? await db.select().from(jiraConnections).where(eq(jiraConnections.id, ticket.connectionId)).limit(1) : [];
    if (!connection) return json({ error: "A conta do Jira deste chamado não está mais conectada." }, 409);

    const list = parseAttachments(await jiraFetch(connection, `/rest/api/3/issue/${encodeURIComponent(ticket.key)}?fields=attachment`));
    const wanted = params.get("id");
    if (!wanted) return json({ attachments: list.map((item) => ({ ...item, url: `/api/jira-attachments?ticketId=${ticketId}&id=${item.id}` })) });

    // Só entrega arquivo que é deste chamado: o número sozinho não abre anexo de outro item do Jira.
    const item = list.find((entry) => entry.id === wanted);
    if (!item) return json({ error: "Arquivo não encontrado." }, 404);
    const response = await jiraDownload(connection, item.id);
    if (!response.ok || !response.body) return json({ error: "Não foi possível baixar o arquivo do Jira." }, 502);
    // O tipo vem da extensão (nunca do Jira): o que não é conhecido só baixa.
    const type = ATTACHMENT_TYPES[extensionOf(item.fileName)];
    const inline = Boolean(type?.inline) && params.get("download") !== "1";
    return new Response(response.body, {
      headers: {
        "Content-Type": type?.mime ?? "application/octet-stream",
        "Content-Disposition": contentDisposition(item.fileName, inline),
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "sandbox; default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; object-src 'self'",
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch (error) {
    console.error("jira attachments failed", error);
    const message = error instanceof Error && /Jira/.test(error.message) ? error.message : "Não foi possível buscar os anexos no Jira agora.";
    return json({ error: message }, 502);
  }
}
