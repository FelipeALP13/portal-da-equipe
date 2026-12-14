"use client";

// Aba do Planejamento Anual no Painel: o andamento do plano e o que pede atenção, sem editar nada.
import { useEffect, useState } from "react";
import { Flags, Progress, Summary } from "./year-plan-follow";
import { isPending, type Flag, type TeamSummary } from "./planning";

type Data = {
  year: number; years: { year: number }[]; teams: { id: number; name: string }[]; people: { id: number; name: string }[];
  plan: { percent: number | null; status: string } | null; summary: { overall: TeamSummary; teams: TeamSummary[] };
  initiatives: { id: number; objectiveId: number; title: string; teamId: number | null; ownerId: number | null; dueDate: string | null; percent: number | null; flags: Flag[] }[];
  objectives: { id: number; title: string; teamId: number | null }[];
};

const load = async (year?: number) => {
  const response = await fetch(year ? `/api/planning?year=${year}` : "/api/planning", { cache: "no-store" });
  const data = await response.json() as Data & { error?: string };
  if (!response.ok) throw new Error(data.error || "Não foi possível carregar o planejamento.");
  return data;
};

export default function YearPlanPanel({ onOpenPlan }: { onOpenPlan: () => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let cancelled = false;
    // O ano de hoje; se ele não tem plano, o mais recente que tem.
    load().then(async (first) => (first.plan || !first.years.length ? first : load(first.years[0].year)))
      .then((value) => { if (!cancelled) setData(value); })
      .catch((reason) => { if (!cancelled) setError(reason instanceof Error ? reason.message : "Não foi possível carregar o planejamento."); });
    return () => { cancelled = true; };
  }, []);

  if (error) return <div className="alert error"><span>{error}</span></div>;
  if (!data) return <div className="loading-list"><span /><span /></div>;
  const teamName = (id: number | null) => (id === null ? "Geral" : data.teams.find((team) => team.id === id)?.name ?? "Time removido");
  const objective = (id: number) => data.objectives.find((entry) => entry.id === id);
  const attention = data.initiatives.filter((item) => item.flags.includes("late") || item.flags.some(isPending))
    .sort((a, b) => Number(b.flags.includes("late")) - Number(a.flags.includes("late"))).slice(0, 20);

  return <div className="year-plan">
    <div className="tasks-toolbar">
      <p className="muted">{data.plan ? `Plano de ${data.year}${data.plan.status === "draft" ? " (rascunho)" : ""}` : `Ainda não há plano de ${data.year}.`}</p>
      <button type="button" className="secondary-button" onClick={onOpenPlan}>Abrir o Planejamento Anual</button>
    </div>
    {data.plan && <>
      <Summary percent={data.plan.percent} overall={data.summary.overall} teams={data.summary.teams} teamName={teamName} />
      <section className="yp-summary" aria-label="O que pede atenção">
        <header><h3>O que pede atenção</h3></header>
        {!attention.length ? <p className="muted">Nada atrasado nem pendente.</p> : <ul className="yp-attention">{attention.map((item) => <li key={item.id}>
          <span><strong>{item.title}</strong><small>{objective(item.objectiveId)?.title} · {teamName(item.teamId ?? objective(item.objectiveId)?.teamId ?? null)} · {data.people.find((person) => person.id === item.ownerId)?.name ?? "Sem responsável"}{item.dueDate ? ` · ${item.dueDate.split("-").reverse().join("/")}` : ""}</small><Flags flags={item.flags} /></span>
          <Progress percent={item.percent} label={`Andamento de ${item.title}`} />
        </li>)}</ul>}
      </section>
    </>}
  </div>;
}
