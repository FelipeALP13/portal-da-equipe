"use client";

// Problemas e sugestões do Portal: a equipe relata (com print, se quiser) e acompanha; administradores
// mudam a situação e respondem. Abre pelo menu (Ajuda > Reportar problema), pelo "+ Criar" e pela busca.
import { useCallback, useEffect, useRef, useState } from "react";
import Bug from "lucide-react/icons/bug";
import ImagePlus from "lucide-react/icons/image-plus";
import Lightbulb from "lucide-react/icons/lightbulb";
import Plus from "lucide-react/icons/plus";
import Trash2 from "lucide-react/icons/trash-2";
import X from "lucide-react/icons/x";
import { ImageLightbox, PendingFiles, type PendingFile } from "./comment-files";
import { shrinkImage } from "./image-shrink";
import { useCreateRequest } from "./create-request";
import { useLiveRefresh } from "./live";
import { askConfirm } from "./confirm-dialog";
import { relativeTime, SegmentedControl } from "./task-shared";
import { MAX_REPORT_DETAILS, MAX_REPORT_IMAGES, MAX_REPORT_TITLE, REPORT_IMAGE_EXTENSIONS, reportImageProblem, reportKindLabels, reportStatuses, reportStatusLabels, isOpenReport, type ReportKind, type ReportStatus } from "./portal-reports";
import { NavTabs } from "./nav-tabs";

type Report = {
  id: number; kind: ReportKind; title: string; details: string; screen: string; device: string; status: ReportStatus; response: string;
  images: { id: number; fileName: string; url: string }[]; createdByName: string; mine: boolean; updatedByName: string | null; createdAt: string; updatedAt: string; canDelete: boolean;
};
type Data = { reports: Report[]; canManage: boolean };

async function send(payload: Record<string, unknown>) {
  const response = await fetch("/api/portal-reports", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const data = await response.json().catch(() => ({})) as { error?: string };
  if (!response.ok) throw new Error(data.error || "Não foi possível salvar.");
  return data;
}

export default function PortalReportsView({ screen }: { screen: string }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [creating, setCreating] = useState(false);
  const [view, setView] = useState<"open" | "closed">("open");

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/portal-reports", { cache: "no-store" });
      const next = await response.json() as Data & { error?: string };
      if (!response.ok) throw new Error(next.error || "Não foi possível carregar os relatos.");
      setData(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar os relatos.");
    }
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load]);
  useLiveRefresh(load, ["portal-reports"]);
  useCreateRequest("report", () => setCreating(true));

  const open = data?.reports.filter((report) => isOpenReport(report.status)) ?? [];
  const closed = data?.reports.filter((report) => !isOpenReport(report.status)) ?? [];
  const shown = view === "open" ? open : closed;

  return <div className="portal-reports">
    <section className="portal-reports-intro">
      <span className="insight-icon"><Bug /></span>
      <div>
        <h2>Encontrou um erro ou tem uma ideia para o Portal?</h2>
        <p>{data?.canManage ? "Aqui chegam os relatos da equipe. Mude a situação e responda: quem relatou recebe o aviso no sino." : "Conte aqui, em vez de mandar no chat: fica registrado, quem cuida do Portal acompanha e você recebe o aviso quando for resolvido."}</p>
      </div>
      <button type="button" className="primary-button" onClick={() => setCreating(true)}><Plus size={16} /> Reportar problema</button>
    </section>

    {error && <div className="alert error"><span>{error}</span><button onClick={() => setError("")} aria-label="Fechar aviso"><X size={16} /></button></div>}

    <NavTabs className="portal-reports-tabs" label="Relatos" value={view} onChange={setView} items={[{ key: "open", label: "Abertos", count: open.length || null }, { key: "closed", label: "Resolvidos e encerrados" }]} />

    {!data ? <div className="loading-list" aria-label="Carregando relatos"><span /><span /></div>
      : shown.length === 0 ? <p className="portal-reports-empty">{view === "open" ? (data.canManage ? "Nenhum relato aberto. Tudo em dia." : "Você não tem relatos abertos.") : "Nada encerrado ainda."}</p>
      : <ul className="portal-reports-list">{shown.map((report) => <ReportCard key={report.id} report={report} canManage={data.canManage} onChanged={load} onError={setError} />)}</ul>}

    {creating && <ReportModal screen={screen} onClose={() => setCreating(false)} onCreated={async () => { setCreating(false); setView("open"); await load(); }} />}
  </div>;
}

function ReportCard({ report, canManage, onChanged, onError }: { report: Report; canManage: boolean; onChanged: () => Promise<void>; onError: (message: string) => void }) {
  const [status, setStatus] = useState<ReportStatus>(report.status);
  const [response, setResponse] = useState(report.response);
  const [saving, setSaving] = useState(false);
  const [zoom, setZoom] = useState<number | null>(null);
  const changed = status !== report.status || response.trim() !== report.response;

  async function save() {
    setSaving(true);
    try { await send({ action: "update", reportId: report.id, status, response }); await onChanged(); } catch (err) { onError(err instanceof Error ? err.message : "Não foi possível salvar."); } finally { setSaving(false); }
  }
  async function remove() {
    if (!(await askConfirm(`Tirar o relato "${report.title}"?`, { confirmLabel: "Tirar" }))) return;
    try { await send({ action: "delete", reportId: report.id }); await onChanged(); } catch (err) { onError(err instanceof Error ? err.message : "Não foi possível tirar."); }
  }

  return <li className={`portal-report ${report.status}`}>
    <div className="portal-report-head">
      <span className={`portal-report-kind ${report.kind}`}>{report.kind === "idea" ? <Lightbulb size={13} /> : <Bug size={13} />}{reportKindLabels[report.kind]}</span>
      <strong>{report.title}</strong>
      <span className={`portal-report-status ${report.status}`}>{reportStatusLabels[report.status]}</span>
    </div>
    {report.details && <p className="portal-report-details">{report.details}</p>}
    {report.images.length > 0 && <ul className="comment-thumbs">{report.images.map((image, index) => <li key={image.url}>
      <button type="button" onClick={() => setZoom(index)} aria-label={`Ampliar print ${index + 1} de ${report.images.length}`} title={image.fileName}>{/* eslint-disable-next-line @next/next/no-img-element -- print vem da rota de anexos, sem otimização de servidor */}
        <img src={image.url} alt={`Print ${index + 1} enviado com o relato`} loading="lazy" /></button>
    </li>)}</ul>}
    {zoom !== null && <ImageLightbox images={report.images} start={zoom} onClose={() => setZoom(null)} />}
    <small className="portal-report-meta">{report.mine ? "Você" : report.createdByName} · {relativeTime(report.createdAt)}{report.screen && ` · tela ${report.screen}`}{canManage && report.device && <span title={report.device}> · {report.device.split(" · ")[0]}</span>}</small>
    {!canManage && report.response && <p className="portal-report-response"><b>{report.updatedByName ?? "Resposta"}:</b> {report.response}</p>}
    {canManage && <div className="portal-report-manage">
      <SegmentedControl label="Situação do relato" value={status} options={reportStatuses.map((value) => ({ value, label: reportStatusLabels[value] }))} onChange={(value) => setStatus(value)} />
      <textarea rows={2} maxLength={2000} value={response} onChange={(event) => setResponse(event.target.value)} placeholder="Resposta para quem relatou (opcional): o que foi feito, quando sai…" aria-label="Resposta para quem relatou" />
      <div className="portal-report-actions">
        {report.canDelete && <button type="button" className="secondary-button" onClick={() => void remove()}><Trash2 size={14} /> Tirar</button>}
        <button type="button" className="primary-button" disabled={saving || !changed} onClick={() => void save()}>{saving ? "Salvando..." : "Salvar"}</button>
      </div>
    </div>}
    {!canManage && report.canDelete && <div className="portal-report-actions"><button type="button" className="secondary-button" onClick={() => void remove()}><Trash2 size={14} /> Tirar</button></div>}
  </li>;
}

/** Envia um print para o relato já criado (a rota confere dono, tipo, conteúdo e limites). */
async function sendImage(reportId: number, file: File) {
  const form = new FormData();
  form.append("ownerType", "portal_report");
  form.append("ownerId", String(reportId));
  form.append("file", file);
  const response = await fetch("/api/attachments", { method: "POST", body: form }).catch(() => { throw new Error("falha na conexão ao enviar."); });
  const data = await response.json().catch(() => ({})) as { error?: string };
  if (!response.ok) throw new Error(data.error || "não foi possível enviar.");
}

export function ReportModal({ screen, onClose, onCreated }: { screen: string; onClose: () => void; onCreated: () => void | Promise<void> }) {
  const [kind, setKind] = useState<ReportKind>("bug");
  const [title, setTitle] = useState("");
  const [details, setDetails] = useState("");
  const [files, setFiles] = useState<PendingFile[]>([]);
  const [preparing, setPreparing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  /** Relato já gravado, quando algum print falhou: daqui em diante só se tenta de novo o que faltou. */
  const [createdId, setCreatedId] = useState<number | null>(null);
  const [sent, setSent] = useState({ count: 0, bytes: 0 });
  const nextKey = useRef(1);
  const list = useRef<PendingFile[]>([]);
  useEffect(() => () => { for (const item of list.current) if (item.preview) URL.revokeObjectURL(item.preview); }, []);

  function commit(next: PendingFile[]) { list.current = next; setFiles(next); }

  // Uma escolha de arquivos por vez, para a contagem de quantidade e tamanho não se perder.
  const queue = useRef(Promise.resolve());
  function add(chosen: readonly File[]) {
    if (!chosen.length) return;
    queue.current = queue.current.then(async () => {
      setPreparing(true);
      const problems: string[] = [];
      for (const original of chosen) {
        const file = await shrinkImage(original);
        const bytes = sent.bytes + list.current.reduce((sum, item) => sum + item.file.size, 0);
        const problem = reportImageProblem(file.name, file.size, { count: sent.count + list.current.length, bytes });
        if (problem) problems.push(problem);
        else commit([...list.current, { key: nextKey.current++, file, preview: URL.createObjectURL(file) }]);
      }
      setError(problems.join(" "));
      setPreparing(false);
    });
  }
  function remove(key: number) {
    const item = list.current.find((entry) => entry.key === key);
    if (item?.preview) URL.revokeObjectURL(item.preview);
    commit(list.current.filter((entry) => entry.key !== key));
    setError("");
  }
  function close() {
    if (saving) return;
    if (createdId) void onCreated();
    else onClose();
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (saving || preparing) return;
    setSaving(true); setError("");
    let reportId = createdId;
    try {
      if (!reportId) {
        const device = `${navigator.userAgent.match(/(Edg|Chrome|Firefox|Safari)\/[\d.]+/)?.[0] ?? "Navegador"} · ${window.innerWidth}x${window.innerHeight}`;
        const data = await send({ action: "create", kind, title, details, screen, device }) as { report?: { id: number } };
        reportId = data.report?.id ?? null;
        if (!reportId) throw new Error("Não foi possível enviar.");
        setCreatedId(reportId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível enviar."); setSaving(false); return;
    }
    const failures: string[] = [];
    let done = { ...sent };
    // Um de cada vez: o que falhar fica na lista para tentar de novo, sem perder os outros.
    for (const item of [...list.current]) {
      try {
        await sendImage(reportId, item.file);
        done = { count: done.count + 1, bytes: done.bytes + item.file.size };
        setSent(done);
        remove(item.key);
      } catch (err) {
        const reason = err instanceof Error ? err.message : "não foi possível enviar.";
        failures.push(reason.startsWith(item.file.name) ? reason : `${item.file.name}: ${reason}`);
      }
    }
    if (!failures.length) { await onCreated(); return; }
    setError(`O relato foi enviado, mas ${failures.length === 1 ? "um print não foi" : `${failures.length} prints não foram`}. ${failures.join(" ")}`);
    setSaving(false);
  }

  const total = sent.count + files.length;
  const full = total >= MAX_REPORT_IMAGES;
  const images = (entries: FileList | null | undefined) => [...(entries ?? [])];

  return <div className="modal-layer"><button className="backdrop" onClick={close} aria-label="Fechar janela" />
    <form className="modal" onSubmit={submit} onPaste={(event) => { const pasted = images(event.clipboardData.files).filter((entry) => entry.type.startsWith("image/")); if (pasted.length) { event.preventDefault(); add(pasted); } }} onDragOver={(event) => event.preventDefault()} onDrop={(event) => { event.preventDefault(); add(images(event.dataTransfer.files)); }}>
      <div className="modal-head"><div><h2>Reportar problema</h2><p>Quem cuida do Portal recebe o aviso. Você acompanha a situação em <b>Reportar problema</b>, no menu.</p></div><button type="button" onClick={close} aria-label="Fechar"><X /></button></div>
      <div className="form-grid">
        <div className="full"><SegmentedControl label="Tipo do relato" value={kind} options={[{ value: "bug" as ReportKind, label: "Erro ou algo estranho" }, { value: "idea" as ReportKind, label: "Sugestão de melhoria" }]} onChange={(value) => { if (!createdId) setKind(value); }} /></div>
        <label className="full"><span>{kind === "idea" ? "Qual a ideia?" : "O que aconteceu?"}</span><input autoFocus required readOnly={createdId !== null} minLength={4} maxLength={MAX_REPORT_TITLE} value={title} onChange={(event) => setTitle(event.target.value)} placeholder={kind === "idea" ? "Ex.: filtrar demandas por cliente na Visão geral" : "Ex.: o botão Salvar não responde na licença"} /></label>
        <label className="full"><span>Detalhes <em>opcional</em></span><textarea rows={4} readOnly={createdId !== null} maxLength={MAX_REPORT_DETAILS} value={details} onChange={(event) => setDetails(event.target.value)} placeholder={kind === "idea" ? "Para que serviria, como você imagina…" : "O que você fez antes, o que esperava e o que apareceu. Dá para colar um print aqui (Ctrl+V)."} /></label>
        <div className="full portal-report-attach">
          <div className="portal-report-attach-head">
            <span><b>Prints</b> <small>{total} de {MAX_REPORT_IMAGES}{screen && <> · tela <b>{screen}</b></>}</small></span>
            <label className={`secondary-button ${full || saving ? "disabled" : ""}`}><ImagePlus size={15} /> {preparing ? "Preparando..." : total ? "Adicionar mais" : "Anexar prints"}<input type="file" className="sr-only" multiple disabled={full || saving} accept={REPORT_IMAGE_EXTENSIONS.map((extension) => `.${extension}`).join(",")} onChange={(event) => { add(images(event.target.files)); event.target.value = ""; }} /></label>
          </div>
          <PendingFiles items={files} onRemove={remove} disabled={saving} />
          <small>PNG, JPG, GIF ou WebP, até 8 MB cada. Também dá para colar (Ctrl+V) ou arrastar para a janela.{full && " Limite de imagens atingido."}</small>
        </div>
      </div>
      {error && <p className="modal-error" role="alert">{error}</p>}
      <div className="modal-actions">
        <button type="button" className="secondary-button" disabled={saving} onClick={close}>{createdId ? "Concluir assim mesmo" : "Cancelar"}</button>
        <button className="primary-button" disabled={saving || preparing || title.trim().length < 4 || (createdId !== null && !files.length)}>{saving ? "Enviando..." : createdId ? "Tentar de novo" : "Enviar"}</button>
      </div>
    </form>
  </div>;
}
