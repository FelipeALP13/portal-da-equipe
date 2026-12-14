// Ambientação sazonal (Natal): regra pura que diz em qual fase do calendário o Portal está.
// Só visual: a fase vira o atributo `data-season` no <html> e os estilos de `season.css` partem dele.
// Os dias são sempre os de Brasília (America/Sao_Paulo), nunca os de UTC, para a virada acontecer à meia-noite daqui.

export type SeasonPhase = "advento" | "natal";
export type SeasonRange = { phase: SeasonPhase; from: string; to: string };
/** Recesso da equipe no ciclo: de `from` a `to` (inclusive) e volta em `back`; o suporte fica de plantão. */
export type SeasonRecess = { from: string; to: string; back: string };
export type SeasonCycle = { id: string; ranges: SeasonRange[]; recess?: SeasonRecess };

export const SEASON_TIME_ZONE = "America/Sao_Paulo";

/** Só o painel veste o tema completo (cores, menu, títulos); a tela de entrada ganha só as luzes e a mensagem e continua com as cores dela. */
export const SEASON_UI_PATH = "/painel";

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
    recess: { from: "2026-12-18", to: "2027-01-03", back: "2027-01-04" },
  },
];

const MS_DAY = 86_400_000;
/** Dias inteiros de um dia AAAA-MM-DD até outro (ao meio-dia UTC, sem efeito de horário de verão). */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T12:00:00Z`) - Date.parse(`${from}T12:00:00Z`)) / MS_DAY);
}
const daysText = (n: number, target: string) => (n === 1 ? `Falta 1 dia ${target}` : `Faltam ${n} dias ${target}`);

/**
 * Mensagem curta do dia (ao lado da data na Visão geral e na tela de entrada).
 * Advento: contagem para o Natal. Natal: véspera, dia, contagem para o ano novo, virada e "Feliz ANO!". Fora do ciclo: nada.
 */
export function seasonMessage(day: string, cycles: SeasonCycle[] = SEASON_CYCLES): string | null {
  const phase = seasonPhase(day, cycles);
  if (!phase) return null;
  const year = Number(day.slice(0, 4));
  const monthDay = day.slice(5);
  if (phase === "advento") return daysText(daysBetween(day, `${year}-12-25`), "para o Natal");
  if (monthDay === "12-24") return "Amanhã é Natal!";
  if (monthDay === "12-25") return "Feliz Natal!";
  if (monthDay === "12-31") return "Hoje é a virada do ano!";
  if (monthDay.startsWith("12-")) return daysText(daysBetween(day, `${year + 1}-01-01`), "para o ano novo");
  return `Feliz ${year}!`;
}

const dm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/** Aviso da Escala durante o recesso do ciclo (datas inclusivas): quando volta e que o suporte fica de plantão. Fora do recesso: nada. */
export function scheduleNotice(day: string, cycles: SeasonCycle[] = SEASON_CYCLES): string | null {
  for (const cycle of cycles) {
    const recess = cycle.recess;
    if (recess && day >= recess.from && day <= recess.to) return `Recesso da equipe de ${dm(recess.from)} a ${dm(recess.to)}, com retorno em ${dm(recess.back)}. Durante o recesso, o suporte fica de plantão para quem precisar: confira a escala.`;
  }
  return null;
}

/**
 * Aviso de boas festas (sino) que o Portal manda para a equipe toda uma vez: em 24/12 e em 31/12, dentro do ciclo.
 * A chave serve para não repetir (uma por ano e por aviso).
 */
export function seasonGreeting(day: string, cycles: SeasonCycle[] = SEASON_CYCLES): { key: string; text: (firstName: string) => string } | null {
  if (!seasonPhase(day, cycles)) return null;
  const year = day.slice(0, 4);
  if (day.slice(5) === "12-24") return { key: `season:natal:${year}`, text: (name) => `Boas festas, ${name}! 🎄 Que o Natal seja de descanso e alegria. Um abraço da equipe do Portal.` };
  if (day.slice(5) === "12-31") return { key: `season:ano-novo:${year}`, text: (name) => `Feliz ano novo, ${name}! 🎆 Obrigado por mais um ano de trabalho em equipe.` };
  return null;
}

/** Datas especiais do Calendário no Tempo do Natal (mês-dia). O tipo vira o enfeite; o nome vai na dica e no texto lido pelo leitor de tela. */
export type SeasonDayKind = "vespera" | "natal" | "virada" | "anonovo" | "reis" | "fim";
const SEASON_DAYS: Record<string, { kind: SeasonDayKind; label: string }> = {
  "12-24": { kind: "vespera", label: "Véspera de Natal" },
  "12-25": { kind: "natal", label: "Natal" },
  "12-31": { kind: "virada", label: "Véspera de Ano Novo" },
  "01-01": { kind: "anonovo", label: "Ano Novo" },
  "01-06": { kind: "reis", label: "Dia de Reis" },
  "01-10": { kind: "fim", label: "Último dia do Tempo do Natal" },
};

/** Enfeite do Calendário para um dia AAAA-MM-DD: só nas datas especiais dentro do ciclo (um 25/12 de outro ano não conta). */
export function seasonDayMark(day: string, cycles: SeasonCycle[] = SEASON_CYCLES): { kind: SeasonDayKind; label: string } | null {
  if (!seasonPhase(day, cycles)) return null;
  return SEASON_DAYS[day.slice(5)] ?? null;
}

/**
 * O que o Portal manda hoje de boas festas: nada fora de 24/12 e 31/12, nada antes das 7h (hora de Brasília, HH:MM),
 * e, nos dias certos, um aviso por pessoa com o primeiro nome. A chave deve ser reservada pelo chamador, para não repetir.
 */
export function seasonGreetingPlan(local: { day: string; time: string }, people: { id: number; name: string }[], cycles: SeasonCycle[] = SEASON_CYCLES): { key: string; rows: { memberId: number; body: string }[] } | null {
  const greeting = seasonGreeting(local.day, cycles);
  if (!greeting || local.time < "07:00") return null;
  return { key: greeting.key, rows: people.map((person) => ({ memberId: person.id, body: greeting.text(person.name.trim().split(/\s+/)[0] || "equipe") })) };
}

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

/** Onde o navegador guarda que a pessoa voltou ao visual padrão (vale só para o ciclo guardado, depois não vale mais). */
export const SEASON_OPTOUT_KEY = "portal.season.optout";

/** Identificador do ciclo que contém o dia (ex.: "natal-2026"), ou null fora de qualquer ciclo. */
export function seasonCycleId(day: string, cycles: SeasonCycle[] = SEASON_CYCLES): string | null {
  for (const cycle of cycles) if (cycle.ranges.some((range) => day >= range.from && day <= range.to)) return cycle.id;
  return null;
}

/**
 * Fase que deve estar valendo na tela: a do calendário, a menos que a pessoa tenha escolhido voltar ao visual padrão
 * neste ciclo. Um registro de ciclo antigo não vale para o ciclo atual e nunca mantém o tema depois do período.
 */
export function seasonActive(day: string, optout: string | null, cycles: SeasonCycle[] = SEASON_CYCLES): SeasonPhase | null {
  const phase = seasonPhase(day, cycles);
  if (!phase) return null;
  return optout && optout === seasonCycleId(day, cycles) ? null : phase;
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
  const ranges = JSON.stringify(cycles.flatMap((cycle) => cycle.ranges.map((range) => ({ id: cycle.id, phase: range.phase, from: range.from, to: range.to }))));
  // Tema único: durante o Natal (e se a pessoa não escolheu voltar ao padrão) o painel usa o modo claro do tema, qualquer que seja a escolha dela.
  // Fora disso, não mexe em nada (nem no atributo de claro/escuro).
  return `(function(){try{var d=new Intl.DateTimeFormat("en-CA",{timeZone:"${SEASON_TIME_ZONE}",year:"numeric",month:"2-digit",day:"2-digit"}).format(new Date());var r=${ranges};var s="",id="";for(var i=0;i<r.length;i++){if(d>=r[i].from&&d<=r[i].to){s=r[i].phase;id=r[i].id;break;}}var o=null;try{o=localStorage.getItem("${SEASON_OPTOUT_KEY}");}catch(e){}var h=document.documentElement;if(s&&o!==id){h.setAttribute("data-season",s);if(location.pathname.indexOf("${SEASON_UI_PATH}")===0){h.setAttribute("data-season-ui","1");h.setAttribute("data-theme","light");}else h.removeAttribute("data-season-ui");}else{h.removeAttribute("data-season");h.removeAttribute("data-season-ui");}}catch(e){}})();`;
}

export const SEASON_BOOT_SCRIPT = seasonBootScript();
