"use client";

import { useEffect, useMemo, useState } from "react";
import RefreshCw from "lucide-react/icons/refresh-cw";
import Download from "lucide-react/icons/download";
import TriangleAlert from "lucide-react/icons/triangle-alert";
import { downloadXlsx } from "./xlsx-writer";
import { ClientsReport } from "./leadership-reports";
import SupportQualityView from "./support-quality-view";
import MonthlyReportView from "./monthly-report-view";
import { absenceOn, describeAbsence } from "./absences";
import { useAbsences } from "./use-absences";
import { WorkloadGrid } from "./workload-grid";
import MessageCircle from "lucide-react/icons/message-circle";
import { weeklySummary } from "./weekly-summary";
import { isOpen, summarize, workload } from "./leadership";
import {
  applyFilters, countIndicators, indicators, isOpenItem, matchesIndicator, noFilters, panelPriorityLabels, panelStatusLabels, periodLabels, periodRange, staleJira, STALE_MS,
  STALE_CHOICES, type IndicatorKey, type PanelFilters, type PanelItem, type PanelStatus, type PeriodKey,
} from "./panel";
import { usePanelData } from "./panel-data";
import { NavTabs } from "./nav-tabs";
import { useModules } from "./modules-context";
import YearPlanPanel from "./year-plan-panel";
import { ownerText, PanelRecords } from "./panel-records";
import { PanelDeadlines } from "./panel-deadlines";
import { PanelTeam } from "./panel-team";
import { PanelDaily } from "./panel-daily";
import { PanelRoutine } from "./panel-routine-view";
import { PanelCharts, type Slice } from "./panel-charts";
import { isClosedProject, projectFarolLabels, projectFarois } from "./projects";
import { StatusIcon } from "./tasks-view";
import { taskCode, taskStatuses, taskStatusLabels } from "./tasks";
import type { Task } from "./task-shared";

const percent = new Intl.NumberFormat("pt-BR", { style: "percent", maximumFractionDigits: 0 });
const number = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

function shortDate(value: string) {
  const [, month, day] = value.split("-");
  return `${day}/${month}`;
}

const SAVED = "portal.panel";
type Tab = "overview" | "routine" | "daily" | "charts" | "team" | "deadlines" | "records" | "month" | "clients" | "quality" | "plan";
/** Abas em que os filtros globais, o período e a atualização valem. */
const usesFilters = (tab: Tab) => tab === "overview" || tab === "daily" || tab === "charts" || tab === "team" || tab === "deadlines" || tab === "records";
type Choices = { filters: PanelFilters; period: PeriodKey; from: string; to: string; tab: Tab; indicator: IndicatorKey | null; stale: number; slice: Slice | null };

/** No celular as abas rolam de lado: a aberta precisa ficar à vista. */
const showTab = (button: HTMLButtonElement | null) => button?.scrollIntoView({ block: "nearest", inline: "nearest" });

/** Os filtros ficam enquanto a aba do navegador está aberta: abrir um registro e voltar não perde o recorte. */
function saved(): Choices {
  const empty: Choices = { filters: noFilters, period: "7", from: "", to: "", tab: "overview", indicator: null, stale: 5, slice: null };
  try { return { ...empty, ...JSON.parse(window.sessionStorage.getItem(SAVED) ?? "{}") as Partial<Choices> }; } catch { return empty; }
}

export default function LeadershipView({ onOpenTask, onOpenTicket, onOpenProjects, onOpenPlan }: { onOpenTask: (taskId: number) => void; onOpenTicket: (ticketId: number) => void; onOpenProjects: () => void; onOpenPlan: () => void }) {
  const { modules } = useModules();
  const { data, items, error, loading, updatedAt, now, today, refresh } = usePanelData();
  const [choices, setChoices] = useState<Choices>(saved);
  const { filters, period, indicator } = choices;
  const choose = (next: Partial<Choices>) => setChoices((current) => ({ ...current, ...next }));
  const filter = (next: Partial<PanelFilters>) => choose({ filters: { ...filters, ...next } });
  useEffect(() => { try { window.sessionStorage.setItem(SAVED, JSON.stringify(choices)); } catch { /* só preferência */ } }, [choices]);
  const { absences: allAbsences } = useAbsences();
  const [filtersOpen, setFiltersOpen] = useState(false);

  const range = periodRange(period, today, { from: choices.from, to: choices.to });
  // Filtro salvo por outra pessoa neste navegador (ex.: um administrador) não vale para quem não acompanha pessoas.
  const mayFilterPerson = !data || data.me.isAdmin || data.me.isLead || ["", "none", String(data.me.id)].includes(filters.person);
  const applied = useMemo(() => (mayFilterPerson ? filters : { ...filters, person: "" }), [filters, mayFilterPerson]);
  const filtered = useMemo(() => applyFilters(items, applied), [items, applied]);
  const staleRule = useMemo(() => ({ today, days: choices.stale }), [today, choices.stale]);
  const counts = useMemo(() => countIndicators(filtered, range, staleRule), [filtered, range, staleRule]);
  const records = useMemo(() => {
    // Recorte de um gráfico: os registros que formavam a barra clicada.
    if (choices.slice) { const keys = new Set(choices.slice.keys); return filtered.filter((item) => keys.has(item.key)); }
    return indicator ? filtered.filter((item) => matchesIndicator(item, indicator, range, staleRule)) : filtered;
  }, [filtered, indicator, choices.slice, range, staleRule]);
  // Os quadros de demandas usam os mesmos filtros.
  const taskIds = useMemo(() => new Set(filtered.filter((item) => item.kind === "task").map((item) => item.id)), [filtered]);
  const shownTasks = useMemo(() => (data?.tasks ?? []).filter((task) => taskIds.has(task.id)), [data, taskIds]);
  const summary = useMemo(() => summarize(shownTasks, today), [shownTasks, today]);
  const team = filters.team && filters.team !== "none" ? filters.team : "";
  // Relatórios por cliente e do mês usam só o filtro de time (o período é o mês escolhido neles).
  const teamTasks = useMemo(() => (data?.tasks ?? []).filter((task) => !team || task.teamId === Number(team)), [data, team]);
  const people = useMemo(() => data?.people ?? [], [data]);
  const teams = useMemo(() => data?.teams ?? [], [data]);
  const peopleById = useMemo(() => new Map(people.map((person) => [person.id, person.name])), [people]);
  const teamsById = useMemo(() => new Map(teams.map((entry) => [entry.id, entry.name])), [teams]);
  // Ausências vêm da rota antiga (ainda aberta até a fase 1B): o Painel só mostra as de pessoas que o próprio Painel já mostra.
  const absences = useMemo(() => allAbsences.filter((absence) => peopleById.has(absence.memberId)), [allAbsences, peopleById]);
  const clientOptions = useMemo(() => [...new Set(items.map((item) => item.client).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")), [items]);
  const categoryOptions = useMemo(() => [...new Set(items.map((item) => item.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")), [items]);

  if (!data) return error ? <div className="alert error"><span>{error}</span><button type="button" className="link-button" onClick={() => void refresh()}>Tentar de novo</button></div> : <div className="loading-list">{[1, 2, 3].map((line) => <span key={line} />)}</div>;

  // Carga individual e acompanhamento por pessoa: administradores e líderes de time.
  const canSeePeople = data.me.isAdmin || data.me.isLead;
  // Aba Equipe salva por outra pessoa neste navegador não abre para quem não pode.
  // Planejamento Anual: só com o módulo ligado, para administradores e líderes (o servidor confere).
  const canSeePlan = modules.planning && canSeePeople;
  const tab: Tab = (choices.tab === "team" && !canSeePeople) || (choices.tab === "plan" && !canSeePlan) ? "overview" : choices.tab;
  const periodText = `${periodLabels[period]}: ${shortDate(range.from)} a ${shortDate(range.to)}`;
  const teamLabel = team ? teamsById.get(Number(team)) ?? "" : "Todos os times";
  const clients = data.clients;
  const projects = data.projects;
  const stale = updatedAt !== null && now - updatedAt > STALE_MS;
  const jiraProblems = staleJira(data.jiraHealth, now);
  // Chamados que vieram do Jira sem nenhuma conta ativa para atualizá-los: não podem passar por dados atuais.
  const jiraAbandoned = data.jiraHealth.length ? 0 : items.filter((item) => item.source === "jira" && isOpenItem(item)).length;
  const updatedLabel = updatedAt === null ? "" : new Date(updatedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const activeFilters = Object.values(applied).filter(Boolean).length;
  const openRecord = (item: PanelItem) => (item.kind === "task" ? onOpenTask(item.id) : onOpenTicket(item.id));
  const showTaskBlocks = filters.kind !== "ticket";

  const activeProjects = projects.filter((project) => !isClosedProject(project));
  const origin = [
    { label: "Projetos Grandes", total: projects.length, open: activeProjects.length, action: onOpenProjects },
    ...teams.filter((entry) => !team || entry.id === Number(team)).map((entry) => {
      const list = shownTasks.filter((task) => task.teamId === entry.id);
      return { label: entry.name, total: list.length, open: list.filter((task) => isOpen(task.status)).length, action: undefined };
    }),
  ];
  const statusRows = taskStatuses.map((status) => ({ status, count: summary.byStatus.get(status) ?? 0 })).filter((row) => row.count > 0);
  const maxStatus = Math.max(...statusRows.map((row) => row.count), 1);
  const overdueList = shownTasks.filter((task) => isOpen(task.status) && task.dueDate && task.dueDate < today).sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? "")).slice(0, 8);
  const stuckAll = shownTasks.filter((task) => task.status === "blocked" || task.status === "waiting");
  const stuckList = stuckAll.slice(0, 8);
  const hoursToReview = shownTasks.filter((task) => task.hoursFlag);
  // A carga por pessoa é só dos times que executam: a Liderança fica de fora.
  const visibleTeams = (team ? teams.filter((entry) => entry.id === Number(team)) : teams)
    .filter((entry) => entry.name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase() !== "lideranca");
  const teamName = (id: number | null) => (id ? teams.find((entry) => entry.id === id)?.name : "") ?? "";
  const ownerNames = (ids: number[]) => ids.map((id) => peopleById.get(id) ?? "Pessoa removida").join(", ");

  // Resumo da semana para o grupo dos líderes. Com um time escolhido, só as demandas dele
  // e as ausências de quem está nelas; o período do painel não se aplica (é sempre a semana atual).
  function sendSummary() {
    const involved = new Set(teamTasks.flatMap((task) => task.owners));
    const text = weeklySummary({
      today,
      tasks: teamTasks,
      teams: team ? teams.filter((entry) => entry.id === Number(team)) : teams,
      people,
      absences: team ? absences.filter((absence) => involved.has(absence.memberId)) : absences,
      teamLabel,
      link: window.location.origin,
      format: { code: taskCode, absence: (absence) => describeAbsence(absence, today) },
    });
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  }

  // Exporta o painel com o mesmo time e período escolhidos; as listas saem completas (a tela mostra só as 8 primeiras).
  function exportExcel() {
    const periodLabel = `${periodLabels[period]} (${shortDate(range.from)} a ${shortDate(range.to)})`;
    const taskColumns = [{ header: "Código", width: 10 }, { header: "Título", width: 50 }, { header: "Status", width: 18 }, { header: "Prazo", type: "date" as const, width: 12 }, { header: "Responsáveis", width: 30 }, { header: "Time", width: 16 }];
    const taskRow = (task: Task) => [taskCode(task.id), task.title, taskStatusLabels[task.status], task.dueDate, ownerNames(task.owners), teamName(task.teamId)];
    downloadXlsx(`painel-lideranca-${today}.xlsx`, [
      {
        name: "Indicadores",
        columns: [{ header: "Indicador", width: 26 }, { header: "Valor", type: "number", width: 12 }, { header: "Detalhe", width: 40 }],
        rows: [
          ...indicators.map((entry) => [entry.label, counts[entry.key], entry.detail]),
          ["Horas a revisar", hoursToReview.length, "Horas importadas fora do normal"],
          [],
          ["Time (filtro)", null, team ? teamName(Number(team)) : "Todos os times"],
          ["Cliente (filtro)", null, filters.client || "Todos"],
          ["Período", null, periodLabel],
          ["Exportado em", null, new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })],
        ],
      },
      {
        name: "Por status",
        columns: [{ header: "Status", width: 22 }, { header: "Quantidade", type: "number", width: 12 }, { header: "Participação", type: "percent", width: 13 }],
        rows: statusRows.map((row) => [taskStatusLabels[row.status], row.count, row.count / Math.max(summary.total, 1)]),
      },
      {
        name: "Por origem",
        columns: [{ header: "Origem", width: 22 }, { header: "Total", type: "number", width: 10 }, { header: "Em aberto", type: "number", width: 11 }],
        rows: origin.map((row) => [row.label, row.total, row.open]),
      },
      ...(canSeePeople ? [{
        name: "Carga por pessoa",
        columns: [{ header: "Time", width: 16 }, { header: "Colaborador", width: 24 }, { header: "Em aberto", type: "number" as const, width: 11 }, { header: "Atrasadas", type: "number" as const, width: 11 }, { header: "Concluídas", type: "number" as const, width: 11 }, { header: "Total", type: "number" as const, width: 9 }, { header: "Horas trabalhadas", type: "number" as const, width: 17 }],
        rows: visibleTeams.flatMap((entry) => workload(shownTasks.filter((task) => task.teamId === entry.id), today)
          .map((row) => [entry.name, peopleById.get(row.memberId) ?? "Pessoa removida", row.open, row.overdue, row.done, row.total, Math.round(row.hours * 100) / 100])),
      }] : []),
      {
        name: "Prazos vencidos",
        columns: taskColumns,
        rows: shownTasks.filter((task) => isOpen(task.status) && task.dueDate && task.dueDate < today).sort((a, b) => (a.dueDate ?? "").localeCompare(b.dueDate ?? "")).map(taskRow),
      },
      { name: "Bloqueadas e aguardando", columns: taskColumns, rows: stuckAll.map(taskRow) },
    ]);
  }

  return <div className="leadership-page">
    <div className="report-filters">
      <div><p className="panel-intro">{tab === "plan" ? "Andamento do Planejamento Anual e o que pede atenção." : tab === "overview" ? "Demandas e chamados num lugar só. Clique num número para ver os registros." : tab === "routine" ? "O que é seu: atrasado, para hoje e os próximos prazos, e o que espera uma ação sua." : tab === "daily" ? "Roteiro da reunião diária: o que andou, o que travou e o que ficou combinado." : tab === "charts" ? "Como o trabalho andou no período e como está distribuído." : tab === "team" ? "Quem está com o quê, para equilibrar a carga e destravar." : tab === "deadlines" ? "O que está estourando, quanto demora e onde os registros param." : tab === "records" ? "Os registros por trás dos números, com os mesmos filtros." : tab === "month" ? "Resumo pronto do mês, com Excel completo para o fechamento ou a reunião." : tab === "clients" ? "Demandas e horas de cada cliente, para prestar contas ou faturar." : "Prazos de resposta e solução dos chamados, por cliente e mês."}</p></div>
      <div className="leadership-filters">
        {/* Só nas abas que usam estes dados: os relatórios do mês, por cliente e de qualidade buscam os deles ao abrir. */}
        {(usesFilters(tab) || tab === "routine") && <>
          <span className="panel-updated" role="status">{loading ? "Atualizando…" : `Atualizado às ${updatedLabel}`}</span>
          <button type="button" className="secondary-button" onClick={() => void refresh()} disabled={loading}><RefreshCw size={15} className={loading ? "spinning" : ""} /> Atualizar</button>
        </>}
        {tab === "overview" && <button type="button" className="secondary-button whatsapp-button" onClick={sendSummary} title="Abre o WhatsApp com o resumo da semana (time escolhido) para você enviar ao grupo"><MessageCircle size={15} /> Resumo no WhatsApp</button>}
        {tab === "overview" && <button type="button" className="secondary-button" onClick={exportExcel} title="Baixa o painel em Excel com os filtros escolhidos"><Download size={15} /> Exportar Excel</button>}
      </div>
    </div>
    <NavTabs className="panel-tabs" label="Relatórios do painel" value={tab} activeRef={showTab} onChange={(value) => choose({ tab: value, indicator: null, slice: null })} items={[{ key: "overview", label: "Visão geral" }, { key: "routine", label: "Minha rotina" }, { key: "daily", label: "Modo Daily" }, { key: "charts", label: "Gráficos" }, ...(canSeePeople ? [{ key: "team" as const, label: "Equipe" }] : []), { key: "deadlines", label: "Prazos e gargalos" }, { key: "records", label: "Registros" }, ...(canSeePlan ? [{ key: "plan" as const, label: "Planejamento" }] : []), { key: "month", label: "Relatório do mês" }, { key: "clients", label: "Por cliente" }, { key: "quality", label: "Qualidade do Suporte" }]} />

    {error && <div className="alert error" role="alert"><TriangleAlert size={16} /><span>{error} Mostrando os dados das {updatedLabel}.</span></div>}
    {!error && stale && <div className="alert info" role="status"><TriangleAlert size={16} /><span>Dados das {updatedLabel}: podem estar desatualizados. Clique em <strong>Atualizar</strong>.</span></div>}
    {tab !== "plan" && tab !== "routine" && jiraAbandoned > 0 && <div className="alert info" role="status"><TriangleAlert size={16} /><span>{jiraAbandoned === 1 ? "1 chamado em aberto veio" : `${jiraAbandoned} chamados em aberto vieram`} do Jira, mas não há conta do Jira ativa: o que está aqui não é atualizado de lá.</span></div>}
    {tab !== "plan" && tab !== "routine" && jiraProblems.length > 0 && <div className="alert info" role="status"><TriangleAlert size={16} /><span>Chamados do Jira podem estar desatualizados: {jiraProblems.map((item) => item.name).join(", ")} ({jiraProblems.some((item) => item.failing) ? "erro na busca; veja Chamados → Mais → Contas do Jira" : "sem busca recente"}).</span></div>}

    {tab !== "plan" && tab !== "routine" && <button type="button" className={`secondary-button panel-filters-toggle ${filtersOpen ? "active" : ""}`} aria-expanded={filtersOpen} aria-controls="painel-filtros" onClick={() => setFiltersOpen((value) => !value)}>Filtros{activeFilters > 0 ? ` (${activeFilters})` : ""}</button>}
    {tab !== "plan" && tab !== "routine" && <div id="painel-filtros" className={`panel-filters ${filtersOpen ? "is-open" : ""}`} role="group" aria-label="Filtros do painel">
      {usesFilters(tab) ? <>
        <select aria-label="Período" value={period} onChange={(event) => choose({ period: event.target.value as PeriodKey })}>{(Object.keys(periodLabels) as PeriodKey[]).map((key) => <option key={key} value={key}>{periodLabels[key]}</option>)}</select>
        {period === "custom" && <><input type="date" aria-label="De" value={choices.from || range.from} onChange={(event) => choose({ from: event.target.value })} /><input type="date" aria-label="Até" value={choices.to || range.to} onChange={(event) => choose({ to: event.target.value })} /></>}
        <select aria-label="Tipo de registro" value={filters.kind} onChange={(event) => filter({ kind: event.target.value as PanelFilters["kind"] })}><option value="">Demandas e chamados</option><option value="task">Só demandas</option><option value="ticket">Só chamados</option></select>
        <select aria-label="Cliente" value={filters.client} onChange={(event) => filter({ client: event.target.value })}><option value="">Todos os clientes</option>{clientOptions.map((name) => <option key={name} value={name}>{name}</option>)}</select>
      </> : null}
      <select aria-label="Time" value={filters.team} onChange={(event) => filter({ team: event.target.value })}><option value="">Todos os times</option>{teams.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}{usesFilters(tab) && <option value="none">Sem time</option>}</select>
      {usesFilters(tab) ? <>
        <select aria-label="Responsável" value={applied.person} onChange={(event) => filter({ person: event.target.value })}>
          <option value="">Todos os responsáveis</option>
          <option value="none">Sem responsável</option>
          {canSeePeople ? people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>) : <option value={data.me.id}>Comigo</option>}
        </select>
        <select aria-label="Status" value={filters.status} onChange={(event) => filter({ status: event.target.value as PanelFilters["status"] })}><option value="">Todos os status</option><option value="open">Em aberto</option>{(Object.keys(panelStatusLabels) as PanelStatus[]).map((key) => <option key={key} value={key}>{panelStatusLabels[key]}</option>)}</select>
        <select aria-label="Prioridade" value={filters.priority} onChange={(event) => filter({ priority: event.target.value })}><option value="">Todas as prioridades</option>{[1, 2, 3, 4, 0].map((key) => <option key={key} value={key}>{panelPriorityLabels[key]}</option>)}</select>
        <select aria-label="Categoria" value={filters.category} onChange={(event) => filter({ category: event.target.value })}><option value="">Todas as categorias</option>{categoryOptions.map((name) => <option key={name} value={name}>{name}</option>)}</select>
        <select aria-label="Sem movimentação há" title="Quantos dias sem mudança ou comentário contam como parado" value={choices.stale} onChange={(event) => choose({ stale: Number(event.target.value) })}>{STALE_CHOICES.map((days) => <option key={days} value={days}>Parado: {days} dias</option>)}</select>
        {activeFilters > 0 && <button type="button" className="filters-clear" onClick={() => choose({ filters: noFilters })}>Limpar filtros ({activeFilters})</button>}
      </> : null}
    </div>}

    {tab === "plan" && <YearPlanPanel onOpenPlan={onOpenPlan} />}
    {tab === "routine" && <PanelRoutine items={items} meId={data.me.id} today={today} refreshedAt={updatedAt} onOpen={openRecord} />}
    {tab === "month" && <MonthlyReportView tasks={teamTasks} tickets={data.tickets} projects={projects} clients={clients} people={people} teamId={team ? Number(team) : null} teamLabel={teamLabel} today={today} showPeople={canSeePeople} />}
    {tab === "quality" && <SupportQualityView tickets={data.tickets} people={people} teams={teams} teamId={team ? Number(team) : null} teamLabel={teamLabel} today={today} showPeople={canSeePeople} />}
    {tab === "clients" && <ClientsReport tasks={teamTasks} clients={clients} today={today} teamLabel={teamLabel} showPeople={canSeePeople} />}
    {tab === "team" && canSeePeople && <>
      <PanelTeam items={filtered} people={people} teams={teams} absences={absences} range={range} periodText={periodText} stale={staleRule} today={today} onDrill={(key, filter) => choose({ tab: "records", indicator: key, slice: null, filters: { ...applied, ...filter } })} />
      <WorkloadGrid tasks={shownTasks} people={people} absences={absences} today={today} onOpenTask={onOpenTask} />

    <div className="report-columns equal">
      {visibleTeams.map((entry) => {
        const rows = workload(shownTasks.filter((task) => task.teamId === entry.id), today);
        const maxOpen = Math.max(...rows.map((row) => row.open), 1);
        return <section key={entry.id} className="report-card">
          <div className="report-card-head"><div><h3>Carga · {entry.name}</h3><p>Em aberto, concluídas e horas trabalhadas por pessoa.</p></div></div>
          {rows.length ? <div className="report-table-wrap"><table className="report-table workload-table">
            <thead><tr><th>Colaborador</th><th>Em aberto</th><th>Atrasadas</th><th>Concluídas</th><th>Total</th><th>Horas</th></tr></thead>
            <tbody>{rows.map((row) => <tr key={row.memberId}>
              <td>{peopleById.get(row.memberId) ?? "Pessoa removida"}{(() => { const away = absenceOn(absences, row.memberId, today); return away ? <span className="person-away inline">{describeAbsence(away, today)}</span> : null; })()}</td>
              <td><span className="inline-bar"><i style={{ width: `${(row.open / maxOpen) * 100}%` }} /><b>{row.open}</b></span></td>
              <td className={row.overdue ? "late" : ""}>{row.overdue}</td><td>{row.done}</td><td>{row.total}</td><td>{number.format(row.hours)}</td>
            </tr>)}</tbody>
          </table></div> : <p className="muted">Nenhuma demanda deste time no período.</p>}
        </section>;
      })}
    </div>
    </>}
    {tab === "deadlines" && <PanelDeadlines items={filtered} data={data} counts={counts} range={range} periodText={periodText} today={today} now={now} staleDays={choices.stale} onDrill={(key) => choose({ tab: "records", indicator: key, slice: null })} onOpen={openRecord} ownerOf={(item) => ownerText(item, peopleById)} />}
    {tab === "charts" && <PanelCharts items={filtered} range={range} periodText={periodText} people={peopleById} showPeople={canSeePeople} onDrill={(slice) => choose({ tab: "records", indicator: null, slice })} />}
    {tab === "daily" && <PanelDaily items={filtered} allItems={items} filtering={Object.values(applied).some(Boolean)} people={people} absences={absences} stale={staleRule} today={today} refreshedAt={updatedAt} showPeople={canSeePeople} ownerOf={(item) => ownerText(item, peopleById)} onDrill={(slice) => choose({ tab: "records", indicator: null, slice })} onOpen={openRecord} />}
    {tab === "records" && <PanelRecords items={records} indicator={indicator} sliceLabel={choices.slice?.label} onClearIndicator={() => choose({ indicator: null, slice: null })} names={{ people: peopleById, teams: teamsById }} today={today} onOpen={openRecord} />}
    {tab === "overview" && <>

    {([[false, "Agora", "Situação atual, sem recorte de período."], [true, "No período", `${periodLabels[period]}: ${shortDate(range.from)} a ${shortDate(range.to)}.`]] as const).map(([flow, title, hint]) => <section key={title} className="panel-group" aria-label={title}>
      <h3>{title} <small>{hint}</small></h3>
      <div className="panel-indicators">
        {indicators.filter((entry) => Boolean(entry.flow) === flow).map((entry) => <button key={entry.key} type="button" className={`panel-indicator ${counts[entry.key] && entry.tone ? entry.tone : ""}`} title={entry.detail} onClick={() => choose({ tab: "records", indicator: entry.key, slice: null })}>
          <small>{entry.label}</small><strong>{counts[entry.key]}</strong>
        </button>)}
      </div>
    </section>)}
    <p className="panel-note">Chamados têm prazo pelo SLA do Portal (e o prazo do Jira, quando existe); demandas usam o próprio prazo e não têm SLA. Demandas importadas de planilha não têm o histórico anterior à importação.</p>

    {showTaskBlocks && <>
    <div className="report-columns">
      <section className="report-card">
        <div className="report-card-head"><div><h3>Demandas por status</h3><p>Todas as demandas dos filtros: quantidade e participação.</p></div></div>
        <div className="status-bars">{statusRows.map((row) => <div key={row.status} className="status-bar-row">
          <span className="status-bar-label"><StatusIcon status={row.status} />{taskStatusLabels[row.status]}</span>
          <span className="status-bar-track"><i style={{ width: `${(row.count / maxStatus) * 100}%` }} /></span>
          <span className="status-bar-value">{row.count}<small>{percent.format(row.count / Math.max(summary.total, 1))}</small></span>
        </div>)}</div>
      </section>
      <section className="report-card">
        <div className="report-card-head"><div><h3>Resumo por origem</h3><p>Total e em aberto.</p></div></div>
        <table className="report-table"><thead><tr><th>Origem</th><th>Total</th><th>Em aberto</th></tr></thead>
          <tbody>{origin.map((row) => <tr key={row.label}><td>{row.action ? <button className="link-button" onClick={row.action}>{row.label}</button> : row.label}</td><td>{row.total}</td><td>{row.open}</td></tr>)}</tbody></table>
        {activeProjects.length > 0 && <p className="farol-line">{projectFarois.map((value) => { const count = activeProjects.filter((project) => project.farol === value).length; return count ? <span key={value}><span className={`farol-dot ${value}`} />{count} {projectFarolLabels[value].toLowerCase()}</span> : null; })}</p>}
      </section>
    </div>

    {canSeePeople && <p className="panel-note">A carga por pessoa está na aba <strong>Equipe</strong>.</p>}

    <div className="report-columns equal">
      <section className="report-card">
        <div className="report-card-head"><div><h3>Prazos vencidos</h3><p>Em aberto, do prazo mais antigo para o mais recente.</p></div></div>
        {overdueList.length ? <ul className="attention-list">{overdueList.map((task) => <li key={task.id}><button onClick={() => onOpenTask(task.id)}><span className="task-code">{taskCode(task.id)}</span><span>{task.title}</span><small>venceu {shortDate(task.dueDate!)} · {task.owners.map((id) => peopleById.get(id)).filter(Boolean).join(", ")}</small></button></li>)}</ul> : <p className="muted">Nenhum prazo vencido.</p>}
      </section>
      <section className="report-card">
        <div className="report-card-head"><div><h3>Bloqueadas e aguardando</h3><p>Demandas paradas por dependência.</p></div></div>
        {stuckList.length ? <ul className="attention-list">{stuckList.map((task) => <li key={task.id}><button onClick={() => onOpenTask(task.id)}><StatusIcon status={task.status} /><span>{task.title}</span><small>{taskStatusLabels[task.status]} · {task.owners.map((id) => peopleById.get(id)).filter(Boolean).join(", ")}</small></button></li>)}</ul> : <p className="muted">Nada bloqueado.</p>}
        {hoursToReview.length > 0 && <p className="hours-warning"><TriangleAlert size={14} /> {hoursToReview.length} demanda{hoursToReview.length > 1 ? "s" : ""} com horas importadas fora do normal para revisar (ícone ⚠ na lista de Demandas).</p>}
      </section>
    </div>
    </>}
    </>}
  </div>;
}
