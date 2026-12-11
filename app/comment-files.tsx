"use client";

// Arquivos dos comentários das demandas: prévia antes de enviar, miniaturas e janela de ampliação.
import { useEffect, useMemo, useState } from "react";
import ChevronLeft from "lucide-react/icons/chevron-left";
import ChevronRight from "lucide-react/icons/chevron-right";
import Download from "lucide-react/icons/download";
import FileIcon from "lucide-react/icons/file";
import FileSpreadsheet from "lucide-react/icons/file-spreadsheet";
import FileText from "lucide-react/icons/file-text";
import X from "lucide-react/icons/x";
import { extensionOf, formatSize, isImageName } from "./attachments";
import type { CommentFile } from "./task-shared";

function iconFor(fileName: string) {
  const extension = extensionOf(fileName);
  if (["xlsx", "xls", "csv"].includes(extension)) return FileSpreadsheet;
  if (["pdf", "doc", "docx", "txt", "log"].includes(extension)) return FileText;
  return FileIcon;
}

/** Janela com a imagem em tamanho maior. Esc fecha só ela (não a gaveta por baixo); setas trocam de imagem. */
export function ImageLightbox({ images, start, onClose }: { images: { url: string; fileName: string }[]; start: number; onClose: () => void }) {
  const [index, setIndex] = useState(start);
  const count = images.length;
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") { event.stopImmediatePropagation(); event.preventDefault(); onClose(); }
      else if (event.key === "ArrowLeft" && count > 1) setIndex((value) => (value - 1 + count) % count);
      else if (event.key === "ArrowRight" && count > 1) setIndex((value) => (value + 1) % count);
    };
    // Na captura, para chegar antes do Esc da gaveta de demanda.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [count, onClose]);
  const current = images[index];
  if (!current) return null;
  return <div className="modal-layer nested lightbox-layer">
    <button type="button" className="backdrop" onClick={onClose} aria-label="Fechar imagem" />
    <div className="lightbox">
      <h3 className="sr-only">Imagem ampliada: {current.fileName}</h3>
      <div className="lightbox-bar">
        <span title={current.fileName}>{current.fileName}{count > 1 ? ` · ${index + 1} de ${count}` : ""}</span>
        <a className="lightbox-button" href={`${current.url}&download=1`} download aria-label={`Baixar ${current.fileName}`} title="Baixar"><Download size={16} /></a>
        <button type="button" className="lightbox-button" onClick={onClose} aria-label="Fechar" title="Fechar"><X size={16} /></button>
      </div>
      <div className="lightbox-stage">
        {count > 1 && <button type="button" className="lightbox-nav" onClick={() => setIndex((value) => (value - 1 + count) % count)} aria-label="Imagem anterior"><ChevronLeft size={20} /></button>}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={current.url} alt={current.fileName} />
        {count > 1 && <button type="button" className="lightbox-nav" onClick={() => setIndex((value) => (value + 1) % count)} aria-label="Próxima imagem"><ChevronRight size={20} /></button>}
      </div>
    </div>
  </div>;
}

/** Arquivos de um comentário já publicado: miniaturas (abrem ampliadas) e os demais como botões de baixar. */
export function CommentFiles({ files }: { files: CommentFile[] }) {
  const [open, setOpen] = useState<number | null>(null);
  const images = useMemo(() => files.filter((file) => isImageName(file.fileName)), [files]);
  const others = files.filter((file) => !isImageName(file.fileName));
  if (!files.length) return null;
  return <div className="comment-files">
    {images.length > 0 && <ul className="comment-thumbs">
      {images.map((file, index) => <li key={file.id}>
        <button type="button" onClick={() => setOpen(index)} aria-label={`Ampliar ${file.fileName}`} title={file.fileName}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={file.url} alt={file.fileName} loading="lazy" />
        </button>
      </li>)}
    </ul>}
    {others.length > 0 && <ul className="comment-docs">
      {others.map((file) => { const Icon = iconFor(file.fileName); return <li key={file.id}>
        <a href={file.url} target="_blank" rel="noopener noreferrer" title="Abrir"><Icon size={14} /><strong>{file.fileName}</strong><small>{formatSize(file.size)}</small></a>
        <a className="comment-doc-download" href={`${file.url}&download=1`} download aria-label={`Baixar ${file.fileName}`} title="Baixar"><Download size={13} /></a>
      </li>; })}
    </ul>}
    {open !== null && <ImageLightbox images={images} start={open} onClose={() => setOpen(null)} />}
  </div>;
}

export type PendingFile = { key: number; file: File; preview: string | null };

/** Arquivos escolhidos e ainda não enviados: prévia das imagens e botão para tirar cada um. */
export function PendingFiles({ items, onRemove, disabled }: { items: PendingFile[]; onRemove: (key: number) => void; disabled?: boolean }) {
  if (!items.length) return null;
  return <ul className="comment-pending" aria-label="Arquivos que serão enviados">
    {items.map((item) => <li key={item.key} className={item.preview ? "has-preview" : ""}>
      {item.preview
        // eslint-disable-next-line @next/next/no-img-element
        ? <img src={item.preview} alt={item.file.name} />
        : <span className="comment-pending-doc">{(() => { const Icon = iconFor(item.file.name); return <Icon size={18} />; })()}<strong>{item.file.name}</strong></span>}
      <small>{formatSize(item.file.size)}</small>
      <button type="button" onClick={() => onRemove(item.key)} disabled={disabled} aria-label={`Tirar ${item.file.name}`} title="Tirar"><X size={12} /></button>
    </li>)}
  </ul>;
}
