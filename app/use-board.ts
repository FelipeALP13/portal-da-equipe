"use client";

// Quadros (Demandas e Chamados): o quadro ocupa a altura da tela, para a barra de rolagem ficar sempre à
// vista, e arrastar um cartão até a borda empurra o quadro (e a coluna) junto.
import { useEffect, useState } from "react";
import { edgeSpeed } from "./board-scroll";

const MIN_HEIGHT = 260;

export function useBoard() {
  const [board, setBoard] = useState<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!board) return;
    let height = "", pending = 0;
    const fit = () => {
      pending = 0;
      const bar = document.querySelector<HTMLElement>(".bottom-bar");
      const barHeight = bar && getComputedStyle(bar).display !== "none" ? bar.offsetHeight : 0;
      const top = board.getBoundingClientRect().top + window.scrollY;
      const next = `${Math.max(MIN_HEIGHT, Math.round(window.innerHeight - top - barHeight - 14))}px`;
      if (next !== height) board.style.setProperty("--board-h", (height = next));
    };
    fit();
    // Filtros abrindo ou avisos aparecendo empurram o quadro: a altura acompanha.
    // A altura é aplicada no próximo quadro da tela: mudar o tamanho dentro do próprio aviso do
    // ResizeObserver gera o erro "ResizeObserver loop completed with undelivered notifications".
    const refit = () => { pending ||= requestAnimationFrame(fit); };
    const observer = new ResizeObserver(refit);
    if (board.parentElement) observer.observe(board.parentElement);
    window.addEventListener("resize", refit);

    let frame = 0, speedX = 0, speedY = 0, dragging = false;
    let column: HTMLElement | null = null;
    const step = () => {
      board.scrollLeft += speedX;
      if (column) column.scrollTop += speedY;
      frame = speedX || speedY ? requestAnimationFrame(step) : 0;
    };
    const stop = () => { dragging = false; speedX = speedY = 0; column = null; cancelAnimationFrame(frame); frame = 0; };
    const start = () => { dragging = true; };
    const over = (event: DragEvent) => {
      if (!dragging) return;
      const box = board.getBoundingClientRect();
      speedX = edgeSpeed(event.clientX, box.left, box.right);
      const found = (event.target as Element | null)?.closest?.<HTMLElement>(".board-column")?.querySelector<HTMLElement>(".board-cards") ?? null;
      column = found;
      const area = found?.getBoundingClientRect();
      speedY = area ? edgeSpeed(event.clientY, area.top, area.bottom, 64, 14) : 0;
      if ((speedX || speedY) && !frame) frame = requestAnimationFrame(step);
    };
    board.addEventListener("dragstart", start);
    document.addEventListener("dragover", over);
    document.addEventListener("dragend", stop);
    document.addEventListener("drop", stop);
    return () => {
      stop();
      observer.disconnect();
      window.removeEventListener("resize", refit);
      cancelAnimationFrame(pending);
      board.removeEventListener("dragstart", start);
      document.removeEventListener("dragover", over);
      document.removeEventListener("dragend", stop);
      document.removeEventListener("drop", stop);
    };
  }, [board]);

  return setBoard;
}
