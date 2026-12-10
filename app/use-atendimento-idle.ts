"use client";

// Descarrega a moldura do AtendeChat depois de 30 minutos fora do módulo, sem mensagem por enviar (ver app/atendechat-idle.ts).
import { useEffect, useRef } from "react";
import { idleLimitMs, IDLE_CHECK_MS, shouldUnload } from "./atendechat-idle";

export function useAtendimentoIdle({ active, mounted, dirty, unload }: { active: boolean; mounted: boolean; dirty: boolean; unload: () => void }) {
  const leftAt = useRef<number | null>(null);
  const dirtyRef = useRef(dirty);
  const unloadRef = useRef(unload);
  useEffect(() => { dirtyRef.current = dirty; unloadRef.current = unload; });

  // Marca a hora em que a pessoa saiu do módulo (e apaga ao voltar).
  useEffect(() => {
    if (!mounted || active) { leftAt.current = null; return; }
    if (leftAt.current === null) leftAt.current = Date.now();
  }, [active, mounted]);

  useEffect(() => {
    if (!mounted || active) return undefined;
    const limitMs = idleLimitMs(window.localStorage, process.env.NODE_ENV !== "production");
    const timer = window.setInterval(() => {
      if (shouldUnload({ leftAt: leftAt.current, now: Date.now(), dirty: dirtyRef.current, limitMs })) {
        leftAt.current = null;
        unloadRef.current();
      }
    }, Math.min(IDLE_CHECK_MS, Math.max(1000, limitMs / 4)));
    return () => window.clearInterval(timer);
  }, [active, mounted]);
}
