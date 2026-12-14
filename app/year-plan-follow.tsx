"use client";

// Acompanhamento do Planejamento Anual: barra de progresso, avisos, resumo por time, ligações e histórico.
// Tudo é calculado no servidor (app/planning.ts); aqui só se mostra.
import { useEffect, useState } from "react";
import Link2 from "lucide-react/icons/link-2";
import X from "lucide-react/icons/x";
import { flagLabels, linkKindLabels, linkKinds, objectiveFlagLabels, type Flag, type LinkKind, type ObjectiveFlag, type TeamSummary } from "./planning";
import { taskStatusLabels, type TaskStatus } from "./tasks";

export type LinkView =
  | { id: number; kind: "task"; refId: number; label: string; status: string; dueDate: string | null }
  | { id: number; kind: "project"; refId: number; label: string; milestonesDone: number; milestonesTotal: number }
  | { id: number; kind: "goal"; refId: number; label: string; percent: number };
export type HistoryEvent = { id: number; summary: string; actorName: string; createdAt: string };

export function Progress({ percent, label }: { percent: number | null; label: string }) {
  if (percent === null) return <span className="yp-progress none">Sem medida</span>;
  return <span className="yp-progress" role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
    <span className="yp-bar" aria-hidden="true"><i className={percent >= 100 ? "full" : ""} style={{ width: `${percent}%` }} /></span>
    <b>{percent}%</b>
  </span>;
}

export function Flags({ flags, objective = false }: { flags: readonly string[]; objective?: boolean }) {
  if (!flags.length) return null;
  return <span className="yp-flags">{flags.map((flag) => <span key={flag} className={flag === "late" ? "late" : ""}>{objective ? objectiveFlagLabels[flag as ObjectiveFlag] : flagLabels[flag as Flag]}</span>)}</span>;
}

export function Summary({ percent, overall, teams, teamName }: { percent: number | null; overall: TeamSummary; teams: TeamSummary[]; teamName: (id: number | null) => string }) {
  return <section className="yp-summary" aria-label="Resumo do plano">
    <header><h3>Andamento do plano</h3><Progress percent={percent} label="Andamento do plano" /></header>
    {!overall.total ? <p className="muted">O resumo aparece quando houver iniciativas.</p> : <table>
      <thead><tr><th scope="col">Time</th><th scope="col">Andamento</th><th scope="col">Concluídas</th><th scope="col">Atrasadas</th><th scope="col">Pendências</th></tr></thead>
      <tbody>
        {teams.map((row) => <tr key={row.teamId ?? 0}><th scope="row">{teamName(row.teamId)}</th><td><Progress percent={row.percent} label={`Andamento de ${teamName(row.teamId)}`} /></td><td>{row.done} de {row.total}</td><td className={row.late ? "late" : ""}>{row.late}</td><td>{row.pending}</td></tr>)}
      </tbody>
    </table>}
  </section>;
}

const linkDetail = (link: LinkView) => (link.kind === "task" ? taskStatusLabels[link.status as TaskStatus] ?? link.status
  : link.kind === "project" ? (link.milestonesTotal ? `${link.milestonesDone} de ${link.milestonesTotal} marcos` : "sem marcos (não conta no andamento)")
    : `${link.percent}% da meta`);

type Options = Record<LinkKind, { id: number; label: string }[]>;

export function Links({ initiativeId, links, editable, busy, act, onOpenTask }: { initiativeId: number; links: LinkView[]; editable: boolean; busy: boolean; act: (payload: Record<string, unknown>) => Promise<void>; onOpenTask?: (taskId: number) => void }) {
  const [adding, setAdding] = useState(false);
  const [options, setOptions] = useState<Options | null>(null);
  const [kind, setKind] = useState<LinkKind>("task");
  const [search, setSearch] = useState("");
  const [refId, setRefId] = useState("");
  const [error, setError] = useState("");

  // As listas só são buscadas quando a pessoa vai ligar algo.
  useEffect(() => {
    if (!adding || options) return;
    let cancelled = false;
    fetch("/api/planning?options=1", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json() as Options & { error?: string };
        if (!response.ok) throw new Error(data.error || "Não foi possível carregar as opções.");
        if (!cancelled) setOptions(data);
      })
      .catch((reason) => { if (!cancelled) setError(reason instanceof Error ? reason.message : "Não foi possível carregar as opções."); });
    return () => { cancelled = true; };
  }, [adding, options]);

  const linked = new Set(links.filter((link) => link.kind === kind).map((link) => link.refId));
  const wanted = search.trim().toLocaleLowerCase("pt-BR");
  const shown = (options?.[kind] ?? []).filter((item) => !linked.has(item.id) && item.label.toLocaleLowerCase("pt-BR").includes(wanted)).slice(0, 100);

  return <div className="yp-links">
    <h4>Ligado a</h4>
    {!links.length && <p className="muted">Nada ligado.</p>}
    {links.length > 0 && <ul>{links.map((link) => <li key={link.id}>
      <span className="yp-kind">{linkKindLabels[link.kind]}</span>
      <span className="yp-link-text">
        {link.kind === "task" && onOpenTask ? <button type="button" className="link-button" onClick={() => onOpenTask(link.refId)}>{link.label}</button> : <strong>{link.label}</strong>}
        <small>{linkDetail(link)}</small>
      </span>
      {editable && <button type="button" className="yp-icon danger" disabled={busy} onClick={() => void act({ action: "unlinkItem", linkId: link.id })} aria-label={`Desligar ${link.label}`} title="Desligar"><X size={14} /></button>}
    </li>)}</ul>}
    {editable && !adding && <button type="button" className="secondary-button yp-add-link" onClick={() => setAdding(true)}><Link2 size={14} /> Ligar demanda, projeto ou meta</button>}
    {editable && adding && <form onSubmit={(event) => { event.preventDefault(); if (!refId) return; void act({ action: "linkItem", initiativeId, kind, refId: Number(refId) }).then(() => { setRefId(""); setSearch(""); }); }}>
      {error && <p className="modal-error">{error}</p>}
      <select aria-label="O que ligar" value={kind} onChange={(event) => { setKind(event.target.value as LinkKind); setRefId(""); }}>{linkKinds.map((value) => <option key={value} value={value}>{linkKindLabels[value]}</option>)}</select>
      <input aria-label="Procurar" value={search} onChange={(event) => { setSearch(event.target.value); setRefId(""); }} placeholder="Procurar pelo nome" />
      <select aria-label="Escolher" value={refId} onChange={(event) => setRefId(event.target.value)}>
        <option value="">{!options ? "Carregando…" : shown.length ? "Escolha…" : "Nada encontrado"}</option>
        {shown.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}
      </select>
      <button className="primary-button" disabled={busy || !refId}>Ligar</button>
      <button type="button" className="secondary-button" onClick={() => setAdding(false)}>Fechar</button>
    </form>}
  </div>;
}

const when = (value: string) => new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(new Date(/Z$|[+-]\d\d:\d\d$/.test(value) ? value : `${value.replace(" ", "T")}Z`));

export function History({ year, version }: { year: number; version: number }) {
  const [events, setEvents] = useState<HistoryEvent[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/planning?year=${year}&history=1`, { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json() as { events?: HistoryEvent[]; error?: string };
        if (!response.ok) throw new Error(data.error || "Não foi possível carregar o histórico.");
        if (!cancelled) setEvents(data.events ?? []);
      })
      .catch((reason) => { if (!cancelled) setError(reason instanceof Error ? reason.message : "Não foi possível carregar o histórico."); });
    return () => { cancelled = true; };
  }, [year, version]);
  return <section className="yp-history" aria-label="Histórico">
    <h3>Histórico</h3>
    {error ? <p className="modal-error">{error}</p> : !events ? <p className="muted">Carregando…</p> : !events.length ? <p className="muted">Nada registrado ainda.</p>
      : <ol>{events.map((event) => <li key={event.id}><strong>{event.actorName}</strong> {event.summary} <small>{when(event.createdAt)}</small></li>)}</ol>}
  </section>;
}
