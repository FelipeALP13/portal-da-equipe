"use client";

// Sistemas: os endereços que a equipe usa e atende, com o acesso liberado por time.
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import AppWindow from "lucide-react/icons/app-window";
import Copy from "lucide-react/icons/copy";
import ExternalLink from "lucide-react/icons/external-link";
import Eye from "lucide-react/icons/eye";
import EyeOff from "lucide-react/icons/eye-off";
import Pencil from "lucide-react/icons/pencil";
import Plus from "lucide-react/icons/plus";
import Search from "lucide-react/icons/search";
import X from "lucide-react/icons/x";
import { askConfirm } from "./confirm-dialog";
import { filterSystems, SYSTEM_KINDS, SYSTEM_LIMITS, systemLinkError, type SystemEntry, type SystemFilters, type SystemKind } from "./systems";

type Team = { id: number; name: string };
type Data = { systems: SystemEntry[]; teams: Team[]; canManage: boolean };

async function call(body: Record<string, unknown> | FormData) {
  const form = body instanceof FormData;
  const response = await fetch("/api/systems", { method: "POST", headers: form ? undefined : { "Content-Type": "application/json" }, body: form ? body : JSON.stringify(body) });
  const data = await response.json() as { id?: number; password?: string; error?: string };
  if (!response.ok) throw new Error(data.error || "Não foi possível concluir.");
  return data;
}

function SystemIcon({ system }: { system: Pick<SystemEntry, "iconUrl" | "name"> }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <span className="system-icon" aria-hidden="true">{system.iconUrl ? <img src={system.iconUrl} alt="" /> : system.name.slice(0, 1).toLocaleUpperCase("pt-BR")}</span>;
}

/** Usuário e senha de quem tem acesso. A senha só vem do servidor quando pedida, e cada pedido fica registrado. */
function Login({ system }: { system: SystemEntry }) {
  const [password, setPassword] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const tell = (text: string) => { setNotice(text); window.clearTimeout(timer.current); timer.current = window.setTimeout(() => setNotice(""), 4000); };
  const copy = async (value: string, done: string) => { try { await navigator.clipboard.writeText(value); tell(done); } catch { tell("Não foi possível copiar neste navegador."); } };
  async function reveal(purpose: "view" | "copy") {
    if (purpose === "view" && password !== null) { setPassword(null); return; }
    try {
      const data = await call({ action: "revealPassword", id: system.id, purpose });
      if (purpose === "copy") await copy(data.password ?? "", "Senha copiada.");
      else setPassword(data.password ?? "");
    } catch (error) {
      tell(error instanceof Error ? error.message : "Não foi possível ver a senha.");
    }
  }

  return <div className="catalog-login">
    {system.username && <p><span>Usuário</span><code>{system.username}</code><button type="button" onClick={() => void copy(system.username!, "Usuário copiado.")} aria-label={`Copiar o usuário de ${system.name}`} title="Copiar usuário"><Copy size={14} /></button></p>}
    {system.hasPassword && <p><span>Senha</span><code>{password ?? "••••••••"}</code>
      <button type="button" onClick={() => void reveal("view")} aria-label={password === null ? `Ver a senha de ${system.name}` : `Esconder a senha de ${system.name}`} title={password === null ? "Ver senha" : "Esconder"}>{password === null ? <Eye size={14} /> : <EyeOff size={14} />}</button>
      <button type="button" onClick={() => void reveal("copy")} aria-label={`Copiar a senha de ${system.name}`} title="Copiar senha"><Copy size={14} /></button></p>}
    {notice && <small role="status">{notice}</small>}
  </div>;
}

const emptyForm = { id: 0, name: "", description: "", url: "", category: "", kind: "use" as SystemKind, ownerName: "", ownerTeamId: "", active: true, teamIds: [] as number[], username: "", password: "", clearPassword: false };
type Form = typeof emptyForm;

function SystemModal({ system, teams, categories, onClose, onSaved }: { system: SystemEntry | null; teams: Team[]; categories: string[]; onClose: () => void; onSaved: () => Promise<void> }) {
  const [form, setForm] = useState<Form>(system ? { ...emptyForm, ...system, ownerTeamId: String(system.ownerTeamId ?? ""), username: system.username ?? "" } : emptyForm);
  const [icon, setIcon] = useState<File | null>(null);
  const [removeIcon, setRemoveIcon] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const change = (next: Partial<Form>) => setForm((current) => ({ ...current, ...next }));

  async function submit(event: FormEvent) {
    event.preventDefault();
    const problem = systemLinkError(form.url.trim());
    if (problem) { setError(problem); return; }
    setSaving(true); setError("");
    try {
      const saved = await call({ action: "save", ...form, id: system?.id, ownerTeamId: Number(form.ownerTeamId) || null });
      const id = saved.id!;
      if (icon) { const data = new FormData(); data.set("id", String(id)); data.set("file", icon); await call(data); }
      else if (removeIcon) await call({ action: "removeIcon", id });
      await onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar.");
      setSaving(false);
    }
  }

  async function remove() {
    if (!system || !await askConfirm(`Excluir ${system.name} do catálogo? O cadastro e a senha guardada são apagados. Para só tirar de uso, desmarque "Ativo".`)) return;
    try { await call({ action: "delete", id: system.id }); await onSaved(); } catch (err) { setError(err instanceof Error ? err.message : "Não foi possível excluir."); }
  }

  return <div className="modal-layer"><button className="backdrop" onClick={onClose} aria-label="Fechar janela" /><form className="modal system-modal" onSubmit={(event) => void submit(event)}>
    <div className="modal-head"><div><h2>{system ? "Editar sistema" : "Novo sistema"}</h2><p>Nome e endereço aparecem para toda a equipe.</p></div><button type="button" onClick={onClose} aria-label="Fechar"><X /></button></div>
    <div className="form-grid">
      <label><span>Nome</span><input required maxLength={SYSTEM_LIMITS.name} value={form.name} onChange={(event) => change({ name: event.target.value })} /></label>
      <label><span>Categoria</span><input list="system-categories" maxLength={SYSTEM_LIMITS.category} value={form.category} onChange={(event) => change({ category: event.target.value })} placeholder="Ex.: Gestão" /></label>
      <datalist id="system-categories">{categories.map((category) => <option key={category} value={category} />)}</datalist>
      <label className="full"><span>Endereço de acesso</span><input required inputMode="url" maxLength={SYSTEM_LIMITS.url} value={form.url} onChange={(event) => change({ url: event.target.value })} placeholder="https://..." /></label>
      <label className="full"><span>Descrição</span><input maxLength={SYSTEM_LIMITS.description} value={form.description} onChange={(event) => change({ description: event.target.value })} placeholder="Para que serve" /></label>
      <label><span>Uso</span><select value={form.kind} onChange={(event) => change({ kind: event.target.value as SystemKind })}>{(Object.keys(SYSTEM_KINDS) as SystemKind[]).map((kind) => <option key={kind} value={kind}>{SYSTEM_KINDS[kind]}</option>)}</select></label>
      <label><span>Empresa ou setor responsável</span><input maxLength={SYSTEM_LIMITS.ownerName} value={form.ownerName} onChange={(event) => change({ ownerName: event.target.value })} placeholder="Ex.: Financeiro" /></label>
      <label><span>Time responsável</span><select value={form.ownerTeamId} onChange={(event) => change({ ownerTeamId: event.target.value })}><option value="">Nenhum</option>{teams.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}</select></label>
      <label><span>Ícone (PNG, JPG ou WebP, até 300 KB)</span><input type="file" accept="image/png,image/jpeg,image/webp" onChange={(event) => { setIcon(event.target.files?.[0] ?? null); setRemoveIcon(false); }} /></label>
      {system?.iconUrl && !icon && <label className="full system-check"><input type="checkbox" checked={removeIcon} onChange={(event) => setRemoveIcon(event.target.checked)} /><span>Remover o ícone atual</span></label>}
      <div className="full system-access">
        <strong>Acesso ao sistema (opcional)</strong>
        <small>A senha fica criptografada. Só administradores e os times marcados veem usuário e senha.</small>
        <label><span>Usuário</span><input autoComplete="off" maxLength={SYSTEM_LIMITS.username} value={form.username} onChange={(event) => change({ username: event.target.value })} /></label>
        <label><span>{system?.hasPassword ? "Nova senha (vazio mantém a atual)" : "Senha"}</span><input type="password" autoComplete="new-password" maxLength={SYSTEM_LIMITS.password} value={form.password} onChange={(event) => change({ password: event.target.value, clearPassword: false })} /></label>
        {system?.hasPassword && <label className="system-check"><input type="checkbox" checked={form.clearPassword} onChange={(event) => change({ clearPassword: event.target.checked, password: "" })} /><span>Apagar a senha guardada</span></label>}
        <fieldset><legend>Times com acesso</legend>{teams.map((team) => <label key={team.id} className="system-check"><input type="checkbox" checked={form.teamIds.includes(team.id)} onChange={(event) => change({ teamIds: event.target.checked ? [...form.teamIds, team.id] : form.teamIds.filter((id) => id !== team.id) })} /><span>{team.name}</span></label>)}{!teams.length && <small>Nenhum time cadastrado.</small>}</fieldset>
      </div>
      <label className="full system-check"><input type="checkbox" checked={form.active} onChange={(event) => change({ active: event.target.checked })} /><span>Ativo</span></label>
    </div>
    {error && <p className="modal-error">{error}</p>}
    <div className="modal-actions">
      {system && <button type="button" className="secondary-button modal-delete" onClick={() => void remove()}>Excluir</button>}
      <button type="button" className="secondary-button" onClick={onClose}>Cancelar</button>
      <button className="primary-button" disabled={saving}>{saving ? "Salvando..." : "Salvar"}</button>
    </div>
  </form></div>;
}

export default function SystemsView() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [filters, setFilters] = useState<SystemFilters>({ search: "", category: "", kind: "", inactive: false });
  const [editing, setEditing] = useState<SystemEntry | "new" | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/systems", { cache: "no-store" });
      const json = await response.json() as Data & { error?: string };
      if (!response.ok) throw new Error(json.error || "Não foi possível carregar os sistemas.");
      setData(json);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar os sistemas.");
    }
  }, []);
  useEffect(() => { queueMicrotask(() => void load()); }, [load]);

  const categories = useMemo(() => [...new Set((data?.systems ?? []).map((system) => system.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")), [data]);
  const teamName = (id: number | null) => data?.teams.find((team) => team.id === id)?.name ?? "";

  if (!data) return error ? <div className="alert error"><span>{error}</span></div> : <div className="loading-list">{[1, 2, 3].map((line) => <span key={line} />)}</div>;
  const shown = filterSystems(data.systems, filters);

  return <div className="systems-page">
    <div className="people-toolbar">
      <label className="tasks-search"><Search size={14} /><input aria-label="Buscar sistema" value={filters.search} onChange={(event) => setFilters({ ...filters, search: event.target.value })} placeholder="Buscar por nome, categoria ou endereço" /></label>
      <select aria-label="Categoria" value={filters.category} onChange={(event) => setFilters({ ...filters, category: event.target.value })}><option value="">Todas as categorias</option>{categories.map((category) => <option key={category} value={category}>{category}</option>)}</select>
      <select aria-label="Uso" value={filters.kind} onChange={(event) => setFilters({ ...filters, kind: event.target.value as SystemFilters["kind"] })}><option value="">Usados e atendidos</option>{(Object.keys(SYSTEM_KINDS) as SystemKind[]).map((kind) => <option key={kind} value={kind}>{SYSTEM_KINDS[kind]}</option>)}</select>
      <label className="system-check"><input type="checkbox" checked={filters.inactive} onChange={(event) => setFilters({ ...filters, inactive: event.target.checked })} /><span>Mostrar inativos</span></label>
      {data.canManage && <button type="button" className="primary-button people-new" onClick={() => setEditing("new")}><Plus size={16} /> Novo sistema</button>}
    </div>
    {error && <div className="alert error"><span>{error}</span></div>}

    {shown.length ? <ul className="systems-grid">{shown.map((system) => <li key={system.id} className={system.active ? "" : "inactive"}>
      <div className="system-head">
        <SystemIcon system={system} />
        <div><strong>{system.name}</strong><small>{[system.category, system.ownerName || teamName(system.ownerTeamId)].filter(Boolean).join(" · ") || SYSTEM_KINDS[system.kind]}</small></div>
        {data.canManage && <button type="button" className="person-edit" onClick={() => setEditing(system)} aria-label={`Editar ${system.name}`} title="Editar"><Pencil size={14} /></button>}
      </div>
      {system.description && <p>{system.description}</p>}
      <div className="system-tags"><span>{SYSTEM_KINDS[system.kind]}</span>{!system.active && <span className="off">Inativo</span>}</div>
      {system.canSeeLogin && (system.username || system.hasPassword) && <Login system={system} />}
      {system.active
        // O link abre direto (sem bloqueio de janela); o registro na auditoria segue em paralelo.
        ? <a className="primary-button system-open" href={system.url} target="_blank" rel="noopener noreferrer" onClick={() => { void fetch("/api/systems", { method: "POST", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "open", id: system.id }) }); }}><ExternalLink size={15} /> Abrir</a>
        : <span className="muted small">Inativo: o acesso direto fica desligado.</span>}
    </li>)}</ul> : <div className="empty-state"><span><AppWindow /></span><h3>{data.systems.length ? "Nenhum sistema com estes filtros" : "Nenhum sistema cadastrado"}</h3><p>{data.systems.length ? "Ajuste a busca ou os filtros." : data.canManage ? "Cadastre os endereços que a equipe usa no dia a dia." : "Os administradores ainda não cadastraram sistemas."}</p></div>}

    {editing && <SystemModal system={editing === "new" ? null : editing} teams={data.teams} categories={categories} onClose={() => setEditing(null)} onSaved={async () => { setEditing(null); await load(); }} />}
  </div>;
}
