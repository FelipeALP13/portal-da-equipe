"use client";

import { useEffect, useState } from "react";
import Monitor from "lucide-react/icons/monitor";
import Moon from "lucide-react/icons/moon";
import Sun from "lucide-react/icons/sun";
import { applyTheme, readSkin, readTheme, saveSkin, saveTheme, type SkinChoice, type ThemeChoice } from "./theme";

const options: { value: ThemeChoice; label: string; icon: typeof Sun }[] = [
  { value: "light", label: "Claro", icon: Sun },
  { value: "dark", label: "Escuro", icon: Moon },
  { value: "system", label: "Automático", icon: Monitor },
];

const skins: { value: SkinChoice; label: string }[] = [
  { value: "classic", label: "Clássico" },
  { value: "premium", label: "Novo (teste)" },
];

/** Meu perfil: aparência do Portal neste navegador (claro ou escuro, e o visual clássico ou o novo em teste). */
export default function ThemePicker() {
  const [choice, setChoice] = useState<ThemeChoice>("system");
  const [skin, setSkin] = useState<SkinChoice>("classic");
  useEffect(() => { const timer = window.setTimeout(() => { setChoice(readTheme()); setSkin(readSkin()); }, 0); return () => window.clearTimeout(timer); }, []);
  return <>
    <div className="theme-picker full">
      <div><strong>Aparência</strong><small>Vale para este navegador. “Automático” segue o modo claro/escuro do computador ou celular.</small></div>
      <div className="theme-options" role="radiogroup" aria-label="Aparência">
        {options.map((option) => { const Icon = option.icon; return <button key={option.value} type="button" role="radio" aria-checked={choice === option.value} className={choice === option.value ? "active" : ""} onClick={() => { setChoice(option.value); saveTheme(option.value); }}><Icon size={15} /> {option.label}</button>; })}
      </div>
    </div>
    <div className="theme-picker full">
      <div><strong>Visual</strong><small>Teste do novo visual: vidro fosco, fonte Outfit e menu com menos telas. Vale para este navegador, e dá para voltar ao Clássico quando quiser.</small></div>
      <div className="theme-options" role="radiogroup" aria-label="Visual">
        {skins.map((option) => <button key={option.value} type="button" role="radio" aria-checked={skin === option.value} className={skin === option.value ? "active" : ""} onClick={() => { setSkin(option.value); saveSkin(option.value); }}>{option.label}</button>)}
      </div>
    </div>
  </>;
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
