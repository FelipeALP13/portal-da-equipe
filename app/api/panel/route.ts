// Painel de Atividades: demandas e chamados que a PESSOA LOGADA pode ver, com os dados de apoio e os históricos de status.
// Só leitura. A restrição vem da sessão e dos times dela (`activity-scope-store.ts`); nenhum parâmetro do pedido amplia ou
// reduz o que é devolvido. Esta rota NÃO substitui nem altera /api/tasks e /api/tickets.
import { getDb } from "../../../db";
import { getSessionMember } from "../../auth-session";
import { loadPanel, loadScopeViewer } from "../../activity-scope-store";
import { loadTypeRules } from "../../ticket-rules-store";

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

export async function GET() {
  try {
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);
    if (!member.active) return json({ error: "Seu acesso ao sistema está desativado." }, 403);
    const viewer = await loadScopeViewer(db, member);
    // Tipos de chamado: só os nomes que o administrador configurou, iguais para todos (não são dados de registros).
    const [panel, types] = await Promise.all([loadPanel(db, viewer), loadTypeRules(db)]);
    return json({ ...panel, types });
  } catch (error) {
    console.error("panel load failed", error);
    return json({ error: "Não foi possível carregar o Painel agora." }, 500);
  }
}
