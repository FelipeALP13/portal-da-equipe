"use client";

// Movimentar vários itens, igual em Chamados e Demandas: selecionar, escolher o destino, confirmar e ver o
// resultado de cada um. Cada item passa pela mesma ação de sempre (updateTicket, updateTask), então valem as
// permissões, os avisos e o histórico. Um de cada vez: não estoura o limite de consultas por pedido e um erro
// não derruba os outros.
import { useMemo, useRef, useState } from "react";
import X from "lucide-react/icons/x";
import CircleCheck from "lucide-react/icons/circle-check";
import TriangleAlert from "lucide-react/icons/triangle-alert";
import Minus from "lucide-react/icons/minus";
import ListChecks from "lucide-react/icons/list-checks";
import type { BulkItem } from "./bulk";

export type BulkNoun = { one: string; many: string; feminine?: boolean };
export type BulkRow = { id: number; code: string; title: string };
export type BulkField = { key: string; label: string; full?: boolean; options: { value: string; label: string }[] };

const KEEP = "keep";
const counted = (count: number, noun: BulkNoun) => `${count} ${count === 1 ? noun.one : noun.many}`;
/** "selecionado" ou "selecionada", no singular ou plural. */
const agree = (stem: string, count: number, noun: BulkNoun) => `${stem}${noun.feminine ? "a" : "o"}${count === 1 ? "" : "s"}`;

/** Seleção de linhas. Só vale o que está marcado e à vista: filtrar não deixa item escondido ser movimentado. */
export function useBulkSelection<Row extends { id: number }>(shown: readonly Row[]) {
  const [selecting, setSelecting] = useState(false);
  const [selected, setSelected] = useState<ReadonlySet<number>>(new Set());
  const picked = useMemo(() => shown.filter((row) => selected.has(row.id)), [shown, selected]);
  return {
    selecting,
    selected,
    picked,
    shown,
    start: () => setSelecting(true),
    stop: () => { setSelecting(false); setSelected(new Set()); },
    clear: () => setSelected(new Set()),
    toggle: (id: number) => setSelected((current) => { const next = new Set(current); if (!next.delete(id)) next.add(id); return next; }),
    toggleAll: () => setSelected(picked.length === shown.length ? new Set() : new Set(shown.map((row) => row.id))),
    drop: (ids: number[]) => setSelected((current) => new Set([...current].filter((id) => !ids.includes(id)))),
  };
}

type Selection = ReturnType<typeof useBulkSelection<{ id: number }>>;

export function BulkToggle({ active, noun, onStart, onStop }: { active: boolean; noun: BulkNoun; onStart: () => void; onStop: () => void }) {
  return <button type="button" className={`secondary-button bulk-toggle ${active ? "active" : ""}`} aria-pressed={active} onClick={active ? onStop : onStart} title={`Selecionar ${noun.feminine ? "várias" : "vários"} ${noun.many} para movimentar de uma vez`}><ListChecks size={15} /> Selecionar</button>;
}

export function BulkBar({ selection, noun, onMove }: { selection: Pick<Selection, "picked" | "shown" | "toggleAll" | "stop">; noun: BulkNoun; onMove: () => void }) {
  const { picked, shown } = selection;
  const all = shown.length > 0 && picked.length === shown.length;
  return <div className="bulk-bar" role="region" aria-label={`${noun.many} ${agree("selecionad", 2, noun)}`}>
    <label><input type="checkbox" checked={all} ref={(input) => { if (input) input.indeterminate = picked.length > 0 && !all; }} onChange={selection.toggleAll} /> Selecionar {noun.feminine ? "todas" : "todos"} ({shown.length})</label>
    <span role="status">{picked.length} {agree("selecionad", picked.length, noun)}</span>
    <button type="button" className="primary-button" disabled={!picked.length} onClick={onMove}>Movimentar</button>
    <button type="button" className="secondary-button" onClick={selection.stop}>Sair da seleção</button>
  </div>;
}

type Outcome = { id: number; kind: "moved" | "skipped" | "failed"; message: string };

export function BulkMoveDialog<Changes>({ noun, items, fields, plan, notes, onMove, onClose, onDone }: {
  noun: BulkNoun; items: BulkRow[]; fields: BulkField[];
  /** Recebe só os campos escolhidos (o que ficou em "Não mudar" não vem). */
  plan: (values: Record<string, string>) => BulkItem<Changes>[];
  /** Avisos mostrados antes de confirmar. */
  notes?: (values: Record<string, string>, moving: BulkItem<Changes>[]) => string[];
  /** Move um item; devolve um aviso, se houver. Erro: lança com a mensagem do servidor. */
  onMove: (id: number, changes: Changes) => Promise<string | null>;
  onClose: () => void;
  /** Depois de terminar: recarrega a lista. */
  onDone: (movedIds: number[]) => void;
}) {
  // Os itens escolhidos ficam guardados como estavam ao abrir a janela (a lista pode recarregar no meio).
  const [rows] = useState(items);
  const [values, setValues] = useState<Record<string, string>>({});
  const [step, setStep] = useState<"choose" | "confirm" | "running" | "done">("choose");
  const [planned, setPlanned] = useState<BulkItem<Changes>[]>([]);
  const [results, setResults] = useState<Outcome[]>([]);
  const running = useRef(false);

  const byId = new Map(rows.map((row) => [row.id, row]));
  const chosen = Object.keys(values).length > 0;
  const moving = planned.filter((item) => item.kind === "move");
  const destination = fields.filter((field) => field.key in values).map((field) => `${field.label}: ${field.options.find((option) => option.value === values[field.key])?.label ?? ""}`).join(" · ");

  function choose(key: string, value: string) {
    setValues((current) => {
      const next = { ...current };
      if (value === KEEP) delete next[key]; else next[key] = value;
      return next;
    });
  }

  function review() {
    setPlanned(plan(values));
    setStep("confirm");
  }

  async function execute() {
    if (running.current) return;
    running.current = true;
    setStep("running");
    const done: Outcome[] = planned.filter((item) => item.kind !== "move").map((item) => ({ id: item.id, kind: item.kind === "same" ? "skipped" : "failed", message: item.reason }));
    setResults([...done]);
    for (const item of moving) {
      try {
        const warning = await onMove(item.id, item.changes);
        done.push({ id: item.id, kind: "moved", message: warning ?? "" });
      } catch (error) {
        done.push({ id: item.id, kind: "failed", message: error instanceof Error ? error.message : "Não foi possível salvar." });
      }
      setResults([...done]);
    }
    setStep("done");
    onDone(done.filter((item) => item.kind === "moved").map((item) => item.id));
  }

  const count = (kind: Outcome["kind"]) => results.filter((item) => item.kind === kind).length;
  const close = () => { if (step !== "running") onClose(); };
  const line = (id: number) => <><span className="task-code">{byId.get(id)?.code}</span><span className="bulk-title">{byId.get(id)?.title}</span></>;
  const warnings = step === "confirm" ? notes?.(values, moving) ?? [] : [];

  return <div className="modal-layer"><button className="backdrop" onClick={close} aria-label="Fechar janela" /><div className="modal bulk-modal" role="dialog" aria-modal="true" aria-label={`Movimentar ${noun.many}`}>
    <div className="modal-head"><div><h2>Movimentar {counted(rows.length, noun)}</h2><p>{step === "choose" ? "Escolha o destino. O que ficar em “Não mudar” continua como está." : destination}</p></div><button type="button" onClick={close} aria-label="Fechar" disabled={step === "running"}><X /></button></div>

    {step === "choose" && <>
      <div className="form-grid">
        {fields.map((field, index) => <label key={field.key} className={field.full ? "full" : undefined}><span>{field.label}</span><select autoFocus={index === 0} value={values[field.key] ?? KEEP} onChange={(event) => choose(field.key, event.target.value)}><option value={KEEP}>Não mudar</option>{field.options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>)}
      </div>
      <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>Cancelar</button><button type="button" className="primary-button" disabled={!chosen} onClick={review}>Continuar</button></div>
    </>}

    {step === "confirm" && <>
      <div className="bulk-body">
        <p><b>{moving.length}</b> {moving.length === 1 ? `${noun.one} será ${agree("movimentad", 1, noun)}` : `${noun.many} serão ${agree("movimentad", 2, noun)}`}.{planned.length > moving.length ? ` ${planned.length - moving.length} ${planned.length - moving.length === 1 ? "fica como está" : "ficam como estão"}.` : ""}</p>
        {warnings.map((warning) => <p key={warning} className="bulk-note"><TriangleAlert size={15} /> {warning}</p>)}
        <ul className="bulk-list">{planned.map((item) => <li key={item.id} className={item.kind === "move" ? "" : "muted"}>{line(item.id)}<small>{item.kind === "move" ? `Será ${agree("movimentad", 1, noun)}` : item.reason}</small></li>)}</ul>
      </div>
      <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setStep("choose")}>Voltar</button><button type="button" className="primary-button" disabled={!moving.length} onClick={() => void execute()}>Confirmar movimentação</button></div>
    </>}

    {(step === "running" || step === "done") && <>
      <div className="bulk-body">
        <p role="status">{step === "running" ? `Movimentando… ${results.length} de ${planned.length}` : `${count("moved")} ${agree("movimentad", count("moved"), noun)} · ${count("skipped")} já ${count("skipped") === 1 ? "estava" : "estavam"} assim · ${count("failed")} não ${agree("movimentad", count("failed"), noun)} (erro ou sem permissão)`}</p>
        <ul className="bulk-list">{results.map((item) => <li key={item.id} className={item.kind}>
          {item.kind === "moved" ? <CircleCheck size={15} aria-label="Sucesso" /> : item.kind === "skipped" ? <Minus size={15} aria-label="Sem mudança" /> : <TriangleAlert size={15} aria-label="Erro" />}
          {line(item.id)}{item.message && <small>{item.message}</small>}
        </li>)}</ul>
      </div>
      <div className="modal-actions"><button type="button" className="primary-button" disabled={step === "running"} onClick={onClose}>{step === "running" ? "Aguarde…" : "Fechar"}</button></div>
    </>}
  </div></div>;
}
