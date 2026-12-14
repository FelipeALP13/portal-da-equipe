"use client";

// Navegação do visual novo: menu lateral aberto com nomes (recolhível) e, no celular, a barra de baixo.
// As telas e os contadores são os mesmos do menu clássico (SidebarNav); muda só a apresentação.
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import LogOut from "lucide-react/icons/log-out";
import UserRound from "lucide-react/icons/user-round";
import CircleHelp from "lucide-react/icons/circle-help";
import Sun from "lucide-react/icons/sun";
import Moon from "lucide-react/icons/moon";
import Monitor from "lucide-react/icons/monitor";
import { applyTheme, readTheme, saveTheme, type ThemeChoice } from "./theme";
import LayoutDashboard from "lucide-react/icons/layout-dashboard";
import ListTodo from "lucide-react/icons/list-todo";
import LifeBuoy from "lucide-react/icons/life-buoy";
import MessagesSquare from "lucide-react/icons/messages-square";
import Menu from "lucide-react/icons/menu";
import PanelLeftClose from "lucide-react/icons/panel-left-close";
import PanelLeftOpen from "lucide-react/icons/panel-left-open";
import SidebarNav, { type NavCounts, type NavSection } from "./sidebar-nav";
import { NavTabs } from "./nav-tabs";
import Snowflake from "lucide-react/icons/snowflake";
import { setSeasonOn } from "./season-state";
import { useSeason } from "./use-season";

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

export function PremiumMenu({ sections, activeKey, expanded, onToggle, brand, brandDetail, brandIcon, onHome, user, onProfile }: {
  sections: NavSection[];
  activeKey: string;
  expanded: boolean;
  onToggle: () => void;
  brand: string;
  brandDetail?: string;
  brandIcon: ReactNode;
  onHome: () => void;
  user: { name: string; role: string; avatar: ReactNode } | null;
  onProfile: () => void;
}) {
  // Menu recolhido: o nome do item aparece ao lado, com o mouse ou com o teclado.
  const [hint, setHint] = useState<{ text: string; top: number; left: number } | null>(null);
  // Em telas baixas o menu rola: a tela aberta sempre fica à vista.
  const body = useRef<HTMLDivElement>(null);
  useEffect(() => {
    body.current?.querySelector<HTMLElement>(".sidebar-nav button.active")?.scrollIntoView({ block: "nearest" });
  }, [activeKey]);
  const show = (target: EventTarget) => {
    const button = expanded ? null : (target as HTMLElement).closest<HTMLElement>("button");
    const text = button?.querySelector(".nav-label, .premium-user-name")?.textContent ?? button?.dataset.hint;
    if (!button || !text) { setHint(null); return; }
    const box = button.getBoundingClientRect();
    setHint({ text, top: box.top + box.height / 2, left: box.right + 10 });
  };
  return <div ref={body} className="premium-menu-body" onPointerOver={(event) => show(event.target)} onPointerLeave={() => setHint(null)} onFocus={(event) => show(event.target)} onBlur={() => setHint(null)} onClick={() => setHint(null)}>
    <button type="button" className="premium-brand" onClick={onHome} title="Ir para a Visão geral">
      <span className="premium-brand-mark" aria-hidden="true">{brandIcon}</span>
      <span className="premium-brand-copy"><strong>{brand}</strong>{brandDetail && <small>{brandDetail}</small>}</span>
    </button>
    <SidebarNav sections={sections} activeKey={activeKey} expanded={expanded} nativeHints={false} />
    <button type="button" className="premium-collapse" onClick={onToggle} aria-label={expanded ? "Recolher menu" : "Abrir menu com nomes"} data-hint="Abrir menu com nomes">
      {expanded ? <PanelLeftClose size={18} /> : <PanelLeftOpen size={18} />}<span>Recolher menu</span>
    </button>
    {user && <button type="button" className="premium-user" onClick={onProfile} aria-label={`Meu perfil: ${user.name}`}>
      <span className="premium-user-avatar" aria-hidden="true">{user.avatar}</span>
      <span className="premium-user-copy"><strong className="premium-user-name">{user.name}</strong><small>{user.role}</small></span>
    </button>}
    {hint && !expanded && <span className="premium-hint" role="tooltip" style={{ top: hint.top, left: hint.left }}>{hint.text}</span>}
  </div>;
}

const THEMES: { value: ThemeChoice; label: string; icon: ReactNode }[] = [
  { value: "light", label: "Claro", icon: <Sun size={15} /> },
  { value: "dark", label: "Escuro", icon: <Moon size={15} /> },
  { value: "system", label: "Do aparelho", icon: <Monitor size={15} /> },
];

/** Foto no topo: perfil, tema, ajuda e sair. Fecha com Esc ou clicando fora. */
export function UserMenu({ name, role, avatar, onProfile, onHelp, onLogout }: { name: string; role: string; avatar: ReactNode; onProfile: () => void; onHelp: () => void; onLogout: () => void }) {
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState<ThemeChoice>("system");
  // Natal: opção extra só de 29/11 a 10/01. O visual padrão (Claro, Escuro ou Do aparelho) é a volta.
  const season = useSeason();
  const root = useRef<HTMLSpanElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const escape = (event: KeyboardEvent) => { if (event.key === "Escape") { setOpen(false); trigger.current?.focus(); } };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); document.removeEventListener("keydown", escape); };
  }, [open]);

  const pick = (action: () => void) => () => { setOpen(false); action(); };
  return <span className="topbar-account" ref={root}>
    <button ref={trigger} type="button" className="topbar-avatar" aria-haspopup="dialog" aria-expanded={open} aria-label="Abrir meu menu" title={`${name} · ${role}`}
      onClick={() => { setTheme(readTheme()); setOpen((value) => !value); }}>{avatar}<span className="topbar-who" aria-hidden="true"><b>{name.split(" ")[0]}</b><small>{role}</small></span></button>
    {open && <div className="user-menu nav-list nav-menu" role="dialog" aria-label="Minha conta">
      <p><strong>{name}</strong><small>{role}</small></p>
      <button type="button" className="nav-item" onClick={pick(onProfile)}><UserRound size={16} /> Meu perfil</button>
      <NavTabs mode="choice" className="user-menu-themes" label="Tema" value={season.enabled ? "natal" : theme} onChange={(value) => { if (value === "natal") { setSeasonOn(true); return; } if (season.phase) setSeasonOn(false); saveTheme(value as ThemeChoice); applyTheme(value as ThemeChoice); setTheme(value as ThemeChoice); }} items={[...THEMES.map((item) => ({ key: item.value as string, label: item.label, icon: item.icon })), ...(season.phase ? [{ key: "natal", label: "Natal", icon: <Snowflake size={15} /> }] : [])]} />
      <button type="button" className="nav-item" onClick={pick(onHelp)}><CircleHelp size={16} /> Ajuda</button>
      <button type="button" className="nav-item danger" onClick={pick(onLogout)}><LogOut size={16} /> Sair do sistema</button>
    </div>}
  </span>;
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
