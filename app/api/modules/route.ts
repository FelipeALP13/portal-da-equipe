import { getDb } from "../../../db";
import { readJsonBody } from "../../api-input";
import { auditDenied, writeAudit } from "../../audit";
import { getSessionMember } from "../../auth-session";
import { loadModules, saveModules } from "../../modules-store";
import { loadPlanningScope } from "../../planning-store";
import { hasTrustedOrigin } from "../../request-security";

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

export async function GET() {
  const db = getDb();
  const member = await getSessionMember(db);
  if (!member?.active) return json({ error: "Entre com seu usuário e senha." }, 401);
  const modules = await loadModules(db);
  // Se o Planejamento Anual está ligado, diz se esta pessoa o vê (administrador ou líder), para o menu mostrar o item.
  const canViewPlanning = modules.planning && (await loadPlanningScope(db, member)).canView;
  return json({ modules, canViewPlanning });
}

export async function POST(request: Request) {
  try {
    if (!hasTrustedOrigin(request)) return json({ error: "Origem da solicitação não autorizada." }, 403);
    const body = await readJsonBody(request);
    if (body instanceof Response) return body;
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member?.active) return json({ error: "Entre com seu usuário e senha." }, 401);
    if (member.role !== "admin") {
      await auditDenied(db, member, "Ligar ou desligar módulos");
      return json({ error: "Só administradores ligam e desligam módulos." }, 403);
    }
    if (body.action !== "save" || typeof body.copa !== "boolean" || typeof body.maintenance !== "boolean") return json({ error: "Dados inválidos." }, 400);
    const previous = await loadModules(db);
    // `planning` é opcional no pedido (quem manda só Copa e Manutenção não mexe no Planejamento).
    if (body.planning !== undefined && typeof body.planning !== "boolean") return json({ error: "Dados inválidos." }, 400);
    const modules = await saveModules(db, { copa: body.copa, maintenance: body.maintenance, planning: typeof body.planning === "boolean" ? body.planning : previous.planning });
    await writeAudit(db, { actorUserId: member.userId, actorName: member.name, action: "modules_updated", targetType: "brand", before: { Copa: previous.copa, "Manutenção": previous.maintenance, "Planejamento Anual": previous.planning }, after: { Copa: modules.copa, "Manutenção": modules.maintenance, "Planejamento Anual": modules.planning }, details: `Copa ${modules.copa ? "ligada" : "desligada"}, Manutenção ${modules.maintenance ? "ligada" : "desligada"}, Planejamento Anual ${modules.planning ? "ligado" : "desligado"}` }).catch((error) => console.error("audit log failed", error));
    return json({ modules });
  } catch (error) {
    console.error("modules request failed", error);
    return json({ error: "Não foi possível salvar agora." }, 500);
  }
}
