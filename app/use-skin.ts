"use client";

// Visual atual do Portal ("classic" ou "premium"), reativo: telas que mudam de forma (menu, Visão geral) leem daqui.
import { useSyncExternalStore } from "react";
import { SKIN_EVENT, type SkinChoice } from "./theme";

function subscribe(onChange: () => void) {
  window.addEventListener(SKIN_EVENT, onChange);
  return () => window.removeEventListener(SKIN_EVENT, onChange);
}

export function useSkin(): SkinChoice {
  return useSyncExternalStore(subscribe, () => (document.documentElement.getAttribute("data-skin") === "premium" ? "premium" : "classic"), () => "classic");
}
