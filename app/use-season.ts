// Fase do Natal no navegador, para os pedaços de tela que mudam de texto (mensagem do dia, fundo de conversa, avisos).
// Começa "desligado" e lê o relógio logo depois de desenhar, então o servidor e o navegador sempre concordam no primeiro quadro.
// Confere de novo ao voltar para a aba, a cada 10 minutos e quando a pessoa escolhe o Natal ou o visual padrão.
//  - phase: a fase do calendário (existe mesmo que a pessoa tenha voltado ao visual padrão, para a opção "Natal" aparecer no seletor);
//  - enabled: o tema está valendo para esta pessoa (período + não voltou ao padrão). Os enfeites seguem este.
import { useEffect, useState } from "react";
import { dayInSaoPaulo, seasonActive, seasonMessage, seasonPhase, type SeasonPhase } from "./season";
import { SEASON_EVENT, readSeasonOptout } from "./season-state";

export type SeasonState = { phase: SeasonPhase | null; enabled: boolean; day: string; message: string | null };
const OFF: SeasonState = { phase: null, enabled: false, day: "", message: null };

export function useSeason(): SeasonState {
  const [state, setState] = useState<SeasonState>(OFF);
  useEffect(() => {
    const read = () => {
      const day = dayInSaoPaulo(new Date());
      const phase = seasonPhase(day);
      const enabled = seasonActive(day, readSeasonOptout()) !== null;
      setState((before) => (before.day === day && before.phase === phase && before.enabled === enabled ? before : { phase, enabled, day, message: enabled ? seasonMessage(day) : null }));
    };
    const first = window.setTimeout(read, 0);
    const timer = window.setInterval(read, 10 * 60 * 1000);
    document.addEventListener("visibilitychange", read);
    window.addEventListener("focus", read);
    window.addEventListener(SEASON_EVENT, read);
    window.addEventListener("storage", read);
    return () => { window.clearTimeout(first); window.clearInterval(timer); document.removeEventListener("visibilitychange", read); window.removeEventListener("focus", read); window.removeEventListener(SEASON_EVENT, read); window.removeEventListener("storage", read); };
  }, []);
  return state;
}
