"use client";

// Alternar entre cartões e lista (como Lista / Quadro em Demandas). A escolha fica guardada no navegador.
import { useEffect, useState } from "react";
import LayoutGrid from "lucide-react/icons/layout-grid";
import LayoutList from "lucide-react/icons/layout-list";

export type ListLayout = "cards" | "list";

export function useStoredLayout(key: string, fallback: ListLayout): [ListLayout, (next: ListLayout) => void] {
  const [layout, setLayout] = useState<ListLayout>(fallback);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try { const saved = window.localStorage.getItem(key); if (saved === "cards" || saved === "list") setLayout(saved); } catch { /* sem armazenamento */ }
    }, 0);
    return () => window.clearTimeout(timer);
  }, [key]);
  const save = (next: ListLayout) => {
    setLayout(next);
    try { window.localStorage.setItem(key, next); } catch { /* vale até fechar */ }
  };
  return [layout, save];
}

export function LayoutToggle({ value, onChange, label = "Como mostrar" }: { value: ListLayout; onChange: (next: ListLayout) => void; label?: string }) {
  return <div className="tasks-view-toggle" role="group" aria-label={label}>
    <button type="button" className={value === "cards" ? "active" : ""} aria-pressed={value === "cards"} onClick={() => onChange("cards")}><LayoutGrid size={15} /><span>Cartões</span></button>
    <button type="button" className={value === "list" ? "active" : ""} aria-pressed={value === "list"} onClick={() => onChange("list")}><LayoutList size={15} /><span>Lista</span></button>
  </div>;
}
