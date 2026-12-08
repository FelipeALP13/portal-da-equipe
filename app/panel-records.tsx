"use client";

// Painel › Registros: demandas e chamados na mesma tabela, com os filtros e o indicador escolhidos.
import { useEffect, useMemo, useState } from "react";
import ChevronRight from "lucide-react/icons/chevron-right";
import Download from "lucide-react/icons/download";
import ExternalLink from "lucide-react/icons/external-link";
import X from "lucide-react/icons/x";
import { compareItems, daysBetween, extraIndicators, indicators, isOpenItem, jiraDueText, panelPriorityLabels, type IndicatorKey, type PanelItem } from "./panel";
import { describeTaskEvent, type TaskEventKind } from "./tasks";
import { describeTicketEvent, type TicketEventKind } from "./tickets";
import { relativeTime } from "./task-shared";
import { downloadXlsx } from "./xlsx-writer";

const PAGE = 50;
const brDay = (day: string | null) => (day ? `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}` : "—");
const dueSourceLabel = { demand: "", sla: "SLA", jira: "Jira" } as const;

export type RecordNames = { people: Map<number, string>; teams: Map<number, string> };

/** Quem está com o item; deixa claro quando o Jira não informa ou ainda não foi consultado. */
export function ownerText(item: PanelItem, people: Map<number, string>) {
  const own = item.ownerIds.map((id) => people.get(id) ?? "Pessoa removida").join(", ");
  if (item.source !== "jira") return own || "Sem responsável";
  const jira = item.jiraAssignee === null ? "Jira: ainda não buscado" : item.jiraAssignee ? `${item.jiraAssignee} (Jira)` : "sem responsável no Jira";
  return own ? `${own} · ${jira}` : jira;
}

function History({ item }: { item: PanelItem }) {
  const [events, setEvents] = useState<{ id: number; kind: string; body: string; actorName: string; createdAt: string }[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    void fetch(item.kind === "task" ? `/api/tasks?taskId=${item.id}` : `/api/tickets?ticketId=${item.id}`, { cache: "no-store" })
      .then(async (response) => {
        const json = await response.json() as { events?: NonNullable<typeof events>; error?: string };
        if (!response.ok) throw new Error(json.error || "Não foi possível carregar o histórico.");
        if (!cancelled) setEvents(json.events ?? []);
      })
      .catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : "Não foi possível carregar o histórico."); });
    return () => { cancelled = true; };
  }, [item.kind, item.id]);

  if (error) return <p className="muted" role="alert">{error}</p>;
  if (!events) return <div className="loading-list"><span /></div>;
  const moves = events.filter((event) => event.kind !== "comment").slice(-8).reverse();
  const imported = events.some((event) => event.kind === "imported");
  return <>
    {moves.length ? <ul className="panel-history">{moves.map((event) => <li key={event.id}>
      <b>{event.actorName}</b> {item.kind === "task" ? describeTaskEvent(event.kind as TaskEventKind, event.body) : describeTicketEvent(event.kind as TicketEventKind, event.body)}
      <small>{relativeTime(event.createdAt)}</small>
    </li>)}</ul> : <p className="muted">Nenhuma movimentação registrada.</p>}
    {imported && <p className="muted small">Veio de planilha: o que aconteceu antes da importação não está no histórico.</p>}
  </>;
}

export function PanelRecords({ items, indicator, sliceLabel, onClearIndicator, names, today, onOpen }: {
  items: PanelItem[]; indicator: IndicatorKey | null; sliceLabel?: string; onClearIndicator: () => void; names: RecordNames; today: string; onOpen: (item: PanelItem) => void;
}) {
  const [open, setOpen] = useState<string | null>(null);
  const [shown, setShown] = useState(PAGE);
  const sorted = useMemo(() => [...items].sort(compareItems), [items]);
  const label = sliceLabel || [...indicators, ...extraIndicators].find((entry) => entry.key === indicator)?.label;
  const team = (id: number | null) => (id ? names.teams.get(id) ?? "—" : "Sem time");

  function exportExcel() {
    downloadXlsx(`painel-registros-${today}.xlsx`, [{
      name: "Registros",
      columns: [
        { header: "Código", width: 10 }, { header: "Tipo", width: 10 }, { header: "Título", width: 50 }, { header: "Cliente", width: 22 }, { header: "Projeto", width: 22 },
        { header: "Solicitante", width: 22 }, { header: "Responsável", width: 30 }, { header: "Time", width: 16 }, { header: "Prioridade", width: 14 }, { header: "Status", width: 20 },
        { header: "Abertura", type: "date", width: 12 }, { header: "No status desde", type: "date", width: 16 }, { header: "Último movimento", type: "date", width: 16 }, { header: "Prazo", type: "date", width: 12 }, { header: "Origem do prazo", width: 14 }, { header: "Prazo no Jira", width: 26 }, { header: "Atrasado", width: 10 }, { header: "Impedimento", width: 40 },
      ],
      rows: sorted.map((item) => [item.code, item.kind === "task" ? "Demanda" : "Chamado", item.title, item.client, item.project, item.requester, ownerText(item, names.people), team(item.teamId),
        panelPriorityLabels[item.priority], item.statusLabel, item.openedDay, item.statusSince, item.lastMoveDay, item.dueDay, item.dueSource === "demand" ? "Demanda" : item.dueSource ? dueSourceLabel[item.dueSource] : "", item.jiraDue === undefined ? "" : item.jiraDue === null ? "Ainda não buscado" : item.jiraDue ? brDay(item.jiraDue) : "Sem prazo no Jira", item.late ? "Sim" : "", item.impediment]),
    }]);
  }

  return <section className="report-card panel-records">
    <div className="report-card-head">
      <div><h3>Registros</h3><p>{sorted.length} {sorted.length === 1 ? "registro" : "registros"} · atrasados e mais urgentes primeiro. Clique numa linha para ver os detalhes.</p></div>
      <div className="panel-records-actions">
        {label && <button type="button" className="secondary-button" onClick={onClearIndicator} title="Tirar este recorte">{label} <X size={14} /></button>}
        <button type="button" className="secondary-button" onClick={exportExcel} disabled={!sorted.length}><Download size={15} /> Exportar Excel</button>
      </div>
    </div>
    {sorted.length ? <div className="panel-table" role="table" aria-label="Demandas e chamados">
      <div className="panel-row panel-row-head" role="row">{["Registro", "Responsável", "Time", "Prioridade", "Status", "Prazo", "Aberto há", "No status há"].map((title) => <span key={title} role="columnheader">{title}</span>)}</div>
      {sorted.slice(0, shown).map((item) => {
        const expanded = open === item.key;
        const age = item.openedDay ? daysBetween(item.openedDay, item.doneDay ?? today) : null;
        const inStatus = item.statusSince && isOpenItem(item) ? daysBetween(item.statusSince, today) : null;
        return <div key={item.key} className={`panel-entry ${expanded ? "expanded" : ""}`}>
          <button type="button" className="panel-row" role="row" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : item.key)}>
            <span role="cell" className="panel-main"><ChevronRight size={14} aria-hidden="true" /><span><strong><b className="task-code">{item.code}</b> {item.title}</strong><small>{[item.client, item.externalKey, item.category].filter(Boolean).join(" · ") || (item.kind === "task" ? "Demanda" : "Chamado")}</small></span></span>
            <span role="cell">{ownerText(item, names.people)}</span>
            <span role="cell">{team(item.teamId)}</span>
            <span role="cell"><b className={`panel-priority p${item.priority}`}>{panelPriorityLabels[item.priority]}</b></span>
            <span role="cell">{item.statusLabel}</span>
            <span role="cell" className={item.late ? "late" : item.soon ? "soon" : ""}>{brDay(item.dueDay)}{item.dueSource && dueSourceLabel[item.dueSource] && <small> {dueSourceLabel[item.dueSource]}</small>}{item.late && <small className="panel-flag"> atrasado</small>}{jiraDueText(item) && <small className="panel-jira-due">{jiraDueText(item)}</small>}</span>
            <span role="cell"><small className="panel-narrow">Aberto há </small>{age === null ? "—" : `${age} ${age === 1 ? "dia" : "dias"}`}</span>
            <span role="cell" title={item.statusSince ? undefined : "Importada de planilha, sem histórico"}><small className="panel-narrow">No status há </small>{inStatus === null ? "—" : `${inStatus} ${inStatus === 1 ? "dia" : "dias"}`}</span>
          </button>
          {expanded && <div className="panel-detail">
            <div>
              <p className="panel-summary">{item.summary.trim() ? item.summary.slice(0, 600) + (item.summary.length > 600 ? "…" : "") : "Sem descrição."}</p>
              <dl>
                <div><dt>Solicitante</dt><dd>{item.requester || "—"}</dd></div>
                {item.project && <div><dt>Projeto</dt><dd>{item.project}</dd></div>}
                <div><dt>Abertura</dt><dd>{brDay(item.openedDay)}</dd></div>
                <div><dt>Último movimento</dt><dd>{brDay(item.lastMoveDay)}</dd></div>
                <div><dt>No status desde</dt><dd>{item.statusSince ? brDay(item.statusSince) : "Sem histórico (importada)"}</dd></div>
                {!isOpenItem(item) && <div><dt>{item.kind === "task" ? "Conclusão" : "Solução"}</dt><dd>{brDay(item.doneDay)}</dd></div>}
                {item.jiraDue !== undefined && <div><dt>Prazo no Jira</dt><dd>{item.jiraDue === null ? "Ainda não buscado" : item.jiraDue ? brDay(item.jiraDue) : "O Jira não tem prazo"}</dd></div>}
                <div><dt>Impedimentos</dt><dd>{item.impediment || "Nenhum registrado"}</dd></div>
              </dl>
              <button type="button" className="primary-button" onClick={() => onOpen(item)}><ExternalLink size={15} /> {item.kind === "task" ? "Abrir demanda" : "Abrir chamado"}</button>
            </div>
            <div><h4>Movimentações</h4><History item={item} /></div>
          </div>}
        </div>;
      })}
    </div> : <p className="muted">Nada com estes filtros.</p>}
    {sorted.length > shown && <button type="button" className="secondary-button panel-more" onClick={() => setShown((value) => value + PAGE)}>Mostrar mais ({sorted.length - shown} restantes)</button>}
  </section>;
}
