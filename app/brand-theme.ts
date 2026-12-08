// White label: nome, logo e cor da empresa. Regras puras (sem banco), usadas no servidor e na tela "Marca".
// A partir de UMA cor gera todos os tokens --brand-* do sistema visual, no tema claro e no escuro
// (o escuro segue a mesma conta do scripts/build-dark-theme.mjs).

export const DEFAULT_BRAND_COLOR = "#2f6fed";

export type Brand = {
  /** Nome completo (login, aba do navegador, mensagens). */
  name: string;
  /** Nome curto (ícone na tela inicial do celular). */
  shortName: string;
  /** Frase curta embaixo do nome no menu e no login. */
  tagline: string;
  /** Cor principal, em #rrggbb. */
  color: string;
  /** Logo no armazenamento de arquivos (media/brand/...), ou null para o ícone padrão. */
  logoKey: string | null;
  /** Ícones de instalar no celular/computador (PNG quadrado 512 e 192), gerados do logo no envio. */
  iconKey: string | null;
  iconSmallKey: string | null;
  updatedAt: string | null;
  /** Logo para fundos escuros (tema escuro e tela de entrada); sem ele, vale o principal. */
  logoDarkKey: string | null;
  /** Ícone da aba do navegador; sem ele, vale o logo. */
  faviconKey: string | null;
  /** Nome comercial ou razão social, mostrado no rodapé. */
  tradeName: string;
  /** Descrição do Portal (aba do navegador, link compartilhado e aplicativo instalado). */
  description: string;
  supportEmail: string;
  supportPhone: string;
  supportUrl: string;
  siteUrl: string;
  footerText: string;
  /** Mostra "Feito com Portal da Equipe" no rodapé. */
  poweredBy: boolean;
  // Aparência. Cor vazia = a padrão do Portal.
  bgLight: string; surfaceLight: string; bgDark: string; surfaceDark: string;
  successColor: string; warningColor: string; dangerColor: string;
  fontBody: FontKey; fontTitle: FontKey; radius: RadiusKey;
  // Tela de entrada. Texto vazio = o padrão.
  loginColor: string; loginBackground: string; loginImageKey: string | null;
  loginTitle: string; loginHighlight: string; loginText: string; loginNote: string;
  /** Mostra o abajur; sem ele, o formulário já aparece. */
  loginLamp: boolean;
  /** Título da entrada com letra serifada (padrão) ou a mesma dos títulos. */
  loginSerif: boolean;
};

/** Só fontes que já vão junto do Portal (nada é baixado de fora). */
export const FONTS = {
  inter: { label: "Inter", css: '"Inter Variable", Inter, ui-sans-serif, system-ui, sans-serif' },
  outfit: { label: "Outfit", css: '"Outfit Variable", "Inter Variable", ui-sans-serif, system-ui, sans-serif' },
  space: { label: "Space Grotesk", css: '"Space Grotesk Variable", "Inter Variable", ui-sans-serif, system-ui, sans-serif' },
  system: { label: "Do aparelho", css: 'ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
} as const;
export type FontKey = keyof typeof FONTS;
export const RADII = { square: "Retos", default: "Padrão", round: "Bem arredondados" } as const;
export type RadiusKey = keyof typeof RADII;
export const BRAND_COLORS = ["bgLight", "surfaceLight", "bgDark", "surfaceDark", "successColor", "warningColor", "dangerColor", "loginColor", "loginBackground"] as const;
export type BrandColor = (typeof BRAND_COLORS)[number];
export const LOGIN_TEXTS = ["loginTitle", "loginHighlight", "loginText", "loginNote"] as const;
export type LoginText = (typeof LOGIN_TEXTS)[number];
export const LOGIN_DEFAULTS = { loginTitle: "Bem-vindo de volta.", loginHighlight: "A luz está acesa.", loginText: "", loginNote: "As senhas são protegidas e nunca aparecem para outros usuários." };

export const DEFAULT_BRAND: Brand = { name: "Portal da Equipe", shortName: "Portal", tagline: "Sistema interno", color: DEFAULT_BRAND_COLOR, logoKey: null, iconKey: null, iconSmallKey: null, updatedAt: null, logoDarkKey: null, faviconKey: null, tradeName: "", description: "", supportEmail: "", supportPhone: "", supportUrl: "", siteUrl: "", footerText: "", poweredBy: false, bgLight: "", surfaceLight: "", bgDark: "", surfaceDark: "", successColor: "", warningColor: "", dangerColor: "", fontBody: "inter", fontTitle: "outfit", radius: "default", loginColor: "", loginBackground: "", loginImageKey: null, loginTitle: "", loginHighlight: "", loginText: "", loginNote: "", loginLamp: true, loginSerif: true };

export const BRAND_LIMITS = { name: 40, shortName: 16, tagline: 40, tradeName: 60, description: 200, supportEmail: 80, supportPhone: 30, supportUrl: 200, siteUrl: 200, footerText: 120, loginTitle: 40, loginHighlight: 40, loginText: 160, loginNote: 160 };
/** Textos opcionais, na ordem em que a tela mostra. */
export const BRAND_TEXTS = ["tradeName", "description", "supportEmail", "supportPhone", "supportUrl", "siteUrl", "footerText"] as const;
export type BrandText = (typeof BRAND_TEXTS)[number];

/** Só endereços http e https viram link. */
export const isWebUrl = (value: string) => { try { return ["http:", "https:"].includes(new URL(value).protocol); } catch { return false; } };
const isEmail = (value: string) => /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(value);
export const BRAND_PRESETS = ["#2f6fed", "#0f766e", "#15803d", "#7c3aed", "#c2410c", "#be123c", "#0369a1", "#334155"];

export const isHexColor = (value: unknown): value is string => typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value);
export const isBrandLogoKey = (value: unknown): value is string => typeof value === "string" && /^media\/brand\/[0-9a-f-]{36}\.(png|jpg|webp)$/.test(value);

const clean = (value: unknown, max: number) => String(value ?? "").replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, max);

/** Marca salva (texto JSON do banco) → marca válida; o que faltar ou vier errado volta ao padrão. */
export function parseBrand(raw: string | null | undefined): Brand {
  let data: Record<string, unknown> = {};
  try { data = raw ? JSON.parse(raw) as Record<string, unknown> : {}; } catch { data = {}; }
  return {
    name: clean(data.name, BRAND_LIMITS.name) || DEFAULT_BRAND.name,
    shortName: clean(data.shortName, BRAND_LIMITS.shortName) || DEFAULT_BRAND.shortName,
    // Frase apagada de propósito fica vazia; nunca salva, usa a padrão.
    tagline: "tagline" in data ? clean(data.tagline, BRAND_LIMITS.tagline) : DEFAULT_BRAND.tagline,
    color: isHexColor(data.color) ? data.color.toLowerCase() : DEFAULT_BRAND.color,
    logoKey: isBrandLogoKey(data.logoKey) ? data.logoKey : null,
    iconKey: isBrandLogoKey(data.iconKey) ? data.iconKey : null,
    iconSmallKey: isBrandLogoKey(data.iconSmallKey) ? data.iconSmallKey : null,
    updatedAt: typeof data.updatedAt === "string" ? data.updatedAt : null,
    logoDarkKey: isBrandLogoKey(data.logoDarkKey) ? data.logoDarkKey : null,
    faviconKey: isBrandLogoKey(data.faviconKey) ? data.faviconKey : null,
    ...(Object.fromEntries(BRAND_TEXTS.map((key) => [key, clean(data[key], BRAND_LIMITS[key])])) as Record<BrandText, string>),
    poweredBy: data.poweredBy === true,
    ...(Object.fromEntries(BRAND_COLORS.map((key) => [key, isHexColor(data[key]) ? (data[key] as string).toLowerCase() : ""])) as Record<BrandColor, string>),
    fontBody: typeof data.fontBody === "string" && Object.hasOwn(FONTS, data.fontBody) ? data.fontBody as FontKey : DEFAULT_BRAND.fontBody,
    fontTitle: typeof data.fontTitle === "string" && Object.hasOwn(FONTS, data.fontTitle) ? data.fontTitle as FontKey : DEFAULT_BRAND.fontTitle,
    radius: typeof data.radius === "string" && Object.hasOwn(RADII, data.radius) ? data.radius as RadiusKey : DEFAULT_BRAND.radius,
    loginImageKey: isBrandLogoKey(data.loginImageKey) ? data.loginImageKey : null,
    ...(Object.fromEntries(LOGIN_TEXTS.map((key) => [key, clean(data[key], BRAND_LIMITS[key])])) as Record<LoginText, string>),
    loginLamp: data.loginLamp !== false,
    loginSerif: data.loginSerif !== false,
  };
}

// Cores de texto fixas do Portal, usadas para conferir se um fundo escolhido continua legível.
const READABLE = {
  light: { text: "#10151c", muted: "#5a6472" },
  dark: { text: "#dae0ea", muted: "#b5bbc5" },
};
const SURFACES: [BrandColor, "light" | "dark", string][] = [["bgLight", "light", "O fundo do tema claro"], ["surfaceLight", "light", "Os cartões do tema claro"], ["bgDark", "dark", "O fundo do tema escuro"], ["surfaceDark", "dark", "Os cartões do tema escuro"]];
const STATUS: [BrandColor, string][] = [["successColor", "A cor de sucesso"], ["warningColor", "A cor de alerta"], ["dangerColor", "A cor de erro"]];

/** Escolhas que deixariam o texto difícil de ler. Vazio = pode publicar. */
export function contrastProblems(input: Partial<Record<BrandColor, unknown>>) {
  const problems: string[] = [];
  for (const [key, theme, label] of SURFACES) {
    const value = input[key];
    if (isHexColor(value) && (contrast(READABLE[theme].text, value) < 7 || contrast(READABLE[theme].muted, value) < 4.5)) problems.push(`${label} deixaria o texto difícil de ler. Escolha um tom ${theme === "light" ? "mais claro" : "mais escuro"}.`);
  }
  for (const [key, label] of STATUS) {
    const value = input[key];
    if (isHexColor(value) && contrast("#ffffff", value) < 4.5) problems.push(`${label} é clara demais para texto. Escolha um tom mais escuro.`);
  }
  if (isHexColor(input.loginColor) && contrast("#ffffff", input.loginColor) < 3) problems.push("A cor da tela de entrada é clara demais para o texto do botão. Escolha um tom mais escuro.");
  const login = input.loginBackground;
  if (isHexColor(login) && contrast("#f2f6ff", login) < 7) problems.push("O fundo da tela de entrada precisa ser escuro, porque os textos de lá são claros.");
  return problems;
}

/** Confere o que veio da tela antes de salvar. Devolve a mensagem do problema ou null. */
export function brandInputError(input: Partial<Record<"name" | "shortName" | "tagline" | "color" | BrandText | BrandColor | LoginText, unknown>>) {
  if (clean(input.name, 200).length < 2) return "Informe o nome do sistema (pelo menos 2 letras).";
  if (clean(input.name, 200).length > BRAND_LIMITS.name) return `O nome pode ter até ${BRAND_LIMITS.name} caracteres.`;
  if (clean(input.shortName, 200).length > BRAND_LIMITS.shortName) return `O nome curto pode ter até ${BRAND_LIMITS.shortName} caracteres.`;
  if (clean(input.tagline, 200).length > BRAND_LIMITS.tagline) return `A frase pode ter até ${BRAND_LIMITS.tagline} caracteres.`;
  if (!isHexColor(input.color)) return "Escolha uma cor válida.";
  for (const key of BRAND_TEXTS) if (clean(input[key], 1000).length > BRAND_LIMITS[key]) return `Um dos textos passou do limite de ${BRAND_LIMITS[key]} caracteres.`;
  for (const key of LOGIN_TEXTS) if (clean(input[key], 1000).length > BRAND_LIMITS[key]) return `Um texto da tela de entrada passou de ${BRAND_LIMITS[key]} caracteres.`;
  const unreadable = contrastProblems(input);
  if (unreadable.length) return unreadable[0];
  const email = clean(input.supportEmail, 200), support = clean(input.supportUrl, 400), site = clean(input.siteUrl, 400);
  if (email && !isEmail(email)) return "O e-mail de suporte não parece válido.";
  if ((support && !isWebUrl(support)) || (site && !isWebUrl(site))) return "Os endereços precisam começar com http:// ou https://.";
  return null;
}

// ----- cores -----
type Rgb = [number, number, number];
const hexToRgb = (hex: string): Rgb => [1, 3, 5].map((index) => parseInt(hex.slice(index, index + 2), 16) / 255) as Rgb;
const rgbToHex = (rgb: Rgb) => "#" + rgb.map((value) => Math.round(Math.max(0, Math.min(1, value)) * 255).toString(16).padStart(2, "0")).join("");
/** Mistura a cor com outra (amount = quanto da outra entra). */
export const mix = (hex: string, other: string, amount: number) => {
  const a = hexToRgb(hex), b = hexToRgb(other);
  return rgbToHex(a.map((value, index) => value + (b[index] - value) * amount) as Rgb);
};
const channel = (value: number) => (value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
const luminance = (hex: string) => { const [r, g, b] = hexToRgb(hex).map(channel); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
/** Contraste WCAG entre duas cores (1 a 21). */
export const contrast = (a: string, b: string) => { const [x, y] = [luminance(a), luminance(b)].sort((m, n) => n - m); return (x + 0.05) / (y + 0.05); };

function rgbToHsl([r, g, b]: Rgb): Rgb {
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}
function hslToHex([h, s, l]: Rgb) {
  const f = (n: number) => { const k = (n + h * 12) % 12; const a = s * Math.min(l, 1 - l); return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)); };
  return rgbToHex([f(0), f(8), f(4)]);
}
/** Mesma conta do gerador do tema escuro: fundos claros escurecem, textos coloridos clareiam um pouco. */
function darkVariant(hex: string, asText: boolean) {
  const [h, s, l] = rgbToHsl(hexToRgb(hex));
  if (l >= 0.8) return hslToHex([s < 0.15 ? 0.6 : h, s < 0.15 ? 0.22 : Math.min(s, 0.45), 0.13 + (1 - l) * 1.1]);
  if (asText && l < 0.6) return hslToHex([h, s, Math.min(0.75, l + 0.22)]);
  return hex;
}

const WHITE = "#ffffff";
const INK = "#101828";
const DARK_SURFACE = "#1a2028";

/** Escurece (ou clareia) aos poucos até ter contraste suficiente contra o fundo. */
function readableOn(hex: string, background: string, target: number, toward: string) {
  let value = hex;
  for (let step = 0; step < 20 && contrast(value, background) < target; step += 1) value = mix(value, toward, 0.08);
  return value;
}

export type BrandPalette = { light: Record<string, string>; dark: Record<string, string> };

/** Todos os tokens da marca a partir de uma cor. */
export function brandPalette(color: string): BrandPalette {
  const brand = isHexColor(color) ? color.toLowerCase() : DEFAULT_BRAND_COLOR;
  const hover = mix(brand, "#000000", 0.18);
  const text = readableOn(hover, WHITE, 4.5, "#000000");
  const light = {
    "--brand": brand,
    "--brand-hover": hover,
    "--brand-text": text,
    "--brand-soft": mix(brand, WHITE, 0.92),
    "--brand-softer": mix(brand, WHITE, 0.95),
    "--brand-muted": mix(brand, WHITE, 0.83),
    "--brand-border": mix(brand, WHITE, 0.5),
    // Texto em cima da cor: branco, ou escuro quando a cor é clara demais para branco.
    "--on-brand": contrast(WHITE, brand) >= 3 ? WHITE : INK,
    // Usados no menu lateral e no login, que são escuros nos dois temas.
    "--brand-ink": text,
    "--brand-on-dark": mix(brand, WHITE, 0.83),
    "--brand-deep": mix(brand, "#0b1220", 0.62),
  };
  const dark = {
    "--brand-text": readableOn(darkVariant(text, true), DARK_SURFACE, 4.5, WHITE),
    "--brand-soft": darkVariant(light["--brand-soft"], false),
    "--brand-softer": darkVariant(light["--brand-softer"], false),
    "--brand-muted": darkVariant(light["--brand-muted"], false),
  };
  return { light, dark };
}

/** CSS que aplica a marca por cima do padrão (vazio quando a cor é a padrão: o visual fica idêntico ao original). */
export function brandCss(color: string) {
  if (!isHexColor(color) || color.toLowerCase() === DEFAULT_BRAND_COLOR) return "";
  const { light, dark } = brandPalette(color);
  const block = (values: Record<string, string>) => Object.entries(values).map(([key, value]) => `${key}:${value}`).join(";");
  // Seletores um pouco mais fortes que os do globals.css e do dark-theme.css, para valerem em qualquer ordem.
  return `html:root{${block(light)}}html[data-theme="dark"]:root{${block(dark)}}`;
}

/** Cor da marca mais as escolhas de aparência. Tudo no padrão = nenhum CSS. */
export function themeCss(brand: Pick<Brand, "color" | "bgLight" | "surfaceLight" | "bgDark" | "surfaceDark" | "successColor" | "warningColor" | "dangerColor" | "fontBody" | "fontTitle" | "radius">) {
  const base = "html:root[data-skin][data-compose]";
  const light: string[] = [], dark: string[] = [], both: string[] = [];
  if (brand.bgLight) light.push(`--canvas:${brand.bgLight}`);
  if (brand.surfaceLight) light.push(`--surface:${brand.surfaceLight}`, `--surface-alt:${mix(brand.surfaceLight, "#000000", 0.03)}`, `--surface-sunken:${mix(brand.surfaceLight, "#000000", 0.06)}`);
  if (brand.bgDark) dark.push(`--canvas:${brand.bgDark}`);
  if (brand.surfaceDark) dark.push(`--surface:${brand.surfaceDark}`, `--surface-alt:${mix(brand.surfaceDark, "#ffffff", 0.03)}`, `--surface-sunken:${mix(brand.surfaceDark, "#ffffff", 0.05)}`);
  for (const [name, value] of [["success", brand.successColor], ["warning", brand.warningColor], ["danger", brand.dangerColor]] as const) {
    if (!value) continue;
    light.push(`--${name}-text:${value}`, `--${name}-solid:${value}`, `--${name}-soft:${mix(value, "#ffffff", 0.92)}`);
    dark.push(`--${name}-text:${readableOn(value, DARK_SURFACE, 4.5, "#ffffff")}`, `--${name}-solid:${value}`, `--${name}-soft:${mix(value, "#0b1220", 0.8)}`);
  }
  if (brand.radius === "square") both.push("--radius-sm:2px", "--radius:3px", "--radius-md:4px", "--radius-lg:4px", "--radius-xl:6px", "--studio-radius:8px");
  if (brand.radius === "round") both.push("--radius-sm:12px", "--radius:14px", "--radius-md:18px", "--radius-lg:20px", "--radius-xl:26px", "--studio-radius:32px");
  if (brand.fontTitle !== DEFAULT_BRAND.fontTitle) both.push(`--font-display:${FONTS[brand.fontTitle].css}`);
  const cards = ".content :is(.report-card,.client-section,.client-head,.schedule-team-card,.schedule-week,.hub-card,.hub-tasks,.stat-card,.insight-card,.person-card,.team-card,.kb-card,.admin-backup,.help-article,.help-index,.clients-list,.task-row,.ticket-row,.project-entry,.team-row,.task-column,.board-column,.empty-state,.panel-indicator,.studio-focus,.studio-card,.studio-chart,.studio-mini,.studio-day,.standup-card,.notice-board,.team-wall,.ticket-stats>*,.leadership-tiles>*,.stats-grid>*)";
  const corner = brand.radius === "square" ? { card: "6px", control: "4px" } : brand.radius === "round" ? { card: "32px", control: "999px" } : null;
  const shapes = corner ? `${base} ${cards},${base} .modal,${base} .task-drawer{border-radius:${corner.card}}${base} .content :is(.primary-button,.secondary-button,.tasks-search,.search,input:not([type=checkbox]):not([type=radio]),select,.tasks-scope,.tasks-scope>button,.panel-tabs,.panel-tabs>button,.section-tabs,.section-tabs>button),${base} .topbar :is(.topbar-search,.create-menu-button,.data-tools-button){border-radius:${corner.control}}` : "";
  const blocks = [
    shapes,
    both.length ? `${base}{${both.join(";")}}` : "",
    light.length ? `${base}:not([data-theme="dark"]){${light.join(";")}}` : "",
    dark.length ? `${base}[data-theme="dark"]{${dark.join(";")}}` : "",
    brand.fontBody !== DEFAULT_BRAND.fontBody ? `${base} body,${base} body :is(button,input,select,textarea){font-family:${FONTS[brand.fontBody].css}}` : "",
  ];
  return brandCss(brand.color) + blocks.join("");
}

/** Endereço público do logo (o login precisa dele antes de alguém entrar). */
export const brandLogoUrl = (brand: Pick<Brand, "logoKey" | "updatedAt">) => (brand.logoKey ? `/api/brand?logo=1&v=${encodeURIComponent(brand.logoKey.slice(12, 20))}` : null);

/** Ícone de instalar gerado do logo (512 ou 192), ou null para os ícones padrão. */
export const brandIconUrl = (brand: Pick<Brand, "iconKey" | "iconSmallKey">, size: 512 | 192) => {
  const key = size === 512 ? brand.iconKey : brand.iconSmallKey;
  return key ? `/api/brand?icon=${size}&v=${encodeURIComponent(key.slice(12, 20))}` : null;
};

/* ---- O que vai para as telas ---- */

const fileUrl = (query: string, key: string | null) => (key ? `/api/brand?${query}&v=${encodeURIComponent(key.slice(12, 20))}` : null);

/** A marca publicada, sem as chaves do armazenamento: é o que o login recebe antes de alguém entrar. */
export function toPublicBrand(brand: Brand) {
  const { name, shortName, tagline, color, updatedAt, tradeName, description, supportEmail, supportPhone, supportUrl, siteUrl, footerText, poweredBy } = brand;
  const { bgLight, surfaceLight, bgDark, surfaceDark, successColor, warningColor, dangerColor, fontBody, fontTitle, radius, loginColor, loginBackground, loginTitle, loginHighlight, loginText, loginNote, loginLamp, loginSerif } = brand;
  return {
    name, shortName, tagline, color, updatedAt, tradeName, description, supportEmail, supportPhone, supportUrl, siteUrl, footerText, poweredBy,
    bgLight, surfaceLight, bgDark, surfaceDark, successColor, warningColor, dangerColor, fontBody, fontTitle, radius, loginColor, loginBackground, loginTitle, loginHighlight, loginText, loginNote, loginLamp, loginSerif,
    loginImageUrl: fileUrl("login=1", brand.loginImageKey),
    logoUrl: brandLogoUrl(brand), logoDarkUrl: fileUrl("logo=dark", brand.logoDarkKey), faviconUrl: fileUrl("favicon=1", brand.faviconKey),
  };
}

/* ---- Rascunho e versões ---- */

export type BrandVersion = { id: string; at: string; by: string; brand: Brand };
export const MAX_VERSIONS = 10;

export function parseVersions(raw: string | null | undefined): BrandVersion[] {
  try {
    const list = JSON.parse(raw || "[]") as Partial<BrandVersion>[];
    return list.filter((entry) => entry && typeof entry.id === "string").slice(0, MAX_VERSIONS)
      .map((entry) => ({ id: entry.id!, at: String(entry.at ?? ""), by: String(entry.by ?? ""), brand: parseBrand(JSON.stringify(entry.brand ?? {})) }));
  } catch {
    return [];
  }
}

/** Arquivos que ainda são usados pela marca publicada, pelo rascunho ou por alguma versão guardada. */
export function brandFiles(brands: readonly (Brand | null)[]) {
  return new Set(brands.flatMap((brand) => (brand ? [brand.logoKey, brand.logoDarkKey, brand.faviconKey, brand.loginImageKey, brand.iconKey, brand.iconSmallKey] : [])).filter((key): key is string => key !== null));
}

/** Campos com nomes de tela, para o histórico e para comparar rascunho com o publicado. */
export function brandValues(brand: Brand) {
  return {
    Nome: brand.name, "Nome curto": brand.shortName, Frase: brand.tagline, Cor: brand.color, "Nome comercial": brand.tradeName, "Descrição": brand.description,
    "E-mail de suporte": brand.supportEmail, "Telefone de suporte": brand.supportPhone, "Página de suporte": brand.supportUrl, Site: brand.siteUrl, "Rodapé": brand.footerText,
    "Feito com Portal da Equipe": brand.poweredBy, Logo: brand.logoKey ? brand.logoKey.slice(12, 20) : "", "Logo para fundo escuro": brand.logoDarkKey ? brand.logoDarkKey.slice(12, 20) : "",
    "Ícone da aba": brand.faviconKey ? brand.faviconKey.slice(12, 20) : "",
    "Fundo (claro)": brand.bgLight, "Cartões (claro)": brand.surfaceLight, "Fundo (escuro)": brand.bgDark, "Cartões (escuro)": brand.surfaceDark,
    "Cor de sucesso": brand.successColor, "Cor de alerta": brand.warningColor, "Cor de erro": brand.dangerColor,
    "Fonte do texto": FONTS[brand.fontBody].label, "Fonte dos títulos": FONTS[brand.fontTitle].label, Cantos: RADII[brand.radius],
    "Entrada: cor": brand.loginColor, "Entrada: fundo": brand.loginBackground, "Entrada: imagem": brand.loginImageKey ? brand.loginImageKey.slice(12, 20) : "",
    "Entrada: título": brand.loginTitle, "Entrada: destaque": brand.loginHighlight, "Entrada: texto": brand.loginText, "Entrada: aviso": brand.loginNote,
    "Entrada: abajur": brand.loginLamp, "Entrada: título serifado": brand.loginSerif,
  };
}
