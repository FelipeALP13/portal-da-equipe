"use client";

// O item Planejamento Anual aparece para administradores e líderes de time, com o módulo ligado.
// Quem é administrador não precisa perguntar; os demais perguntam uma vez ao servidor.
import { useEffect, useState } from "react";
import { useModules } from "./modules-context";

export function useYearPlanAccess(isAdmin: boolean, ready: boolean) {
  const { modules } = useModules();
  const [leads, setLeads] = useState(false);
  useEffect(() => {
    if (!ready || isAdmin || !modules.planning) return;
    let cancelled = false;
    fetch("/api/modules", { cache: "no-store" })
      .then((response) => (response.ok ? response.json() as Promise<{ canViewPlanning?: boolean }> : null))
      .then((data) => { if (!cancelled) setLeads(Boolean(data?.canViewPlanning)); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [isAdmin, ready, modules.planning]);
  return modules.planning && (isAdmin || leads);
}
