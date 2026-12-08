"use client";

// Administração → Marca (white label). As mudanças ficam num rascunho com prévia; a equipe só vê depois de
// publicar. Cada publicação vira uma versão com autor, que dá para restaurar.
import { useCallback, useEffect, useRef, useState } from "react";
import Palette from "lucide-react/icons/palette";
import Upload from "lucide-react/icons/upload";
import RotateCcw from "lucide-react/icons/rotate-ccw";
import Users from "lucide-react/icons/users";
import { ImageCropper } from "./image-cropper";
import { makeAppIcons } from "./app-icons";
import { BRAND_COLORS, BRAND_LIMITS, BRAND_PRESETS, BRAND_TEXTS, DEFAULT_BRAND, LOGIN_TEXTS, brandPalette, brandValues, contrast, contrastProblems, isHexColor, toPublicBrand, type Brand, type BrandText, type BrandVersion } from "./brand-theme";
import { BrandColors, BrandLogin, BrandShapes, type AppearanceForm } from "./brand-appearance";
import { useBrand, type PublicBrand } from "./brand-context";
import { BrandFooter } from "./brand-footer";
import { askConfirm } from "./confirm-dialog";

type State = { published: Brand; draft: Brand | null; versions: BrandVersion[]; brand?: PublicBrand };
type Slot = "logo" | "logoDark" | "favicon" | "loginImage";
type Form = Pick<Brand, "name" | "shortName" | "tagline" | "poweredBy" | BrandText> & AppearanceForm;

const formOf = (brand: Brand): Form => ({
  name: brand.name, shortName: brand.shortName, tagline: brand.tagline, color: brand.color, poweredBy: brand.poweredBy,
  fontBody: brand.fontBody, fontTitle: brand.fontTitle, radius: brand.radius, loginLamp: brand.loginLamp, loginSerif: brand.loginSerif,
  ...(Object.fromEntries([...BRAND_TEXTS, ...BRAND_COLORS, ...LOGIN_TEXTS].map((key) => [key, brand[key]])) as Pick<Brand, BrandText | (typeof BRAND_COLORS)[number] | (typeof LOGIN_TEXTS)[number]>),
});
const fileUrl = (key: string | null) => (key ? `/api/brand?file=${encodeURIComponent(key)}` : null);
const when = (value: string) => new Date(value).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });

const SLOTS: { slot: Slot; field: "logoKey" | "logoDarkKey" | "faviconKey"; label: string; hint: string }[] = [
  { slot: "logo", field: "logoKey", label: "Logo principal", hint: "Menu no tema claro e ícone do aplicativo instalado." },
  { slot: "logoDark", field: "logoDarkKey", label: "Logo para fundo escuro", hint: "Tema escuro e tela de entrada. Sem ele, vale o principal." },
  { slot: "favicon", field: "faviconKey", label: "Ícone da aba do navegador", hint: "Sem ele, vale o logo principal." },
];

const TEXTS: { key: BrandText; label: string; placeholder: string; long?: boolean }[] = [
  { key: "tradeName", label: "Nome comercial (rodapé)", placeholder: "Empresa Exemplo Ltda." },
  { key: "description", label: "Descrição do Portal (aba, link compartilhado e aplicativo)", placeholder: "Sistema interno da equipe", long: true },
  { key: "supportEmail", label: "E-mail de suporte", placeholder: "ajuda@empresa.com" },
  { key: "supportPhone", label: "Telefone de suporte", placeholder: "(11) 0000-0000" },
  { key: "supportUrl", label: "Página de suporte", placeholder: "https://..." },
  { key: "siteUrl", label: "Site da empresa", placeholder: "https://..." },
  { key: "footerText", label: "Texto de rodapé", placeholder: "Uso interno" },
];

async function request(init?: RequestInit) {
  const response = await fetch(init ? "/api/brand" : "/api/brand?manage=1", { cache: "no-store", ...init });
  const data = await response.json() as State & { error?: string };
  if (!response.ok || !data.published) throw new Error(data.error || "Não foi possível salvar a marca.");
  return data;
}
const send = (body: Record<string, unknown>) => request({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

/** O tema escuro está ligado agora? (acompanha a troca de tema sem recarregar) */
function useDarkTheme() {
  const [dark, setDark] = useState(false);
  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setDark(root.getAttribute("data-theme") === "dark");
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
    return () => observer.disconnect();
  }, []);
  return dark;
}

function Mark({ src, size = 19 }: { src: string | null; size?: number }) {
  // eslint-disable-next-line @next/next/no-img-element
  return src ? <img className="brand-logo-img" src={src} alt="" /> : <Users size={size} />;
}

export function BrandPanel() {
  const { setBrand } = useBrand();
  const [state, setState] = useState<State | null>(null);
  const [form, setForm] = useState<Form | null>(null);
  const [hex, setHex] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [cropping, setCropping] = useState<{ file: File; slot: Slot } | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const imageRef = useRef<HTMLInputElement>(null);
  const slotRef = useRef<Slot>("logo");
  const dark = useDarkTheme();

  /** keepForm: trocar uma imagem não descarta o que foi digitado e ainda não foi guardado. */
  const apply = useCallback((next: State, keepForm = false) => {
    setState(next);
    if (keepForm) return;
    const base = next.draft ?? next.published;
    setForm(formOf(base));
    setHex(base.color);
  }, []);
  useEffect(() => {
    let cancelled = false;
    void request().then((next) => { if (!cancelled) apply(next); }).catch((err) => { if (!cancelled) setError(err instanceof Error ? err.message : "Não foi possível carregar a marca."); });
    return () => { cancelled = true; };
  }, [apply]);

  if (!state || !form) return <section className="report-card">{error ? <p className="alert error" role="alert">{error}</p> : <div className="loading-list"><span /><span /></div>}</section>;

  const editing = state.draft ?? state.published;
  const typed = JSON.stringify(form) !== JSON.stringify(formOf(editing));
  const unpublished = state.draft !== null && JSON.stringify(brandValues(state.draft)) !== JSON.stringify(brandValues(state.published));
  const color = isHexColor(form.color) ? form.color : editing.color;
  // Cor que atrapalha a leitura impede guardar e publicar.
  const blocked = contrastProblems(form).length > 0;
  const change = (next: Partial<Form>) => setForm({ ...form, ...next });
  const preview: PublicBrand = { ...toPublicBrand({ ...editing, ...form }), logoUrl: fileUrl(editing.logoKey), logoDarkUrl: fileUrl(editing.logoDarkKey), faviconUrl: fileUrl(editing.faviconKey) };
  const menuLogo = (dark ? preview.logoDarkUrl : null) ?? preview.logoUrl;
  const palette = brandPalette(color)[dark ? "dark" : "light"] as React.CSSProperties;

  async function run(action: () => Promise<State>, done: string, keepForm = false) {
    setBusy(true); setError(""); setNotice("");
    try {
      const next = await action();
      apply(next, keepForm);
      if (next.brand) setBrand(next.brand);
      setNotice(done);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar a marca.");
    } finally {
      setBusy(false);
    }
  }

  function pickColor(value: string) {
    setHex(value);
    if (isHexColor(value)) setForm((current) => (current ? { ...current, color: value.toLowerCase() } : current));
  }

  function upload(file: File, slot: Slot) {
    const data = new FormData();
    data.set("file", file);
    data.set("slot", slot);
    void run(async () => {
      // Os ícones de instalar no celular/computador são gerados aqui mesmo, a partir do logo principal.
      const icons = slot === "logo" ? await makeAppIcons(file) : null;
      if (icons) { data.set("icon512", icons.icon512, "icon-512.png"); data.set("icon192", icons.icon192, "icon-192.png"); }
      return request({ method: "POST", body: data });
    }, "Imagem guardada no rascunho. Publique para a equipe ver.", true);
  }

  const saveTyped = () => send({ action: "saveDraft", ...form });
  async function publish() {
    if (!await askConfirm("Publicar a marca? A mudança passa a valer para toda a equipe e para a tela de entrada.")) return;
    void run(async () => { if (typed) await saveTyped(); return send({ action: "publish" }); }, "Marca publicada. Já vale para toda a equipe.");
  }

  return <>
    <section className={`report-card brand-status ${unpublished || typed ? "pending" : ""}`}>
      <div><strong>{typed ? "Há mudanças não guardadas" : unpublished ? "Há um rascunho não publicado" : "Tudo publicado"}</strong><small>{unpublished || typed ? "A equipe ainda vê a versão anterior." : "O que você vê aqui é o que a equipe vê."}</small></div>
      <div className="brand-settings-actions">
        <button className="secondary-button" disabled={busy || blocked || !typed || form.name.trim().length < 2} onClick={() => void run(saveTyped, "Rascunho guardado. Publique para a equipe ver.")}>Guardar rascunho</button>
        <button className="primary-button" disabled={busy || blocked || (!typed && !unpublished) || form.name.trim().length < 2} onClick={() => void publish()}>{busy ? "Aguarde..." : "Publicar"}</button>
        {(typed || state.draft) && <button className="link-button" disabled={busy} onClick={async () => { if (await askConfirm("Descartar o que ainda não foi publicado?")) void run(() => (state.draft ? send({ action: "discard" }) : Promise.resolve({ ...state })), "Mudanças descartadas."); }}>Descartar</button>}
      </div>
      {blocked && <p className="modal-error">Ajuste as cores marcadas para guardar ou publicar.</p>}
      {notice && <p className="sessions-notice" role="status">{notice}</p>}
      {error && <p className="modal-error" role="alert">{error}</p>}
    </section>

    <section className="report-card brand-settings">
      <div className="report-card-head"><div><h3><Palette size={16} /> Identidade</h3><p>Nome, frase e cor. Valem no menu, na tela de entrada, na aba do navegador, nos botões e nos avisos.</p></div></div>
      <div className="brand-settings-grid">
        <div className="brand-settings-form">
          <label><span>Nome do sistema</span><input maxLength={BRAND_LIMITS.name} value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} placeholder={DEFAULT_BRAND.name} /></label>
          <label><span>Nome curto <em>(ícone na tela inicial do celular)</em></span><input maxLength={BRAND_LIMITS.shortName} value={form.shortName} onChange={(event) => setForm({ ...form, shortName: event.target.value })} placeholder="Portal" /></label>
          <label><span>Frase embaixo do nome <em>(opcional)</em></span><input maxLength={BRAND_LIMITS.tagline} value={form.tagline} onChange={(event) => setForm({ ...form, tagline: event.target.value })} placeholder="Sistema interno" /></label>
          <div className="brand-color-field">
            <span>Cor principal</span>
            <div className="brand-swatches" role="radiogroup" aria-label="Cores sugeridas">
              {BRAND_PRESETS.map((preset) => <button key={preset} type="button" role="radio" aria-checked={form.color === preset} aria-label={preset} className={form.color === preset ? "brand-swatch active" : "brand-swatch"} style={{ background: preset }} onClick={() => pickColor(preset)} />)}
              <label className="brand-swatch custom" title="Outra cor"><input type="color" value={color} onChange={(event) => pickColor(event.target.value)} aria-label="Escolher outra cor" /></label>
              <input className="brand-hex" value={hex} maxLength={7} spellCheck={false} onChange={(event) => pickColor(event.target.value.trim())} aria-label="Código da cor" />
            </div>
            {contrast("#ffffff", color) < 3 && <small className="brand-hint">Cor clara: o texto dos botões fica escuro para continuar legível.</small>}
          </div>
        </div>

        <div className="brand-preview" style={palette} aria-label="Pré-visualização">
          <span className="brand-preview-label">Pré-visualização do rascunho</span>
          <div className="brand-preview-tab"><span><Mark src={preview.faviconUrl ?? preview.logoUrl} size={12} /></span>{preview.name}</div>
          <div className="brand-preview-side">
            <span className={menuLogo ? "brand-mark has-logo" : "brand-mark"}><Mark src={menuLogo} /></span>
            <div><strong>{preview.name}</strong>{preview.tagline && <small>{preview.tagline}</small>}</div>
          </div>
          <div className="brand-preview-body">
            <span className="brand-preview-chip">Em andamento</span>
            <p>Chamado <a href="#" onClick={(event) => event.preventDefault()}>#1042</a> atualizado.</p>
            <button type="button" className="primary-button" tabIndex={-1}>Botão principal</button>
          </div>
          <div className="brand-preview-login">
            <span><Mark src={preview.logoDarkUrl ?? preview.logoUrl} /></span>
            <strong>{preview.name}</strong>
            <BrandFooter brand={preview} />
          </div>
        </div>
      </div>
    </section>

    <section className="report-card brand-settings">
      <div className="report-card-head"><div><h3>Logos e ícones</h3><p>PNG, JPG ou WebP, até 1 MB, de preferência quadrado. A imagem entra no rascunho.</p></div></div>
      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(event) => { const picked = event.target.files?.[0]; if (fileRef.current) fileRef.current.value = ""; if (picked) setCropping({ file: picked, slot: slotRef.current }); }} />
      {cropping && <ImageCropper file={cropping.file} shape="square" title="Ajustar a imagem" allowOriginal onCancel={() => setCropping(null)} onDone={(cropped) => { setCropping(null); upload(cropped, cropping.slot); }} />}
      <ul className="brand-files">{SLOTS.map((entry) => <li key={entry.slot}>
        <span className={`brand-logo-preview ${entry.slot === "logoDark" ? "on-dark" : ""}`}><Mark src={fileUrl(editing[entry.field])} size={22} /></span>
        <div><strong>{entry.label}</strong><small>{entry.hint}</small></div>
        <button type="button" className="secondary-button" disabled={busy} onClick={() => { slotRef.current = entry.slot; fileRef.current?.click(); }}><Upload size={14} /> {editing[entry.field] ? "Trocar" : "Enviar"}</button>
        {editing[entry.field] && <button type="button" className="link-button danger" disabled={busy} onClick={() => void run(() => send({ action: "removeFile", slot: entry.slot }), "Imagem tirada do rascunho. Publique para a equipe ver.", true)}>Remover</button>}
      </li>)}</ul>
    </section>

    <section className="report-card brand-settings">
      <div className="report-card-head"><div><h3>Textos e suporte</h3><p>Opcionais. Suporte, links e rodapé aparecem na tela de entrada e na Ajuda.</p></div></div>
      <div className="brand-settings-form brand-texts">
        {TEXTS.map((entry) => <label key={entry.key} className={entry.long ? "full" : ""}><span>{entry.label}</span>
          {entry.long ? <textarea rows={2} maxLength={BRAND_LIMITS[entry.key]} value={form[entry.key]} onChange={(event) => setForm({ ...form, [entry.key]: event.target.value })} placeholder={entry.placeholder} />
            : <input maxLength={BRAND_LIMITS[entry.key]} value={form[entry.key]} onChange={(event) => setForm({ ...form, [entry.key]: event.target.value })} placeholder={entry.placeholder} />}
        </label>)}
        <label className="full brand-check"><input type="checkbox" checked={form.poweredBy} onChange={(event) => setForm({ ...form, poweredBy: event.target.checked })} /><span>Mostrar &quot;Feito com {DEFAULT_BRAND.name}&quot; no rodapé</span></label>
      </div>
      <button className="link-button" disabled={busy} onClick={async () => { if (await askConfirm("Colocar no rascunho o nome, a cor e os ícones padrão do Portal?")) void run(() => send({ action: "reset" }), "Padrão colocado no rascunho. Publique para a equipe ver."); }}><RotateCcw size={13} /> Voltar ao padrão do Portal</button>
    </section>

    <BrandColors form={form} onChange={change} />
    <BrandShapes form={form} onChange={change} />
    <BrandLogin form={form} onChange={change} name={preview.name} logoUrl={preview.logoDarkUrl ?? preview.logoUrl} imageUrl={fileUrl(editing.loginImageKey)} image={<div className="brand-login-image">
      <span>Imagem de fundo <em>(PNG, JPG ou WebP, até 1 MB)</em></span>
      <input ref={imageRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(event) => { const picked = event.target.files?.[0]; if (imageRef.current) imageRef.current.value = ""; if (picked) upload(picked, "loginImage"); }} />
      <button type="button" className="secondary-button" disabled={busy} onClick={() => imageRef.current?.click()}><Upload size={14} /> {editing.loginImageKey ? "Trocar imagem" : "Enviar imagem"}</button>
      {editing.loginImageKey && <button type="button" className="link-button danger" disabled={busy} onClick={() => void run(() => send({ action: "removeFile", slot: "loginImage" }), "Imagem tirada do rascunho. Publique para a equipe ver.", true)}>Remover</button>}
    </div>} />

    <section className="report-card">
      <div className="report-card-head"><div><h3>Versões publicadas</h3><p>As 10 últimas. Restaurar coloca a versão no rascunho, para conferir antes de publicar.</p></div></div>
      {state.versions.length ? <ul className="brand-versions">{state.versions.map((version, index) => <li key={version.id}>
        <i style={{ background: version.brand.color }} />
        <div><strong>{version.brand.name}</strong><small>{version.by === "Antes do histórico" ? version.by : `Publicada por ${version.by}`} · {when(version.at)}</small></div>
        {index === 0 ? <span className="muted">No ar</span> : <button type="button" className="secondary-button" disabled={busy} onClick={() => void run(() => send({ action: "restore", versionId: version.id }), "Versão colocada no rascunho. Confira a prévia e publique.")}>Restaurar</button>}
      </li>)}</ul> : <p className="muted">Nenhuma publicação ainda. A primeira também guarda a marca atual.</p>}
    </section>
  </>;
}
