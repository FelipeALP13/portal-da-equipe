"use client";

// Administração → Marca: cores dos temas, letras, cantos e a tela de entrada, com a prévia dela.
import Users from "lucide-react/icons/users";
import { BRAND_LIMITS, FONTS, LOGIN_DEFAULTS, RADII, contrastProblems, type Brand, type BrandColor, type FontKey, type LoginText, type RadiusKey } from "./brand-theme";

export type AppearanceForm = Pick<Brand, BrandColor | LoginText | "color" | "fontBody" | "fontTitle" | "radius" | "loginLamp" | "loginSerif">;
type Change = (next: Partial<AppearanceForm>) => void;

function ColorField({ label, value, fallback, onChange }: { label: string; value: string; fallback: string; onChange: (value: string) => void }) {
  return <div className="brand-color-row">
    <input type="color" aria-label={label} value={value || fallback} onChange={(event) => onChange(event.target.value)} />
    <span>{label}<small>{value || "Padrão"}</small></span>
    {value && <button type="button" className="link-button" onClick={() => onChange("")}>Padrão</button>}
  </div>;
}

export function BrandColors({ form, onChange }: { form: AppearanceForm; onChange: Change }) {
  const problems = contrastProblems(form);
  const field = (key: BrandColor, label: string, fallback: string) => <ColorField key={key} label={label} value={form[key]} fallback={fallback} onChange={(value) => onChange({ [key]: value })} />;
  return <section className="report-card brand-settings">
    <div className="report-card-head"><div><h3>Cores e temas</h3><p>Opcionais: sem escolha, vale o padrão. Cor que atrapalha a leitura não pode ser guardada.</p></div></div>
    <div className="brand-colors">
      <fieldset><legend>Tema claro</legend>{field("bgLight", "Fundo da página", "#e9eef8")}{field("surfaceLight", "Cartões e menu", "#ffffff")}</fieldset>
      <fieldset><legend>Tema escuro</legend>{field("bgDark", "Fundo da página", "#080b12")}{field("surfaceDark", "Cartões e menu", "#121722")}</fieldset>
      <fieldset><legend>Avisos</legend>{field("successColor", "Sucesso", "#067647")}{field("warningColor", "Alerta", "#b54708")}{field("dangerColor", "Erro", "#b42318")}</fieldset>
    </div>
    {problems.length > 0 && <ul className="brand-problems" role="alert">{problems.map((problem) => <li key={problem}>{problem}</li>)}</ul>}
  </section>;
}

export function BrandShapes({ form, onChange }: { form: AppearanceForm; onChange: Change }) {
  const fonts = (Object.keys(FONTS) as FontKey[]).map((key) => <option key={key} value={key}>{FONTS[key].label}</option>);
  return <section className="report-card brand-settings">
    <div className="report-card-head"><div><h3>Letras e cantos</h3><p>Só fontes que já vão junto do Portal.</p></div></div>
    <div className="brand-settings-form brand-texts">
      <label><span>Fonte do texto</span><select value={form.fontBody} onChange={(event) => onChange({ fontBody: event.target.value as FontKey })}>{fonts}</select></label>
      <label><span>Fonte dos títulos</span><select value={form.fontTitle} onChange={(event) => onChange({ fontTitle: event.target.value as FontKey })}>{fonts}</select></label>
      <label><span>Cantos</span><select value={form.radius} onChange={(event) => onChange({ radius: event.target.value as RadiusKey })}>{(Object.keys(RADII) as RadiusKey[]).map((key) => <option key={key} value={key}>{RADII[key]}</option>)}</select></label>
    </div>
    <div className="brand-shapes-preview" style={{ fontFamily: FONTS[form.fontBody].css, borderRadius: form.radius === "square" ? 4 : form.radius === "round" ? 22 : 12 }}>
      <strong style={{ fontFamily: FONTS[form.fontTitle].css }}>Título de exemplo</strong>
      <span>Texto de exemplo: Padaria Exemplo, 12 chamados em aberto.</span>
      <button type="button" className="primary-button" tabIndex={-1} style={{ fontFamily: "inherit" }}>Botão</button>
    </div>
  </section>;
}

const TEXTS: { key: LoginText; label: string }[] = [
  { key: "loginTitle", label: "Título" },
  { key: "loginHighlight", label: "Destaque (segunda linha)" },
  { key: "loginText", label: "Mensagem de boas-vindas (opcional)" },
  { key: "loginNote", label: "Aviso no fim do formulário" },
];

export function BrandLogin({ form, onChange, name, logoUrl, imageUrl, image }: { form: AppearanceForm; onChange: Change; name: string; logoUrl: string | null; imageUrl: string | null; image: React.ReactNode }) {
  const accent = form.loginColor || form.color;
  const background = imageUrl ? `linear-gradient(rgb(4 7 15 / .66), rgb(4 7 15 / .78)), url("${imageUrl}") center / cover` : form.loginBackground || "#070c18";
  return <section className="report-card brand-settings">
    <div className="report-card-head"><div><h3>Tela de entrada</h3><p>Textos, cores, imagem de fundo e abajur. Suporte e rodapé vêm de Textos e suporte.</p></div></div>
    <div className="brand-settings-grid">
      <div className="brand-settings-form">
        {TEXTS.map((entry) => <label key={entry.key}><span>{entry.label}</span><input maxLength={BRAND_LIMITS[entry.key]} value={form[entry.key]} placeholder={LOGIN_DEFAULTS[entry.key]} onChange={(event) => onChange({ [entry.key]: event.target.value })} /></label>)}
        <div className="brand-colors single">
          <ColorField label="Cor da luz e do botão" value={form.loginColor} fallback={form.color} onChange={(value) => onChange({ loginColor: value })} />
          <ColorField label="Cor do fundo (escura)" value={form.loginBackground} fallback="#070c18" onChange={(value) => onChange({ loginBackground: value })} />
        </div>
        {image}
        <label className="brand-check-row"><input type="checkbox" checked={form.loginLamp} onChange={(event) => onChange({ loginLamp: event.target.checked })} /><span>Mostrar o abajur (puxar a corrente para ver o formulário)</span></label>
        <label className="brand-check-row"><input type="checkbox" checked={form.loginSerif} onChange={(event) => onChange({ loginSerif: event.target.checked })} /><span>Título com letra serifada</span></label>
      </div>
      <div className={`brand-login-preview ${form.loginLamp ? "" : "centered"}`} style={{ background }} aria-label="Pré-visualização da tela de entrada">
        {form.loginLamp && <i className="brand-login-lamp" style={{ background: `radial-gradient(circle, ${accent}, transparent 70%)` }} />}
        <div>
          <span className="brand-login-mark">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {logoUrl ? <img src={logoUrl} alt="" /> : <Users size={16} />}<b>{name}</b>
          </span>
          <strong style={{ fontFamily: form.loginSerif ? '"Instrument Serif", Georgia, serif' : FONTS[form.fontTitle].css }}>{form.loginTitle || LOGIN_DEFAULTS.loginTitle}<em style={{ color: `color-mix(in srgb, ${accent} 40%, #fff)` }}> {form.loginHighlight || (form.loginLamp ? LOGIN_DEFAULTS.loginHighlight : "")}</em></strong>
          {form.loginText && <p>{form.loginText}</p>}
          <span className="brand-login-field">Usuário</span>
          <span className="brand-login-field">Senha</span>
          <span className="brand-login-button" style={{ background: accent }}>Entrar</span>
          <small>{form.loginNote || LOGIN_DEFAULTS.loginNote}</small>
        </div>
      </div>
    </div>
  </section>;
}
