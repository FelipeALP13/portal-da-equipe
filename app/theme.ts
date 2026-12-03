// Tema claro/escuro: a escolha fica no navegador ("system" segue o Windows/celular).

export type ThemeChoice = "system" | "light" | "dark";
export const THEME_KEY = "portal.theme";

/** Visual do Portal: "classic" (padrão) ou "premium" (visual novo em teste). Guardado neste navegador; o antigo "glass" vira "premium". */
export type SkinChoice = "classic" | "premium";
export const SKIN_KEY = "portal.skin";
export const SKIN_EVENT = "portal-skin";

/** Composição em avaliação, dentro do visual novo: "atual" ou "nova" (menu, topo e Visão geral redesenhados). */
export type ComposeChoice = "atual" | "nova";
export const COMPOSE_KEY = "portal.compose";
/** Marca que este navegador abriu um link de comparação (?visao=…): o seletor fica à mão também no clássico. */
export const COMPARE_KEY = "portal.compare";

/** Roda no <head> antes de desenhar a página (sem piscar claro quando o tema é escuro). */
export const THEME_BOOT_SCRIPT = `(function(){try{var c=localStorage.getItem("${THEME_KEY}")||"system";var d=c==="dark"||(c==="system"&&window.matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.setAttribute("data-theme",d?"dark":"light");var v=new URLSearchParams(location.search).get("visao");if(v==="nova"||v==="atual"||v==="classico"){localStorage.setItem("${SKIN_KEY}",v==="classico"?"classic":"premium");if(v!=="classico")localStorage.setItem("${COMPOSE_KEY}",v);localStorage.setItem("${COMPARE_KEY}","1");}document.documentElement.setAttribute("data-compose",localStorage.getItem("${COMPOSE_KEY}")==="nova"?"nova":"atual");var s=localStorage.getItem("${SKIN_KEY}");document.documentElement.setAttribute("data-skin",s==="premium"||s==="glass"?"premium":"classic");}catch(e){}})();`;

export function readTheme(): ThemeChoice {
  try {
    const value = window.localStorage.getItem(THEME_KEY);
    return value === "light" || value === "dark" ? value : "system";
  } catch {
    return "system";
  }
}

export function applyTheme(choice: ThemeChoice) {
  const dark = choice === "dark" || (choice === "system" && window.matchMedia("(prefers-color-scheme: dark)").matches);
  document.documentElement.setAttribute("data-theme", dark ? "dark" : "light");
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", dark ? "#0d141f" : "#172a46");
}

export function saveTheme(choice: ThemeChoice) {
  try { window.localStorage.setItem(THEME_KEY, choice); } catch { /* sem armazenamento: vale até fechar */ }
  applyTheme(choice);
}

export function readSkin(): SkinChoice {
  try { const value = window.localStorage.getItem(SKIN_KEY);
    return value === "premium" || value === "glass" ? "premium" : "classic"; } catch { return "classic"; }
}

export function saveCompose(choice: ComposeChoice) {
  try { window.localStorage.setItem(COMPOSE_KEY, choice); } catch { /* sem armazenamento: vale até fechar */ }
  document.documentElement.setAttribute("data-compose", choice);
  window.dispatchEvent(new Event(SKIN_EVENT));
}

export function saveSkin(choice: SkinChoice) {
  try { window.localStorage.setItem(SKIN_KEY, choice); } catch { /* sem armazenamento: vale até fechar */ }
  document.documentElement.setAttribute("data-skin", choice);
  window.dispatchEvent(new Event(SKIN_EVENT));
}
