// Daily da equipe: regras puras (testadas). A daily é só na segunda-feira.

/** Dia da semana da daily (0 = domingo, 1 = segunda). */
export const DAILY_WEEKDAY = 1;

/** Hoje (AAAA-MM-DD, horário de Brasília) é dia de daily? */
export function isDailyDay(isoDay: string) {
  return new Date(`${isoDay}T12:00:00Z`).getUTCDay() === DAILY_WEEKDAY;
}

/** A próxima segunda a partir de hoje (hoje mesmo, se for segunda), para avisar quando é a próxima daily. */
export function nextDailyDay(isoDay: string) {
  const date = new Date(`${isoDay}T12:00:00Z`);
  const ahead = (DAILY_WEEKDAY - date.getUTCDay() + 7) % 7;
  return new Date(date.getTime() + ahead * 86400000).toISOString().slice(0, 10);
}

/** Aba de quem não está em nenhum time. */
export const NO_TEAM = 0;

/** A pessoa (pelos times dela) aparece na aba escolhida? Sem aba escolhida (null), todos aparecem. */
export const inGroup = (teamIds: number[] | undefined, group: number | null) => group === null || (group === NO_TEAM ? !teamIds?.length : Boolean(teamIds?.includes(group)));

type GroupData = { isDailyDay?: boolean; teams?: { id: number; name: string }[]; entries?: { teamIds?: number[] }[]; missing?: { teamIds?: number[] }[] };

/**
 * Abas da daily: um time por aba e, se alguém não está em time nenhum, "Sem time". Com um grupo só, não há abas.
 * Se o servidor responder que hoje não é dia de daily (relógio do navegador diferente do dele), a resposta vem sem respostas: sem abas, sem erro.
 */
export function standupGroups(data: GroupData | null): { id: number; name: string }[] {
  if (!data || data.isDailyDay === false) return [];
  const list = (data.teams ?? []).map((team) => ({ id: team.id, name: team.name }));
  if ([...(data.entries ?? []), ...(data.missing ?? [])].some((person) => !person.teamIds?.length)) list.push({ id: NO_TEAM, name: "Sem time" });
  return list.length > 1 ? list : [];
}
