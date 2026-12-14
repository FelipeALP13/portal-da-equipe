"use client";

// Importar o plano de uma planilha: baixar o modelo, conferir a prévia e gravar em lotes pequenos.
import { useRef, useState } from "react";
import Download from "lucide-react/icons/download";
import Upload from "lucide-react/icons/upload";
import X from "lucide-react/icons/x";
import { PLAN_COLUMNS, PLAN_IMPORT_CHUNK, readPlanSheet, type PlanRow } from "./planning-import";
import { browserInflateRaw, readXlsx } from "./xlsx-reader";
import { downloadXlsx } from "./xlsx-writer";

type Result = { summary: { objectives: number; initiatives: number; items: number }; errors: { line: number; message: string }[]; totalErrors: number };

function template() {
  const columns = PLAN_COLUMNS.map((column) => ({ header: column.header, width: column.width }));
  downloadXlsx("modelo-planejamento.xlsx", [
    { name: "Plano", columns, rows: [] },
    { name: "Como preencher", columns: [{ header: "Regra", width: 90 }], rows: [
      ["Cada linha pode ter um objetivo, uma iniciativa dele e um item do checklist."],
      ["Repita o nome do objetivo (e da iniciativa) nas linhas seguintes para juntar os itens."],
      ["Time e Responsável precisam já existir no Portal. Datas como 31/03/2027."],
      ["Responsável e Prazo são da iniciativa quando a linha tem uma; senão, do objetivo."],
      ["Importar de novo não duplica nem apaga nada."],
    ] },
  ]);
}

export default function YearPlanImport({ planId, onClose, onDone }: { planId: number; onClose: () => void; onDone: () => Promise<void> }) {
  const [rows, setRows] = useState<PlanRow[]>([]);
  const [fileName, setFileName] = useState("");
  const [preview, setPreview] = useState<Result | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  async function send(chunk: PlanRow[], commit: boolean) {
    const response = await fetch("/api/planning", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "importPlan", planId, rows: chunk, commit }) });
    const data = await response.json() as Result & { error?: string };
    if (!response.ok && !data.errors) throw new Error(data.error || "Não foi possível importar.");
    return data;
  }
  async function pick(file: File | undefined) {
    if (!file) return;
    setBusy("Conferindo..."); setError(""); setPreview(null); setDone(false);
    try {
      if (!file.name.toLowerCase().endsWith(".xlsx") || file.size > 2 * 1024 * 1024) throw new Error("Use um arquivo .xlsx de até 2 MB.");
      const sheets = await readXlsx(new Uint8Array(await file.arrayBuffer()), browserInflateRaw);
      const read = sheets.map((sheet) => readPlanSheet(sheet.rows));
      const found = read.find((entry) => !entry.error) ?? read[0];
      if (!found || found.error) throw new Error(found?.error ?? "A planilha está vazia.");
      setRows(found.rows); setFileName(file.name);
      setPreview(await send(found.rows, false));
    } catch (err) { setRows([]); setFileName(""); setError(err instanceof Error ? err.message : "Não foi possível ler o arquivo."); }
    finally { setBusy(""); if (input.current) input.current.value = ""; }
  }
  async function confirm() {
    setError("");
    try {
      for (let start = 0; start < rows.length; start += PLAN_IMPORT_CHUNK) {
        setBusy(`Importando ${Math.min(start + PLAN_IMPORT_CHUNK, rows.length)} de ${rows.length} linhas...`);
        const result = await send(rows.slice(start, start + PLAN_IMPORT_CHUNK), true);
        if (result.errors.length) { setPreview(result); throw new Error("Corrija as linhas com erro e importe de novo: o que já entrou não é duplicado."); }
      }
      setDone(true);
      await onDone();
    } catch (err) { setError(err instanceof Error ? err.message : "Não foi possível importar."); }
    finally { setBusy(""); }
  }

  const summary = preview?.summary;
  const total = summary ? summary.objectives + summary.initiatives + summary.items : 0;
  return <div className="modal-layer"><button className="backdrop" onClick={onClose} aria-label="Fechar janela" /><div className="modal data-import" role="dialog" aria-label="Importar o plano">
    <div className="modal-head"><div><h2>Importar planilha</h2><p>Nada é gravado antes de você conferir a prévia. A importação nunca apaga nem altera o que já existe.</p></div><button type="button" onClick={onClose} aria-label="Fechar"><X /></button></div>
    <div className="data-import-body">
      {done ? <div className="data-import-done"><strong>Importação concluída</strong><p>{summary?.objectives} objetivo(s), {summary?.initiatives} iniciativa(s) e {summary?.items} item(ns)</p></div> : <>
        <button type="button" className="secondary-button" onClick={template}><Download size={15} /> Baixar modelo</button>
        <input ref={input} type="file" accept=".xlsx" hidden onChange={(event) => void pick(event.target.files?.[0])} />
        <button type="button" className="data-import-drop" disabled={Boolean(busy)} onClick={() => input.current?.click()} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); void pick(event.dataTransfer.files[0]); }}>
          <Upload size={20} /><strong>{fileName || "Escolher planilha"}</strong><small>{busy || (fileName ? `${rows.length} linhas lidas · clique para trocar` : "Excel (.xlsx), até 300 linhas. Pode arrastar para cá.")}</small>
        </button>
        {preview && <>
          <div className="data-import-stats">
            <span className="new"><b>{summary!.objectives}</b> objetivos novos</span><span className="new"><b>{summary!.initiatives}</b> iniciativas novas</span><span className="new"><b>{summary!.items}</b> itens novos</span><span className={preview.totalErrors ? "bad" : ""}><b>{preview.totalErrors}</b> com erro</span>
          </div>
          {preview.errors.length > 0 && <div className="data-import-errors"><strong>Corrija na planilha e envie de novo:</strong><ul>{preview.errors.map((entry) => <li key={entry.line}><b>Linha {entry.line}</b> {entry.message}</li>)}</ul></div>}
        </>}
      </>}
      {error && <p className="modal-error">{error}</p>}
    </div>
    <div className="modal-actions">
      <button type="button" className="secondary-button" onClick={onClose}>{done ? "Fechar" : "Cancelar"}</button>
      {!done && <button type="button" className="primary-button" disabled={Boolean(busy) || !preview || preview.totalErrors > 0 || total === 0} onClick={() => void confirm()}>{busy ? "Aguarde..." : "Importar"}</button>}
    </div>
  </div></div>;
}
