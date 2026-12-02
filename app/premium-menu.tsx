"use client";

// Navegação do visual novo: menu lateral aberto com nomes (recolhível) e, no celular, a barra de baixo.
// As telas e os contadores são os mesmos do menu clássico (SidebarNav); muda só a apresentação.
import { useSyncExternalStore, type ReactNode } from "react";
import LayoutDashboard from "lucide-react/icons/layout-dashboard";
import ListTodo from "lucide-react/icons/list-todo";
import LifeBuoy from "lucide-react/icons/life-buoy";
import MessagesSquare from "lucide-react/icons/messages-square";
import Menu from "lucide-react/icons/menu";
import PanelLeftClose from "lucide-react/icons/panel-left-close";
import PanelLeftOpen from "lucide-react/icons/panel-left-open";
import SidebarNav, { type NavCounts, type NavSection } from "./sidebar-nav";

const KEY = "portal.menu";
const EVENT = "portal-menu";
// Sem armazenamento (modo restrito), a escolha vale até fechar a aba.
let memory = false;

function read() {
  try { return window.localStorage.getItem(KEY) === "collapsed"; } catch { return memory; }
}

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  window.addEventListener("storage", onChange);
  return () => { window.removeEventListener(EVENT, onChange); window.removeEventListener("storage", onChange); };
}

/** Menu recolhido (só ícones)? A escolha fica guardada neste navegador. */
export function useMenuCollapsed(): [boolean, (value: boolean) => void] {
  const collapsed = useSyncExternalStore(subscribe, read, () => false);
  return [collapsed, (value: boolean) => {
    memory = value;
    try { window.localStorage.setItem(KEY, value ? "collapsed" : "open"); } catch { /* fica só na memória */ }
    window.dispatchEvent(new Event(EVENT));
  }];
}

export function PremiumMenu({ sections, activeKey, expanded, onToggle, brand, brandDetail, brandIcon, onHome }: {
  sections: NavSection[];
  activeKey: string;
  expanded: boolean;
  onToggle: () => void;
  brand: string;
  brandDetail?: string;
  brandIcon: ReactNode;
  onHome: () => void;
}) {
  return <>
    <button type="button" className="premium-brand" onClick={onHome} title="Ir para a Visão geral">
      <span className="premium-brand-mark" aria-hidden="true">{brandIcon}</span>
      <span className="premium-brand-copy"><strong>{brand}</strong>{brandDetail && <small>{brandDetail}</small>}</span>
    </button>
    <SidebarNav sections={sections} activeKey={activeKey} expanded={expanded} />
    <button type="button" className="premium-collapse" onClick={onToggle} aria-label={expanded ? "Recolher menu" : "Abrir menu com nomes"} title={expanded ? "Recolher menu" : "Abrir menu com nomes"}>
      {expanded ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}<span>Recolher menu</span>
    </button>
  </>;
}

/** Celular: os quatro destinos mais usados e "Menu" para o resto. */
export function BottomBar({ activeKey, counts, onGo, onMenu }: { activeKey: string; counts: NavCounts | null; onGo: (key: "hub" | "tasks" | "tickets" | "community") => void; onMenu: () => void }) {
  const items = [
    { key: "hub" as const, label: "Início", icon: <LayoutDashboard />, count: 0 },
    { key: "tasks" as const, label: "Demandas", icon: <ListTodo />, count: counts?.tasks ?? 0 },
    { key: "tickets" as const, label: "Chamados", icon: <LifeBuoy />, count: counts?.tickets ?? 0 },
    { key: "community" as const, label: "Chat", icon: <MessagesSquare />, count: counts?.chat ?? 0 },
  ];
  return <nav className="bottom-bar" aria-label="Atalhos">
    {items.map((item) => <button key={item.key} type="button" aria-current={activeKey === item.key ? "page" : undefined} onClick={() => onGo(item.key)}>
      <span className="bottom-bar-icon" aria-hidden="true">{item.icon}{item.count > 0 && <b>{item.count > 99 ? "99+" : item.count}</b>}</span>
      <span>{item.label}</span>
      {item.count > 0 && <span className="sr-only">, {item.count}</span>}
    </button>)}
    <button type="button" onClick={onMenu}><span className="bottom-bar-icon" aria-hidden="true"><Menu /></span><span>Menu</span></button>
  </nav>;
}
