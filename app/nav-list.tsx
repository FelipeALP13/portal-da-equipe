"use client";

// Lista vertical de itens de navegação (Administração, Meu perfil). O desenho está em app/nav.css (`.nav-item`).
// Menus suspensos (⋯ Mais, minha conta) usam as mesmas classes direto, porque têm a própria lógica de abrir e fechar.
import type { ReactNode } from "react";

export type NavListItem<K extends string> = { key: K; label: string; hint?: string; icon?: ReactNode };
export type NavListGroup<K extends string> = { title?: string; items: readonly NavListItem<K>[] };

export function NavList<K extends string>({ groups, value, onChange, label, tone = "default", className = "", activeRef }: {
  groups: readonly NavListGroup<K>[];
  value: K;
  onChange: (key: K) => void;
  label: string;
  /** "on-brand": lista sobre fundo azul. */
  tone?: "default" | "on-brand";
  /** Classe de posição da tela (ex.: `admin-nav`); o visual continua o do padrão. */
  className?: string;
  /** Recebe o botão do item atual (para rolar até ele). */
  activeRef?: (button: HTMLButtonElement | null) => void;
}) {
  return <nav className={`nav-list ${tone === "on-brand" ? "on-brand" : ""} ${className}`.replace(/\s+/g, " ").trim()} aria-label={label}>
    {groups.map((group, index) => <div className="nav-group" key={group.title ?? index}>
      {group.title && <small className="nav-list-title">{group.title}</small>}
      {group.items.map((item) => <button key={item.key} type="button" className="nav-item" aria-current={item.key === value ? "page" : undefined} ref={item.key === value ? activeRef : undefined} onClick={() => onChange(item.key)}>
        {item.icon}{item.hint ? <span><strong>{item.label}</strong><small>{item.hint}</small></span> : <span>{item.label}</span>}
      </button>)}
    </div>)}
  </nav>;
}
