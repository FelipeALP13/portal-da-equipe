"use client";

// Dados dos gráficos e da atividade recente da Visão geral. Uma consulta ao abrir a tela, guardada por
// 5 minutos: ir e voltar não gasta requisição de novo, e nada se atualiza sozinho.
import { useCallback, useEffect, useState } from "react";
import { type TrendsPayload } from "./trends";

const CACHE_MS = 5 * 60 * 1000;
let cache: { at: number; data: TrendsPayload } | null = null;

function when(stamp: string) {
  const time = Date.parse(stamp.includes("T") ? stamp : `${stamp.replace(" ", "T")}Z`);
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(new Date(time));
}

/** Dados dos gráficos, com a guarda de 5 minutos. */
export function useTrends() {
  const [data, setData] = useState<TrendsPayload | null>(() => (cache && Date.now() - cache.at < CACHE_MS ? cache.data : null));
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/trends", { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      const json = await response.json() as TrendsPayload;
      cache = { at: Date.now(), data: json };
      setData(json);
      setError(false);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    if (data) return;
    const first = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(first);
  }, [data, load]);

  return { data, error, load };
}

export { when };
