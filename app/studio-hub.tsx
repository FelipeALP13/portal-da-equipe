"use client";

// Montagem da Visão geral. Só monta a tela: os dados e os blocos vêm do hub-view.tsx,
// então nada muda em consultas, permissões ou ações.
import { useState, type ReactNode } from "react";
import ArrowUpRight from "lucide-react/icons/arrow-up-right";
import LifeBuoy from "lucide-react/icons/life-buoy";
import ListTodo from "lucide-react/icons/list-todo";
import CalendarOff from "lucide-react/icons/calendar-off";
import Archive from "lucide-react/icons/archive";
import CircleCheck from "lucide-react/icons/circle-check";
import Plus from "lucide-react/icons/plus";
import Sun from "lucide-react/icons/sun";
import { onTimePercent, plotPoints, smoothPath } from "./chart-geometry";
import { useTrends, when } from "./hub-trends";
import { countByWeek, type TrendsPayload } from "./trends";
import { type NavCounts } from "./sidebar-nav";
import { SeasonChip } from "./season-chip";

type Props = {
  greeting: string;
  firstName: string;
  date: string;
  pulse: string;
  counts: NavCounts | null;
  canEdit: boolean;
  awayNames: string[];
  lowNames: string[];
  showCopa: boolean;
  withTrends: boolean;
  onNewTask: () => void;
  onNewTicket: () => void;
  onMyDay: () => void;
  onOpen: (destination: "stock" | "calendar") => void;
  onOpenTask: (id?: number) => void;
  onOpenTicket: (id?: number) => void;
  prompts: ReactNode;
  work: ReactNode;
  day: ReactNode;
  board: ReactNode;
  social: ReactNode;
  team: ReactNode;
};

const shortDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);
const plural = (value: number, one: string, many: string) => (value === 1 ? one : many);
const initials = (name: string) => name.trim().split(" ").filter(Boolean).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

export default function StudioHub(props: Props) {
  const { counts, awayNames, lowNames, showCopa } = props;
  const trends = useTrends();
  const [team, setTeam] = useState<number | null>(null);
  const data = props.withTrends ? trends.data : null;
  const late = counts ? counts.tasksOverdue + counts.ticketsLate : 0;
  const total = counts ? counts.tasks + counts.tickets : 0;
  const percent = counts ? onTimePercent(total, late) : null;

  const rows = [
    { key: "tasks", icon: <ListTodo />, label: "Minhas demandas", value: counts?.tasks, detail: !counts ? "carregando…" : counts.tasksOverdue ? `${counts.tasksOverdue} com prazo vencido` : "nenhuma vencida", alert: Boolean(counts?.tasksOverdue), go: () => props.onOpenTask() },
    { key: "tickets", icon: <LifeBuoy />, label: "Fila de chamados", value: counts?.tickets, detail: !counts ? "carregando…" : counts.ticketsLate ? `${counts.ticketsLate} fora do prazo` : counts.ticketsUnassigned ? `${counts.ticketsUnassigned} sem dono` : "tudo em dia", alert: Boolean(counts?.ticketsLate), go: () => props.onOpenTicket() },
  ];

  return <div className="hub studio">
    <section className="studio-head">
      <div>
        <p className="studio-date" suppressHydrationWarning>{props.date}<SeasonChip /></p>
        <h2 suppressHydrationWarning>{props.greeting}{props.firstName ? <>, <em>{props.firstName}</em></> : null}</h2>
        <p className={`studio-status ${late ? "is-late" : ""}`}><i aria-hidden="true" />{!counts ? "Carregando seus números…" : late ? `${props.pulse.charAt(0).toUpperCase()}${props.pulse.slice(1)}` : "Nada fora do prazo"}</p>
      </div>
      <div className="studio-actions">
        {props.canEdit && <button type="button" className="primary-button" onClick={props.onNewTask}><Plus size={17} /> Nova demanda</button>}
        {props.canEdit && <button type="button" className="secondary-button" onClick={props.onNewTicket}><LifeBuoy size={17} /> Abrir chamado</button>}
        <button type="button" className="secondary-button" onClick={props.onMyDay}><Sun size={17} /> Meu dia</button>
      </div>
    </section>

    <div className="studio-top">
      <section className="studio-focus" aria-label="Seu foco">
        <h3>Seu foco</h3>
        <div className="studio-ring" role="img" aria-label={percent == null ? "Nada em aberto" : `${percent}% das suas demandas e da fila de chamados no prazo`}>
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="52" />
            <circle cx="60" cy="60" r="52" className="value" pathLength={100} strokeDasharray={`${percent ?? (counts ? 100 : 0)} 100`} />
          </svg>
          <span aria-hidden="true">{!counts ? <strong>—</strong> : percent == null ? <CircleCheck size={40} /> : <strong>{percent}<small>%</small></strong>}</span>
        </div>
        <p>{!counts ? "Buscando…" : percent == null ? "Nada em aberto agora" : `${total - late} de ${total} ${plural(total, "item no prazo", "itens no prazo")}`}</p>
        <ul>
          {rows.map((row) => <li key={row.key}><button type="button" onClick={row.go} className={row.alert ? "is-alert" : ""}>
            <span className="icon" aria-hidden="true">{row.icon}</span>
            <span className="copy"><b>{row.label}</b><small>{row.detail}</small></span>
            <strong>{row.value ?? "—"}</strong>
          </button></li>)}
        </ul>
      </section>

      <section className="studio-chart studio-card" aria-label="Chamados nas últimas 8 semanas">
        {data ? <TicketsArea data={data} team={team} onTeam={setTeam} />
          : trends.error ? <p className="studio-empty" role="alert">Não foi possível carregar os gráficos. <button type="button" className="link-button" onClick={() => void trends.load()}>Tentar de novo</button></p>
          : <div className="studio-skeleton" aria-busy="true" aria-label="Carregando gráficos" />}
      </section>
    </div>

    <div className="studio-minis">
      <article className="studio-card studio-mini">
        <header><h3>Demandas concluídas</h3><CircleCheck aria-hidden="true" /></header>
        {data ? <Done data={data} team={team} /> : <div className="studio-skeleton small" />}
      </article>
      <button type="button" className="studio-card studio-mini" onClick={() => props.onOpen("calendar")}>
        <header><h3>Fora hoje</h3><CalendarOff aria-hidden="true" /></header>
        <span className="figure"><strong>{awayNames.length}</strong><small>{awayNames.length ? plural(awayNames.length, "pessoa", "pessoas") : "equipe completa"}</small></span>
        {awayNames.length ? <span className="studio-people">{awayNames.slice(0, 5).map((name) => <i key={name} title={name}>{initials(name)}</i>)}<small>{awayNames.slice(0, 2).join(", ")}{awayNames.length > 2 ? ` e mais ${awayNames.length - 2}` : ""}</small></span> : <span className="studio-note">Ninguém ausente hoje.</span>}
        <span className="go">Ver calendário <ArrowUpRight size={15} aria-hidden="true" /></span>
      </button>
      {showCopa ? <button type="button" className={`studio-card studio-mini ${lowNames.length ? "is-warn" : ""}`} onClick={() => props.onOpen("stock")}>
        <header><h3>Copa: para comprar</h3><Archive aria-hidden="true" /></header>
        <span className="figure"><strong>{lowNames.length}</strong><small>{lowNames.length ? plural(lowNames.length, "item", "itens") : "estoque em dia"}</small></span>
        <span className="studio-note">{lowNames.length ? lowNames.slice(0, 3).join(", ") : "Tudo acima do mínimo."}</span>
        <span className="go">Abrir estoque <ArrowUpRight size={15} aria-hidden="true" /></span>
      </button> : null}
    </div>

    <div className="studio-prompts">{props.prompts}</div>

    <div className="studio-split">
      <section className="studio-work"><h3 className="studio-title">Meu trabalho</h3>{props.work}</section>
      <aside className="studio-day" aria-label="Hoje">{props.day}</aside>
    </div>

    <div className="studio-split even">
      <section className="studio-card studio-feed">
        <header><h3>Atividade recente</h3><p>Demandas e chamados de todos os times</p></header>
        {!data ? <div className="studio-skeleton" /> : data.activity.length ? <ol>{data.activity.map((item) => <li key={item.key} className={item.kind}>
          <button type="button" onClick={() => (item.kind === "task" ? props.onOpenTask(item.id) : props.onOpenTicket(item.id))}>
            <i aria-hidden="true">{item.kind === "task" ? <ListTodo size={15} /> : <LifeBuoy size={15} />}</i>
            <span><strong>{item.title}</strong><small><b>{item.code}</b> {item.actor} {item.text}</small></span>
            <time>{when(item.at)}</time>
          </button>
        </li>)}</ol> : <p className="studio-empty">Nada aconteceu ainda.</p>}
      </section>
      <div className="studio-board">{props.board}</div>
    </div>

    {props.social}
    {props.team}
  </div>;
}

const WIDTH = 640, HEIGHT = 200;

/** Chamados abertos e resolvidos por semana, em área; passe o mouse ou use Tab para ler cada semana. */
function TicketsArea({ data, team, onTeam }: { data: TrendsPayload; team: number | null; onTeam: (value: number | null) => void }) {
  const [active, setActive] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const opened = countByWeek(data.opened, data.weeks, team);
  const resolved = countByWeek(data.resolved, data.weeks, team);
  const max = Math.max(1, ...opened, ...resolved);
  // Folga de 12% em cima, para a linha mais alta não encostar na borda.
  const series = [
    { key: "opened", name: "Abertos", values: opened, points: plotPoints(opened, max * 1.12, WIDTH, HEIGHT) },
    { key: "resolved", name: "Resolvidos", values: resolved, points: plotPoints(resolved, max * 1.12, WIDTH, HEIGHT) },
  ];
  const shown = active ?? data.weeks.length - 1;
  const left = (index: number) => (data.weeks.length > 1 ? (index / (data.weeks.length - 1)) * 100 : 50);

  return <>
    <header className="studio-chart-head">
      <div><h3>Chamados</h3><p>Últimas 8 semanas</p></div>
      <dl>{series.map((item) => <div key={item.key} className={item.key}><dt><i aria-hidden="true" />{item.name}</dt><dd>{sum(item.values)}</dd></div>)}</dl>
      <div className="studio-chart-tools">
        <label><span className="sr-only">Time</span><select className="team-select" value={team ?? ""} onChange={(event) => onTeam(event.target.value ? Number(event.target.value) : null)}>
          <option value="">Todos os times</option>
          {data.teams.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
        </select></label>
        <button type="button" aria-pressed={table} onClick={() => setTable((value) => !value)}>{table ? "Ver gráfico" : "Ver números"}</button>
      </div>
    </header>
    {table ? <table className="trend-table">
      <thead><tr><th scope="col">Semana de</th><th scope="col">Abertos</th><th scope="col">Resolvidos</th></tr></thead>
      <tbody>{data.weeks.map((week, index) => <tr key={week}><th scope="row">{shortDay(week)}</th><td>{opened[index]}</td><td>{resolved[index]}</td></tr>)}</tbody>
    </table> : <div className="studio-area" onMouseLeave={() => setActive(null)}>
      <div className="plot">
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} preserveAspectRatio="none" aria-hidden="true">
          {[0.25, 0.5, 0.75, 1].map((line) => <line key={line} x1="0" x2={WIDTH} y1={HEIGHT * line} y2={HEIGHT * line} className="grid" />)}
          {series.map((item) => <g key={item.key} className={item.key}>
            <path className="fill" d={`${smoothPath(item.points)} L${WIDTH} ${HEIGHT} L0 ${HEIGHT} Z`} />
            <path className="line" d={smoothPath(item.points)} />
          </g>)}
        </svg>
        <span className="cursor" style={{ left: `${left(shown)}%` }} aria-hidden="true" />
        {series.map((item) => <i key={item.key} className={`dot ${item.key}`} style={{ left: `${left(shown)}%`, top: `${(item.points[shown].y / HEIGHT) * 100}%` }} aria-hidden="true" />)}
        <p className={`tip ${left(shown) > 60 ? "flip" : ""}`} style={{ left: `${left(shown)}%` }} aria-live="polite">
          <small>Semana de {shortDay(data.weeks[shown])}</small>
          <span><b>{opened[shown]}</b> {plural(opened[shown], "aberto", "abertos")}</span>
          <span><b>{resolved[shown]}</b> {plural(resolved[shown], "resolvido", "resolvidos")}</span>
        </p>
      </div>
      <div className="weeks">{data.weeks.map((week, index) => <button key={week} type="button" className={shown === index ? "active" : ""} onMouseEnter={() => setActive(index)} onFocus={() => setActive(index)} onClick={() => setActive(index)}
        aria-label={`Semana de ${shortDay(week)}: ${opened[index]} ${plural(opened[index], "aberto", "abertos")}, ${resolved[index]} ${plural(resolved[index], "resolvido", "resolvidos")}`}>{shortDay(week)}</button>)}</div>
    </div>}
  </>;
}

/** Concluídas por semana, em barras pequenas; o total é o número grande. */
function Done({ data, team }: { data: TrendsPayload; team: number | null }) {
  const done = countByWeek(data.done, data.weeks, team);
  const max = Math.max(1, ...done);
  return <>
    <span className="figure"><strong>{sum(done)}</strong><small>em 8 semanas</small></span>
    <span className="studio-spark" role="img" aria-label={data.weeks.map((week, index) => `semana de ${shortDay(week)}: ${done[index]}`).join("; ")}>
      {done.map((value, index) => <i key={data.weeks[index]} title={`${shortDay(data.weeks[index])}: ${value}`} style={{ height: `${Math.max(8, (value / max) * 100)}%` }} className={value ? "" : "zero"} />)}
    </span>
  </>;
}
