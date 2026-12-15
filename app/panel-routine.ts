// Painel › Minha rotina: o que é meu, separado de quem é o principal, de quem só participa e do que espera uma ação minha.
// Regras puras (testadas). Atividades do time (a fila sem responsável) NÃO entram aqui: ficam em Registros.

/** Só o que a rotina precisa de um registro do Painel (o PanelItem tem todos estes campos). */
export type RoutineItem = {
  key: string; status: string; dueDay: string | null; late: boolean; priority: number;
  /** Responsável principal: o primeiro responsável da demanda ou o responsável do chamado. */
  mainOwnerId?: number | null;
  /** Demais responsáveis e apoio (só demandas têm). */
  participantIds?: number[];
  /** Chamado resolvido que eu abri e ainda não avaliei. */
  awaitingMyRating?: boolean;
};

export const ROUTINE_NEXT_DAYS = 7;
export type RoutineBucketKey = "late" | "today" | "next" | "later" | "noDue";
export type RoutineBuckets<T> = Record<RoutineBucketKey, T[]>;
export const routineBucketLabels: Record<RoutineBucketKey, string> = { late: "Atrasadas", today: "Para hoje", next: `Próximos ${ROUTINE_NEXT_DAYS} dias`, later: "Mais adiante", noDue: "Sem prazo" };

const emptyBuckets = <T,>(): RoutineBuckets<T> => ({ late: [], today: [], next: [], later: [], noDue: [] });
const isOpen = (item: Pick<RoutineItem, "status">) => item.status !== "done" && item.status !== "canceled";
const addDays = (day: string, days: number) => new Date(Date.parse(`${day}T12:00:00Z`) + days * 86400000).toISOString().slice(0, 10);

/** Em qual grupo de prazo cada registro cai. */
export function routineBucket(item: Pick<RoutineItem, "dueDay" | "late">, today: string): RoutineBucketKey {
  if (item.late || (item.dueDay !== null && item.dueDay < today)) return "late";
  if (item.dueDay === null) return "noDue";
  if (item.dueDay === today) return "today";
  return item.dueDay <= addDays(today, ROUTINE_NEXT_DAYS) ? "next" : "later";
}

const byUrgency = (a: RoutineItem, b: RoutineItem) => (a.dueDay ?? "9999").localeCompare(b.dueDay ?? "9999") || (a.priority || 9) - (b.priority || 9) || a.key.localeCompare(b.key);

/**
 * Principal: sou o responsável principal. Participante: sou responsável adicional ou apoio (e não o principal).
 * Cada registro aparece num lugar só. Só o que está em aberto.
 */
export function routineGroups<T extends RoutineItem>(items: readonly T[], meId: number, today: string) {
  const main = emptyBuckets<T>();
  const participant = emptyBuckets<T>();
  for (const item of items) {
    if (!isOpen(item)) continue;
    const target = item.mainOwnerId === meId ? main : item.participantIds?.includes(meId) ? participant : null;
    if (target) target[routineBucket(item, today)].push(item);
  }
  for (const group of [main, participant]) for (const key of Object.keys(group) as RoutineBucketKey[]) group[key].sort(byUrgency);
  // Chamados resolvidos esperando a minha avaliação (o único "aguarda ação minha" que existe hoje nos registros).
  const awaitingRating = items.filter((item) => item.awaitingMyRating === true).sort((a, b) => a.key.localeCompare(b.key));
  return { main, participant, awaitingRating };
}

export const routineCount = (buckets: RoutineBuckets<unknown>) => Object.values(buckets).reduce((total, list) => total + list.length, 0);

/** Encaminhamentos abertos em que eu sou o responsável: o mais vencido primeiro. */
export function myOpenFollowups<T extends { status: string; responsibleId: number | null; dueDate: string }>(followups: readonly T[], meId: number) {
  return followups.filter((followup) => followup.status === "open" && followup.responsibleId === meId).sort((a, b) => a.dueDate.localeCompare(b.dueDate));
}
