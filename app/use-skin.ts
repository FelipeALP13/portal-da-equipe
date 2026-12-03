"use client";

// Visual atual do Portal ("classic" ou "premium"), reativo: telas que mudam de forma (menu, Visão geral) leem daqui.
import { useSyncExternalStore } from "react";
import { COMPARE_KEY, SKIN_EVENT, type ComposeChoice, type SkinChoice } from "./theme";

function subscribe(onChange: () => void) {
  window.addEventListener(SKIN_EVENT, onChange);
  return () => window.removeEventListener(SKIN_EVENT, onChange);
}

/** A composição nova está ligada? Só vale dentro do visual novo. */
export function useCompose(): ComposeChoice {
  return useSyncExternalStore(subscribe, () => (document.documentElement.getAttribute("data-skin") === "premium" && document.documentElement.getAttribute("data-compose") === "nova" ? "nova" : "atual"), () => "atual");
}

/** Este navegador abriu um link de comparação? */
export function useCompareFlag(): boolean {
  return useSyncExternalStore(subscribe, () => { try { return window.localStorage.getItem(COMPARE_KEY) === "1"; } catch { return false; } }, () => false);
}

export function useSkin(): SkinChoice {
  return useSyncExternalStore(subscribe, () => (document.documentElement.getAttribute("data-skin") === "premium" ? "premium" : "classic"), () => "classic");
}
