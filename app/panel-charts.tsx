"use client";

// Painel › Gráficos: evolução no período e distribuição do que está em aberto. Toda barra abre os registros dela.
import { useMemo } from "react";
import { buckets, daysBetween, distribution, isOpenItem, isUnassigned, panelPriorityLabels, series, type PanelItem, type Range, type SeriesPoint } from "./panel";

const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const shortDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const when = (point: SeriesPoint) => (point.from === point.to ? shortDay(point.from) : `${shortDay(point.from)} a ${shortDay(point.to)}`);

export type Slice = { label: string; keys: string[] };
type Serie = { name: string; tone: "opened" | "resolved"; value: (point: SeriesPoint) => number | null; keys: (point: SeriesPoint) => string[]; format?: (value: number) => string };

/** Colunas no tempo: um grupo por trecho, uma barra por série. */
function Columns({ title, hint, points, series: list, onDrill }: { title: string; hint: string; points: SeriesPoint[]; series: Serie[]; onDrill: (slice: Slice) => void }) {
  const max = Math.max(1, ...points.flatMap((point) => list.map((serie) => serie.value(point) ?? 0)));
  const format = (serie: Serie, value: number | null) => (value === null ? "—" : serie.format ? serie.format(value) : String(value));
  const empty = points.every((point) => list.every((serie) => !serie.value(point) && !serie.keys(point).length));
  // Rótulo em toda barra só quando cabe; senão, no maior valor e no último.
  const roomy = points.length * list.length <= 16;
  const labelled = (serie: Serie, point: SeriesPoint, index: number) => roomy || index === points.length - 1 || serie.value(point) === max;
  const step = Math.ceil(points.length / 8);

  return <section className="report-card panel-chart">
    <div className="report-card-head">
      <div><h3>{title}</h3><p>{hint}</p></div>
      {list.length > 1 && <div className="chart-legend">{list.map((serie) => <span key={serie.name}><i className={serie.tone} />{serie.name}</span>)}</div>}
    </div>
    {empty ? <p className="muted">Nada no período com estes filtros.</p> : <>
      <div className="panel-columns" role="group" aria-label={title}>
        <span className="panel-columns-max">{format(list[0], max)}</span>
        {points.map((point, index) => <div key={point.from} className="panel-column">
          <div className="panel-column-bars">
            {list.map((serie) => {
              const value = serie.value(point), keys = serie.keys(point);
              const text = `${serie.name}, ${when(point)}: ${format(serie, value)}`;
              return <button key={serie.name} type="button" className="panel-bar" disabled={!keys.length} data-tip={text} aria-label={text} onClick={() => onDrill({ label: `${title} · ${serie.name} · ${when(point)}`, keys })}>
                {value ? <i className={serie.tone} style={{ height: `${(value / max) * 100}%` }}>{labelled(serie, point, index) && <b>{serie.format ? decimal.format(value) : value}</b>}</i> : null}
              </button>;
            })}
          </div>
          <small>{(points.length - 1 - index) % step === 0 ? point.label : ""}</small>
        </div>)}
      </div>
      <details className="panel-table-view">
        <summary>Ver em tabela</summary>
        <div className="report-table-wrap"><table className="report-table">
          <thead><tr><th>Período</th>{list.map((serie) => <th key={serie.name}>{serie.name}</th>)}</tr></thead>
          <tbody>{points.map((point) => <tr key={point.from}><td>{when(point)}</td>{list.map((serie) => <td key={serie.name}>{format(serie, serie.value(point))}</td>)}</tr>)}</tbody>
        </table></div>
      </details>
    </>}
  </section>;
}

/** Barras deitadas: quantos em cada grupo. */
function Ranking({ title, hint, rows, onDrill }: { title: string; hint: string; rows: Slice[]; onDrill: (slice: Slice) => void }) {
  const max = Math.max(1, ...rows.map((row) => row.keys.length));
  const total = rows.reduce((sum, row) => sum + row.keys.length, 0);
  return <section className="report-card panel-chart">
    <div className="report-card-head"><div><h3>{title}</h3><p>{hint}</p></div></div>
    {rows.length ? <div className="status-bars">{rows.map((row) => <button key={row.label} type="button" className="status-bar-row panel-rank" aria-label={`${title}: ${row.label}, ${row.keys.length}`} onClick={() => onDrill({ label: `${title}: ${row.label}`, keys: row.keys })}>
      <span className="status-bar-label">{row.label}</span>
      <span className="status-bar-track"><i style={{ width: `${(row.keys.length / max) * 100}%` }} /></span>
      <span className="status-bar-value">{row.keys.length}<small>{Math.round((row.keys.length / total) * 100)}%</small></span>
    </button>)}</div> : <p className="muted">Nada em aberto com estes filtros.</p>}
  </section>;
}

export function PanelCharts({ items, range, periodText, people, showPeople, onDrill }: {
  items: PanelItem[]; range: Range; periodText: string; people: Map<number, string>; showPeople: boolean; onDrill: (slice: Slice) => void;
}) {
  const list = useMemo(() => buckets(range), [range]);
  const length = daysBetween(range.from, range.to) + 1;
  const grain = length > 183 ? "por mês" : length > 31 ? "por semana" : "por dia";
  const kinds = useMemo(() => ([["task", "Demandas", "Concluídas"], ["ticket", "Chamados", "Resolvidos"]] as const).map(([kind, name, doneName]) => {
    const own = items.filter((item) => item.kind === kind);
    return { kind, name, doneName, total: own.length, points: series(own, list), undated: own.filter((item) => item.status === "done" && !item.doneDay).length };
  }).filter((entry) => entry.total > 0), [items, list]);

  const open = useMemo(() => items.filter(isOpenItem), [items]);
  const byStatus = useMemo(() => distribution(open, (item) => [item.statusLabel], 10), [open]);
  const byPriority = useMemo(() => distribution(open, (item) => [panelPriorityLabels[item.priority]]), [open]);
  const byClient = useMemo(() => distribution(open, (item) => [item.client || "Sem cliente"]), [open]);
  const byOwner = useMemo(() => distribution(open, (item) => (isUnassigned(item) ? ["Sem responsável"] : item.ownerIds.length ? item.ownerIds.map((id) => people.get(id) ?? "Pessoa removida") : [`${item.jiraAssignee} (só no Jira)`]), 10), [open, people]);
  const undated = kinds.reduce((sum, entry) => sum + entry.undated, 0);

  return <>
    <section className="panel-group">
      <h3>Evolução <small>{periodText}, {grain}. Clique numa barra para ver os registros.</small></h3>
      {kinds.length ? <div className={`panel-chart-grid ${kinds.length === 1 ? "single" : ""}`}>
        {kinds.map((entry) => <div key={entry.kind} className="panel-chart-column">
          <Columns title={`${entry.name}: entradas e saídas`} hint={`Abertos e ${entry.doneName.toLowerCase()} em cada trecho.`} points={entry.points} onDrill={onDrill} series={[
            { name: entry.kind === "task" ? "Recebidas" : "Recebidos", tone: "opened", value: (point) => point.received.length, keys: (point) => point.received },
            { name: entry.doneName, tone: "resolved", value: (point) => point.done.length, keys: (point) => point.done },
          ]} />
          <Columns title={`${entry.name} em aberto`} hint="Quantos estavam em aberto no fim de cada trecho." points={entry.points} onDrill={onDrill} series={[{ name: "Em aberto", tone: "resolved", value: (point) => point.open.length, keys: (point) => point.open }]} />
          <Columns title={entry.kind === "task" ? "Demandas atrasadas" : "Chamados atrasados"} hint={entry.kind === "task" ? "Em aberto e com o prazo vencido no fim do trecho." : "Em aberto e com o prazo de solução vencido no fim do trecho."} points={entry.points} onDrill={onDrill} series={[{ name: entry.kind === "task" ? "Atrasadas" : "Atrasados", tone: "resolved", value: (point) => point.late.length, keys: (point) => point.late }]} />
          <Columns title={`${entry.name}: tempo de solução`} hint="Média de dias corridos da abertura à conclusão." points={entry.points} onDrill={onDrill} series={[{ name: "Dias em média", tone: "resolved", value: (point) => point.solutionDays, keys: (point) => (point.solutionDays === null ? [] : point.done), format: (value) => `${decimal.format(value)} ${value <= 1 ? "dia" : "dias"}` }]} />
        </div>)}
      </div> : <p className="muted">Nada com estes filtros.</p>}
      <p className="panel-note">
        A evolução é reconstruída pelas datas de abertura, conclusão e prazo que cada registro tem hoje: mudança de prazo ou de urgência não fica no passado, e cancelados ficam de fora.
        {undated > 0 && ` ${undated} ${undated === 1 ? "concluído sem data não entra" : "concluídos sem data não entram"} nas linhas do tempo.`}
        {" "}O número de atrasados de hoje pode diferir do cartão Atrasados, que também conta a primeira resposta fora do prazo.
      </p>
    </section>

    <section className="panel-group">
      <h3>Em aberto agora <small>Sem recorte de período.</small></h3>
      <div className="panel-chart-grid">
        <Ranking title="Por status" hint="Em que pé está o trabalho." rows={byStatus} onDrill={onDrill} />
        <Ranking title="Por prioridade" hint="Urgência do chamado conta como prioridade." rows={byPriority} onDrill={onDrill} />
        <Ranking title="Por cliente" hint="Os maiores; o restante em Outros." rows={byClient} onDrill={onDrill} />
        {showPeople && <Ranking title="Por responsável" hint="Registro com dois responsáveis conta para os dois." rows={byOwner} onDrill={onDrill} />}
      </div>
    </section>
  </>;
}
