"use client";

// Menu enxuto (visual novo): telas que dividiam o menu viram uma entrada só, com esta faixa de abas no topo para
// alternar entre elas. As telas e os links por baixo não mudam: cada aba abre a mesma tela de sempre.
import { MERGED_GROUPS, type MergedTab } from "./section-groups";
import { NavTabs } from "./nav-tabs";

export function SectionTabs({ tab, onGo }: { tab: string; onGo: (tab: MergedTab) => void }) {
  const group = MERGED_GROUPS.find((entry) => entry.tabs.some((item) => item.tab === tab));
  if (!group) return null;
  return <NavTabs mode="page" className="section-tabs" label={group.label} value={tab as MergedTab} onChange={onGo} items={group.tabs.map((item) => ({ key: item.tab, label: item.label }))} />;
}
