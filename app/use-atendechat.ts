"use client";

// Endereço do AtendeChat para quem pode ver o item "Atendimento" no menu (vazio para os demais) e a origem que o ambiente
// libera para ele abrir dentro do Portal (entrega 3.2).
import { useCallback, useEffect, useState } from "react";

export function useAtendechat(enabled: boolean) {
  const [config, setConfig] = useState({ url: "", frameOrigin: "" });
  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/atendechat", { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json() as { enabled?: boolean; url?: string; frameOrigin?: string };
      setConfig({ url: data.enabled && data.url ? data.url : "", frameOrigin: data.frameOrigin ?? "" });
    } catch { /* sem conexão: o item some até a próxima carga */ }
  }, []);
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setTimeout(() => { void load(); }, 1200);
    window.addEventListener(ATENDECHAT_CHANGED, load);
    return () => { window.clearTimeout(timer); window.removeEventListener(ATENDECHAT_CHANGED, load); };
  }, [enabled, load]);
  return config;
}

/** Disparado pela Administração quando o endereço ou o acesso muda: o menu atualiza na hora. */
export const ATENDECHAT_CHANGED = "atendechat-changed";

/** Registra na auditoria que a pessoa abriu o Atendimento (dentro do Portal). Nada do Portal vai para o AtendeChat por aqui. */
export function recordAtendechatOpen() {
  void fetch("/api/atendechat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "open" }), keepalive: true }).catch(() => undefined);
}
