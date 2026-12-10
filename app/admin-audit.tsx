"use client";

// Administração › Auditoria: quem fez o quê no Portal.
import { Fragment, useCallback, useEffect, useState } from "react";
import Download from "lucide-react/icons/download";
import Search from "lucide-react/icons/search";
import ShieldAlert from "lucide-react/icons/shield-alert";
import { auditRows } from "./audit-change";
import { auditGroupLabels, type AuditGroup } from "./audit-labels";
import { downloadXlsx } from "./xlsx-writer";

const PAGE = 50;
type Entry = { id: number; actorName: string; action: string; label: string; group: AuditGroup; sensitive: boolean; targetType: string; targetId: string | null; details: string; createdAt: string; before: string; after: string; result: "ok" | "denied"; origin: string; requestId: string };

function todayInSaoPaulo() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

function shiftDays(isoDate: string, days: number) {
  return new Date(Date.parse(`${isoDate}T12:00:00Z`) + days * 86400000).toISOString().slice(0, 10);
}

/** Início/fim do dia em Brasília, convertidos para o formato UTC do banco. */
function utcStamp(isoDate: string, endOfDay: boolean) {
  const local = new Date(`${isoDate}T${endOfDay ? "23:59:59" : "00:00:00"}-03:00`);
  return local.toISOString().slice(0, 19).replace("T", " ");
}

/** Data gravada pelo banco (UTC, sem fuso) → horário de Brasília para leitura. */
function localStamp(value: string) {
  const date = new Date(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(value) ? `${value.replace(" ", "T")}Z` : value);
  return date.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

const targetNames: Record<string, string> = { member: "Usuário", team: "Time", brand: "Marca e módulos", jira_connection: "Conta do Jira", company_system: "Sistema", integration_key: "Chave de integração", api_token: "Chave pessoal de IA", session: "Sessão", access: "Acesso", database: "Banco de dados", audit: "Histórico", setting: "Configuração" };
const resultName = (entry: Entry) => (entry.result === "denied" ? "Negado ou com falha" : "Realizado");

function Details({ entry }: { entry: Entry }) {
  const rows = auditRows(entry.before, entry.after);
  return <div className="audit-detail">
    <dl>
      <div><dt>Resultado</dt><dd>{resultName(entry)}</dd></div>
      <div><dt>Área</dt><dd>{auditGroupLabels[entry.group]}</dd></div>
      <div><dt>Registro afetado</dt><dd>{targetNames[entry.targetType] ?? entry.targetType}{entry.targetId ? ` nº ${entry.targetId}` : ""}</dd></div>
      <div><dt>Origem</dt><dd>{entry.origin || "Não registrada"}</dd></div>
      <div><dt>Identificador</dt><dd>{entry.requestId || "Não registrado"}</dd></div>
    </dl>
    {rows.length > 0 && <table className="report-table admin-table"><thead><tr><th>Campo</th><th>Antes</th><th>Depois</th></tr></thead>
      <tbody>{rows.map((row) => <tr key={row.field}><td>{row.field}</td><td>{row.before}</td><td>{row.after}</td></tr>)}</tbody></table>}
  </div>;
}

export function AdminAudit() {
  const today = todayInSaoPaulo();
  const [filters, setFilters] = useState({ from: shiftDays(today, -29), to: today, group: "", q: "", result: "" });
  const [page, setPage] = useState(0);
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [total, setTotal] = useState(0);
  const [open, setOpen] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [exporting, setExporting] = useState(false);
  const change = (next: Partial<typeof filters>) => { setFilters((current) => ({ ...current, ...next })); setPage(0); };

  const search = useCallback(async (limit: number, offset: number) => {
    const params = new URLSearchParams({ view: "audit", from: utcStamp(filters.from, false), to: utcStamp(filters.to, true), limit: String(limit), offset: String(offset) });
    if (filters.group) params.set("group", filters.group);
    if (filters.result) params.set("result", filters.result);
    if (filters.q.trim()) params.set("q", filters.q.trim());
    const response = await fetch(`/api/admin?${params}`, { cache: "no-store" });
    const data = await response.json() as { entries?: Entry[]; total?: number; error?: string };
    if (!response.ok || !data.entries) throw new Error(data.error || "Não foi possível carregar o histórico.");
    return { entries: data.entries, total: data.total ?? data.entries.length };
  }, [filters]);

  // Busca ao mudar os filtros ou a página (com uma pequena espera para a digitação).
  useEffect(() => {
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const found = await search(PAGE, page * PAGE);
        if (cancelled) return;
        setEntries(found.entries);
        setTotal(found.total);
        setOpen(null);
        setError("");
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : "Não foi possível carregar o histórico.");
        setEntries([]);
        setTotal(0);
      }
    }, 300);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [search, page]);

  async function exportAudit() {
    setExporting(true);
    try {
      const found = await search(2000, 0);
      downloadXlsx(`historico-acoes-${filters.from}-a-${filters.to}.xlsx`, [{
        name: "Histórico",
        columns: [{ header: "Quando", width: 18 }, { header: "Quem", width: 24 }, { header: "O que fez", width: 38 }, { header: "Área", width: 26 }, { header: "Detalhes", width: 50 }, { header: "Antes", width: 40 }, { header: "Depois", width: 40 }, { header: "Resultado", width: 20 }, { header: "Origem", width: 30 }, { header: "Identificador", width: 22 }, { header: "Sensível", width: 10 }],
        rows: found.entries.map((entry) => {
          const rows = auditRows(entry.before, entry.after);
          const side = (key: "before" | "after") => rows.map((row) => `${row.field}: ${row[key]}`).join("; ");
          return [localStamp(entry.createdAt), entry.actorName, entry.label, auditGroupLabels[entry.group], entry.details, side("before"), side("after"), resultName(entry), entry.origin, entry.requestId, entry.sensitive ? "Sim" : ""];
        }),
      }]);
      void fetch("/api/admin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "auditExported", details: `${found.entries.length} registros, ${filters.from} a ${filters.to}` }) });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível exportar.");
    } finally {
      setExporting(false);
    }
  }

  const pages = Math.max(1, Math.ceil(total / PAGE));

  return <section className="report-card">
    <div className="report-card-head report-card-toolbar">
      <div><h3>Histórico de ações</h3><p>Quem fez o quê no Portal. Clique numa linha para ver o que mudou, o resultado e a origem. O histórico não pode ser editado pelo Portal.</p></div>
      <div className="report-actions"><button className="secondary-button" onClick={() => void exportAudit()} disabled={!total || exporting}><Download size={15} /> {exporting ? "Gerando..." : "Exportar Excel"}</button></div>
    </div>
    <div className="admin-filters">
      <label><span>De</span><input type="date" value={filters.from} max={filters.to} onChange={(event) => change({ from: event.target.value || filters.from })} /></label>
      <label><span>Até</span><input type="date" value={filters.to} min={filters.from} max={today} onChange={(event) => change({ to: event.target.value || filters.to })} /></label>
      <label><span>Área</span><select value={filters.group} onChange={(event) => change({ group: event.target.value })}><option value="">Todas</option>{(Object.keys(auditGroupLabels) as AuditGroup[]).map((group) => <option key={group} value={group}>{auditGroupLabels[group]}</option>)}</select></label>
      <label><span>Resultado</span><select value={filters.result} onChange={(event) => change({ result: event.target.value })}><option value="">Todos</option><option value="denied">Negados ou com falha</option></select></label>
      <label className="tasks-search admin-search"><Search size={14} /><input aria-label="Buscar no histórico" value={filters.q} onChange={(event) => change({ q: event.target.value })} placeholder="Quem, detalhe, valor, IP ou identificador" /></label>
    </div>
    {error && <p className="modal-error">{error}</p>}
    {entries && <p className="admin-summary">{total} registro{total === 1 ? "" : "s"}{filters.result === "denied" && total > 0 && <b className="admin-alert"><ShieldAlert size={13} /> tentativas barradas</b>}</p>}
    {!entries ? <div className="loading-list"><span /><span /></div> : entries.length ? <div className="report-table-wrap"><table className="report-table admin-table audit-table">
      <thead><tr><th>Quando</th><th>Quem</th><th>O que fez</th><th>Detalhes</th></tr></thead>
      <tbody>{entries.map((entry) => <Fragment key={entry.id}>
        <tr className={entry.sensitive ? "sensitive" : ""} onClick={() => setOpen(open === entry.id ? null : entry.id)}>
          <td><button type="button" className="audit-open" aria-expanded={open === entry.id}>{localStamp(entry.createdAt)}</button></td><td>{entry.actorName}</td><td>{entry.label}</td><td className="admin-details">{entry.details}</td>
        </tr>
        {open === entry.id && <tr className="audit-detail-row"><td colSpan={4}><Details entry={entry} /></td></tr>}
      </Fragment>)}</tbody>
    </table></div> : <p className="muted">Nenhuma ação com estes filtros.</p>}
    {total > PAGE && <nav className="audit-pages" aria-label="Páginas do histórico">
      <button type="button" className="secondary-button" disabled={page === 0} onClick={() => setPage(page - 1)}>Anterior</button>
      <span>Página {page + 1} de {pages}</span>
      <button type="button" className="secondary-button" disabled={page + 1 >= pages} onClick={() => setPage(page + 1)}>Próxima</button>
    </nav>}
  </section>;
}
