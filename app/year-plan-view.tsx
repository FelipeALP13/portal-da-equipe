"use client";

// Planejamento Anual: o plano do ano com objetivos, iniciativas, checklist e documento oficial.
// Só administradores e líderes de time chegam aqui; quem altera o quê é conferido no servidor (/api/planning).
import { useCallback, useEffect, useState } from "react";
import ChevronDown from "lucide-react/icons/chevron-down";
import Download from "lucide-react/icons/download";
import FileText from "lucide-react/icons/file-text";
import Pencil from "lucide-react/icons/pencil";
import Plus from "lucide-react/icons/plus";
import Target from "lucide-react/icons/target";
import Trash2 from "lucide-react/icons/trash-2";
import Upload from "lucide-react/icons/upload";
import X from "lucide-react/icons/x";
import { askConfirm } from "./confirm-dialog";
import YearPlanImport from "./year-plan-import";
import { NavTabs } from "./nav-tabs";
import { Flags, History, Links, Progress, Summary, type LinkView } from "./year-plan-follow";
import { assignableTeams, matchesFilter, type Flag, type InitiativeFilter, type TeamSummary, initiativeStatusLabels, initiativeStatuses, MAX_CHECKLIST_TEXT, MAX_DESCRIPTION, MAX_TITLE, planStatusLabels, type InitiativeStatus, type PlanStatus } from "./planning";

type Team = { id: number; name: string; color: string | null };
type Person = { id: number; name: string };
type Item = { id: number; text: string; done: boolean; doneByName: string | null };
type Objective = { id: number; title: string; description: string; teamId: number | null; ownerId: number | null; dueDate: string | null; initiativeCount: number; canManage: boolean; percent: number | null; flags: string[] };
type Initiative = { id: number; objectiveId: number; title: string; description: string; teamId: number | null; ownerId: number | null; startDate: string | null; dueDate: string | null; status: InitiativeStatus; checklist: Item[]; canManage: boolean; percent: number | null; flags: Flag[]; links: LinkView[] };
type Document = { id: number; fileName: string; size: number; uploadedByName: string; url: string };
type Data = {
  year: number; years: { year: number; status: PlanStatus }[]; teams: Team[]; people: Person[];
  me: { isAdmin: boolean; canManagePlan: boolean; canManageDocuments: boolean; ledTeamIds: number[] };
  plan: { id: number; year: number; title: string; status: PlanStatus; percent: number | null } | null;
  summary: { overall: TeamSummary; teams: TeamSummary[] };
  objectives: Objective[]; initiatives: Initiative[]; documents: Document[];
};
type Editing = { kind: "objective"; item: Objective | null } | { kind: "initiative"; objectiveId: number; item: Initiative | null } | null;

async function post(payload: Record<string, unknown>) {
  const response = await fetch("/api/planning", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const data = await response.json() as { error?: string };
  if (!response.ok) throw new Error(data.error || "Não foi possível salvar.");
  return data;
}

const dateText = (value: string | null) => (value ? value.split("-").reverse().join("/") : "Sem prazo");
const sizeText = (bytes: number) => (bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);
const currentYear = () => Number(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo", year: "numeric" }).format(new Date()));

export default function YearPlanView({ onOpenTask }: { onOpenTask?: (taskId: number) => void }) {
  const [year, setYear] = useState(currentYear);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<Editing>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [filter, setFilter] = useState<InitiativeFilter>("all");
  const [showHistory, setShowHistory] = useState(false);
  const [importing, setImporting] = useState(false);
  // Sobe a cada alteração, para o histórico aberto buscar de novo.
  const [version, setVersion] = useState(0);

  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/planning?year=${year}`, { cache: "no-store" });
      const json = await response.json() as Data & { error?: string };
      if (!response.ok) throw new Error(json.error || "Não foi possível carregar o planejamento.");
      setData(json);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar o planejamento.");
    }
  }, [year]);
  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load]);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    try { await action(); await load(); setVersion((value) => value + 1); } catch (err) { setError(err instanceof Error ? err.message : "Não foi possível concluir."); } finally { setBusy(false); }
  }
  const act = (payload: Record<string, unknown>) => run(() => post(payload));

  if (!data) return error ? <div className="alert error"><span>{error}</span></div> : <div className="loading-list"><span /><span /></div>;

  const { plan, me } = data;
  const archived = plan?.status === "archived";
  const years = [...new Set([currentYear(), currentYear() + 1, ...data.years.map((entry) => entry.year)])].sort((a, b) => a - b);
  const teamName = (id: number | null) => (id === null ? "Geral" : data.teams.find((team) => team.id === id)?.name ?? "Time removido");
  const personName = (id: number | null) => (id === null ? "Sem responsável" : data.people.find((person) => person.id === id)?.name ?? "Pessoa inativa");
  const canCreateObjective = Boolean(plan) && !archived && (me.isAdmin || me.ledTeamIds.length > 0);

  async function removePlan() {
    if (!plan || !await askConfirm(`Excluir o plano de ${plan.year}? Os objetivos, iniciativas, checklists e documentos dele também são apagados. Esta ação não pode ser desfeita.`)) return;
    await act({ action: "deletePlan", planId: plan.id });
  }

  return <div className="year-plan">
    <div className="tasks-toolbar">
      <NavTabs mode="choice" className="tasks-scope" label="Ano do plano" value={year} onChange={(value) => { setData(null); setYear(value); }} items={years.map((value) => ({ key: value, label: String(value) }))} />
      {plan && !archived && me.canManagePlan && <button type="button" className="secondary-button" onClick={() => setImporting(true)}><Upload size={15} /> Importar planilha</button>}
      {canCreateObjective && <button className="primary-button" disabled={busy} onClick={() => setEditing({ kind: "objective", item: null })}><Plus size={16} /> Novo objetivo</button>}
    </div>
    {error && <div className="alert error"><span>{error}</span><button onClick={() => setError("")} aria-label="Fechar aviso"><X size={16} /></button></div>}

    {!plan ? <div className="empty-state">
      <span><Target /></span>
      <h3>Ainda não há plano para {year}</h3>
      <p>{me.canManagePlan ? "Crie o plano como rascunho e vá montando os objetivos. Publique quando estiver pronto." : "Um administrador cria o plano do ano. Depois disso, você monta os objetivos do seu time."}</p>
      {me.canManagePlan && <button className="primary-button" disabled={busy} onClick={() => act({ action: "createPlan", year })}><Plus size={16} /> Criar o plano de {year}</button>}
    </div> : <>
      <section className="yp-plan">
        <div>
          <h2>{plan.title || `Plano de ${plan.year}`}</h2>
          <span className={`yp-pill ${plan.status}`}>{planStatusLabels[plan.status]}</span>
        </div>
        {me.canManagePlan && <div className="yp-actions">
          {plan.status === "draft" && <button className="primary-button" disabled={busy} onClick={() => act({ action: "updatePlan", planId: plan.id, status: "published" })}>Publicar plano</button>}
          {plan.status === "published" && <button className="secondary-button" disabled={busy} onClick={() => act({ action: "updatePlan", planId: plan.id, status: "draft" })}>Voltar a rascunho</button>}
          {plan.status !== "archived" ? <button className="secondary-button" disabled={busy} onClick={() => act({ action: "updatePlan", planId: plan.id, status: "archived" })}>Arquivar</button>
            : <button className="secondary-button" disabled={busy} onClick={() => act({ action: "updatePlan", planId: plan.id, status: "draft" })}>Reabrir</button>}
          <button className="secondary-button modal-delete" disabled={busy} onClick={removePlan}><Trash2 size={15} /> Excluir</button>
        </div>}
      </section>
      {archived && <p className="muted">Este plano está arquivado: nada pode ser alterado. {me.canManagePlan ? "Reabra para editar." : ""}</p>}

      <Summary percent={plan.percent} overall={data.summary.overall} teams={data.summary.teams} teamName={teamName} />

      <Documents planId={plan.id} documents={data.documents} canManage={me.canManageDocuments && !archived} onChange={load} onError={setError} />

      {data.objectives.length > 0 && <div className="tasks-toolbar">
        <NavTabs mode="choice" className="tasks-scope" label="Quais iniciativas" value={filter} onChange={setFilter} items={[{ key: "all", label: "Todas" }, { key: "late", label: "Atrasadas", count: data.summary.overall.late || null }, { key: "pending", label: "Com pendências", count: data.summary.overall.pending || null }]} />
        <button type="button" className="secondary-button" aria-pressed={showHistory} onClick={() => setShowHistory((value) => !value)}>{showHistory ? "Esconder histórico" : "Histórico"}</button>
      </div>}
      {showHistory && <History year={plan.year} version={version} />}

      {!data.objectives.length ? <div className="empty-state"><span><Target /></span><h3>Nenhum objetivo ainda</h3><p>{canCreateObjective ? "Comece em Novo objetivo." : "Quando houver objetivos do seu time ou gerais, eles aparecem aqui."}</p></div>
        : <ul className="yp-objectives">{data.objectives.map((objective) => {
          const initiatives = data.initiatives.filter((item) => item.objectiveId === objective.id && matchesFilter(item.flags, filter));
          if (filter !== "all" && !initiatives.length) return null;
          const canAdd = !archived && (me.isAdmin || me.ledTeamIds.length > 0);
          return <li key={objective.id} className="yp-objective">
            <header>
              <div>
                <h3>{objective.title}</h3>
                <p className="yp-meta"><span className="yp-team">{teamName(objective.teamId)}</span><span>{personName(objective.ownerId)}</span><span>{dateText(objective.dueDate)}</span></p>
                <div className="yp-measure"><Progress percent={objective.percent} label={`Andamento de ${objective.title}`} /><Flags flags={objective.flags} objective /></div>
              </div>
              <div className="yp-actions">
                {objective.canManage && !archived && <button className="yp-icon" onClick={() => setEditing({ kind: "objective", item: objective })} aria-label={`Editar o objetivo ${objective.title}`} title="Editar"><Pencil size={15} /></button>}
                {me.isAdmin && !archived && <button className="yp-icon danger" disabled={busy} onClick={async () => { if (await askConfirm(`Excluir o objetivo “${objective.title}”? As iniciativas dele também são apagadas.`)) await act({ action: "deleteObjective", objectiveId: objective.id }); }} aria-label={`Excluir o objetivo ${objective.title}`} title="Excluir"><Trash2 size={15} /></button>}
              </div>
            </header>
            {objective.description && <p className="yp-text">{objective.description}</p>}

            <ul className="yp-initiatives">{initiatives.map((initiative) => {
              const expanded = open === initiative.id;
              const done = initiative.checklist.filter((item) => item.done).length;
              const editable = initiative.canManage && !archived;
              return <li key={initiative.id}>
                <button type="button" className="yp-row" aria-expanded={expanded} onClick={() => setOpen(expanded ? null : initiative.id)}>
                  <ChevronDown size={15} aria-hidden="true" />
                  <span className="yp-row-title"><strong>{initiative.title}</strong><small>{teamName(initiative.teamId ?? objective.teamId)} · {personName(initiative.ownerId)} · {dateText(initiative.dueDate)}{initiative.checklist.length ? ` · ${done} de ${initiative.checklist.length} itens` : ""}</small><Flags flags={initiative.flags} /></span>
                  <Progress percent={initiative.percent} label={`Andamento de ${initiative.title}`} />
                  <span className={`yp-pill ${initiative.status}`}>{initiativeStatusLabels[initiative.status]}</span>
                </button>
                {expanded && <div className="yp-detail">
                  {initiative.description && <p className="yp-text">{initiative.description}</p>}
                  {initiative.startDate && <p className="muted">Início em {dateText(initiative.startDate)}.</p>}
                  <Checklist initiative={initiative} editable={editable} busy={busy} act={act} />
                  <Links initiativeId={initiative.id} links={initiative.links} editable={editable} busy={busy} act={act} onOpenTask={onOpenTask} />
                  {editable && <div className="yp-actions">
                    <button className="secondary-button" onClick={() => setEditing({ kind: "initiative", objectiveId: objective.id, item: initiative })}><Pencil size={14} /> Editar iniciativa</button>
                    <button className="secondary-button modal-delete" disabled={busy} onClick={async () => { if (await askConfirm(`Excluir a iniciativa “${initiative.title}”? O checklist dela também é apagado.`)) await act({ action: "deleteInitiative", initiativeId: initiative.id }); }}><Trash2 size={14} /> Excluir</button>
                  </div>}
                </div>}
              </li>;
            })}</ul>
            {canAdd && <button type="button" className="link-button" onClick={() => setEditing({ kind: "initiative", objectiveId: objective.id, item: null })}><Plus size={14} /> Nova iniciativa</button>}
          </li>;
        })}</ul>}
    </>}

    {importing && plan && <YearPlanImport planId={plan.id} onClose={() => setImporting(false)} onDone={async () => { await load(); setVersion((value) => value + 1); }} />}
    {editing && plan && <PlanForm editing={editing} planId={plan.id} data={data} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await load(); }} />}
  </div>;
}

function Checklist({ initiative, editable, busy, act }: { initiative: Initiative; editable: boolean; busy: boolean; act: (payload: Record<string, unknown>) => Promise<void> }) {
  const [text, setText] = useState("");
  return <div className="yp-checklist">
    <h4>Checklist</h4>
    {!initiative.checklist.length && <p className="muted">Nenhum item.</p>}
    <ul>{initiative.checklist.map((item) => <li key={item.id} className={item.done ? "done" : ""}>
      <label><input type="checkbox" checked={item.done} disabled={!editable || busy} onChange={(event) => void act({ action: "toggleChecklistItem", itemId: item.id, done: event.target.checked })} /><span>{item.text}{item.done && item.doneByName ? <small> · {item.doneByName}</small> : null}</span></label>
      {editable && <button type="button" className="yp-icon danger" disabled={busy} onClick={() => void act({ action: "deleteChecklistItem", itemId: item.id })} aria-label={`Tirar o item ${item.text}`} title="Tirar item"><X size={14} /></button>}
    </li>)}</ul>
    {editable && <form onSubmit={(event) => { event.preventDefault(); if (!text.trim()) return; void act({ action: "addChecklistItem", initiativeId: initiative.id, text }).then(() => setText("")); }}>
      <input value={text} maxLength={MAX_CHECKLIST_TEXT} onChange={(event) => setText(event.target.value)} placeholder="Novo item do checklist" aria-label="Novo item do checklist" />
      <button className="secondary-button" disabled={busy || !text.trim()}>Adicionar</button>
    </form>}
  </div>;
}

function Documents({ planId, documents, canManage, onChange, onError }: { planId: number; documents: Document[]; canManage: boolean; onChange: () => Promise<void>; onError: (message: string) => void }) {
  const [sending, setSending] = useState(false);
  async function send(file: File | undefined, input: HTMLInputElement) {
    if (!file) return;
    setSending(true);
    onError("");
    try {
      const form = new FormData();
      form.set("ownerType", "plan");
      form.set("ownerId", String(planId));
      form.set("file", file);
      const response = await fetch("/api/attachments", { method: "POST", body: form });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || "Não foi possível enviar o documento.");
      await onChange();
    } catch (err) {
      onError(err instanceof Error ? err.message : "Não foi possível enviar o documento.");
    } finally {
      setSending(false);
      input.value = "";
    }
  }
  async function remove(document: Document) {
    if (!await askConfirm(`Excluir o documento “${document.fileName}”?`)) return;
    const response = await fetch("/api/attachments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "delete", id: document.id }) });
    if (!response.ok) { onError("Não foi possível excluir o documento."); return; }
    await onChange();
  }
  if (!documents.length && !canManage) return null;
  return <section className="yp-documents" aria-label="Documento oficial">
    <header><h3>Documento oficial</h3>{canManage && <label className="secondary-button"><Upload size={15} /> {sending ? "Enviando…" : "Enviar documento"}<input type="file" hidden accept=".pdf,.docx,.xlsx" disabled={sending} onChange={(event) => void send(event.target.files?.[0], event.target)} /></label>}</header>
    {!documents.length ? <p className="muted">PDF, Word (.docx) ou Excel (.xlsx), até 10 MB.</p> : <ul>{documents.map((document) => <li key={document.id}>
      <FileText size={18} aria-hidden="true" />
      <a href={document.url} target="_blank" rel="noopener noreferrer"><strong>{document.fileName}</strong><small>{sizeText(document.size)} · {document.uploadedByName}</small></a>
      <a className="yp-icon" href={`${document.url}&download=1`} aria-label={`Baixar ${document.fileName}`} title="Baixar"><Download size={15} /></a>
      {canManage && <button type="button" className="yp-icon danger" onClick={() => void remove(document)} aria-label={`Excluir ${document.fileName}`} title="Excluir"><Trash2 size={15} /></button>}
    </li>)}</ul>}
  </section>;
}

function PlanForm({ editing, planId, data, onClose, onSaved }: { editing: NonNullable<Editing>; planId: number; data: Data; onClose: () => void; onSaved: () => Promise<void> }) {
  const initiative = editing.kind === "initiative";
  const item = editing.item;
  const teams = assignableTeams(data.me.isAdmin, data.me.ledTeamIds, data.teams);
  const [form, setForm] = useState(() => ({
    title: item?.title ?? "", description: item?.description ?? "",
    // Líder começa no time que lidera; administrador começa em "Geral" (objetivo) ou "O do objetivo" (iniciativa).
    teamId: String(item ? item.teamId ?? "" : data.me.isAdmin ? "" : data.me.ledTeamIds[0] ?? ""),
    ownerId: String(item?.ownerId ?? ""),
    startDate: editing.kind === "initiative" ? editing.item?.startDate ?? "" : "",
    dueDate: item?.dueDate ?? "",
    status: (editing.kind === "initiative" ? editing.item?.status : undefined) ?? "not_started",
  }));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (key: keyof typeof form) => (event: { target: { value: string } }) => setForm((current) => ({ ...current, [key]: event.target.value }));

  async function save(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const common = { title: form.title, description: form.description, teamId: form.teamId === "" ? null : Number(form.teamId), ownerId: form.ownerId === "" ? null : Number(form.ownerId), dueDate: form.dueDate || null };
      await post(editing.kind === "objective"
        ? { action: "saveObjective", planId, objectiveId: editing.item?.id, ...common }
        : { action: "saveInitiative", objectiveId: editing.objectiveId, initiativeId: editing.item?.id, ...common, startDate: form.startDate || null, status: form.status });
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar.");
      setSaving(false);
    }
  }

  const heading = `${item ? "Editar" : initiative ? "Nova" : "Novo"} ${initiative ? "iniciativa" : "objetivo"}`;
  return <div className="modal-layer"><button className="backdrop" onClick={onClose} aria-label="Fechar janela" /><form className="modal yp-modal" onSubmit={save}>
    <div className="modal-head"><div><h2>{heading}</h2><p>{initiative ? "O que será feito para chegar ao objetivo." : "Onde o time quer chegar no ano."}</p></div><button type="button" onClick={onClose} aria-label="Fechar"><X /></button></div>
    <div className="form-grid">
      <label className="full"><span>Título</span><input required maxLength={MAX_TITLE} value={form.title} onChange={set("title")} placeholder={initiative ? "Ex.: Treinar o time no novo atendimento" : "Ex.: Responder os chamados mais rápido"} /></label>
      <label className="full"><span>Descrição <small>(opcional)</small></span><textarea rows={3} maxLength={MAX_DESCRIPTION} value={form.description} onChange={set("description")} /></label>
      <label><span>Time</span><select value={form.teamId} onChange={set("teamId")}>
        {data.me.isAdmin && <option value="">{initiative ? "O mesmo do objetivo" : "Geral (sem time)"}</option>}
        {teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
      </select></label>
      <label><span>Responsável</span><select value={form.ownerId} onChange={set("ownerId")}><option value="">Sem responsável</option>{data.people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
      {initiative && <label><span>Início</span><input type="date" value={form.startDate} onChange={set("startDate")} /></label>}
      <label><span>Prazo</span><input type="date" value={form.dueDate} onChange={set("dueDate")} /></label>
      {initiative && <label><span>Situação</span><select value={form.status} onChange={set("status")}>{initiativeStatuses.map((value) => <option key={value} value={value}>{initiativeStatusLabels[value]}</option>)}</select></label>}
    </div>
    {error && <p className="modal-error">{error}</p>}
    <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>Cancelar</button><button className="primary-button" disabled={saving || !form.title.trim()}>{saving ? "Salvando..." : "Salvar"}</button></div>
  </form></div>;
}
