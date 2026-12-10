"use client";

import { useCallback, useEffect, useState } from "react";
import Headset from "lucide-react/icons/headset";
import PlugZap from "lucide-react/icons/plug-zap";
import { ATENDECHAT_ACCESS, MAX_ATENDECHAT_URL, NOT_TESTABLE_MESSAGE, type AtendechatAccess, type AtendechatConfig, type TestResult } from "./atendechat-link";
import { ATENDECHAT_CHANGED } from "./use-atendechat";
import { AtendechatLinksPanel } from "./atendechat-links-panel";

type Bridge = { keys: { id: number; name: string; prefix: string; teamName: string | null; lastUsedAt: string | null }[]; lastUse: string | null; openTickets: number; ticketsLast30Days: number; lastTicketAt: string | null };
type Admin = { config: AtendechatConfig; teams: { id: number; name: string }[]; test: TestResult | null; bridge: Bridge; testable: boolean };

const when = (value: string | null) => value ? new Date(value).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "nunca";

async function call(payload: Record<string, unknown>) {
  const response = await fetch("/api/atendechat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const data = await response.json().catch(() => ({})) as { error?: string; test?: TestResult };
  if (!response.ok) throw new Error(data.error || "Não foi possível concluir.");
  return data;
}

/** Administração → Integrações: endereço do AtendeChat, quem vê o item do menu, teste de conexão e dados da ponte do agente N1. */
export function AtendechatPanel() {
  const [admin, setAdmin] = useState<Admin | null>(null);
  // Interruptor ATENDECHAT_ENABLED desligado no servidor: o painel não aparece.
  const [off, setOff] = useState(false);
  const [url, setUrl] = useState("");
  const [access, setAccess] = useState<AtendechatAccess>("all");
  const [teamIds, setTeamIds] = useState<number[]>([]);
  const [busy, setBusy] = useState<"save" | "test" | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/atendechat", { cache: "no-store" });
      const data = await response.json() as { admin?: Admin; error?: string; featureEnabled?: boolean };
      if (data.featureEnabled === false) { setOff(true); return; }
      if (!response.ok || !data.admin) throw new Error(data.error || "Não foi possível carregar o AtendeChat.");
      setAdmin(data.admin);
      setUrl(data.admin.config.url);
      setAccess(data.admin.config.access);
      setTeamIds(data.admin.config.teamIds);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar o AtendeChat.");
    }
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load]);

  if (off) return null;
  if (!admin) return <section className="report-card ai-settings">{error ? <p className="modal-error" role="alert">{error}</p> : <div className="loading-list"><span /></div>}</section>;

  const saved = admin.config;
  const dirty = url.trim() !== saved.url || access !== saved.access || (access === "teams" && teamIds.slice().sort().join() !== saved.teamIds.slice().sort().join());
  const toggleTeam = (id: number) => setTeamIds((ids) => (ids.includes(id) ? ids.filter((value) => value !== id) : [...ids, id]));

  async function save() {
    setBusy("save"); setError(""); setNotice("");
    try {
      await call({ action: "save", url, access, teamIds });
      await load();
      window.dispatchEvent(new Event(ATENDECHAT_CHANGED));
      setNotice("Salvo. O item Atendimento já aparece no menu de quem tem acesso.");
    } catch (err) { setError(err instanceof Error ? err.message : "Não foi possível salvar."); } finally { setBusy(null); }
  }
  async function test() {
    setBusy("test"); setError(""); setNotice("");
    try { await call({ action: "test" }); await load(); } catch (err) { setError(err instanceof Error ? err.message : "Não foi possível testar."); } finally { setBusy(null); }
  }

  const { bridge, test: result } = admin;
  return <><section className="report-card ai-settings">
    <div className="report-card-head"><div><h3><Headset size={16} /> AtendeChat (atendimento)</h3><p>Coloca o item <strong>Atendimento</strong> no menu, que abre o AtendeChat dentro do Portal, na área central. Quem está ligado a um usuário (veja Vínculos, abaixo) entra sem digitar a senha do AtendeChat; o token da sessão nunca passa para o Portal.</p></div></div>

    <div className="ai-settings-form">
      <label><span>Endereço do AtendeChat</span><input value={url} maxLength={MAX_ATENDECHAT_URL} onChange={(event) => { setUrl(event.target.value); setNotice(""); }} placeholder="https://atendimento.suaempresa.com.br" /></label>
      <button type="button" className="primary-button" disabled={busy !== null || !url.trim() || !dirty} onClick={() => void save()}>{busy === "save" ? "Salvando..." : "Salvar"}</button>
      <button type="button" className="secondary-button" disabled={busy !== null || dirty || !saved.url || !admin.testable} title={!admin.testable && saved.url ? NOT_TESTABLE_MESSAGE : dirty ? "Salve antes de testar" : undefined} onClick={() => void test()}><PlugZap size={14} /> {busy === "test" ? "Testando..." : "Testar conexão"}</button>
    </div>

    <div className="ai-settings-form">
      <label><span>Quem vê o item Atendimento no menu</span><select value={access} onChange={(event) => { setAccess(event.target.value as AtendechatAccess); setNotice(""); }}>{(Object.keys(ATENDECHAT_ACCESS) as AtendechatAccess[]).map((key) => <option key={key} value={key}>{ATENDECHAT_ACCESS[key]}</option>)}</select></label>
      {access === "teams" && <fieldset className="check-list"><legend>Times com acesso</legend>
        {admin.teams.length ? admin.teams.map((team) => <label key={team.id}><input type="checkbox" checked={teamIds.includes(team.id)} onChange={() => toggleTeam(team.id)} /> <span>{team.name}</span></label>) : <p className="muted">Ainda não há times cadastrados.</p>}
      </fieldset>}
      <p className="ai-note">Administradores sempre veem o item quando há um endereço salvo. Isto só mostra ou esconde o item no menu: quem tem acesso é decidido pelo próprio AtendeChat.</p>
    </div>

    {saved.url && !admin.testable && <p className="sessions-notice">{NOT_TESTABLE_MESSAGE}</p>}
    {result && saved.url && <p className={result.ok ? "sessions-notice" : "modal-error"} role="status">{result.ok ? "Conexão ok" : "Sem conexão"} · {result.message} <em>({when(result.at)})</em></p>}
    {notice && <p className="sessions-notice" role="status">{notice}</p>}
    {error && <p className="modal-error" role="alert">{error}</p>}

    <div className="atendechat-bridge">
      <h4>Ponte com o agente N1</h4>
      <dl>
        <div><dt>Chaves ativas</dt><dd>{bridge.keys.length}</dd></div>
        <div><dt>Último uso de uma chave</dt><dd>{when(bridge.lastUse)}</dd></div>
        <div><dt>Chamados abertos pelo AtendeChat</dt><dd>{bridge.openTickets} em aberto</dd></div>
        <div><dt>Nos últimos 30 dias</dt><dd>{bridge.ticketsLast30Days}{bridge.lastTicketAt ? ` (o último em ${when(bridge.lastTicketAt)})` : ""}</dd></div>
      </dl>
      <p className="ai-note">{bridge.keys.length ? bridge.keys.map((key) => `${key.name} (${key.prefix}, time ${key.teamName ?? "nenhum"})`).join(" · ") : "Nenhuma chave ativa: crie uma no quadro Agente de atendimento (N1), logo abaixo, para o AtendeChat consultar a base e abrir chamados."}</p>
    </div>
  </section>
  <AtendechatLinksPanel />
  </>;
}
