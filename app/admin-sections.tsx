"use client";

// Seções da Administração que não existiam como tela própria: visão geral, perfis e permissões e o Jira.
import { useCallback, useEffect, useState, type ReactNode } from "react";
import TriangleAlert from "lucide-react/icons/triangle-alert";
import { adminAlerts, type AdminNumbers, type AdminSection } from "./admin-overview";
import { permissionOptions, permissionPresets, type Member } from "./dashboard-shared";
import JiraSettings from "./jira-settings";
import { relativeTime } from "./task-shared";
import { taskStatusLabels } from "./tasks";
import { ticketStatusLabels } from "./tickets";

type Overview = { numbers: AdminNumbers; recent: { id: number; actorName: string; label: string; details: string; createdAt: string }[] };

function useJson<T>(url: string, fallback: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const load = useCallback(async () => {
    try {
      const response = await fetch(url, { cache: "no-store" });
      const json = await response.json() as T & { error?: string };
      if (!response.ok) throw new Error(json.error || fallback);
      setData(json);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : fallback);
    }
  }, [url, fallback]);
  useEffect(() => { queueMicrotask(() => void load()); }, [load]);
  return { data, error, load };
}

const waiting = (error: string) => (error ? <p className="alert error" role="alert">{error}</p> : <div className="loading-list"><span /><span /></div>);

function StatusList({ title, rows, labels }: { title: string; rows: Record<string, number>; labels: Record<string, string> }) {
  const entries = Object.entries(rows).sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((sum, [, value]) => sum + value, 0);
  return <section className="report-card">
    <div className="report-card-head"><div><h3>{title}</h3><p>{total} em aberto, por status.</p></div></div>
    {entries.length ? <table className="report-table"><tbody>{entries.map(([status, value]) => <tr key={status}><td>{labels[status] ?? status}</td><td>{value}</td></tr>)}</tbody></table> : <p className="muted">Nada em aberto.</p>}
  </section>;
}

export function AdminOverviewPanel({ onGo }: { onGo: (section: AdminSection) => void }) {
  const { data, error } = useJson<Overview>("/api/admin?view=overview", "Não foi possível carregar a visão geral.");
  const [now] = useState(() => Date.now());
  if (!data) return waiting(error);
  const { numbers } = data;
  const alerts = adminAlerts(numbers, now);
  const cards: { label: string; value: number; detail: string; section: AdminSection }[] = [
    { label: "Usuários ativos", value: numbers.activeMembers, detail: `${numbers.inactiveMembers} ${numbers.inactiveMembers === 1 ? "desativado" : "desativados"} · ${numbers.admins} ${numbers.admins === 1 ? "administrador" : "administradores"}`, section: "users" },
    { label: "Times", value: numbers.teams, detail: `${numbers.teamsWithoutLead} sem líder`, section: "teams" },
    { label: "Entraram em 7 dias", value: numbers.peopleSeen7, detail: `${numbers.peopleSeen30} em 30 dias`, section: "audit" },
    { label: "Sessões abertas", value: numbers.activeSessions, detail: "Aparelhos com acesso válido", section: "users" },
  ];

  return <>
    <section className="panel-group" aria-label="Números do Portal">
      <div className="panel-indicators">
        {cards.map((card) => <button key={card.label} type="button" className="panel-indicator" onClick={() => onGo(card.section)}><small>{card.label}</small><strong>{card.value}</strong><span>{card.detail}</span></button>)}
        <div className="panel-indicator"><small>Demandas novas</small><strong>{numbers.newTasks30}</strong><span>Últimos 30 dias</span></div>
        <div className="panel-indicator"><small>Chamados novos</small><strong>{numbers.newTickets30}</strong><span>Últimos 30 dias</span></div>
      </div>
    </section>

    <section className="report-card">
      <div className="report-card-head"><div><h3>Precisa de atenção</h3><p>Configurações e acessos que vale revisar.</p></div></div>
      {alerts.length ? <ul className="admin-alerts">{alerts.map((alert) => <li key={alert.text}><TriangleAlert size={15} aria-hidden="true" /><span>{alert.text}</span><button type="button" className="link-button" onClick={() => onGo(alert.section)}>Ver</button></li>)}</ul> : <p className="muted">Nada pendente.</p>}
    </section>

    <div className="report-columns equal">
      <StatusList title="Demandas" rows={numbers.openTasks} labels={taskStatusLabels} />
      <StatusList title="Chamados" rows={numbers.openTickets} labels={ticketStatusLabels} />
    </div>

    <section className="report-card">
      <div className="report-card-head"><div><h3>Atividade administrativa recente</h3><p>Usuários, times, integrações e dados.</p></div><button type="button" className="secondary-button" onClick={() => onGo("audit")}>Ver auditoria</button></div>
      {data.recent.length ? <ul className="panel-history">{data.recent.map((entry) => <li key={entry.id}><b>{entry.actorName}</b> {entry.label.toLocaleLowerCase("pt-BR")}{entry.details ? ` · ${entry.details}` : ""}<small>{relativeTime(entry.createdAt)}</small></li>)}</ul> : <p className="muted">Nada registrado ainda.</p>}
    </section>
  </>;
}

/** Só o que o servidor faz valer: os três perfis, o líder de time e os ajustes individuais. */
const GENERAL: { action: string; admin: string; member: string; viewer: string }[] = [
  { action: "Consultar demandas, chamados, escala, estoque e pessoas", admin: "Sim", member: "Sim", viewer: "Sim" },
  { action: "Criar e editar demandas e abrir chamados", admin: "Sim", member: "Sim", viewer: "Não" },
  { action: "Atender chamados", admin: "Qualquer um", member: "Os do seu time", viewer: "Não" },
  { action: "Excluir demandas e chamados", admin: "Sim", member: "Não", viewer: "Não" },
  { action: "Ver carga e números por pessoa no Painel", admin: "Sim", member: "Só líder de time", viewer: "Só líder de time" },
  { action: "Registrar encaminhamentos da reunião diária", admin: "Sim", member: "Só líder de time", viewer: "Não" },
  { action: "Usuários, times, marca, módulos, integrações e auditoria", admin: "Sim", member: "Não", viewer: "Não" },
];

export function AdminRoles({ members, onEdit }: { members: Member[]; onEdit: (member: Member) => void }) {
  const custom = members.filter((member) => member.role !== "admin").map((member) => ({ member, changed: permissionOptions.filter((option) => member.permissions[option.key] !== permissionPresets[member.role][option.key]) })).filter((row) => row.changed.length > 0);
  const yes = (value: boolean) => (value ? "Sim" : "Não");
  const table = (head: string, rows: { key: string; action: ReactNode; values: string[] }[]) => <div className="report-table-wrap"><table className="report-table admin-roles">
    <thead><tr><th>{head}</th><th>Administrador</th><th>Membro</th><th>Somente leitura</th></tr></thead>
    <tbody>{rows.map((row) => <tr key={row.key}><td>{row.action}</td>{row.values.map((value, index) => <td key={index} className={value === "Não" ? "no" : ""}>{value}</td>)}</tr>)}</tbody>
  </table></div>;

  return <>
    <section className="report-card">
      <div className="report-card-head"><div><h3>O que cada perfil pode fazer</h3><p>Os três perfis são fixos. O servidor confere a permissão em cada ação.</p></div></div>
      {table("Ação", GENERAL.map((row) => ({ key: row.action, action: row.action, values: [row.admin, row.member, row.viewer] })))}
    </section>
    <section className="report-card">
      <div className="report-card-head"><div><h3>Permissões ajustáveis por pessoa</h3><p>Valores de partida de cada perfil. Ajuste no acesso de cada usuário.</p></div></div>
      {table("Permissão", permissionOptions.map((option) => ({ key: option.key, action: <>{option.label}<small className="admin-roles-hint">{option.description}</small></>, values: [yes(permissionPresets.admin[option.key]), yes(permissionPresets.member[option.key]), yes(permissionPresets.viewer[option.key])] })))}
    </section>
    <section className="report-card">
      <div className="report-card-head"><div><h3>Pessoas com ajuste</h3><p>Quem foge do padrão do próprio perfil.</p></div></div>
      {custom.length ? <ul className="admin-alerts">{custom.map(({ member, changed }) => <li key={member.userId}><span><strong>{member.name}</strong>: {changed.map((option) => `${member.permissions[option.key] ? "+" : "−"} ${option.label}`).join(", ")}</span><button type="button" className="link-button" onClick={() => onEdit(member)}>Editar acesso</button></li>)}</ul> : <p className="muted">Todos seguem o padrão do perfil.</p>}
    </section>
  </>;
}

type JiraList = { connections: { id: number; name: string; baseUrl: string; active: boolean; lastSyncAt: string | null; lastError: string | null }[]; projects: { connectionId: number; enabled?: boolean }[] };

export function AdminJira() {
  const { data, error, load } = useJson<JiraList>("/api/jira", "Não foi possível carregar as contas do Jira.");
  const [open, setOpen] = useState(false);
  return <section className="report-card">
    <div className="report-card-head">
      <div><h3>Jira</h3><p>Contas de onde os chamados são trazidos. A chave de API nunca volta para a tela.</p></div>
      <button type="button" className="secondary-button" onClick={() => setOpen(true)}>Gerenciar contas</button>
    </div>
    {!data ? waiting(error) : data.connections.length ? <div className="report-table-wrap"><table className="report-table admin-table">
      <thead><tr><th>Conta</th><th>Situação</th><th>Última busca</th><th>Último erro</th></tr></thead>
      <tbody>{data.connections.map((account) => <tr key={account.id}>
        <td>{account.name}</td><td>{!account.active ? "Desligada" : account.lastError ? "Com erro" : account.lastSyncAt ? "Funcionando" : "Ainda não buscou"}</td>
        <td>{account.lastSyncAt ? relativeTime(account.lastSyncAt) : "—"}</td><td>{account.lastError || "—"}</td>
      </tr>)}</tbody>
    </table></div> : <p className="muted">Nenhuma conta conectada.</p>}
    {open && <JiraSettings onClose={() => { setOpen(false); void load(); }} onSynced={load} />}
  </section>;
}
