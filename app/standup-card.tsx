"use client";

// Daily assíncrona na Visão geral, só na segunda-feira: responder em 1 minuto e ver o que o time disse.
// Cada time (ex.: Suporte e Desenvolvimento) tem a sua aba; a do seu time abre primeiro.
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLiveRefresh } from "./live";
import { isDailyDay } from "./standup-rules";
import ChevronDown from "lucide-react/icons/chevron-down";
import MessageSquareText from "lucide-react/icons/message-square-text";
import OctagonAlert from "lucide-react/icons/octagon-alert";
import Pencil from "lucide-react/icons/pencil";

type Entry = { memberId: number; name: string; yesterday: string; today: string; blockers: string; updatedAt: string; teamIds?: number[] };
type Data = { day: string; isDailyDay?: boolean; canWrite: boolean; mine: Entry | null; previousPlan: string; entries: Entry[]; missing: { id: number; name: string; teamIds?: number[] }[]; teams?: { id: number; name: string }[]; myTeams?: number[] };

/** Aba de quem não está em nenhum time. */
const NO_TEAM = 0;
const inGroup = (teamIds: number[] | undefined, group: number | null) => group === null || (group === NO_TEAM ? !teamIds?.length : Boolean(teamIds?.includes(group)));

const firstName = (name: string) => name.split(/\s+/)[0];

/** Resposta como a pessoa escreveu, sem linhas em branco sobrando (no começo, no fim ou várias seguidas). */
function tidy(text: string | null | undefined) {
  return (text ?? "").replace(/[ \t]+$/gm, "").replace(/\n{3,}/g, "\n\n").trim();
}

export function StandupCard() {
  const [data, setData] = useState<Data | null>(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ yesterday: "", today: "", blockers: "" });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [picked, setPicked] = useState<number | null>(null);

  // Abas: um time por aba e, se alguém não estiver em time nenhum, "Sem time". Com um grupo só, não há abas.
  const groups = useMemo(() => {
    if (!data) return [];
    const list = (data.teams ?? []).map((team) => ({ id: team.id, name: team.name }));
    if ([...data.entries, ...data.missing].some((person) => !person.teamIds?.length)) list.push({ id: NO_TEAM, name: "Sem time" });
    return list.length > 1 ? list : [];
  }, [data]);
  const myGroup = groups.find((item) => data?.myTeams?.includes(item.id))?.id ?? (groups.some((item) => item.id === NO_TEAM) && !data?.myTeams?.length ? NO_TEAM : groups[0]?.id);
  const group = groups.length ? (groups.some((item) => item.id === picked) ? picked : myGroup ?? null) : null;

  const load = useCallback(async () => {
    // Daily só na segunda: nos outros dias, nem pergunta ao servidor.
    if (!isDailyDay(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date()))) { setData(null); return; }
    try {
      const response = await fetch("/api/standups", { cache: "no-store" });
      if (!response.ok) return;
      const next = await response.json() as Data;
      setData(next);
    } catch { /* a daily é opcional: sem ela, a Visão geral continua */ }
  }, []);
  useLiveRefresh(load, ["standups"]);
  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load]);

  function startEditing() {
    if (!data) return;
    setForm(data.mine ? { yesterday: data.mine.yesterday, today: data.mine.today, blockers: data.mine.blockers } : { yesterday: data.previousPlan, today: "", blockers: "" });
    setError("");
    setEditing(true);
  }

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const response = await fetch("/api/standups", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "save", ...form }) });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Não foi possível salvar.");
      setEditing(false);
      setOpen(true);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar.");
    } finally {
      setSaving(false);
    }
  }

  if (!data || data.isDailyDay === false) return null;
  const entries = data.entries.filter((entry) => inGroup(entry.teamIds, group));
  const missing = data.missing.filter((person) => inGroup(person.teamIds, group));
  const blocked = entries.filter((entry) => entry.blockers);
  const answered = entries.length;
  const total = answered + missing.length;
  const tally = (id: number) => {
    const done = data.entries.filter((entry) => inGroup(entry.teamIds, id)).length;
    return `${done}/${done + data.missing.filter((person) => inGroup(person.teamIds, id)).length}`;
  };

  return <section className="standup-card" aria-labelledby="standup-title">
    <header className="standup-head">
      <span className="standup-icon"><MessageSquareText size={18} /></span>
      <div>
        <h3 id="standup-title">Daily de segunda</h3>
        <small>{answered} de {total} responderam{blocked.length ? ` · ${blocked.length} com bloqueio` : ""}</small>
      </div>
      {data.canWrite && !editing && (data.mine
        ? <button className="secondary-button" onClick={startEditing}><Pencil size={14} /> Editar a minha</button>
        : <button className="primary-button" onClick={startEditing}>Responder (1 min)</button>)}
    </header>

    {groups.length > 0 && <div className="tasks-scope standup-teams" role="tablist" aria-label="Daily por time">{groups.map((item) => <button key={item.id} type="button" role="tab" aria-selected={group === item.id} className={group === item.id ? "active" : ""} onClick={() => setPicked(item.id)}>{item.name} <small>{tally(item.id)}</small></button>)}</div>}

    {editing && <form className="standup-form" onSubmit={save}>
      <label><span>O que fiz na semana passada</span><textarea rows={2} maxLength={600} value={form.yesterday} onChange={(event) => setForm({ ...form, yesterday: event.target.value })} placeholder="Ex.: fechei o DEM-12 e atendi 3 chamados" /></label>
      <label><span>O que vou fazer esta semana</span><textarea rows={2} maxLength={600} required autoFocus value={form.today} onChange={(event) => setForm({ ...form, today: event.target.value })} placeholder="Ex.: implantação do cliente X e revisar o CH-8" /></label>
      <label><span>Bloqueios (opcional)</span><textarea rows={2} maxLength={600} value={form.blockers} onChange={(event) => setForm({ ...form, blockers: event.target.value })} placeholder="Algo travando? O líder do seu time recebe um aviso." /></label>
      {error && <p className="modal-error">{error}</p>}
      <div className="standup-form-actions"><button type="button" className="secondary-button" onClick={() => setEditing(false)}>Cancelar</button><button className="primary-button" disabled={saving || !form.today.trim()}>{saving ? "Salvando..." : "Enviar"}</button></div>
    </form>}

    {blocked.length > 0 && <ul className="standup-blockers">{blocked.map((entry) => <li key={entry.memberId}><OctagonAlert size={14} /><span><b>{firstName(entry.name)}:</b> {entry.blockers}</span></li>)}</ul>}

    {answered > 0 && <>
      <button type="button" className="standup-toggle" aria-expanded={open} onClick={() => setOpen((value) => !value)}>{open ? "Esconder as respostas" : `Ver as respostas (${answered})`} <ChevronDown size={14} /></button>
      {open && <ul className="standup-list">{entries.map((entry) => <li key={entry.memberId}>
        <strong>{entry.name}</strong>
        {tidy(entry.yesterday) && <p><span>Semana passada</span>{tidy(entry.yesterday)}</p>}
        <p><span>Esta semana</span>{tidy(entry.today)}</p>
        {tidy(entry.blockers) && <p className="blocker"><span>Bloqueio</span>{tidy(entry.blockers)}</p>}
      </li>)}</ul>}
    </>}
    {answered === 0 && groups.length > 0 && <p className="standup-missing">Ninguém deste time respondeu ainda.</p>}
    {missing.length > 0 && answered > 0 && <p className="standup-missing">Ainda não responderam: {missing.map((person) => firstName(person.name)).join(", ")}</p>}
  </section>;
}
