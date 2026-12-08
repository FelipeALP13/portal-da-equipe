"use client";

// Painel › Prazos e gargalos: o que está estourando, quanto demora e onde os registros ficam parados.
import { useMemo } from "react";
import { compareItems, daysBetween, isOpenItem, statusPassages, statusTable, taskDelivery, type IndicatorKey, type PanelItem, type Range } from "./panel";
import type { PanelData } from "./panel-data";
import { formatDuration, qualityReport } from "./support-quality";
import { taskStatuses, taskStatusLabels } from "./tasks";
import { firstResponseHours, resolutionHours, ticketStatuses, ticketStatusLabels } from "./tickets";

const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const percent = (value: number | null) => (value === null ? "—" : `${Math.round(value * 100)}%`);
const days = (value: number | null) => (value === null ? "—" : value < 0.1 ? "menos de 1 dia" : `${decimal.format(value)} ${value <= 1 ? "dia" : "dias"}`);

const CARDS: { key: IndicatorKey; label: string; tone?: "danger" | "warn" }[] = [
  { key: "lateTasks", label: "Demandas atrasadas", tone: "danger" },
  { key: "lateTickets", label: "Chamados atrasados", tone: "danger" },
  { key: "soonTasks", label: "Demandas perto de vencer", tone: "warn" },
  { key: "soonTickets", label: "Chamados perto de vencer", tone: "warn" },
  { key: "slaBreached", label: "SLA estourado", tone: "danger" },
  { key: "slaWarning", label: "SLA perto de estourar", tone: "warn" },
  { key: "waiting", label: "Aguardando retorno", tone: "warn" },
  { key: "unassigned", label: "Sem responsável", tone: "warn" },
  { key: "stale", label: "Sem movimentação", tone: "warn" },
];

export function PanelDeadlines({ items, data, counts, range, periodText, today, now, staleDays, onDrill, onOpen, ownerOf }: {
  items: PanelItem[]; data: PanelData; counts: Record<IndicatorKey, number>; range: Range; periodText: string; today: string; now: number; staleDays: number;
  onDrill: (indicator: IndicatorKey) => void; onOpen: (item: PanelItem) => void; ownerOf: (item: PanelItem) => string;
}) {
  const taskItems = useMemo(() => items.filter((item) => item.kind === "task"), [items]);
  const ticketItems = useMemo(() => items.filter((item) => item.kind === "ticket"), [items]);
  const ticketIds = useMemo(() => new Set(ticketItems.map((item) => item.id)), [ticketItems]);
  const quality = useMemo(() => qualityReport(data.tickets.filter((ticket) => ticketIds.has(ticket.id)), { from: range.from, to: range.to, now, deadlines: { response: firstResponseHours, resolution: resolutionHours } }), [data.tickets, ticketIds, range.from, range.to, now]);
  const delivery = useMemo(() => { const due = new Map(data.tasks.map((task) => [task.id, task.dueDate])); return taskDelivery(taskItems, range, (id) => due.get(id) ?? null); }, [data.tasks, taskItems, range]);

  const statusRows = useMemo(() => {
    const taskIds = new Set(taskItems.map((item) => item.id));
    // Chamado nasce "Aberto": o primeiro trecho (da abertura até a primeira mudança) também conta. Em demanda o
    // status inicial não fica registrado, então só entram os trechos entre duas mudanças.
    const created = new Map(data.tickets.map((ticket) => [ticket.id, ticket.createdAt]));
    const tasks = statusPassages(data.taskHistory.status.filter(([id]) => taskIds.has(id)));
    const tickets = statusPassages(data.ticketHistory.status.filter(([id]) => ticketIds.has(id)), (id) => (created.has(id) ? { status: "open", at: created.get(id)! } : null));
    return [
      { title: "Demandas", labels: taskStatusLabels as Record<string, string>, rows: statusTable(taskItems, tasks, taskStatuses.filter((status) => status !== "done" && status !== "canceled"), today) },
      { title: "Chamados", labels: ticketStatusLabels as Record<string, string>, rows: statusTable(ticketItems, tickets, ticketStatuses.filter((status) => status !== "resolved" && status !== "canceled"), today) },
    ];
  }, [data, taskItems, ticketItems, ticketIds, today]);

  const stuck = useMemo(() => items.filter((item) => isOpenItem(item) && item.statusSince && item.rawStatus !== "backlog")
    .sort((a, b) => a.statusSince!.localeCompare(b.statusSince!) || compareItems(a, b)).slice(0, 10), [items]);

  return <>
    <section className="panel-group" aria-label="Prazos e riscos">
      <h3>Prazos e riscos agora <small>Clique para ver os registros. Sem movimentação: há {staleDays} dias ou mais.</small></h3>
      <div className="panel-indicators">
        {CARDS.map((card) => <button key={card.key} type="button" className={`panel-indicator ${counts[card.key] && card.tone ? card.tone : ""}`} onClick={() => onDrill(card.key)}><small>{card.label}</small><strong>{counts[card.key]}</strong></button>)}
      </div>
    </section>

    <div className="report-columns equal">
      <section className="report-card">
        <div className="report-card-head"><div><h3>Chamados: tempos e SLA</h3><p>{periodText}. SLA em horas corridas, por urgência.</p></div></div>
        <table className="report-table"><thead><tr><th /><th>Média</th><th>Mediana</th><th>No prazo</th></tr></thead><tbody>
          <tr><td>Primeira resposta</td><td>{formatDuration(quality.avgResponseMinutes)}</td><td>{formatDuration(quality.medianResponseMinutes)}</td><td>{percent(quality.responseRate)}</td></tr>
          <tr><td>Solução</td><td>{formatDuration(quality.avgResolutionMinutes)}</td><td>{formatDuration(quality.medianResolutionMinutes)}</td><td>{percent(quality.resolutionRate)}</td></tr>
        </tbody></table>
        <p className="panel-note">Prazos contados de quem abriu no período; tempos de quem foi respondido ou resolvido nele.</p>
      </section>
      <section className="report-card">
        <div className="report-card-head"><div><h3>Demandas: entregas</h3><p>{periodText}. Demandas não têm SLA, só o próprio prazo.</p></div></div>
        <table className="report-table"><tbody>
          <tr><td>Concluídas</td><td>{delivery.done}</td></tr>
          <tr><td>Da abertura à conclusão (média)</td><td>{days(delivery.averageDays)}</td></tr>
          <tr><td>Entregues dentro do prazo</td><td>{delivery.withDue ? `${delivery.onTime} de ${delivery.withDue} (${percent(delivery.onTime / delivery.withDue)})` : "—"}</td></tr>
        </tbody></table>
        <p className="panel-note">{delivery.done > delivery.withDue ? `${delivery.done - delivery.withDue} sem prazo ficam fora da conta de pontualidade.` : "Todas as concluídas tinham prazo."}</p>
      </section>
    </div>

    <div className="report-columns equal">
      {statusRows.map((table) => <section key={table.title} className="report-card">
        <div className="report-card-head"><div><h3>{table.title}: tempo em cada status</h3><p>Quem está nele agora e quanto cada passagem registrada durou.</p></div></div>
        {table.rows.length ? <div className="report-table-wrap"><table className="report-table">
          <thead><tr><th>Status</th><th>Agora</th><th>Há (média)</th><th>Mais antigo</th><th>Passagens</th><th>Duração média</th></tr></thead>
          <tbody>{table.rows.map((row) => <tr key={row.status}><td>{table.labels[row.status] ?? row.status}</td><td>{row.now}{row.unknown > 0 && <small title="Demandas importadas sem histórico: não dá para saber desde quando"> ({row.unknown} sem data)</small>}</td><td>{days(row.averageNow)}</td><td>{days(row.oldest)}</td><td>{row.passages}</td><td>{days(row.averagePassage)}</td></tr>)}</tbody>
        </table></div> : <p className="muted">Nada nestes filtros.</p>}
      </section>)}
    </div>
    <p className="panel-note">O histórico começa quando o Portal registrou cada mudança. Demandas importadas de planilha e chamados do Jira não trazem o que aconteceu antes.</p>

    <section className="report-card">
      <div className="report-card-head"><div><h3>Há mais tempo no mesmo status</h3><p>Em aberto, fora o Backlog. Candidatos a decisão ou ajuda.</p></div></div>
      {stuck.length ? <ul className="attention-list">{stuck.map((item) => <li key={item.key}><button type="button" onClick={() => onOpen(item)}><span className="task-code">{item.code}</span><span>{item.title}</span><small>{item.statusLabel} há {days(daysBetween(item.statusSince!, today))} · {ownerOf(item)}</small></button></li>)}</ul> : <p className="muted">Nada nestes filtros.</p>}
    </section>
  </>;
}
