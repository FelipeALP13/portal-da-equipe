// Painel › Registros: as movimentações de UM registro. Registro fora do que a pessoa pode ver responde igual a um que não existe.
import { getDb } from "../../../../db";
import { getSessionMember } from "../../../auth-session";
import { loadPanelEvents, loadScopeViewer } from "../../../activity-scope-store";

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET(request: Request) {
  try {
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);
    if (!member.active) return json({ error: "Seu acesso ao sistema está desativado." }, 403);
    const params = new URL(request.url).searchParams;
    const kind = params.get("kind");
    const id = Number(params.get("id"));
    if ((kind !== "task" && kind !== "ticket") || !Number.isInteger(id) || id <= 0) return json({ error: "Informe a demanda ou o chamado." }, 400);
    const events = await loadPanelEvents(db, await loadScopeViewer(db, member), kind, id);
    if (!events) return json({ error: "Registro não encontrado." }, 404);
    return json({ events });
  } catch (error) {
    console.error("panel events failed", error);
    return json({ error: "Não foi possível carregar o histórico agora." }, 500);
  }
}
