"use client";

// Menu enxuto (visual novo): telas que dividiam o menu viram uma entrada só, com esta faixa de abas no topo para
// alternar entre elas. As telas e os links por baixo não mudam: cada aba abre a mesma tela de sempre.
import { MERGED_GROUPS, type MergedTab } from "./section-groups";

export function SectionTabs({ tab, onGo }: { tab: string; onGo: (tab: MergedTab) => void }) {
  const group = MERGED_GROUPS.find((entry) => entry.tabs.some((item) => item.tab === tab));
  if (!group) return null;
  return <nav className="section-tabs" aria-label={group.label}>
    {group.tabs.map((item) => <button key={item.tab} type="button" aria-current={item.tab === tab ? "page" : undefined} onClick={() => { if (item.tab !== tab) onGo(item.tab); }}>{item.label}</button>)}
  </nav>;
}
