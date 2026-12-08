"use client";

// Painel › Modo Daily: roteiro da reunião diária (resumo, pessoas, pontos de atenção) e os encaminhamentos.
// A daily de segunda, escrita por cada pessoa, continua separada na Visão geral do Portal.
import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Plus from "lucide-react/icons/plus";
import { absenceOn, describeAbsence, type Absence } from "./absences";
import { followupStatusLabels, isFollowupOverdue, MAX_FOLLOWUP_TEXT, type Followup, type FollowupStatus } from "./followups";
import { attentionList, isOpenItem, isUnassigned, matchesIndicator, previousWorkday, type PanelItem, type StaleRule } from "./panel";
import type { Slice } from "./panel-charts";
import { relativeTime } from "./task-shared";

const brDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const recordLabel = (item: PanelItem) => `${item.code} — ${item.title}`;
const isBlocked = (item: PanelItem) => item.status === "waiting" || matchesIndicator(item, "blocked", { from: "", to: "" });

type Loaded = { me: number; canManage: boolean; followups: Followup[] };
type Draft = { id: number | null; record: string; text: string; responsibleId: string; dueDate: string };

export function PanelDaily({ items, allItems, filtering, people, absences, stale, today, refreshedAt, showPeople, ownerOf, onDrill, onOpen }: {
  items: PanelItem[]; allItems: PanelItem[]; filtering: boolean; people: { id: number; name: string }[]; absences: readonly Absence[];
  stale: StaleRule; today: string; refreshedAt: number | null; showPeople: boolean; ownerOf: (item: PanelItem) => string;
  onDrill: (slice: Slice) => void; onOpen: (item: PanelItem) => void;
}) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState("");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [showClosed, setShowClosed] = useState(false);
  const [shown, setShown] = useState(12);
  const since = previousWorkday(today);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/standups?followups=1", { cache: "no-store" });
      const json = await response.json() as Loaded & { error?: string };
      if (!response.ok) throw new Error(json.error || "Não foi possível carregar os encaminhamentos.");
      setLoaded(json);
      setError("");
    } catch (err) {
      setError(err instanceof TypeError ? "Sem conexão: não foi possível carregar os encaminhamentos." : err instanceof Error ? err.message : "Não foi possível carregar os encaminhamentos.");
    }
  }, []);
  // Busca junto com os dados do Painel (ao abrir, pelo botão e a cada 5 minutos).
  useEffect(() => { queueMicrotask(() => void load()); }, [load, refreshedAt]);

  async function send(body: Record<string, unknown>) {
    setSaving(true);
    try {
      const response = await fetch("/api/standups", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const json = await response.json() as { error?: string };
      if (!response.ok) throw new Error(json.error || "Não foi possível salvar.");
      await load();
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar.");
      return false;
    } finally {
      setSaving(false);
    }
  }

  const byKey = useMemo(() => new Map(allItems.map((item) => [item.key, item])), [allItems]);
  const keyOf = (followup: Followup) => (followup.taskId ? `t${followup.taskId}` : `c${followup.ticketId}`);
  const nameOf = (id: number | null) => people.find((person) => person.id === id)?.name ?? "Pessoa removida";
  const visibleKeys = useMemo(() => new Set(items.map((item) => item.key)), [items]);
  const followups = (loaded?.followups ?? []).filter((followup) => !filtering || visibleKeys.has(keyOf(followup)));
  const open = followups.filter((followup) => followup.status === "open");
  const closed = followups.filter((followup) => followup.status !== "open");
  const overdue = open.filter((followup) => isFollowupOverdue(followup, today));
  const openFollowupKeys = new Set(open.map(keyOf));

  const openItems = useMemo(() => items.filter(isOpenItem), [items]);
  const doneSince = useMemo(() => items.filter((item) => item.doneDay !== null && item.doneDay >= since), [items, since]);
  const attention = useMemo(() => attentionList(items, stale), [items, stale]);

  const summary: { label: string; list: PanelItem[]; tone?: "danger" | "warn" }[] = [
    { label: `Concluídos desde ${brDay(since)}`, list: doneSince },
    { label: `Novos desde ${brDay(since)}`, list: items.filter((item) => item.status !== "canceled" && item.openedDay !== null && item.openedDay >= since) },
    { label: "Em andamento", list: openItems.filter((item) => item.status === "doing") },
    { label: "Atrasados", list: openItems.filter((item) => item.late), tone: "danger" },
    { label: "Bloqueados ou aguardando", list: openItems.filter(isBlocked), tone: "warn" },
    { label: "Sem responsável", list: openItems.filter(isUnassigned), tone: "warn" },
  ];

  const persons = showPeople ? people.map((person) => {
    const mine = items.filter((item) => item.ownerIds.includes(person.id));
    const groups: [string, PanelItem[]][] = [
      ["Fazendo", mine.filter((item) => item.status === "doing")],
      [`Concluiu desde ${brDay(since)}`, mine.filter((item) => item.doneDay !== null && item.doneDay >= since)],
      ["Travado", mine.filter((item) => isOpenItem(item) && isBlocked(item))],
      ["Atrasado", mine.filter((item) => isOpenItem(item) && item.late)],
    ];
    return { ...person, groups, pending: open.filter((followup) => followup.responsibleId === person.id), absent: absenceOn(absences, person.id, today) };
  }).filter((person) => person.pending.length > 0 || person.groups.some(([, list]) => list.length > 0)) : [];

  const recordOptions = useMemo(() => [...allItems].filter(isOpenItem).sort((a, b) => a.code.localeCompare(b.code, "pt-BR", { numeric: true })), [allItems]);
  const startDraft = (item?: PanelItem) => { setError(""); setDraft({ id: null, record: item ? recordLabel(item) : "", text: "", responsibleId: item?.ownerIds[0] ? String(item.ownerIds[0]) : "", dueDate: "" }); };

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!draft) return;
    const fields = { text: draft.text, responsibleId: Number(draft.responsibleId), dueDate: draft.dueDate };
    if (draft.id) { if (await send({ action: "followup_update", id: draft.id, ...fields })) setDraft(null); return; }
    const record = allItems.find((item) => recordLabel(item) === draft.record);
    if (!record) { setError("Escolha a demanda ou o chamado na lista."); return; }
    if (await send({ action: "followup_create", ...(record.kind === "task" ? { taskId: record.id } : { ticketId: record.id }), ...fields })) setDraft(null);
  }

  function followupRow(followup: Followup) {
    const item = byKey.get(keyOf(followup));
    const late = isFollowupOverdue(followup, today);
    const mayStatus = loaded!.canManage || followup.responsibleId === loaded!.me;
    const setStatus = (status: FollowupStatus) => void send({ action: "followup_update", id: followup.id, status });
    return <li key={followup.id} className={`panel-followup ${followup.status}`}>
      <p>{followup.text}</p>
      <small>
        {item && <button type="button" className="link-button" onClick={() => onOpen(item)}>{recordLabel(item)}</button>}
        <span>{nameOf(followup.responsibleId)}</span>
        <span className={late ? "late" : ""}>prazo {brDay(followup.dueDate)}{late ? " · vencido" : ""}</span>
        {followup.status !== "open" && <span>{followupStatusLabels[followup.status]}</span>}
        <span>criado por {followup.createdByName}</span>
      </small>
      <div className="panel-followup-actions">
        {mayStatus && followup.status === "open" && <button type="button" className="secondary-button" disabled={saving} onClick={() => setStatus("done")}>Concluir</button>}
        {mayStatus && followup.status !== "open" && <button type="button" className="secondary-button" disabled={saving} onClick={() => setStatus("open")}>Reabrir</button>}
        {loaded!.canManage && followup.status === "open" && <>
          <button type="button" className="link-button" onClick={() => { setError(""); setDraft({ id: followup.id, record: item ? recordLabel(item) : "", text: followup.text, responsibleId: String(followup.responsibleId ?? ""), dueDate: followup.dueDate }); }}>Editar</button>
          <button type="button" className="link-button" disabled={saving} onClick={() => setStatus("canceled")}>Cancelar encaminhamento</button>
        </>}
        <details><summary>Histórico</summary><ul className="panel-history">{followup.events.map((event) => <li key={event.id}><b>{event.actorName}</b> {event.body}<small>{relativeTime(event.createdAt)}</small></li>)}</ul></details>
      </div>
    </li>;
  }

  return <>
    <section className="panel-group" aria-label="Resumo da reunião">
      <h3>Resumo <small>Desde o último dia útil. O período dos filtros não vale aqui.</small></h3>
      <div className="panel-indicators">
        {summary.map((card) => <button key={card.label} type="button" className={`panel-indicator ${card.list.length && card.tone ? card.tone : ""}`} onClick={() => onDrill({ label: card.label, keys: card.list.map((item) => item.key) })}><small>{card.label}</small><strong>{card.list.length}</strong></button>)}
        <div className={`panel-indicator ${overdue.length ? "danger" : ""}`}><small>Encaminhamentos vencidos</small><strong>{loaded ? overdue.length : "…"}</strong></div>
      </div>
    </section>

    <section className="report-card panel-followups">
      <div className="report-card-head">
        <div><h3>Encaminhamentos</h3><p>Decisões da reunião, cada uma ligada a uma demanda ou chamado.</p></div>
        <div className="panel-records-actions">
          {closed.length > 0 && <button type="button" className="secondary-button" aria-pressed={showClosed} onClick={() => setShowClosed((value) => !value)}>{showClosed ? "Esconder encerrados" : `Encerrados em 30 dias (${closed.length})`}</button>}
          {loaded?.canManage && !draft && <button type="button" className="primary-button" onClick={() => startDraft()}><Plus size={15} /> Novo encaminhamento</button>}
        </div>
      </div>
      {error && <p className="alert error" role="alert">{error}</p>}
      {draft && <form className="panel-followup-form" onSubmit={(event) => void save(event)}>
        <label>Demanda ou chamado
          <input list="panel-records-list" value={draft.record} disabled={draft.id !== null} required onChange={(event) => setDraft({ ...draft, record: event.target.value })} placeholder="Digite o código ou o título" />
        </label>
        <datalist id="panel-records-list">{recordOptions.map((item) => <option key={item.key} value={recordLabel(item)} />)}</datalist>
        <label>O que ficou decidido
          <textarea value={draft.text} required maxLength={MAX_FOLLOWUP_TEXT} rows={2} onChange={(event) => setDraft({ ...draft, text: event.target.value })} />
        </label>
        <label>Responsável
          <select value={draft.responsibleId} required onChange={(event) => setDraft({ ...draft, responsibleId: event.target.value })}>
            <option value="">Escolha</option>
            {people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}
          </select>
        </label>
        <label>Prazo
          <input type="date" value={draft.dueDate} required onChange={(event) => setDraft({ ...draft, dueDate: event.target.value })} />
        </label>
        <div className="panel-followup-actions">
          <button type="submit" className="primary-button" disabled={saving}>{saving ? "Salvando…" : draft.id ? "Salvar mudanças" : "Registrar"}</button>
          <button type="button" className="secondary-button" onClick={() => { setDraft(null); setError(""); }}>Voltar</button>
        </div>
      </form>}
      {!loaded ? (error ? null : <div className="loading-list"><span /></div>) : open.length ? <ul className="panel-followup-list">{[...overdue, ...open.filter((followup) => !isFollowupOverdue(followup, today))].map(followupRow)}</ul> : <p className="muted">Nenhum encaminhamento em aberto{filtering ? " nestes filtros" : ""}.</p>}
      {loaded && showClosed && <ul className="panel-followup-list">{closed.map(followupRow)}</ul>}
    </section>

    <section className="report-card">
      <div className="report-card-head"><div><h3>Pontos de atenção</h3><p>Atrasados, SLA, bloqueados, urgentes sem responsável e parados. Os com mais motivos primeiro.</p></div></div>
      {attention.length ? <ul className="panel-attention">{attention.slice(0, shown).map(({ item, reasons }) => <li key={item.key}>
        <button type="button" className="panel-attention-main" onClick={() => onOpen(item)}>
          <span><b className="task-code">{item.code}</b> {item.title}</span>
          <small>{[item.client, item.statusLabel, ownerOf(item)].filter(Boolean).join(" · ")}</small>
        </button>
        <span className="panel-reasons">{reasons.map((reason) => <em key={reason}>{reason}</em>)}{openFollowupKeys.has(item.key) && <em className="has-followup">Já encaminhado</em>}</span>
        {loaded?.canManage && <button type="button" className="secondary-button" onClick={() => { startDraft(item); document.querySelector(".panel-followups")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>Encaminhar</button>}
      </li>)}</ul> : <p className="muted">Nada pedindo atenção com estes filtros.</p>}
      {attention.length > shown && <button type="button" className="secondary-button panel-more" onClick={() => setShown((value) => value + 12)}>Mostrar mais ({attention.length - shown} restantes)</button>}
    </section>

    {showPeople && <section className="report-card">
      <div className="report-card-head"><div><h3>Pessoa por pessoa</h3><p>Quem tem algo para falar. Clique no nome para abrir.</p></div></div>
      {persons.length ? <div className="panel-people">{persons.map((person) => <details key={person.id}>
        <summary>
          <strong>{person.name}</strong>
          {person.absent && <span className="person-away inline">{describeAbsence(person.absent, today)}</span>}
          <small>{[...person.groups.filter(([, list]) => list.length).map(([title, list]) => `${title}: ${list.length}`), person.pending.length ? `Encaminhamentos: ${person.pending.length}` : ""].filter(Boolean).join(" · ")}</small>
        </summary>
        {person.groups.filter(([, list]) => list.length).map(([title, list]) => <div key={title}><h4>{title}</h4>
          <ul className="attention-list">{list.map((item) => <li key={item.key}><button type="button" onClick={() => onOpen(item)}><span className="task-code">{item.code}</span><span>{item.title}</span><small>{item.statusLabel}</small></button></li>)}</ul>
        </div>)}
        {person.pending.length > 0 && <div><h4>Encaminhamentos em aberto</h4><ul className="panel-history">{person.pending.map((followup) => <li key={followup.id}>{followup.text}<small>prazo {brDay(followup.dueDate)}</small></li>)}</ul></div>}
      </details>)}</div> : <p className="muted">Ninguém com movimentação nestes filtros.</p>}
    </section>}
  </>;
}
