"use client";

import { useEffect, useState } from "react";
import Monitor from "lucide-react/icons/monitor";
import Moon from "lucide-react/icons/moon";
import Sun from "lucide-react/icons/sun";
import Snowflake from "lucide-react/icons/snowflake";
import { setSeasonOn } from "./season-state";
import { useSeason } from "./use-season";
import { applyTheme, readTheme, saveTheme, type ThemeChoice } from "./theme";

const options: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Claro", icon: Sun },
  { value: "dark", label: "Escuro", icon: Moon },
  { value: "system", label: "Automático", icon: Monitor },
];

/** Meu perfil: tema claro ou escuro neste navegador e, de 29/11 a 10/01, o tema de Natal (para voltar ao visual padrão, escolha Claro, Escuro ou Automático). */
export default function ThemePicker() {
  const [choice, setChoice] = useState<ThemeChoice>("system");
  const season = useSeason();
  const current: ThemeChoice | "natal" = season.enabled ? "natal" : choice;
  useEffect(() => { const timer = window.setTimeout(() => { setChoice(readTheme()); }, 0); return () => window.clearTimeout(timer); }, []);
  return <div className="theme-picker full">
    <div><strong>Aparência</strong><small>Vale para este navegador. “Automático” segue o modo claro/escuro do computador ou celular.{season.phase ? " O tema Natal vai de 29/11 a 10/01; para voltar ao visual padrão, escolha Claro, Escuro ou Automático." : ""}</small></div>
    <div className="theme-options" role="radiogroup" aria-label="Aparência">
      {options.map((option) => { const Icon = option.icon; return <button key={option.value} type="button" role="radio" aria-checked={current === option.value} className={current === option.value ? "active" : ""} onClick={() => { if (season.phase) setSeasonOn(false); setChoice(option.value); saveTheme(option.value); }}><Icon size={15} /> {option.label}</button>; })}
      {season.phase && <button type="button" role="radio" aria-checked={current === "natal"} className={current === "natal" ? "active" : ""} onClick={() => setSeasonOn(true)}><Snowflake size={15} /> Natal</button>}
    </div>
  </div>;
}

/** Reaplica o tema salvo ao montar (se a página for montada só no navegador, o script do <head> não roda)
 *  e acompanha a troca de claro/escuro do sistema quando a escolha é "Automático". */
export function useSystemThemeSync() {
  useEffect(() => {
    applyTheme(readTheme());
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => { if (readTheme() === "system") applyTheme("system"); };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);
}
