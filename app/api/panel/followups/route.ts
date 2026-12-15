// Painel › Modo Daily: os encaminhamentos que a pessoa pode ver (é a responsável, quem criou, ou vê a demanda ou o chamado ligado).
// Só leitura. Criar e atualizar continuam em /api/standups, com as permissões de sempre.
import { getDb } from "../../../../db";
import { getSessionMember } from "../../../auth-session";
import { loadScopedFollowups, loadScopeViewer } from "../../../activity-scope-store";
import { canManageFollowups } from "../../../followups";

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
    const followups = await loadScopedFollowups(db, viewer);
    return json({ me: member.id, canManage: canManageFollowups({ id: member.id, role: member.role, isLead: viewer.ledTeamIds.length > 0 }), followups });
  } catch (error) {
    console.error("panel followups failed", error);
    return json({ error: "Não foi possível carregar os encaminhamentos agora." }, 500);
  }
}
