"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useLiveRefresh } from "./live";
import BookOpen from "lucide-react/icons/book-open";
import Pencil from "lucide-react/icons/pencil";
import Plus from "lucide-react/icons/plus";
import Search from "lucide-react/icons/search";
import Trash2 from "lucide-react/icons/trash-2";
import X from "lucide-react/icons/x";
import Link2 from "lucide-react/icons/link-2";
import RefreshCw from "lucide-react/icons/refresh-cw";
import History from "lucide-react/icons/history";
import ExternalLink from "lucide-react/icons/external-link";
import FileText from "lucide-react/icons/file-text";
import Download from "lucide-react/icons/download";
import Upload from "lucide-react/icons/upload";
import { fold, MAX_KB_BODY, searchArticles } from "./knowledge";
import { readPdfText } from "./kb-pdf-client";
import PdfViewer from "./pdf-viewer";
import MarkdownView from "./kb-markdown-view";
import { isMarkdownName, MD_LIMITS } from "./kb-markdown";
import { hostOf, KB_LIMITS, KB_STATUSES, KB_SOURCE_TYPES, type KbSourceType, type KbStatus, type KbVisibility } from "./kb-source";
import { PDF_LIMITS, splitPdfPages, stripPageMarks } from "./kb-pdf";
import { relativeTime, TeamChip } from "./tasks-view";
import { ticketCode } from "./tickets";
import { askConfirm } from "./confirm-dialog";
import KbAskModal from "./kb-ask-modal";
import { NavTabs } from "./nav-tabs";
import Sparkles from "lucide-react/icons/sparkles";

export type Article = { id: number; title: string; body: string; clientId: number | null; teamId: number | null; tags: string; ticketId: number | null; createdByName: string; updatedByName: string; createdAt: string; updatedAt: string; canDelete: boolean;
  description: string; category: string; sourceType: KbSourceType; sourceUrl: string; status: KbStatus; statusMessage: string; processedAt: string | null; visibility: KbVisibility; version: number; canShare: boolean; teamIds: number[]; fileKey: string; fileName: string; fileSize: number; pageCount: number };
type Version = { id: number; version: number; title: string; body: string; changedByName: string; note: string; createdAt: string };
type Client = { id: number; name: string; active: boolean };
type Team = { id: number; name: string; color: string };
type Data = { articles: Article[]; clients: Client[]; teams: Team[]; me: { id: number; canEdit: boolean; isAdmin: boolean } };
/** Rascunho vindo de um chamado resolvido ("Salvar solução na base"). */
export type ArticleDraft = { title: string; body: string; ticketId: number; teamId: number | null; clientName: string };

async function post(payload: Record<string, unknown>) {
  const response = await fetch("/api/knowledge", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const data = await response.json() as { error?: string; article?: Article; processed?: boolean; message?: string };
  if (!response.ok) throw new Error(data.error || "Não foi possível salvar.");
  return data;
}

/** Envia o PDF (e o texto lido dele) para o servidor. */
async function postFile(form: FormData) {
  const response = await fetch("/api/knowledge", { method: "POST", body: form });
  const data = await response.json() as { error?: string; article?: Article; processed?: boolean; message?: string };
  if (!response.ok) throw new Error(data.error || "Não foi possível enviar o PDF.");
  return data;
}

const megabytes = (bytes: number) => bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1).replace(".", ",")} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

function snippet(text: string, size = 180) {
  const flat = text.replace(/\s+/g, " ").trim();
  return flat.length > size ? `${flat.slice(0, size - 1).trimEnd()}…` : flat;
}

export default function KnowledgeView({ openRequest = null, draft = null, onRequestHandled, onOpenTicket }: { openRequest?: number | null; draft?: ArticleDraft | null; onRequestHandled?: () => void; onOpenTicket: (ticketId: number) => void }) {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [client, setClient] = useState("");
  const [team, setTeam] = useState("");
  const [category, setCategory] = useState("");
  const [kind, setKind] = useState("");
  const [linkOpen, setLinkOpen] = useState(false);
  const [askOpen, setAskOpen] = useState(false);
  const [canAsk, setCanAsk] = useState(false);
  const [pdfOpen, setPdfOpen] = useState(false);
  const [pdfView, setPdfView] = useState<"pdf" | "text">("pdf");
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState<number | null>(null);
  const [editing, setEditing] = useState<Article | "new" | ArticleDraft | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await fetch("/api/knowledge", { cache: "no-store" });
      const json = await response.json() as Data & { error?: string };
      if (!response.ok) throw new Error(json.error || "Não foi possível carregar a base.");
      setData(json);
      setError("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar a base.");
    }
  }, []);
  useLiveRefresh(load, ["knowledge"]);
  // O botão "Perguntar à base" só aparece com a chave da IA e o recurso ligados por um administrador.
  useEffect(() => { void fetch("/api/ai", { cache: "no-store" }).then((response) => (response.ok ? response.json() as Promise<{ kbAsk?: boolean }> : null)).then((json) => setCanAsk(Boolean(json?.kbAsk))).catch(() => setCanAsk(false)); }, []);
  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load]);

  // Pedido vindo de um chamado: abrir um artigo ou começar um a partir da solução.
  useEffect(() => {
    if (!data || (!openRequest && !draft)) return;
    const timer = window.setTimeout(() => {
      if (draft) setEditing(draft);
      else if (openRequest) { if (data.articles.some((article) => article.id === openRequest)) setReading(openRequest); else setError("Este artigo não existe mais."); }
      onRequestHandled?.();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [data, openRequest, draft, onRequestHandled]);

  const clientsById = useMemo(() => new Map((data?.clients ?? []).map((entry) => [entry.id, entry.name])), [data]);
  const teamsById = useMemo(() => new Map((data?.teams ?? []).map((entry) => [entry.id, entry])), [data]);
  const visible = useMemo(() => {
    const list = (data?.articles ?? []).filter((article) => (!client || article.clientId === Number(client)) && (!team || article.teamId === Number(team)) && (!category || article.category === category) && (!kind || article.sourceType === kind));
    return searchArticles(list.map((article) => ({ ...article, client: article.clientId ? clientsById.get(article.clientId) ?? "" : "" })), search);
  }, [data, client, team, category, kind, search, clientsById]);
  const categories = useMemo(() => [...new Set((data?.articles ?? []).map((article) => article.category).filter(Boolean))].sort((a, b) => a.localeCompare(b, "pt-BR")), [data]);

  async function reprocess(article: Article) {
    setBusy(true);
    try { const result = await post({ action: "reprocess", articleId: article.id }); setError(result.processed === false ? result.message ?? "" : ""); setVersions(null); await load(); }
    catch (err) { setError(err instanceof Error ? err.message : "Não foi possível atualizar."); }
    finally { setBusy(false); }
  }
  async function replacePdf(article: Article, file: File) {
    setBusy(true);
    setError("");
    try {
      const read = await readPdfText(file);
      const form = new FormData();
      form.set("file", file);
      form.set("articleId", String(article.id));
      form.set("pages", JSON.stringify(read.pages));
      form.set("pageCount", String(read.pageCount));
      const result = await postFile(form);
      if (result.processed === false && result.message) setError(result.message);
      setVersions(null);
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Não foi possível trocar o PDF."); }
    finally { setBusy(false); }
  }
  async function replaceMarkdown(article: Article, file: File) {
    setBusy(true);
    setError("");
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("articleId", String(article.id));
      const result = await postFile(form);
      if (result.message) setError(result.message);
      setVersions(null);
      await load();
    } catch (err) { setError(err instanceof Error ? err.message : "Não foi possível trocar o arquivo."); }
    finally { setBusy(false); }
  }
  async function showVersions(id: number) {
    try {
      const response = await fetch(`/api/knowledge?versions=${id}`, { cache: "no-store" });
      const json = await response.json() as { versions?: Version[]; error?: string };
      if (!response.ok) throw new Error(json.error || "Não foi possível carregar as versões.");
      setVersions(json.versions ?? []);
    } catch (err) { setError(err instanceof Error ? err.message : "Não foi possível carregar as versões."); }
  }

  if (!data) return error ? <div className="alert error"><span>{error}</span></div> : <div className="loading-list">{[1, 2, 3].map((line) => <span key={line} />)}</div>;
  const open = data.articles.find((article) => article.id === reading) ?? null;
  const usedClients = data.clients.filter((entry) => data.articles.some((article) => article.clientId === entry.id));

  return <div className="kb-page">
    <div className="tasks-toolbar">
      <label className="tasks-search kb-search"><Search size={14} /><input autoFocus value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Descreva o problema: ex. boleto não aparece, senha autorizador" /></label>
      {usedClients.length > 0 && <select aria-label="Filtrar por cliente" value={client} onChange={(event) => setClient(event.target.value)}><option value="">Todos os clientes</option>{usedClients.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select>}
      {data.teams.length > 0 && <select className="team-select" aria-label="Filtrar por time" value={team} onChange={(event) => setTeam(event.target.value)}><option value="">Todos os times</option>{data.teams.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select>}
      {categories.length > 0 && <select aria-label="Filtrar por categoria" value={category} onChange={(event) => setCategory(event.target.value)}><option value="">Todas as categorias</option>{categories.map((entry) => <option key={entry} value={entry}>{entry}</option>)}</select>}
      {data.articles.some((article) => article.sourceType !== "text") && <select aria-label="Filtrar por tipo" value={kind} onChange={(event) => setKind(event.target.value)}><option value="">Todos os tipos</option>{(Object.keys(KB_SOURCE_TYPES) as KbSourceType[]).filter((key) => data.articles.some((article) => article.sourceType === key)).map((key) => <option key={key} value={key}>{KB_SOURCE_TYPES[key]}</option>)}</select>}
      {canAsk && <button className="secondary-button" onClick={() => setAskOpen(true)}><Sparkles size={16} /> Perguntar à base</button>}
      {data.me.canEdit && <button className="secondary-button" onClick={() => setLinkOpen(true)}><Link2 size={16} /> Adicionar link</button>}
      {data.me.canEdit && <button className="secondary-button" onClick={() => setPdfOpen(true)}><Upload size={16} /> Enviar arquivo</button>}
      {data.me.canEdit && <button className="primary-button tasks-new" onClick={() => setEditing("new")}><Plus size={16} /> Novo artigo</button>}
    </div>
    {error && <div className="alert error"><span>{error}</span><button onClick={() => setError("")} aria-label="Fechar aviso"><X size={16} /></button></div>}

    {!data.articles.length ? <div className="empty-state"><span><BookOpen /></span><h3>A base ainda está vazia</h3><p>Registre aqui as soluções que se repetem: o passo a passo que resolveu, para quem atender da próxima vez. Nos chamados resolvidos aparece o botão “Salvar solução na base”.</p>{data.me.canEdit && <div><button className="primary-button" onClick={() => setEditing("new")}><Plus size={16} /> Escrever o primeiro artigo</button></div>}</div>
      : visible.length ? <div className="kb-list">
        <p className="kb-count">{visible.length} de {data.articles.length} artigo{data.articles.length === 1 ? "" : "s"}</p>
        {visible.map((article) => <button key={article.id} className="kb-card" onClick={() => { setPdfView("pdf"); setReading(article.id); }}>
          <strong>{article.title}</strong>
          <p>{article.status === "failed" ? article.statusMessage : snippet(article.description || stripPageMarks(article.body).replace(/^---\n[\s\S]*?\n---\n?/, "").replace(/[#*`>]/g, ""))}</p>
          <span className="kb-meta">
            {article.sourceType === "link" && <span className="kb-source"><Link2 size={12} /> {hostOf(article.sourceUrl) || KB_SOURCE_TYPES[article.sourceType]}</span>}
            {article.sourceType === "pdf" && <span className="kb-source"><FileText size={12} /> PDF · {article.pageCount} pág.</span>}
            {article.sourceType === "md" && <span className="kb-source"><FileText size={12} /> Markdown</span>}
            {article.status !== "ready" && <span className={`kb-status ${article.status}`}>{KB_STATUSES[article.status]}</span>}
            {article.category && <span className="kb-category">{article.category}</span>}
            {article.visibility === "teams" && <span className="kb-category">Restrito</span>}
            {article.clientId && <span className="kb-client">{clientsById.get(article.clientId)}</span>}
            {article.teamId && teamsById.get(article.teamId) && <TeamChip team={teamsById.get(article.teamId)!} />}
            {article.tags && article.tags.split(", ").map((tag) => <span key={tag} className="kb-tag">#{tag}</span>)}
            <small>Atualizado {relativeTime(article.updatedAt)} por {article.updatedByName}</small>
          </span>
        </button>)}
      </div> : <div className="empty-state compact"><Search /><h3>Nada encontrado</h3><p>Tente outras palavras. Se resolver um caso novo, registre a solução para a próxima vez.</p></div>}

    {open && <div className="task-drawer-layer">
      <button className="backdrop" onClick={() => { setReading(null); setVersions(null); }} aria-label="Fechar artigo" />
      <aside className="task-drawer kb-reader" role="dialog" aria-label={open.title}>
        <header className="task-drawer-head">
          <span className="task-drawer-created">Escrito por {open.createdByName} · atualizado {relativeTime(open.updatedAt)} por {open.updatedByName}</span>
          {data.me.canEdit && <button className="task-drawer-icon" onClick={() => setEditing(open)} aria-label="Editar artigo" title="Editar"><Pencil size={15} /></button>}
          {open.canDelete && <button className="task-drawer-icon danger" onClick={async () => { if (!await askConfirm(`Excluir o artigo “${open.title}”? Esta ação não pode ser desfeita.`)) return; try { await post({ action: "deleteArticle", articleId: open.id }); setReading(null); await load(); } catch (err) { setError(err instanceof Error ? err.message : "Não foi possível excluir."); } }} aria-label="Excluir artigo" title="Excluir"><Trash2 size={15} /></button>}
          <button className="task-drawer-icon" onClick={() => setReading(null)} aria-label="Fechar" title="Fechar"><X size={16} /></button>
        </header>
        <div className="kb-reader-body">
          <h2>{open.title}</h2>
          <p className="kb-meta">
            {open.clientId && <span className="kb-client">{clientsById.get(open.clientId)}</span>}
            {open.teamId && teamsById.get(open.teamId) && <TeamChip team={teamsById.get(open.teamId)!} />}
            {open.tags && open.tags.split(", ").map((tag) => <span key={tag} className="kb-tag">#{tag}</span>)}
            {open.ticketId && <button className="link-button" onClick={() => onOpenTicket(open.ticketId!)}>Veio do chamado {ticketCode(open.ticketId)}</button>}
          </p>
          {open.description && <p className="kb-description">{open.description}</p>}
          <dl className="kb-facts">
            {open.sourceType === "link" && <><dt>Origem</dt><dd><a href={open.sourceUrl} target="_blank" rel="noopener noreferrer">{open.sourceUrl} <ExternalLink size={12} /></a></dd></>}
            {open.sourceType === "md" && open.fileName && <><dt>Arquivo</dt><dd>{open.fileName} · {megabytes(open.fileSize)}</dd></>}
            {open.sourceType === "pdf" && <><dt>Arquivo</dt><dd>{open.fileName} · {megabytes(open.fileSize)} · {open.pageCount} página{open.pageCount === 1 ? "" : "s"}</dd></>}
            {open.category && <><dt>Categoria</dt><dd>{open.category}</dd></>}
            <dt>Responsável</dt><dd>{open.createdByName}</dd>
            <dt>Criado</dt><dd>{new Date(open.createdAt).toLocaleDateString("pt-BR")}</dd>
            {open.processedAt && open.sourceType !== "text" && <><dt>Lido em</dt><dd>{new Date(open.processedAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</dd></>}
            <dt>Situação</dt><dd><span className={`kb-status ${open.status}`}>{KB_STATUSES[open.status]}</span></dd>
            <dt>Quem lê</dt><dd>{open.visibility === "all" ? "Toda a equipe" : open.canShare ? `Só: ${open.teamIds.map((id) => teamsById.get(id)?.name).filter(Boolean).join(", ") || "times escolhidos"}` : "Só times escolhidos"}</dd>
            <dt>Versão</dt><dd>{open.version}</dd>
          </dl>
          {open.statusMessage && <p className={open.status === "failed" ? "alert error" : "kb-note"}>{open.statusMessage}</p>}
          {open.sourceType === "link" && data.me.canEdit && <p className="kb-actions"><button className="secondary-button" disabled={busy} onClick={() => void reprocess(open)}><RefreshCw size={14} /> {busy ? "Lendo a página..." : "Atualizar pela página"}</button></p>}
          {open.sourceType === "pdf" && <p className="kb-actions">
            <a className="secondary-button" href={`/api/knowledge?file=${open.id}`} target="_blank" rel="noopener noreferrer"><ExternalLink size={14} /> Abrir PDF</a>
            <a className="secondary-button" href={`/api/knowledge?file=${open.id}&download=1`}><Download size={14} /> Baixar</a>
            {data.me.canEdit && <label className="secondary-button kb-replace"><Upload size={14} /> {busy ? "Lendo o PDF..." : "Trocar PDF"}<input type="file" accept="application/pdf,.pdf" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void replacePdf(open, file); }} /></label>}
          </p>}
          {open.sourceType === "md" && data.me.canEdit && <p className="kb-actions"><label className="secondary-button kb-replace"><Upload size={14} /> {busy ? "Lendo o arquivo..." : "Trocar arquivo .md"}<input type="file" accept=".md,.markdown,text/markdown" disabled={busy} onChange={(event) => { const file = event.target.files?.[0]; event.target.value = ""; if (file) void replaceMarkdown(open, file); }} /></label></p>}
          {open.sourceType === "pdf" && <div className="kb-pdf-bar">
            <NavTabs mode="choice" className="tasks-scope" label="Como ver o PDF" value={pdfView} onChange={setPdfView} items={[{ key: "pdf", label: "PDF" }, { key: "text", label: "Texto", disabled: !open.body }]} />
            {open.pageCount > 1 && <label className="kb-jump"><span>Ir para a página</span><select defaultValue="" onChange={(event) => { if (event.target.value) document.getElementById(`${pdfView === "pdf" ? "kb-pdfpage" : "kb-page"}-${event.target.value}`)?.scrollIntoView({ block: "start" }); event.target.value = ""; }}><option value="">Escolher...</option>{(pdfView === "pdf" ? Array.from({ length: open.pageCount }, (_, index) => index + 1) : splitPdfPages(open.body).map((entry) => entry.page)).map((page) => <option key={page} value={page}>Página {page}</option>)}</select></label>}
          </div>}
          {open.sourceType === "pdf" && pdfView === "pdf" ? <PdfViewer key={`${open.id}-${open.fileKey}`} url={`/api/knowledge?file=${open.id}&view=1`} /> : open.sourceType === "pdf" && open.body ? <PdfPages body={open.body} /> : open.sourceType === "md" && open.body ? <MarkdownView source={open.body} /> : open.body ? <div className="kb-text">{open.body}</div> : <p className="kb-note">Ainda não há texto neste artigo.</p>}
          {open.version > 1 && <div className="kb-versions">
            {versions === null ? <button className="link-button" onClick={() => void showVersions(open.id)}><History size={14} /> Ver versões anteriores</button> : versions.length ? <>
              <h3>Versões anteriores</h3>
              <ul>{versions.map((version) => <li key={version.id}><span><strong>Versão {version.version}</strong> · {new Date(version.createdAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} · {version.changedByName}{version.note ? ` · ${version.note}` : ""}</span>
                {data.me.canEdit && <button className="link-button" onClick={async () => { if (!await askConfirm(`Voltar o artigo à versão ${version.version}? O texto de agora fica guardado no histórico.`)) return; try { await post({ action: "restoreVersion", articleId: open.id, versionId: version.id }); setVersions(null); await load(); } catch (err) { setError(err instanceof Error ? err.message : "Não foi possível voltar a versão."); } }}>Voltar a esta</button>}</li>)}</ul>
            </> : <p className="kb-note">Sem versões anteriores guardadas.</p>}
          </div>}
        </div>
      </aside>
    </div>}

    {pdfOpen && <PdfModal clients={data.clients} teams={data.teams} onClose={() => setPdfOpen(false)} onSaved={async (article, message) => { setPdfOpen(false); if (message) setError(message); await load(); setReading(article.id); }} />}
    {askOpen && <KbAskModal onClose={() => setAskOpen(false)} onOpen={(id) => { setAskOpen(false); setSearch(""); setClient(""); setTeam(""); setCategory(""); setKind(""); setReading(id); }} />}
    {linkOpen && <LinkModal clients={data.clients} teams={data.teams} onClose={() => setLinkOpen(false)} onSaved={async (article, message) => { setLinkOpen(false); if (message) setError(message); await load(); setReading(article.id); }} />}
    {editing && <ArticleModal value={editing} clients={data.clients} teams={data.teams} onClose={() => setEditing(null)} onSaved={async (article) => { setEditing(null); await load(); setReading(article.id); }} />}
  </div>;
}

function ArticleModal({ value, clients, teams, onClose, onSaved }: { value: Article | "new" | ArticleDraft; clients: Client[]; teams: Team[]; onClose: () => void; onSaved: (article: Article) => void }) {
  const existing = value !== "new" && "id" in value ? value : null;
  const draft = value !== "new" && !("id" in value) ? value : null;
  const draftClient = draft?.clientName ? clients.find((entry) => fold(entry.name) === fold(draft.clientName.trim())) : undefined;
  const [form, setForm] = useState({
    title: existing?.title ?? draft?.title ?? "",
    body: existing?.body ?? draft?.body ?? "",
    clientId: String(existing?.clientId ?? draftClient?.id ?? ""),
    teamId: String(existing?.teamId ?? draft?.teamId ?? ""),
    tags: existing?.tags ?? "",
    description: existing?.description ?? "",
    category: existing?.category ?? "",
    visibility: (existing?.visibility ?? "all") as KbVisibility,
    teamIds: existing?.teamIds ?? ([] as number[]),
  });
  const isLink = Boolean(existing && (existing.sourceType === "link" || existing.sourceType === "pdf"));
  const mayShare = !existing || existing.canShare;
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const result = await post({ action: "saveArticle", articleId: existing?.id, ticketId: draft?.ticketId, ...form });
      if (result.article) onSaved({ ...result.article, canDelete: true, canShare: true, teamIds: form.teamIds });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar.");
      setSaving(false);
    }
  }

  return <div className="modal-layer"><button className="backdrop" onClick={onClose} aria-label="Fechar janela" /><form className="modal kb-modal" onSubmit={submit}>
    <div className="modal-head"><div><h2>{existing ? "Editar artigo" : "Novo artigo"}</h2><p>{draft ? `A partir do chamado ${ticketCode(draft.ticketId)}. Revise e escreva o passo a passo que resolveu.` : "Escreva como quem vai atender da próxima vez: o sintoma, a causa e o passo a passo."}</p></div><button type="button" onClick={onClose} aria-label="Fechar"><X /></button></div>
    <div className="form-grid">
      <label className="full"><span>Título (o problema, como o cliente descreve)</span><input autoFocus required maxLength={140} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} placeholder="Ex.: Boleto não aparece no site do cliente" /></label>
      <label><span>Cliente (opcional)</span><select value={form.clientId} onChange={(event) => setForm({ ...form, clientId: event.target.value })}><option value="">Vale para todos</option>{clients.filter((entry) => entry.active || String(entry.id) === form.clientId).map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></label>
      <label><span>Time (opcional)</span><select value={form.teamId} onChange={(event) => setForm({ ...form, teamId: event.target.value })}><option value="">Qualquer time</option>{teams.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></label>
      <label className="full"><span>Etiquetas (separe por vírgula)</span><input maxLength={240} value={form.tags} onChange={(event) => setForm({ ...form, tags: event.target.value })} placeholder="Ex.: boleto, financeiro, remessa" /></label>
      <label><span>Categoria (opcional)</span><input maxLength={KB_LIMITS.category} value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} placeholder="Ex.: Financeiro" /></label>
      <label><span>Descrição curta (opcional)</span><input maxLength={KB_LIMITS.description} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} placeholder="Uma frase sobre o assunto" /></label>
      {mayShare && <Sharing teams={teams} visibility={form.visibility} teamIds={form.teamIds} onChange={(visibility, teamIds) => setForm({ ...form, visibility, teamIds })} />}
      {isLink ? <p className="full kb-note">{existing?.sourceType === "pdf" ? "O texto deste artigo vem do PDF. Use “Trocar PDF” para enviar outra versão." : "O texto deste artigo vem da página. Use “Atualizar pela página” para ler de novo."}</p> : <label className="full"><span>Solução</span><textarea required rows={12} maxLength={existing?.sourceType === "md" ? MD_LIMITS.text : MAX_KB_BODY} value={form.body} onChange={(event) => setForm({ ...form, body: event.target.value })} placeholder={"Sintoma: ...\nCausa: ...\nComo resolver:\n1. ...\n2. ..."} /></label>}
    </div>
    {error && <p className="modal-error">{error}</p>}
    <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>Cancelar</button><button className="primary-button" disabled={saving || !form.title.trim() || (!isLink && form.body.trim().length < 10) || (form.visibility === "teams" && !form.teamIds.length)}>{saving ? "Salvando..." : "Salvar artigo"}</button></div>
  </form></div>;
}

/** Quem pode ler: toda a equipe ou só os times escolhidos. */
function Sharing({ teams, visibility, teamIds, onChange }: { teams: Team[]; visibility: KbVisibility; teamIds: number[]; onChange: (visibility: KbVisibility, teamIds: number[]) => void }) {
  return <fieldset className="full kb-sharing"><legend>Quem pode ler</legend>
    <label><input type="radio" checked={visibility === "all"} onChange={() => onChange("all", teamIds)} /> Toda a equipe</label>
    <label><input type="radio" checked={visibility === "teams"} onChange={() => onChange("teams", teamIds)} /> Só os times escolhidos</label>
    {visibility === "teams" && <div className="kb-sharing-teams">{teams.map((team) => <label key={team.id}><input type="checkbox" checked={teamIds.includes(team.id)} onChange={(event) => onChange("teams", event.target.checked ? [...teamIds, team.id] : teamIds.filter((id) => id !== team.id))} /> {team.name}</label>)}
      <small>Quem criou o artigo e os administradores sempre leem.</small></div>}
  </fieldset>;
}

function LinkModal({ clients, teams, onClose, onSaved }: { clients: Client[]; teams: Team[]; onClose: () => void; onSaved: (article: Article, message: string) => void }) {
  const [form, setForm] = useState({ url: "", title: "", category: "", description: "", tags: "", clientId: "", teamId: "", visibility: "all" as KbVisibility, teamIds: [] as number[] });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const result = await post({ action: "saveLink", ...form });
      if (result.article) onSaved({ ...result.article, canDelete: true, canShare: true, teamIds: form.teamIds }, result.processed === false ? result.message ?? "" : "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível adicionar o link.");
      setSaving(false);
    }
  }
  return <div className="modal-layer"><button className="backdrop" onClick={onClose} aria-label="Fechar janela" /><form className="modal kb-modal" onSubmit={submit}>
    <div className="modal-head"><div><h2>Adicionar link</h2><p>O Portal lê o texto de uma página pública da internet e guarda como artigo. Páginas que pedem login não são lidas: copie o texto e cadastre como artigo.</p></div><button type="button" onClick={onClose} aria-label="Fechar"><X /></button></div>
    <div className="form-grid">
      <label className="full"><span>Endereço da página</span><input autoFocus required type="url" maxLength={KB_LIMITS.url} value={form.url} onChange={(event) => setForm({ ...form, url: event.target.value })} placeholder="https://exemplo.com.br/ajuda/emitir-nota" /></label>
      <label className="full"><span>Título (opcional: sem ele, usa o título da página)</span><input maxLength={140} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></label>
      <label><span>Categoria (opcional)</span><input maxLength={KB_LIMITS.category} value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} placeholder="Ex.: Fiscal" /></label>
      <label><span>Etiquetas (separe por vírgula)</span><input maxLength={240} value={form.tags} onChange={(event) => setForm({ ...form, tags: event.target.value })} /></label>
      <label className="full"><span>Descrição curta (opcional)</span><input maxLength={KB_LIMITS.description} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
      <label><span>Cliente (opcional)</span><select value={form.clientId} onChange={(event) => setForm({ ...form, clientId: event.target.value })}><option value="">Vale para todos</option>{clients.filter((entry) => entry.active).map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></label>
      <label><span>Time (opcional)</span><select value={form.teamId} onChange={(event) => setForm({ ...form, teamId: event.target.value })}><option value="">Qualquer time</option>{teams.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></label>
      <Sharing teams={teams} visibility={form.visibility} teamIds={form.teamIds} onChange={(visibility, teamIds) => setForm({ ...form, visibility, teamIds })} />
    </div>
    {error && <p className="modal-error">{error}</p>}
    <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>Cancelar</button><button className="primary-button" disabled={saving || !form.url.trim() || (form.visibility === "teams" && !form.teamIds.length)}>{saving ? "Lendo a página..." : "Adicionar e ler"}</button></div>
  </form></div>;
}

/** O texto do PDF por página, com um seletor para saltar. */
function PdfPages({ body }: { body: string }) {
  const pages = useMemo(() => splitPdfPages(body), [body]);
  return <div className="kb-pdf-pages">
    {pages.map((entry) => <section key={entry.page} id={`kb-page-${entry.page}`}><h3>Página {entry.page}</h3><div className="kb-text">{entry.text}</div></section>)}
  </div>;
}

function PdfModal({ clients, teams, onClose, onSaved }: { clients: Client[]; teams: Team[]; onClose: () => void; onSaved: (article: Article, message: string) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [form, setForm] = useState({ title: "", category: "", description: "", tags: "", clientId: "", teamId: "", visibility: "all" as KbVisibility, teamIds: [] as number[] });
  const [progress, setProgress] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  function choose(next: File | undefined) {
    setError("");
    if (!next) { setFile(null); return; }
    const markdown = isMarkdownName(next.name);
    if (!markdown && !/\.pdf$/i.test(next.name) && next.type !== "application/pdf") { setFile(null); setError("Envie um arquivo PDF ou Markdown (.md)."); return; }
    if (markdown && next.size > MD_LIMITS.bytes) { setFile(null); setError(`O arquivo Markdown pode ter até ${MD_LIMITS.bytes / 1024} KB.`); return; }
    if (!markdown && next.size > PDF_LIMITS.bytes) { setFile(null); setError(`O PDF pode ter até ${PDF_LIMITS.bytes / 1024 / 1024} MB.`); return; }
    setFile(next);
  }
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!file) return;
    setSaving(true);
    setError("");
    try {
      const markdown = isMarkdownName(file.name);
      const data = new FormData();
      data.set("file", file);
      if (!markdown) {
        const read = await readPdfText(file, (done, total) => setProgress(`Lendo a página ${done} de ${total}...`));
        data.set("pages", JSON.stringify(read.pages));
        data.set("pageCount", String(read.pageCount));
      }
      setProgress("Enviando...");
      for (const [key, value] of Object.entries(form)) if (key !== "teamIds") data.set(key, String(value));
      data.set("teamIds", JSON.stringify(form.teamIds));
      const result = await postFile(data);
      if (result.article) onSaved({ ...result.article, canDelete: true, canShare: true, teamIds: form.teamIds }, result.processed === false ? result.message ?? "" : "");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível enviar o arquivo.");
      setSaving(false);
      setProgress("");
    }
  }
  return <div className="modal-layer"><button className="backdrop" onClick={saving ? undefined : onClose} aria-label="Fechar janela" /><form className="modal kb-modal" onSubmit={submit}>
    <div className="modal-head"><div><h2>Enviar arquivo</h2><p>PDF: o texto é lido no seu computador e guardado como artigo, junto com o arquivo (PDF com senha ou só de imagem não tem o texto lido). Markdown (.md): o texto do arquivo vira o artigo.</p></div><button type="button" onClick={onClose} disabled={saving} aria-label="Fechar"><X /></button></div>
    <div className="form-grid">
      <label className="full"><span>Arquivo PDF (até {PDF_LIMITS.bytes / 1024 / 1024} MB) ou Markdown .md (até {MD_LIMITS.bytes / 1024} KB)</span><input autoFocus required type="file" accept="application/pdf,.pdf,.md,.markdown,text/markdown" onChange={(event) => choose(event.target.files?.[0])} />{file && <small>{file.name} · {megabytes(file.size)}</small>}</label>
      <label className="full"><span>Título (opcional: sem ele, usa o título do arquivo)</span><input maxLength={140} value={form.title} onChange={(event) => setForm({ ...form, title: event.target.value })} /></label>
      <label><span>Categoria (opcional)</span><input maxLength={KB_LIMITS.category} value={form.category} onChange={(event) => setForm({ ...form, category: event.target.value })} placeholder="Ex.: Manuais" /></label>
      <label><span>Etiquetas (separe por vírgula)</span><input maxLength={240} value={form.tags} onChange={(event) => setForm({ ...form, tags: event.target.value })} /></label>
      <label className="full"><span>Descrição curta (opcional)</span><input maxLength={KB_LIMITS.description} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
      <label><span>Cliente (opcional)</span><select value={form.clientId} onChange={(event) => setForm({ ...form, clientId: event.target.value })}><option value="">Vale para todos</option>{clients.filter((entry) => entry.active).map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></label>
      <label><span>Time (opcional)</span><select value={form.teamId} onChange={(event) => setForm({ ...form, teamId: event.target.value })}><option value="">Qualquer time</option>{teams.map((entry) => <option key={entry.id} value={entry.id}>{entry.name}</option>)}</select></label>
      <Sharing teams={teams} visibility={form.visibility} teamIds={form.teamIds} onChange={(visibility, teamIds) => setForm({ ...form, visibility, teamIds })} />
    </div>
    {error && <p className="modal-error">{error}</p>}
    {progress && <p className="kb-note" role="status">{progress}</p>}
    <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose} disabled={saving}>Cancelar</button><button className="primary-button" disabled={saving || !file || (form.visibility === "teams" && !form.teamIds.length)}>{saving ? "Enviando..." : file && isMarkdownName(file.name) ? "Enviar" : "Enviar e ler"}</button></div>
  </form></div>;
}
