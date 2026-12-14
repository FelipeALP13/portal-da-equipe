"use client";

// Pedaços de tela do Natal que dependem do dia: a mensagem curta (Visão geral e tela de entrada) e o aviso da Escala.
// Fora do ciclo, nada é desenhado.
import { scheduleNotice } from "./season";
import { useSeason } from "./use-season";

/** Mensagem do dia (ex.: "Faltam 14 dias para o Natal"). Fica fora do fluxo, logo depois do texto da data, e não muda o layout. */
export function SeasonChip({ className = "" }: { className?: string }) {
  const { phase, enabled, message } = useSeason();
  if (!phase || !enabled || !message) return null;
  return <span className={`season-chip ${className}`.trim()} data-phase={phase}><span aria-hidden="true">✦</span> {message}</span>;
}

/** Aviso do recesso na Escala. É informação, não enfeite: aparece mesmo para quem voltou ao visual padrão (só sem o estilo de Natal). */
export function SeasonScheduleNote() {
  const { phase, enabled, day } = useSeason();
  const text = phase ? scheduleNotice(day) : null;
  if (!phase || !text) return null;
  return enabled ? <p className="season-note" data-phase={phase} role="note">{text}</p> : <p className="muted" role="note">{text}</p>;
}
