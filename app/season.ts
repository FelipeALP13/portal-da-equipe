// Ambientação sazonal (Natal): regra pura que diz em qual fase do calendário o Portal está.
// Só visual: a fase vira o atributo `data-season` no <html> e os estilos de `season.css` partem dele.
// Os dias são sempre os de Brasília (America/Sao_Paulo), nunca os de UTC, para a virada acontecer à meia-noite daqui.

export type SeasonPhase = "advento" | "natal";
export type SeasonRange = { phase: SeasonPhase; from: string; to: string };
export type SeasonCycle = { id: string; ranges: SeasonRange[] };

export const SEASON_TIME_ZONE = "America/Sao_Paulo";

/**
 * Ciclos conhecidos. Datas inclusivas, no formato AAAA-MM-DD, em ordem.
 * Para o próximo Natal, acrescente um novo ciclo aqui depois de definir as datas: sem ciclo, o Portal fica no visual padrão.
 */
export const SEASON_CYCLES: SeasonCycle[] = [
  {
    id: "natal-2026",
    ranges: [
      { phase: "advento", from: "2026-11-29", to: "2026-12-23" },
      { phase: "natal", from: "2026-12-24", to: "2027-01-10" },
    ],
  },
];

/** Mensagem curta de cada fase (aparece no topo do painel em telas largas). */
export const SEASON_MESSAGES: Record<SeasonPhase, string> = {
  advento: "Entramos no clima de Natal",
  natal: "Boas festas!",
};

/** Dia (AAAA-MM-DD) em Brasília para um instante. O formato en-CA já sai na ordem ano-mês-dia. */
export function dayInSaoPaulo(date: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: SEASON_TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(date);
}

/** Fase para um dia AAAA-MM-DD. Como as datas têm ano completo, a virada de 31/12 para 01/01 não precisa de tratamento especial. */
export function seasonPhase(day: string, cycles: SeasonCycle[] = SEASON_CYCLES): SeasonPhase | null {
  for (const cycle of cycles) {
    for (const range of cycle.ranges) if (day >= range.from && day <= range.to) return range.phase;
  }
  return null;
}

/** Fase para um instante (use `new Date()`; nos testes, qualquer instante). */
export function currentSeason(date: Date = new Date(), cycles: SeasonCycle[] = SEASON_CYCLES): SeasonPhase | null {
  return seasonPhase(dayInSaoPaulo(date), cycles);
}

/** Coloca (ou tira) a fase no <html>. Devolve a fase aplicada. */
export function applySeason(root: { setAttribute(name: string, value: string): void; removeAttribute(name: string): void }, phase: SeasonPhase | null) {
  if (phase) root.setAttribute("data-season", phase);
  else root.removeAttribute("data-season");
  return phase;
}

/**
 * Roda no <head> antes de desenhar a página, como o script do tema: a fase já está no <html> no primeiro quadro,
 * sem piscar o visual padrão. É a mesma regra de `seasonPhase`, escrita em texto para rodar sem esperar o React.
 */
export function seasonBootScript(cycles: SeasonCycle[] = SEASON_CYCLES): string {
  const ranges = JSON.stringify(cycles.flatMap((cycle) => cycle.ranges));
  return `(function(){try{var d=new Intl.DateTimeFormat("en-CA",{timeZone:"${SEASON_TIME_ZONE}",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());var r=${ranges};var s="";for(var i=0;i<r.length;i++){if(d>=r[i].from&&d<=r[i].to){s=r[i].phase;break;}}var h=document.documentElement;if(s)h.setAttribute("data-season",s);else h.removeAttribute("data-season");}catch(e){}})();`;
}

export const SEASON_BOOT_SCRIPT = seasonBootScript();
