"use client";

// Lateral do chamado: prazos com barra, status e urgência à vista (um clique) e quem cuida dele.
// Só o time responsável altera; os demais veem os mesmos campos travados. As permissões valem no servidor.
import Check from "lucide-react/icons/check";
import Lock from "lucide-react/icons/lock";
import Timer from "lucide-react/icons/timer";
import { Avatar } from "./task-shared";
import { selectableTypes, DEFAULT_TYPE_RULES, type TypeRule } from "./ticket-types";
import {
  formatMinutes, isActiveTicket, resolutionHoursOf, resolutionStatus, responseHoursOf, slaProgress, slaStatus,
  ticketStatusLabels, ticketStatuses, ticketUrgencies, ticketUrgencyLabels, type SlaHours, type SlaState, type TicketStatus,
} from "./tickets";

type Person = NonNullable<Parameters<typeof Avatar>[0]["member"]>;
type Shown = SlaHours & { status: TicketStatus; createdAt: string; firstResponseAt: string | null; resolvedAt: string | null; assigneeId: number | null; teamId: number | null; type: string };
type Props = {
  ticket: Shown;
  members: Person[];
  teams: { id: number; name: string }[];
  types?: TypeRule[];
  handler: boolean;
  onUpdate: (patch: Record<string, unknown>) => void | Promise<unknown>;
};

function Deadline({ label, limit, text, state, percent }: { label: string; limit: string; text: string; state: SlaState; percent: number }) {
  return <div className={`tk-deadline ${state}`}>
    <p><span>{label}</span><small>até {limit}</small></p>
    <strong>{text}</strong>
    <span className="tk-bar" aria-hidden="true"><i style={{ width: `${percent}%` }} /></span>
  </div>;
}

export function TicketSide({ ticket, members, teams, types, handler, onUpdate }: Props) {
  const sla = slaStatus(ticket);
  const solve = resolutionStatus(ticket);
  const responseLimit = responseHoursOf(ticket) * 60;
  const solveLimit = resolutionHoursOf(ticket) * 60;
  const assignee = ticket.assigneeId ? members.find((person) => person.id === ticket.assigneeId) ?? null : null;
  const teamName = teams.find((entry) => entry.id === ticket.teamId)?.name;
  const responseText = sla.state === "met" ? "Respondido no prazo" : sla.state === "late" ? "Respondido fora do prazo"
    : !isActiveTicket(ticket.status) ? "Sem resposta registrada" : sla.state === "breached" ? `Atrasada em ${formatMinutes(-sla.minutesLeft)}` : `Faltam ${formatMinutes(sla.minutesLeft)}`;
  const solveText = !solve ? "Cancelado" : solve.state === "met" ? "Resolvido no prazo" : solve.state === "late" ? "Resolvido fora do prazo"
    : solve.state === "breached" ? `Atrasada em ${formatMinutes(-solve.minutesLeft)}` : `Faltam ${formatMinutes(solve.minutesLeft)}`;

  return <div className="task-drawer-side ticket-side">
    <section className="tk-card" aria-label="Prazos">
      <h3><Timer size={14} aria-hidden="true" /> Prazos</h3>
      <Deadline label="Primeira resposta" limit={formatMinutes(responseLimit)} text={responseText} state={sla.state} percent={slaProgress(sla, responseLimit)} />
      <Deadline label="Solução" limit={formatMinutes(solveLimit)} text={solveText} state={solve?.state ?? "met"} percent={solve ? slaProgress(solve, solveLimit) : 0} />
    </section>

    <section className="tk-card">
      <h3 id="tk-status">Status</h3>
      <div className="tk-status" role="group" aria-labelledby="tk-status">
        {ticketStatuses.map((value) => {
          const on = ticket.status === value;
          return <button key={value} type="button" className={`${value} ${on ? "on" : ""}`} aria-pressed={on} disabled={!handler} onClick={() => { if (!on) void onUpdate({ status: value }); }}>
            <i aria-hidden="true" />{ticketStatusLabels[value]}{on && <Check size={15} aria-hidden="true" />}
          </button>;
        })}
      </div>
    </section>

    <section className="tk-card">
      <h3 id="tk-urgency">Urgência</h3>
      <div className="tk-urgency" role="group" aria-labelledby="tk-urgency">
        {[...ticketUrgencies].reverse().map((value) => {
          const on = ticket.urgency === value;
          return <button key={value} type="button" className={`${value} ${on ? "on" : ""}`} aria-pressed={on} disabled={!handler} onClick={() => { if (!on) void onUpdate({ urgency: value }); }}>{ticketUrgencyLabels[value]}</button>;
        })}
      </div>
    </section>

    <section className="tk-card">
      <h3>Atendimento</h3>
      <label className="tk-field"><span>Responsável</span>
        <span className="tk-person"><Avatar member={assignee} size={32} />
          <select disabled={!handler} value={ticket.assigneeId ?? ""} onChange={(event) => void onUpdate({ assigneeId: event.target.value ? Number(event.target.value) : null })}><option value="">Ninguém ainda</option>{members.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select>
        </span>
      </label>
      {teams.length > 0 && <label className="tk-field"><span>Time responsável</span><select disabled={!handler} value={ticket.teamId ?? ""} onChange={(event) => void onUpdate({ teamId: event.target.value ? Number(event.target.value) : null })}><option value="">Sem time</option>{teams.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></label>}
      <label className="tk-field"><span>Tipo</span><select disabled={!handler} value={ticket.type} onChange={(event) => void onUpdate({ type: event.target.value })}>{selectableTypes(types ?? DEFAULT_TYPE_RULES, ticket.type).map((rule) => <option key={rule.key} value={rule.key}>{rule.label}</option>)}</select></label>
    </section>

    {!handler && <p className="tk-locked"><Lock size={13} aria-hidden="true" /> Só o time {teamName ?? "responsável"} altera estes campos.</p>}
  </div>;
}
