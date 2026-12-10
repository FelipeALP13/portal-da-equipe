"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from "react";
import { frameAllow, frameOrigin as cleanOrigin, frameUrlAllowed, FRAME_SANDBOX } from "./atendechat-headers";
import { logoutMessage, parseFrameMessage, ssoMessage, isSsoCode } from "./atendechat-bridge";
import { EXCHANGE_TIMEOUT_MS, frameReducer, INITIAL_FRAME, MIN_CODE_INTERVAL_MS, READY_TIMEOUT_MS, showsOverlay } from "./atendechat-frame-state";

/**
 * AtendeChat dentro do Portal (moldura isolada). O Portal só entrega um código de uso único por `postMessage`
 * (origem de destino explícita); a moldura troca o código por uma sessão e o token nunca chega ao Portal.
 * Fica montada mesmo escondida (quem usa esconde o bloco), para manter o que a pessoa digitou e a conexão.
 */

// Logout do Portal: avisa a moldura (e espera um instante a resposta) antes de sair, para ela encerrar a própria sessão.
let logoutHandler: (() => Promise<void>) | null = null;
export async function requestFrameLogout() {
  if (logoutHandler) await logoutHandler();
}

/** Endereço da moldura: o salvo pelo administrador com `?embed=1` (modo embutido do AtendeChat). */
export function frameSrc(savedUrl: string) {
  const url = new URL(savedUrl);
  url.hash = "";
  url.searchParams.set("embed", "1");
  return url.toString();
}

export function AtendechatFrame({ url, frameOrigin, onDirtyChange }: { url: string; frameOrigin: string; onDirtyChange?: (dirty: boolean) => void }) {
  const origin = cleanOrigin(frameOrigin);
  const allowed = frameUrlAllowed(url, origin);
  const src = useMemo(() => (allowed ? frameSrc(url) : ""), [allowed, url]);
  const [state, dispatch] = useReducer(frameReducer, INITIAL_FRAME);
  const [attempt, setAttempt] = useState(0);
  const frameRef = useRef<HTMLIFrameElement | null>(null);
  const statusRef = useRef(state.status);
  useEffect(() => { statusRef.current = state.status; }, [state.status]);
  const lastCode = useRef(0);
  const expiredWaiters = useRef<(() => void)[]>([]);
  const dirtyRef = useRef(onDirtyChange);
  useEffect(() => { dirtyRef.current = onDirtyChange; });
  // Ao sair do ar (descarga), nada mais fica por enviar.
  useEffect(() => () => dirtyRef.current?.(false), []);

  const post = useCallback((message: unknown) => {
    const target = frameRef.current?.contentWindow;
    if (!target || !origin) return false;
    target.postMessage(message, origin);
    return true;
  }, [origin]);

  // Pede um código ao servidor do Portal e o entrega à moldura. Um por vez e com intervalo mínimo.
  const deliverCode = useCallback(async () => {
    if (Date.now() - lastCode.current < MIN_CODE_INTERVAL_MS) return;
    lastCode.current = Date.now();
    try {
      const response = await fetch("/api/atendechat/sso", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      const data = await response.json().catch(() => ({})) as { code?: string; error?: string };
      if (!response.ok || !isSsoCode(data.code)) {
        dispatch({ type: "code_denied", message: data.error || "Não foi possível abrir o AtendeChat agora." });
        return;
      }
      if (post(ssoMessage(data.code))) dispatch({ type: "code_sent" });
    } catch {
      dispatch({ type: "code_denied", message: "Não foi possível falar com o Portal. Confira sua conexão e tente de novo." });
    }
  }, [post]);

  useEffect(() => { if (allowed) dispatch({ type: "open" }); }, [allowed]);

  useEffect(() => {
    const listener = (event: MessageEvent) => {
      const message = parseFrameMessage({ origin: event.origin, source: event.source, data: event.data }, { origin, source: frameRef.current?.contentWindow ?? null });
      if (!message) return;
      if (message.type === "atd:ready") {
        const busy = statusRef.current === "requesting" || statusRef.current === "exchanging";
        dispatch({ type: "ready" });
        if (!busy) void deliverCode();
        return;
      }
      if (message.type === "atd:dirty") { dirtyRef.current?.(message.dirty); return; }
      dispatch({ type: "session", state: message.state, reason: message.reason });
      if (message.state === "expired") { expiredWaiters.current.splice(0).forEach((resolve) => resolve()); }
    };
    window.addEventListener("message", listener);
    return () => window.removeEventListener("message", listener);
  }, [origin, deliverCode]);

  // Sem resposta da moldura ou da troca: falha do Portal, com botão para tentar de novo.
  useEffect(() => {
    const wait = state.status === "loading" ? READY_TIMEOUT_MS : state.status === "exchanging" ? EXCHANGE_TIMEOUT_MS : 0;
    if (!wait) return undefined;
    const timer = window.setTimeout(() => dispatch({ type: "timeout" }), wait);
    return () => window.clearTimeout(timer);
  }, [state.status, attempt]);

  // Logout do Portal: manda `portal:logout` e espera até 800 ms o aviso de sessão encerrada.
  useEffect(() => {
    logoutHandler = () => new Promise<void>((resolve) => {
      if (statusRef.current !== "connected" || !post(logoutMessage())) { resolve(); return; }
      const timer = window.setTimeout(resolve, 800);
      expiredWaiters.current.push(() => { window.clearTimeout(timer); resolve(); });
    });
    return () => { logoutHandler = null; };
  }, [post]);

  const retry = () => { dispatch({ type: "retry" }); setAttempt((value) => value + 1); };

  if (!allowed) {
    return <div className="atendimento-cover" role="alert">
      <strong>O AtendeChat não pode abrir dentro do Portal.</strong>
      <p>{origin ? "O endereço salvo em Administração → Integrações não é o endereço permitido para abrir aqui." : "O ambiente do Portal ainda não tem o endereço do AtendeChat liberado para abrir dentro dele."} Peça a um administrador para conferir.</p>
    </div>;
  }
  const overlay = showsOverlay(state);
  const connecting = state.status === "loading" || state.status === "requesting" || state.status === "exchanging";
  return <div className="atendimento-box">
    <iframe key={attempt} ref={frameRef} className="atendimento-frame" title="AtendeChat" src={src} sandbox={FRAME_SANDBOX} allow={frameAllow(origin)} referrerPolicy="no-referrer" />
    {connecting && <div className="atendimento-cover" role="status"><span className="atendimento-spinner" aria-hidden="true" /><span>Abrindo o AtendeChat...</span></div>}
    {overlay && <div className="atendimento-cover" role="alert">
      <strong>Não foi possível abrir o AtendeChat.</strong>
      <p>{state.message}</p>
      <button type="button" className="secondary-button" onClick={retry}>Tentar de novo</button>
    </div>}
  </div>;
}
