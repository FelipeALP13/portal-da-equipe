"use client";

// Abas e escolhas em cápsula: o único componente para isso. O desenho está em app/nav.css (`.nav-tabs`).
// - "tabs": abas de uma tela (role tablist); - "choice": escolha entre opções, como Lista/Quadro (grupo de botões);
// - "page": navegação entre páginas (nav, marca a atual com aria-current).
import type { ReactNode } from "react";

export type NavTabItem<K extends string | number> = {
  key: K;
  label: string;
  icon?: ReactNode;
  /** Número ao lado do nome (some se for nulo). */
  count?: number | string | null;
  countTitle?: string;
  title?: string;
  disabled?: boolean;
};

export function NavTabs<K extends string | number>({ items, value, onChange, label, mode = "tabs", className = "", iconOnlyOnMobile = false, activeRef }: {
  items: readonly NavTabItem<K>[];
  value: K | null;
  onChange: (key: K) => void;
  label: string;
  mode?: "tabs" | "choice" | "page";
  /** Classe de posição da tela (ex.: `ticket-origins`); o visual continua o do padrão. */
  className?: string;
  /** No celular mostra só o ícone (como Lista/Quadro). */
  iconOnlyOnMobile?: boolean;
  /** Recebe o botão da aba ativa (para rolar até ela). */
  activeRef?: (button: HTMLButtonElement | null) => void;
}) {
  const buttons = items.map((item) => {
    const selected = item.key === value;
    const props = mode === "tabs" ? { role: "tab", "aria-selected": selected } : mode === "page" ? { "aria-current": selected ? ("page" as const) : undefined } : { "aria-pressed": selected };
    return <button key={item.key} type="button" ref={selected ? activeRef : undefined} {...props} className={selected ? "active" : ""} title={item.title} disabled={item.disabled} onClick={() => { if (!selected) onChange(item.key); }}>
      {item.icon}{iconOnlyOnMobile ? <span>{item.label}</span> : item.label}
      {item.count != null && <b title={item.countTitle}>{item.count}</b>}
    </button>;
  });
  const classes = `nav-tabs ${className}`.trim();
  return mode === "page"
    ? <nav className={classes} aria-label={label}>{buttons}</nav>
    : <div className={classes} role={mode === "tabs" ? "tablist" : "group"} aria-label={label}>{buttons}</div>;
}
