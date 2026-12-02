// Tendências da Visão geral (regras puras, testadas): contagem por semana, de segunda a domingo, no horário de Brasília.
// Sem imports de outros arquivos do app: os testes usam direto.

export const TREND_WEEKS = 8;
const DAY = 86400000;

/** Dia (AAAA-MM-DD) em Brasília de um carimbo do banco ("2026-11-12 14:00:00" em UTC, ISO ou só a data). */
export function localDay(stamp: string | null | undefined) {
  if (!stamp) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(stamp)) return stamp;
  const time = Date.parse(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(stamp) ? `${stamp.replace(" ", "T")}Z` : stamp);
  if (!Number.isFinite(time)) return null;
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date(time));
}

/** Segundas-feiras das últimas `count` semanas, da mais antiga à atual. */
export function weekStarts(today: string, count = TREND_WEEKS) {
  const noon = Date.parse(`${today}T12:00:00Z`);
  const monday = noon - ((new Date(noon).getUTCDay() + 6) % 7) * DAY;
  return Array.from({ length: count }, (_, index) => new Date(monday - (count - 1 - index) * 7 * DAY).toISOString().slice(0, 10));
}

export type TrendRow = { day: string | null; teamId: number | null };

/** Quantos registros caem em cada semana; `teamId` null conta todos os times. */
export function countByWeek(rows: readonly TrendRow[], weeks: readonly string[], teamId: number | null = null) {
  const totals = weeks.map(() => 0);
  if (!weeks.length) return totals;
  const end = new Date(Date.parse(`${weeks[weeks.length - 1]}T12:00:00Z`) + 6 * DAY).toISOString().slice(0, 10);
  for (const row of rows) {
    if (!row.day || row.day < weeks[0] || row.day > end) continue;
    if (teamId !== null && row.teamId !== teamId) continue;
    let index = weeks.length - 1;
    while (index > 0 && row.day < weeks[index]) index -= 1;
    totals[index] += 1;
  }
  return totals;
}

export type TrendsPayload = {
  weeks: string[];
  teams: { id: number; name: string }[];
  opened: TrendRow[];
  resolved: TrendRow[];
  done: TrendRow[];
  activity: { key: string; kind: "task" | "ticket"; id: number; code: string; title: string; actor: string; text: string; at: string }[];
};
