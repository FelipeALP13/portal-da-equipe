"use client";

// Painel › Minha rotina: só o que é meu, separado por responsabilidade (principal, participante) e pelo que espera uma ação minha.
// Somente leitura: abrir o registro leva à tela da demanda ou do chamado, onde se muda alguma coisa.
import { useEffect, useMemo, useState } from "react";
import { isFollowupOverdue, type Followup } from "./followups";
import type { PanelItem } from "./panel";
import { myOpenFollowups, routineBucketLabels, routineCount, routineGroups, type RoutineBucketKey, type RoutineBuckets } from "./panel-routine";

const brDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const SHOWN: RoutineBucketKey[] = ["late", "today", "next"];
const LATER: RoutineBucketKey[] = ["later", "noDue"];

function Records({ items, onOpen }: { items: PanelItem[]; onOpen: (item: PanelItem) => void }) {
  return <ul className="attention-list">{items.map((item) => <li key={item.key}>
    <button type="button" onClick={() => onOpen(item)}>
      <span className="task-code">{item.code}</span><span>{item.title}</span>
      <small>{[item.statusLabel, item.dueDay ? `prazo ${brDay(item.dueDay)}` : "sem prazo", item.client].filter(Boolean).join(" · ")}</small>
    </button>
  </li>)}</ul>;
}

function Group({ title, hint, buckets, onOpen }: { title: string; hint: string; buckets: RoutineBuckets<PanelItem>; onOpen: (item: PanelItem) => void }) {
  const later = LATER.reduce((total, key) => total + buckets[key].length, 0);
  return <section className="report-card panel-routine-group" aria-label={title}>
    <div className="report-card-head"><div><h3>{title} <small>{routineCount(buckets)}</small></h3><p>{hint}</p></div></div>
    {routineCount(buckets) === 0 ? <p className="muted">Nada em aberto aqui.</p> : <>
      {SHOWN.filter((key) => buckets[key].length).map((key) => <div key={key} className={`panel-routine-bucket ${key}`}>
        <h4>{routineBucketLabels[key]} <small>{buckets[key].length}</small></h4>
        <Records items={buckets[key]} onOpen={onOpen} />
      </div>)}
      {later > 0 && <details className="panel-routine-later">
        <summary>Mais adiante e sem prazo ({later})</summary>
        {LATER.filter((key) => buckets[key].length).map((key) => <div key={key} className="panel-routine-bucket"><h4>{routineBucketLabels[key]} <small>{buckets[key].length}</small></h4><Records items={buckets[key]} onOpen={onOpen} /></div>)}
      </details>}
    </>}
  </section>;
}

export function PanelRoutine({ items, meId, today, refreshedAt, onOpen }: { items: PanelItem[]; meId: number; today: string; refreshedAt: number | null; onOpen: (item: PanelItem) => void }) {
  const [followups, setFollowups] = useState<Followup[] | null>(null);
  const [error, setError] = useState("");
  const groups = useMemo(() => routineGroups(items, meId, today), [items, meId, today]);
  const mine = useMemo(() => myOpenFollowups(followups ?? [], meId), [followups, meId]);

  // Os encaminhamentos em que sou o responsável: a mesma leitura restrita da Daily.
  useEffect(() => {
    let cancelled = false;
    void fetch("/api/panel/followups", { cache: "no-store" })
      .then(async (response) => {
        const json = await response.json() as { followups?: Followup[]; error?: string };
        if (!response.ok) throw new Error(json.error || "Não foi possível carregar os encaminhamentos.");
        if (!cancelled) { setFollowups(json.followups ?? []); setError(""); }
      })
      .catch((err) => { if (!cancelled) setError(err instanceof TypeError ? "Sem conexão: não foi possível carregar os encaminhamentos." : err instanceof Error ? err.message : "Não foi possível carregar os encaminhamentos."); });
    return () => { cancelled = true; };
  }, [refreshedAt]);

  const waiting = groups.awaitingRating.length + mine.length;
  return <>
    <p className="muted panel-routine-note">Aqui entra só o que é seu. O que está com o seu time, sem responsável, fica na aba <strong>Registros</strong>.</p>
    <Group title="Sob minha responsabilidade" hint="Você é o responsável principal." buckets={groups.main} onOpen={onOpen} />
    <Group title="Participo" hint="Você é responsável adicional ou apoio." buckets={groups.participant} onOpen={onOpen} />
    <section className="report-card panel-routine-group" aria-label="Esperam uma ação minha">
      <div className="report-card-head"><div><h3>Esperam uma ação minha <small>{followups === null && !error ? "…" : waiting}</small></h3><p>Chamados resolvidos para você avaliar e encaminhamentos da reunião em que você é o responsável.</p></div></div>
      {error && <p className="alert error" role="alert">{error}</p>}
      {groups.awaitingRating.length > 0 && <div className="panel-routine-bucket"><h4>Avaliar o atendimento <small>{groups.awaitingRating.length}</small></h4><Records items={groups.awaitingRating} onOpen={onOpen} /></div>}
      {mine.length > 0 && <div className="panel-routine-bucket"><h4>Encaminhamentos <small>{mine.length}</small></h4>
        <ul className="panel-history">{mine.map((followup) => <li key={followup.id}>{followup.text}<small className={isFollowupOverdue(followup, today) ? "late" : ""}>prazo {brDay(followup.dueDate)}{isFollowupOverdue(followup, today) ? " · vencido" : ""}</small></li>)}</ul></div>}
      {waiting === 0 && followups !== null && <p className="muted">Nada esperando você agora.</p>}
    </section>
  </>;
}
