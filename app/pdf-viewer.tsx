"use client";

import { useEffect, useRef, useState } from "react";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { loadPdfjs } from "./kb-pdf-client";

/** Mostra o PDF guardado, página por página, desenhado na tela (o navegador não pode abrir o arquivo em quadro: a política do Portal bloqueia). */
export default function PdfViewer({ url }: { url: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [doc, setDoc] = useState<PDFDocumentProxy | null>(null);
  const [error, setError] = useState("");
  const [width, setWidth] = useState(0);

  useEffect(() => {
    let cancelled = false;
    let destroy: (() => Promise<void>) | null = null;
    (async () => {
      try {
        const response = await fetch(url, { cache: "no-store" });
        if (!response.ok) throw new Error("arquivo");
        const data = new Uint8Array(await response.arrayBuffer());
        const pdfjs = await loadPdfjs();
        const task = pdfjs.getDocument({ data, enableXfa: false, stopAtErrors: false });
        destroy = () => task.destroy();
        const loaded = await task.promise;
        if (cancelled) { await task.destroy(); return; }
        setDoc(loaded);
      } catch {
        if (!cancelled) setError("Não foi possível mostrar o PDF aqui. Use Abrir PDF ou Baixar.");
      }
    })();
    return () => { cancelled = true; void destroy?.(); };
  }, [url]);

  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const measure = () => setWidth(Math.floor(element.clientWidth));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return <div ref={box} className="kb-pdf-view">
    {error ? <p className="alert error">{error}</p>
      : !doc ? <div className="loading-list" aria-label="Carregando o PDF"><span /><span /></div>
        : Array.from({ length: doc.numPages }, (_, index) => <PdfPage key={index} doc={doc} number={index + 1} width={width} />)}
  </div>;
}

function PdfPage({ doc, number, width }: { doc: PDFDocumentProxy; number: number; width: number }) {
  const holder = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [ratio, setRatio] = useState(1.414);
  const [near, setNear] = useState(false);

  // Só desenha a página quando ela está perto da tela: PDF grande não trava o navegador.
  useEffect(() => {
    const element = holder.current;
    if (!element) return;
    const observer = new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) setNear(true); }, { rootMargin: "800px 0px" });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!near || !width) return;
    let cancelled = false;
    let task: { promise: Promise<unknown>; cancel: () => void } | null = null;
    (async () => {
      const page = await doc.getPage(number);
      const base = page.getViewport({ scale: 1 });
      setRatio(base.height / base.width);
      const target = canvas.current;
      if (!target || cancelled) return;
      const pixels = Math.min(window.devicePixelRatio || 1, 2);
      const viewport = page.getViewport({ scale: (width / base.width) * pixels });
      target.width = Math.floor(viewport.width);
      target.height = Math.floor(viewport.height);
      task = page.render({ canvas: target, viewport });
      await task.promise;
      page.cleanup();
    })().catch(() => undefined);
    return () => { cancelled = true; task?.cancel(); };
  }, [near, width, doc, number]);

  return <div ref={holder} id={`kb-pdfpage-${number}`} className="kb-pdf-page" style={{ aspectRatio: `1 / ${ratio}` }}>
    <canvas ref={canvas} role="img" aria-label={`Página ${number}`} />
  </div>;
}
