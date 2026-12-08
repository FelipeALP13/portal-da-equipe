// Encaminhamentos da reunião diária (Painel › Modo Daily). Regras puras, testadas e usadas pelo servidor e pela tela.

export const followupStatuses = ["open", "done", "canceled"] as const;
export type FollowupStatus = (typeof followupStatuses)[number];
export const followupStatusLabels: Record<FollowupStatus, string> = { open: "Em aberto", done: "Concluído", canceled: "Cancelado" };
export const MAX_FOLLOWUP_TEXT = 600;

export type FollowupEvent = { id: number; actorName: string; body: string; createdAt: string };
export type Followup = {
  id: number; taskId: number | null; ticketId: number | null; text: string; responsibleId: number | null; dueDate: string;
  status: FollowupStatus; createdByName: string; createdAt: string; updatedAt: string; events: FollowupEvent[];
};

type Person = { id: number; role: string; isLead: boolean };

/** Criar e editar: administrador ou líder de time. Somente leitura não escreve em nada. */
export const canManageFollowups = (person: Person) => person.role !== "viewer" && (person.role === "admin" || person.isLead);

/** A situação também pode ser mudada por quem ficou responsável. */
export const canSetFollowupStatus = (person: Person, followup: { responsibleId: number | null }) =>
  person.role !== "viewer" && (canManageFollowups(person) || followup.responsibleId === person.id);

export const isFollowupOverdue = (followup: { status: FollowupStatus; dueDate: string }, today: string) => followup.status === "open" && followup.dueDate < today;

const brDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;

type Editable = { text: string; responsibleId: number | null; dueDate: string; status: FollowupStatus };

/** Uma frase por campo alterado, para o histórico. Sem mudança, lista vazia. */
export function followupChanges(before: Editable, after: Editable, nameOf: (id: number | null) => string) {
  const changes: string[] = [];
  if (before.status !== after.status) changes.push(after.status === "done" ? "marcou como concluído" : after.status === "canceled" ? "cancelou" : "reabriu");
  if (before.responsibleId !== after.responsibleId) changes.push(`mudou o responsável de ${nameOf(before.responsibleId)} para ${nameOf(after.responsibleId)}`);
  if (before.dueDate !== after.dueDate) changes.push(`mudou o prazo de ${brDay(before.dueDate)} para ${brDay(after.dueDate)}`);
  if (before.text !== after.text) changes.push(`mudou o texto. Antes: "${before.text}"`);
  return changes;
}
