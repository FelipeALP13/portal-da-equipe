"use client";

// Rota do módulo Atendimento (`#atendimento`), só deste módulo: o Portal troca de tela por estado e não tem endereço por tela.
// Entrar empilha `#atendimento`; voltar leva ao módulo anterior; recarregar a página com `#atendimento` reabre o módulo.
import { useEffect, useRef } from "react";

export const ATENDIMENTO_HASH = "#atendimento";

export function useAtendimentoRoute({ tab, enabled, open, leave }: { tab: string; enabled: boolean; open: () => void; leave: (previous: string) => void }) {
  const previous = useRef("hub");
  const openRef = useRef(open);
  const leaveRef = useRef(leave);
  useEffect(() => { openRef.current = open; leaveRef.current = leave; });
  const started = useRef(false);

  // Guarda de onde a pessoa veio, para o "voltar".
  useEffect(() => { if (tab !== "atendimento") previous.current = tab; }, [tab]);

  // Entrar empilha o endereço; sair (por qualquer caminho do menu) tira o `#atendimento` sem empilhar nada.
  // Na abertura da página o endereço é preservado até o módulo ser reaberto (`started`); senão a limpeza apagaria o hash antes da leitura.
  useEffect(() => {
    if (tab === "atendimento") {
      if (window.location.hash !== ATENDIMENTO_HASH) window.history.pushState({ atendimento: true }, "", ATENDIMENTO_HASH);
    } else if (started.current && window.location.hash === ATENDIMENTO_HASH) {
      window.history.replaceState(null, "", `${window.location.pathname}${window.location.search}`);
    }
  }, [tab]);

  // Página aberta com `#atendimento`: abre o módulo (uma vez) assim que a pessoa puder vê-lo.
  useEffect(() => {
    if (!enabled || started.current) return;
    started.current = true;
    if (window.location.hash === ATENDIMENTO_HASH) openRef.current();
  }, [enabled]);

  // Voltar e avançar do navegador, só para este módulo.
  useEffect(() => {
    const onPop = () => {
      const inside = window.location.hash === ATENDIMENTO_HASH;
      if (inside && enabled) openRef.current();
      else if (!inside) leaveRef.current(previous.current);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [enabled]);
}
