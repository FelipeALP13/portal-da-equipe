// Painel › Por cliente: horas lançadas num período, só das demandas que a pessoa pode ver (somente leitura).
import { getDb } from "../../../../db";
import { getSessionMember } from "../../../auth-session";
import { loadPanelHours, loadScopeViewer } from "../../../activity-scope-store";

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MAX_DAYS = 400;

export async function GET(request: Request) {
  try {
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);
    if (!member.active) return json({ error: "Seu acesso ao sistema está desativado." }, 403);
    const params = new URL(request.url).searchParams;
    const from = params.get("from") ?? "";
    const to = params.get("to") ?? "";
    const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000;
    if (!DATE.test(from) || !DATE.test(to) || !(days >= 0 && days <= MAX_DAYS)) return json({ error: "Informe o período." }, 400);
    return json({ entries: await loadPanelHours(db, await loadScopeViewer(db, member), from, to) });
  } catch (error) {
    console.error("panel hours failed", error);
    return json({ error: "Não foi possível carregar as horas agora." }, 500);
  }
}
