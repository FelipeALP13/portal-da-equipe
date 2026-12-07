"use client";

// Seletor para comparar as aparências lado a lado durante a avaliação da composição nova.
// Aparece no visual novo e para quem abriu um link ?visao=…; quem usa o clássico não vê nada.
import { saveCompose, saveSkin } from "./theme";
import { useCompareFlag, useCompose, useSkin } from "./use-skin";

/** `inMenu`: no celular o seletor fica na gaveta do menu (no topo não cabe). */
export default function CompareSwitch({ inMenu = false }: { inMenu?: boolean }) {
  const skin = useSkin();
  const compose = useCompose();
  const flagged = useCompareFlag();
  if (skin !== "premium" && !flagged) return null;

  const current = skin !== "premium" ? "classico" : compose;
  const options = [
    { key: "classico", label: "Clássico", pick: () => saveSkin("classic") },
    { key: "atual", label: "Atual", pick: () => { saveCompose("atual"); saveSkin("premium"); } },
    { key: "nova", label: "Nova", pick: () => { saveCompose("nova"); saveSkin("premium"); } },
  ];

  return <div className={`compare-switch ${inMenu ? "in-menu" : "in-top"}`} role="group" aria-label="Comparar aparências">
    <span aria-hidden="true">Comparar</span>
    {options.map((option) => <button key={option.key} type="button" aria-pressed={current === option.key} onClick={option.pick}>{option.label}</button>)}
    <select aria-label="Comparar aparências" value={current} onChange={(event) => options.find((option) => option.key === event.target.value)?.pick()}>
      {options.map((option) => <option key={option.key} value={option.key}>{option.label}</option>)}
    </select>
  </div>;
}
