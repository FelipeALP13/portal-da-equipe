// Estado do tema de Natal no navegador: aplica a fase no <html>, deixa a pessoa voltar ao visual padrão (e escolher o Natal de novo)
// e devolve a escolha de claro/escuro dela quando o tema acaba. Nada daqui roda fora do navegador.
import { SEASON_OPTOUT_KEY, SEASON_UI_PATH, dayInSaoPaulo, seasonActive, seasonCycleId, type SeasonPhase } from "./season";
import { applyTheme, readTheme } from "./theme";

export const SEASON_EVENT = "portal:season";

export function readSeasonOptout(): string | null {
  try { return window.localStorage.getItem(SEASON_OPTOUT_KEY); } catch { return null; }
}

/** Fase valendo agora para esta pessoa (null = visual padrão). */
export function currentSeasonForMe(now: Date = new Date()): SeasonPhase | null {
  return seasonActive(dayInSaoPaulo(now), readSeasonOptout());
}

/**
 * Liga o Natal (on = true) ou volta ao visual padrão (on = false) neste ciclo. A escolha de claro/escuro da pessoa não é tocada aqui.
 * Fora do período não há o que guardar.
 */
export function setSeasonOn(on: boolean, now: Date = new Date()) {
  try {
    if (on) window.localStorage.removeItem(SEASON_OPTOUT_KEY);
    else {
      const id = seasonCycleId(dayInSaoPaulo(now));
      if (id) window.localStorage.setItem(SEASON_OPTOUT_KEY, id);
    }
  } catch { /* sem armazenamento: vale até recarregar */ }
  window.dispatchEvent(new Event(SEASON_EVENT));
}

/**
 * Põe o <html> no estado certo: com o Natal, a fase (e, no painel, o modo claro do tema); sem ele, sem fase e com a escolha de claro/escuro
 * da pessoa de volta (só quando o Natal tinha forçado o claro). Devolve a fase aplicada.
 */
export function syncSeasonDom(now: Date = new Date()): SeasonPhase | null {
  const root = document.documentElement;
  const phase = currentSeasonForMe(now);
  if (phase) {
    if (root.getAttribute("data-season") !== phase) root.setAttribute("data-season", phase);
    if (window.location.pathname.startsWith(SEASON_UI_PATH)) {
      if (!root.hasAttribute("data-season-ui")) root.setAttribute("data-season-ui", "1");
      if (root.getAttribute("data-theme") !== "light") root.setAttribute("data-theme", "light");
    }
  } else if (root.hasAttribute("data-season")) {
    root.removeAttribute("data-season");
    if (root.hasAttribute("data-season-ui")) { root.removeAttribute("data-season-ui"); applyTheme(readTheme()); }
  }
  return phase;
}
