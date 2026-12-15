// Quem pode ver cada demanda e cada chamado no Painel: regras puras (sem banco), testadas.
// A leitura de verdade está em `activity-scope-store.ts`, que traduz estas mesmas regras para a consulta (SQL);
// o teste compara as duas, para cada perfil e cada tipo de registro.
//
// Resumo (decisão do dono, 14/12/2026):
// - Administrador: tudo.
// - Líder: o que é dos times que lidera (time do registro, ou alguém desses times como responsável ou participante) e o que é dele.
// - Colaborador (Membro ou Somente leitura): o que é dele (responsável, participante, quem abriu ou criou) e a fila
//   sem responsável dos times dele. NÃO vê o que está com outro colega.
// - Registro sem time: só quem está ligado a ele (e o administrador).
// - Pessoa desativada: nada.

export type ScopeViewer = {
  id: number;
  role: string;
  active: boolean;
  /** Todos os times da pessoa (inclui os que ela lidera). */
  teamIds: readonly number[];
  /** Só os times que ela lidera. */
  ledTeamIds: readonly number[];
  /** Quem faz parte dos times que ela lidera. */
  ledPeopleIds: ReadonlySet<number>;
};

export type ScopeTask = {
  teamId: number | null;
  /** Primeiro responsável. */
  assigneeId: number | null;
  createdById: number | null;
  /** Responsáveis ("owner") e apoio ("support") de `task_people`. */
  ownerIds: readonly number[];
  supportIds: readonly number[];
};

export type ScopeTicket = { teamId: number | null; assigneeId: number | null; requesterId: number | null };

export const isAdminViewer = (viewer: Pick<ScopeViewer, "role" | "active">) => viewer.active && viewer.role === "admin";

const leads = (viewer: ScopeViewer) => viewer.ledTeamIds.length > 0;

export function canSeeTask(viewer: ScopeViewer, task: ScopeTask) {
  if (!viewer.active) return false;
  if (viewer.role === "admin") return true;
  const participants = [...task.ownerIds, ...task.supportIds];
  if (task.assigneeId === viewer.id || task.createdById === viewer.id || participants.includes(viewer.id)) return true;
  if (leads(viewer)) {
    if (task.teamId !== null && viewer.ledTeamIds.includes(task.teamId)) return true;
    if ((task.assigneeId !== null && viewer.ledPeopleIds.has(task.assigneeId)) || participants.some((id) => viewer.ledPeopleIds.has(id))) return true;
  }
  // Fila do time: sem nenhum responsável.
  return task.teamId !== null && viewer.teamIds.includes(task.teamId) && task.assigneeId === null && task.ownerIds.length === 0;
}

export function canSeeTicket(viewer: ScopeViewer, ticket: ScopeTicket) {
  if (!viewer.active) return false;
  if (viewer.role === "admin") return true;
  if (ticket.assigneeId === viewer.id || ticket.requesterId === viewer.id) return true;
  if (leads(viewer)) {
    if (ticket.teamId !== null && viewer.ledTeamIds.includes(ticket.teamId)) return true;
    if (ticket.assigneeId !== null && viewer.ledPeopleIds.has(ticket.assigneeId)) return true;
  }
  return ticket.teamId !== null && viewer.teamIds.includes(ticket.teamId) && ticket.assigneeId === null;
}

/** Encaminhamento: quem é o responsável, quem criou, ou quem vê a demanda ou o chamado ligado a ele. */
export function canSeeFollowup(viewer: ScopeViewer, followup: { responsibleId: number | null; createdById: number | null; recordVisible: boolean }) {
  if (!viewer.active) return false;
  if (viewer.role === "admin") return true;
  return followup.responsibleId === viewer.id || followup.createdById === viewer.id || followup.recordVisible;
}
