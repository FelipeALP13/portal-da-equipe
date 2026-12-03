"use client";

// Gráficos e atividade recente da Visão geral (visual novo). Uma consulta ao abrir a tela, guardada por
// 5 minutos: ir e voltar não gasta requisição de novo, e nada se atualiza sozinho.
import { useCallback, useEffect, useState } from "react";
import { countByWeek, type TrendsPayload } from "./trends";

const CACHE_MS = 5 * 60 * 1000;
let cache: { at: number; data: TrendsPayload } | null = null;

const shortDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

function when(stamp: string) {
  const time = Date.parse(stamp.includes("T") ? stamp : `${stamp.replace(" ", "T")}Z`);
  return new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit", timeZone: "America/Sao_Paulo" }).format(new Date(time));
}

type Series = { name: string; one: string; tone: 1 | 2; values: number[] };

const label = (series: Series, value: number) => (value === 1 ? series.one : series.name.toLowerCase());

function WeekChart({ title, summary, weeks, series }: { title: string; summary: string; weeks: string[]; series: Series[] }) {
  const [table, setTable] = useState(false);
  const [active, setActive] = useState<number | null>(null);
  const max = Math.max(1, ...series.flatMap((item) => item.values));
  const shown = active ?? weeks.length - 1;
  const empty = series.every((item) => item.values.every((value) => value === 0));
  return <article className="hub-card trend-card">
    <div className="trend-head">
      <div><h3>{title}</h3><p>{summary}</p></div>
      <button type="button" className="trend-toggle" aria-pressed={table} onClick={() => setTable((value) => !value)}>{table ? "Ver gráfico" : "Ver números"}</button>
    </div>
    {series.length > 1 && <ul className="trend-legend">{series.map((item) => <li key={item.name}><i className={`tone-${item.tone}`} aria-hidden="true" />{item.name}</li>)}</ul>}
    {table ? <table className="trend-table">
      <thead><tr><th scope="col">Semana de</th>{series.map((item) => <th key={item.name} scope="col">{item.name}</th>)}</tr></thead>
      <tbody>{weeks.map((week, index) => <tr key={week}><th scope="row">{shortDay(week)}</th>{series.map((item) => <td key={item.name}>{item.values[index]}</td>)}</tr>)}</tbody>
    </table> : empty ? <p className="trend-empty">Nada registrado nas últimas 8 semanas.</p> : <>
      <p className="trend-readout" aria-live="polite">Semana de {shortDay(weeks[shown])}: {series.map((item) => <span key={item.name}><b>{item.values[shown]}</b> {label(item, item.values[shown])}</span>)}</p>
      <div className="trend-plot" onMouseLeave={() => setActive(null)}>
        {weeks.map((week, index) => <button key={week} type="button" className={`trend-column ${shown === index ? "active" : ""}`}
          onMouseEnter={() => setActive(index)} onFocus={() => setActive(index)} onClick={() => setActive(index)}
          aria-label={`Semana de ${shortDay(week)}: ${series.map((item) => `${item.values[index]} ${label(item, item.values[index])}`).join(", ")}`}>
          <span className="trend-bars" aria-hidden="true">{series.map((item) => <i key={item.name} className={`tone-${item.tone}`} style={{ height: `${(item.values[index] / max) * 100}%` }} />)}</span>
          <small aria-hidden="true">{shortDay(week)}</small>
        </button>)}
      </div>
    </>}
  </article>;
}

/** Dados dos gráficos, com a mesma guarda de 5 minutos para as duas composições. */
export function useTrends() {
  const [data, setData] = useState<TrendsPayload | null>(() => (cache && Date.now() - cache.at < CACHE_MS ? cache.data : null));
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/trends", { cache: "no-store" });
      if (!response.ok) throw new Error(String(response.status));
      const json = await response.json() as TrendsPayload;
      cache = { at: Date.now(), data: json };
      setData(json);
      setError(false);
    } catch {
      setError(true);
    }
  }, []);

  useEffect(() => {
    if (data) return;
    const first = window.setTimeout(() => { void load(); }, 0);
    return () => window.clearTimeout(first);
  }, [data, load]);

  return { data, error, load };
}

export { when };

export default function HubTrends({ onOpenTask, onOpenTicket }: { onOpenTask: (id?: number) => void; onOpenTicket: (id?: number) => void }) {
  const { data, error, load } = useTrends();
  const [team, setTeam] = useState<number | null>(null);

  if (error && !data) return <p className="hub-card trend-empty" role="alert">Não foi possível carregar os gráficos. <button type="button" className="link-button" onClick={() => void load()}>Tentar de novo</button></p>;
  if (!data) return <div className="trend-grid" aria-busy="true" aria-label="Carregando gráficos"><div className="hub-card trend-card trend-skeleton" /><div className="hub-card trend-card trend-skeleton" /></div>;

  const opened = countByWeek(data.opened, data.weeks, team);
  const resolved = countByWeek(data.resolved, data.weeks, team);
  const done = countByWeek(data.done, data.weeks, team);
  const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

  return <>
    <div className="trend-title">
      <h3 className="hub-heading">Últimas 8 semanas</h3>
      <label>Time <select value={team ?? ""} onChange={(event) => setTeam(event.target.value ? Number(event.target.value) : null)}>
        <option value="">Todos os times</option>
        {data.teams.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
      </select></label>
    </div>
    <div className="trend-grid">
      <WeekChart title="Chamados" summary={`${sum(opened)} ${sum(opened) === 1 ? "aberto" : "abertos"} e ${sum(resolved)} ${sum(resolved) === 1 ? "resolvido" : "resolvidos"}`} weeks={data.weeks} series={[{ name: "Abertos", one: "aberto", tone: 1, values: opened }, { name: "Resolvidos", one: "resolvido", tone: 2, values: resolved }]} />
      <WeekChart title="Demandas concluídas" summary={`${sum(done)} no período`} weeks={data.weeks} series={[{ name: "Concluídas", one: "concluída", tone: 1, values: done }]} />
    </div>
    <article className="hub-card trend-activity">
      <div className="trend-head"><div><h3>Atividade recente</h3><p>Demandas e chamados de todos os times</p></div></div>
      {data.activity.length ? <ul>{data.activity.map((item) => <li key={item.key}>
        <button type="button" onClick={() => (item.kind === "task" ? onOpenTask(item.id) : onOpenTicket(item.id))}>
          <b>{item.code}</b><span><strong>{item.title}</strong><small>{item.actor} {item.text}</small></span><time>{when(item.at)}</time>
        </button>
      </li>)}</ul> : <p className="trend-empty">Nada aconteceu ainda.</p>}
    </article>
  </>;
}
