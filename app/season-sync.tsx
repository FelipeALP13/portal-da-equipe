"use client";

// Mantém a fase sazonal certa com o Portal aberto: confere de novo ao voltar para a aba e a cada 10 minutos,
// para a virada de dia (meia-noite de Brasília) valer sem recarregar a página. Só lê o relógio; não faz requisição.
// Também põe um enfeite (estrela no Advento, gorro no Natal) no ícone da aba, num link próprio, e tira quando o período acaba.
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import type { SeasonPhase } from "./season";
import { SEASON_EVENT, syncSeasonDom } from "./season-state";

const ICON_ID = "season-icon";
const ICON_SELECTOR = `link[rel~="icon"]:not([rel~="apple-touch-icon"]):not(#${ICON_ID})`;
const SIZE = 64;

/** Desenha o ícone original com o enfeite no canto, em um PNG pequeno (data URL). Sem ícone ou sem resposta: devolve null. */
function dressedIcon(original: string, phase: SeasonPhase): Promise<string | null> {
  return new Promise((resolve) => {
    const image = new Image();
    image.onload = () => {
      try {
        const canvas = document.createElement("canvas");
        canvas.width = SIZE; canvas.height = SIZE;
        const ctx = canvas.getContext("2d");
        if (!ctx) return resolve(null);
        ctx.drawImage(image, 0, 0, SIZE, SIZE);
        ctx.save();
        if (phase === "advento") {
          ctx.translate(-2, -4);
          ctx.scale(30 / 24, 30 / 24);
          ctx.fillStyle = "#e8bd5c"; ctx.strokeStyle = "#b98a2c"; ctx.lineWidth = 1.2; ctx.lineJoin = "round";
          const star = new Path2D("M12 2.2l2.9 6.2 6.7.8-4.9 4.6 1.3 6.7L12 17.1l-6 3.4 1.3-6.7L2.4 9.2l6.7-.8z");
          ctx.fill(star); ctx.stroke(star);
        } else {
          ctx.translate(-4, -6);
          ctx.scale(38 / 32, 38 / 32);
          ctx.fillStyle = "#c53a35"; ctx.fill(new Path2D("M5 20C6 11 12 4 22 5c-1 4 1 9 4 15z"));
          ctx.fillStyle = "#ffffff"; ctx.strokeStyle = "#e3dccf"; ctx.lineWidth = 0.8;
          ctx.beginPath(); ctx.roundRect(2, 19, 28, 7, 3.5); ctx.fill(); ctx.stroke();
          ctx.beginPath(); ctx.arc(24, 5, 3.6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
        }
        ctx.restore();
        resolve(canvas.toDataURL("image/png"));
      } catch { resolve(null); /* imagem de outra origem ou sem suporte: o ícone fica como está */ }
    };
    image.onerror = () => resolve(null);
    image.src = original;
  });
}

/** Põe o ícone enfeitado na aba (um link próprio, que o Portal não recria) ou tira, quando o período acaba. */
async function syncIcon(phase: SeasonPhase | null) {
  const mine = document.getElementById(ICON_ID) as HTMLLinkElement | null;
  if (!phase) { mine?.remove(); return; }
  // O Portal pode acrescentar os ícones dele depois do meu; o navegador usa o último, então o meu volta para o fim.
  if (mine?.dataset.seasonPhase === phase) { if (mine.nextElementSibling) document.head.appendChild(mine); return; }
  const original = document.querySelector<HTMLLinkElement>(ICON_SELECTOR)?.href;
  if (!original) return;
  const dressed = await dressedIcon(original, phase);
  if (!dressed) return;
  const link = mine ?? document.createElement("link");
  link.id = ICON_ID; link.rel = "icon"; link.type = "image/png"; link.dataset.seasonPhase = phase; link.href = dressed;
  if (!mine) document.head.appendChild(link);
}

export default function SeasonSync() {
  // O painel abre por navegação interna a partir de "/" (sem recarregar): a troca de página também confere o tema.
  const pathname = usePathname();
  useEffect(() => {
    const sync = () => { void syncIcon(syncSeasonDom()); };
    sync();
    // O Portal acrescenta os ícones dele depois de desenhar: se chegarem depois do meu, ele volta para o fim.
    const keepLast = new MutationObserver(() => { const mine = document.getElementById(ICON_ID); if (mine?.nextElementSibling) document.head.appendChild(mine); });
    keepLast.observe(document.head, { childList: true });
    const timer = window.setInterval(sync, 10 * 60 * 1000);
    document.addEventListener("visibilitychange", sync);
    window.addEventListener("focus", sync);
    window.addEventListener(SEASON_EVENT, sync);
    return () => { keepLast.disconnect(); window.clearInterval(timer); document.removeEventListener("visibilitychange", sync); window.removeEventListener("focus", sync); window.removeEventListener(SEASON_EVENT, sync); };
  }, [pathname]);
  return null;
}
