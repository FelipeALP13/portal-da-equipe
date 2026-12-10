"use client";

// Administração → Chamados: prazos de SLA por urgência. Vale para chamados novos e para quem mudar de urgência.
import { useEffect, useState } from "react";
import RotateCcw from "lucide-react/icons/rotate-ccw";
import { DEFAULT_SLA_RULES, MAX_SLA_HOURS, slaRulesError, type SlaRules } from "./ticket-rules";
import { formatMinutes, ticketUrgencies, ticketUrgencyLabels } from "./tickets";
import { askConfirm } from "./confirm-dialog";
import Plus from "lucide-react/icons/plus";
import { DEFAULT_TYPE, MAX_TYPE_LABEL, MAX_TYPES, isCustomTypeKey, type TypeRule } from "./ticket-types";

type Form = Record<keyof SlaRules, Record<string, string>>;
const formOf = (rules: SlaRules): Form => ({
  response: Object.fromEntries(ticketUrgencies.map((urgency) => [urgency, String(rules.response[urgency])])),
  resolution: Object.fromEntries(ticketUrgencies.map((urgency) => [urgency, String(rules.resolution[urgency])])),
});
const numbers = (form: Form) => ({
  response: Object.fromEntries(Object.entries(form.response).map(([key, value]) => [key, value.trim() ? Number(value) : NaN])),
  resolution: Object.fromEntries(Object.entries(form.resolution).map(([key, value]) => [key, value.trim() ? Number(value) : NaN])),
}) as SlaRules;

const SIDES: [keyof SlaRules, string][] = [["response", "Primeira resposta"], ["resolution", "Solução"]];

export function AdminTicketRules() {
  const [saved, setSaved] = useState<SlaRules | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/admin?view=ticketRules", { cache: "no-store" }).then(async (response) => {
      const data = await response.json() as { rules?: SlaRules; error?: string };
      if (!response.ok || !data.rules) throw new Error(data.error || "Não foi possível carregar os prazos.");
      if (!cancelled) { setSaved(data.rules); setForm(formOf(data.rules)); }
    }).catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : "Não foi possível carregar os prazos."); });
    return () => { cancelled = true; };
  }, []);

  if (!saved || !form) return <section className="report-card">{error ? <p className="alert error" role="alert">{error}</p> : <div className="loading-list"><span /><span /></div>}</section>;

  const changed = JSON.stringify(form) !== JSON.stringify(formOf(saved));
  const problem = changed ? slaRulesError(numbers(form)) : null;

  async function save() {
    if (!await askConfirm("Salvar os novos prazos? Valem para chamados criados a partir de agora e para os que mudarem de urgência. Os que já existem continuam com o prazo atual.")) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "saveTicketRules", rules: numbers(form!) }) });
      const data = await response.json() as { rules?: SlaRules; error?: string };
      if (!response.ok || !data.rules) throw new Error(data.error || "Não foi possível salvar os prazos.");
      setSaved(data.rules);
      setForm(formOf(data.rules));
      setNotice("Prazos salvos. Valem para os próximos chamados.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar os prazos.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="report-card">
    <div className="report-card-head"><div><h3>Prazos de SLA</h3><p>Em horas corridas, a partir da abertura. Cada chamado guarda o prazo com que nasceu: mudar aqui não altera atrasos nem relatórios já existentes.</p></div></div>
    <div className="report-table-wrap"><table className="report-table sla-table">
      <thead><tr><th>Urgência</th>{SIDES.map(([side, label]) => <th key={side}>{label} (horas)</th>)}</tr></thead>
      <tbody>{ticketUrgencies.map((urgency) => <tr key={urgency}>
        <th scope="row">{ticketUrgencyLabels[urgency]}</th>
        {SIDES.map(([side, label]) => {
          const value = Number(form[side][urgency]);
          return <td key={side}><div>
            <input type="number" min={1} max={MAX_SLA_HOURS} step={1} inputMode="numeric" aria-label={`${label}, urgência ${ticketUrgencyLabels[urgency]}, em horas`} value={form[side][urgency]} onChange={(event) => { setNotice(""); setForm({ ...form, [side]: { ...form[side], [urgency]: event.target.value } }); }} />
            <small>{Number.isInteger(value) && value > 0 ? formatMinutes(value * 60) : "—"}</small>
          </div></td>;
        })}
      </tr>)}</tbody>
    </table></div>
    {problem && <p className="modal-error" role="alert">{problem}</p>}
    {error && <p className="modal-error" role="alert">{error}</p>}
    {notice && <p className="sessions-notice" role="status">{notice}</p>}
    <div className="brand-settings-actions">
      <button type="button" className="primary-button" disabled={busy || !changed || Boolean(problem)} onClick={() => void save()}>{busy ? "Salvando..." : "Salvar prazos"}</button>
      {changed && <button type="button" className="secondary-button" disabled={busy} onClick={() => setForm(formOf(saved))}>Desfazer</button>}
      <button type="button" className="link-button" disabled={busy || JSON.stringify(form) === JSON.stringify(formOf(DEFAULT_SLA_RULES))} onClick={() => { setNotice(""); setForm(formOf(DEFAULT_SLA_RULES)); }}><RotateCcw size={13} /> Voltar ao padrão</button>
    </div>
  </section>;
}

/** Tipos de chamado: renomear, criar e desativar. Nada é excluído. */
export function AdminTicketTypes() {
  const [saved, setSaved] = useState<TypeRule[] | null>(null);
  const [types, setTypes] = useState<TypeRule[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  useEffect(() => {
    let cancelled = false;
    void fetch("/api/admin?view=ticketRules", { cache: "no-store" }).then(async (response) => {
      const data = await response.json() as { types?: TypeRule[]; error?: string };
      if (!response.ok || !data.types) throw new Error(data.error || "Não foi possível carregar os tipos.");
      if (!cancelled) { setSaved(data.types); setTypes(data.types); }
    }).catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : "Não foi possível carregar os tipos."); });
    return () => { cancelled = true; };
  }, []);

  if (!saved) return <section className="report-card">{error ? <p className="alert error" role="alert">{error}</p> : <div className="loading-list"><span /></div>}</section>;

  const changed = JSON.stringify(types) !== JSON.stringify(saved);
  const change = (index: number, next: Partial<TypeRule>) => { setNotice(""); setError(""); setTypes(types.map((rule, at) => (at === index ? { ...rule, ...next } : rule))); };

  async function save() {
    setBusy(true); setError(""); setNotice("");
    try {
      const response = await fetch("/api/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "saveTicketTypes", types }) });
      const data = await response.json() as { types?: TypeRule[]; error?: string };
      if (!response.ok || !data.types) throw new Error(data.error || "Não foi possível salvar os tipos.");
      setSaved(data.types);
      setTypes(data.types);
      setNotice("Tipos salvos. Quem está com Chamados aberto vê a mudança ao recarregar a página.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar os tipos.");
    } finally {
      setBusy(false);
    }
  }

  return <section className="report-card">
    <div className="report-card-head"><div><h3>Tipos de chamado</h3><p>Desativado some dos chamados novos e continua nos antigos. Os cinco do Portal não saem da lista: o Jira, o atendimento N1 e a IA dependem deles.</p></div></div>
    <ul className="type-list">{types.map((rule, index) => <li key={rule.key || `novo-${index}`}>
      <input aria-label={`Nome do tipo ${index + 1}`} maxLength={MAX_TYPE_LABEL} value={rule.label} placeholder="Nome do tipo" onChange={(event) => change(index, { label: event.target.value })} />
      <label><input type="checkbox" checked={rule.active} disabled={rule.key === DEFAULT_TYPE} onChange={(event) => change(index, { active: event.target.checked })} /><span>Ativo</span></label>
      <small>{rule.key === DEFAULT_TYPE ? "Usado quando nada é informado" : !rule.key ? "Novo" : isCustomTypeKey(rule.key) ? "Criado aqui" : "Do Portal"}</small>
      {!rule.key && <button type="button" className="link-button" onClick={() => setTypes(types.filter((_, at) => at !== index))}>Tirar</button>}
    </li>)}</ul>
    {error && <p className="modal-error" role="alert">{error}</p>}
    {notice && <p className="sessions-notice" role="status">{notice}</p>}
    <div className="brand-settings-actions">
      <button type="button" className="secondary-button" disabled={busy || types.length >= MAX_TYPES} onClick={() => { setNotice(""); setTypes([...types, { key: "", label: "", active: true }]); }}><Plus size={14} /> Novo tipo</button>
      <button type="button" className="primary-button" disabled={busy || !changed} onClick={() => void save()}>{busy ? "Salvando..." : "Salvar tipos"}</button>
      {changed && <button type="button" className="secondary-button" disabled={busy} onClick={() => { setTypes(saved); setError(""); }}>Desfazer</button>}
    </div>
  </section>;
}
