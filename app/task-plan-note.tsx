"use client";

// Na demanda: diz de quais iniciativas do Planejamento Anual ela faz parte (só para quem vê o planejamento).
import { useEffect, useState } from "react";
import Target from "lucide-react/icons/target";
import { useModules } from "./modules-context";

type Item = { year: number; objective: string; initiative: string };

export default function TaskPlanNote({ taskId }: { taskId: number }) {
  const { modules } = useModules();
  const [result, setResult] = useState<{ taskId: number; items: Item[] } | null>(null);
  useEffect(() => {
    if (!modules.planning) return;
    let cancelled = false;
    fetch(`/api/planning?taskId=${taskId}`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() as Promise<{ items?: Item[] }> : null))
      .then((data) => { if (!cancelled) setResult({ taskId, items: data?.items ?? [] }); })
      .catch(() => undefined);
    return () => { cancelled = true; };
  }, [taskId, modules.planning]);
  const items = modules.planning && result?.taskId === taskId ? result.items : [];
  if (!items.length) return null;
  return <ul className="task-plan-note" aria-label="Planejamento Anual">{items.map((item, index) => <li key={index}><Target size={14} aria-hidden="true" /><span>Faz parte do plano de {item.year}: <strong>{item.initiative}</strong> <small>({item.objective})</small></span></li>)}</ul>;
}
