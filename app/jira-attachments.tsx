"use client";

// Anexos que estão no Jira, dentro do chamado. Só leitura: abrir e baixar. Buscados quando o chamado abre.
import { useEffect, useState } from "react";
import Download from "lucide-react/icons/download";
import FileIcon from "lucide-react/icons/file";
import { attachmentError, extensionOf } from "./attachments";

type Item = { id: string; fileName: string; size: number; author: string; createdAt: string; url: string };

const IMAGES = ["png", "jpg", "jpeg", "gif", "webp"];
const sizeText = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const day = (value: string) => (value ? new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", timeZone: "America/Sao_Paulo" }).format(new Date(value)) : "");

export default function JiraAttachments({ ticketId, updatedAt }: { ticketId: number; updatedAt: string }) {
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/jira-attachments?ticketId=${ticketId}`, { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json() as { attachments?: Item[]; error?: string };
        if (!response.ok) throw new Error(data.error || "Não foi possível buscar os anexos no Jira.");
        if (!cancelled) { setItems(data.attachments ?? []); setError(""); }
      })
      .catch((reason) => { if (!cancelled) setError(reason instanceof Error ? reason.message : "Não foi possível buscar os anexos no Jira."); });
    return () => { cancelled = true; };
  }, [ticketId, updatedAt]);

  return <section className="jira-files" aria-label="Anexos no Jira">
    <h3>Anexos no Jira{items?.length ? ` (${items.length})` : ""}</h3>
    {error ? <p className="modal-error" role="alert">{error}</p> : !items ? <p className="muted">Buscando no Jira…</p> : !items.length ? <p className="muted">Este item não tem arquivos no Jira.</p> : <ul>
      {items.map((item) => {
        const image = IMAGES.includes(extensionOf(item.fileName)) && !attachmentError(item.fileName, item.size);
        return <li key={item.id}>
          <a className="jira-file" href={item.url} target="_blank" rel="noopener noreferrer" title={`Abrir ${item.fileName}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {image ? <img src={item.url} alt="" loading="lazy" /> : <span className="jira-file-icon"><FileIcon size={18} aria-hidden="true" /></span>}
            <span><strong>{item.fileName}</strong><small>{sizeText(item.size)} · {item.author}{item.createdAt ? ` · ${day(item.createdAt)}` : ""}</small></span>
          </a>
          <a className="jira-file-download" href={`${item.url}&download=1`} aria-label={`Baixar ${item.fileName}`} title="Baixar"><Download size={15} /></a>
        </li>;
      })}
    </ul>}
  </section>;
}
