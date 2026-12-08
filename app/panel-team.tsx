"use client";

// Painel › Equipe (só administradores e líderes): carga por pessoa e por time. Mostra urgentes e horas
// estimadas junto da quantidade; não há nota de produtividade.
import { useMemo, useState } from "react";
import Download from "lucide-react/icons/download";
import { absenceOn, describeAbsence, type Absence } from "./absences";
import { loadRows, type IndicatorKey, type LoadRow, type PanelItem, type Range, type StaleRule } from "./panel";
import { downloadXlsx } from "./xlsx-writer";

const decimal = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

const COLUMNS: { field: keyof LoadRow; label: string; indicator?: IndicatorKey; hint?: string }[] = [
  { field: "tasks", label: "Demandas", indicator: "openTasks" },
  { field: "tickets", label: "Chamados", indicator: "openTickets" },
  { field: "urgent", label: "Urgentes", hint: "Prioridade crítica ou alta em aberto" },
  { field: "doing", label: "Em andamento", indicator: "doing" },
  { field: "waiting", label: "Aguardando", indicator: "waiting" },
  { field: "blocked", label: "Bloqueados", indicator: "blocked" },
  { field: "late", label: "Atrasados", indicator: "late" },
  { field: "stale", label: "Parados", indicator: "stale" },
  { field: "done", label: "Concluídos", indicator: "done", hint: "No período" },
];

export function PanelTeam({ items, people, teams, absences, range, periodText, stale, today, onDrill }: {
  items: PanelItem[]; people: { id: number; name: string }[]; teams: { id: number; name: string }[]; absences: readonly Absence[];
  range: Range; periodText: string; stale: StaleRule; today: string;
  onDrill: (indicator: IndicatorKey, filter: { person?: string; team?: string }) => void;
}) {
  const [by, setBy] = useState<"person" | "team">("person");
  const peopleById = useMemo(() => new Map(people.map((person) => [String(person.id), person.name])), [people]);
  const teamsById = useMemo(() => new Map(teams.map((team) => [String(team.id), team.name])), [teams]);
  const rows = useMemo(() => loadRows(items, by === "team" ? (item) => [item.teamId === null ? "none" : String(item.teamId)]
    : (item) => (item.ownerIds.length ? item.ownerIds.map(String) : item.jiraAssignee ? [`jira:${item.jiraAssignee}`] : ["none"]), range, stale), [items, by, range, stale]);
  const total = rows.reduce((sum, row) => sum + row.open, 0);
  const biggest = Math.max(1, ...rows.map((row) => row.open));
  const name = (key: string) => (key === "none" ? (by === "team" ? "Sem time" : "Sem responsável") : key.startsWith("jira:") ? `${key.slice(5)} (só no Jira)` : by === "team" ? teamsById.get(key) ?? "Time removido" : peopleById.get(key) ?? "Pessoa removida");
  const away = (key: string) => (by === "person" && peopleById.has(key) ? absenceOn(absences, Number(key), today) : null);
  const share = (row: LoadRow) => (total ? Math.round((row.open / total) * 100) : 0);

  function exportExcel() {
    downloadXlsx(`painel-equipe-${today}.xlsx`, [{
      name: by === "person" ? "Por pessoa" : "Por time",
      columns: [{ header: by === "person" ? "Pessoa" : "Time", width: 28 }, { header: "Em aberto", type: "number", width: 11 }, { header: "% do total", type: "number", width: 11 },
        ...COLUMNS.map((column) => ({ header: column.label, type: "number" as const, width: 13 })), { header: "Horas estimadas em aberto", type: "number", width: 22 }, { header: "Demandas sem estimativa", type: "number", width: 22 }],
      rows: rows.map((row) => [name(row.key), row.open, share(row), ...COLUMNS.map((column) => row[column.field] as number), row.estimatedHours, row.withoutEstimate]),
    }]);
  }

  return <section className="report-card panel-team">
    <div className="report-card-head">
      <div><h3>{by === "person" ? "Carga por pessoa" : "Carga por time"}</h3><p>Em aberto agora; concluídos em {periodText.toLowerCase()}. Registro com dois responsáveis conta para os dois.</p></div>
      <div className="panel-records-actions">
        <div className="tasks-scope" role="group" aria-label="Agrupar por"><button type="button" className={by === "person" ? "active" : ""} aria-pressed={by === "person"} onClick={() => setBy("person")}>Pessoas</button><button type="button" className={by === "team" ? "active" : ""} aria-pressed={by === "team"} onClick={() => setBy("team")}>Times</button></div>
        <button type="button" className="secondary-button" onClick={exportExcel} disabled={!rows.length}><Download size={15} /> Exportar Excel</button>
      </div>
    </div>
    {rows.length ? <div className="report-table-wrap"><table className="report-table panel-load">
      <thead><tr><th>{by === "person" ? "Pessoa" : "Time"}</th><th title="Quanto do total em aberto está com cada um">Em aberto</th>{COLUMNS.map((column) => <th key={column.field} title={column.hint}>{column.label}</th>)}<th title="Soma das estimativas das demandas em aberto">Horas</th></tr></thead>
      <tbody>{rows.map((row) => {
        const absent = away(row.key);
        const filter = row.key.startsWith("jira:") ? null : by === "team" ? { team: row.key } : { person: row.key };
        return <tr key={row.key}>
          <th scope="row">{name(row.key)}{absent && <span className="person-away inline">{describeAbsence(absent, today)}</span>}</th>
          <td><span className="inline-bar"><i style={{ width: `${(row.open / biggest) * 100}%` }} /><b>{row.open}</b></span><small>{share(row)}%</small></td>
          {COLUMNS.map((column) => {
            const value = row[column.field] as number;
            return <td key={column.field} className={column.field === "late" && value ? "late" : ""}>{value && column.indicator && filter ? <button type="button" className="link-button" onClick={() => onDrill(column.indicator!, filter)} aria-label={`${column.label} de ${name(row.key)}: ${value}`}>{value}</button> : value}</td>;
          })}
          <td>{row.estimatedHours ? `${decimal.format(row.estimatedHours)} h` : "—"}{row.withoutEstimate > 0 && <small> {row.withoutEstimate} sem estimativa</small>}</td>
        </tr>;
      })}</tbody>
    </table></div> : <p className="muted">Nada nestes filtros.</p>}
    <p className="panel-note">Quantidade não mede produtividade: leia junto com urgentes e horas estimadas. Chamados não têm estimativa de horas.</p>
  </section>;
}
