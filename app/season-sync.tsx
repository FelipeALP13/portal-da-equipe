"use client";

// Mantém a fase sazonal certa com o Portal aberto: confere de novo ao voltar para a aba e a cada 10 minutos,
// para a virada de dia (meia-noite de Brasília) valer sem recarregar a página. Só lê o relógio; não faz requisição.
import { useEffect } from "react";
import { applySeason, currentSeason } from "./season";

export default function SeasonSync() {
  useEffect(() => {
    const sync = () => { applySeason(document.documentElement, currentSeason()); };
    sync();
    const timer = window.setInterval(sync, 10 * 60 * 1000);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("focus", sync);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", sync); window.removeEventListener("focus", sync); };
  }, []);
  return null;
}
