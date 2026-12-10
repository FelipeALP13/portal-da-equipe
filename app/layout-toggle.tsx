"use client";

// Alternar entre cartões e lista (como Lista / Quadro em Demandas). A escolha fica guardada no navegador.
import { useEffect, useState } from "react";
import LayoutGrid from "lucide-react/icons/layout-grid";
import LayoutList from "lucide-react/icons/layout-list";
import { NavTabs } from "./nav-tabs";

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
  return <NavTabs mode="choice" className="tasks-view-toggle" label={label} value={value} onChange={onChange} iconOnlyOnMobile items={[{ key: "cards", label: "Cartões", icon: <LayoutGrid size={15} /> }, { key: "list", label: "Lista", icon: <LayoutList size={15} /> }]} />;
}
