// Fontes da base de conhecimento (texto e links): regras puras, testadas, usadas no servidor e nas telas.
// Sem imports de execução de outros arquivos (os testes rodam direto no Node).

export const KB_SOURCE_TYPES = { text: "Texto", link: "Link", pdf: "PDF", md: "Markdown" } as const;
export type KbSourceType = keyof typeof KB_SOURCE_TYPES;
export const KB_STATUSES = { ready: "Pronto", processing: "Processando", failed: "Não processado" } as const;
export type KbStatus = keyof typeof KB_STATUSES;
export const KB_VISIBILITY = { all: "Toda a equipe", teams: "Só os times escolhidos" } as const;
export type KbVisibility = keyof typeof KB_VISIBILITY;
export const isKbVisibility = (value: unknown): value is KbVisibility => value === "all" || value === "teams";

export const KB_LIMITS = { description: 300, category: 40, url: 500, versions: 20, page: 100000 };

/** Quem lê: administrador, quem criou, ou quem é de um time autorizado (artigo "Toda a equipe" qualquer um). */
export function canReadArticle(viewer: { id: number; role: string; teamIds: readonly number[] }, article: { visibility: KbVisibility; createdById: number | null }, allowedTeamIds: readonly number[]) {
  if (article.visibility === "all" || viewer.role === "admin" || article.createdById === viewer.id) return true;
  return allowedTeamIds.some((id) => viewer.teamIds.includes(id));
}

export const hostOf = (value: string) => { try { return new URL(value).hostname.replace(/^www\./, ""); } catch { return ""; } };

/* ---- Páginas da internet ---- */

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", ndash: "–", mdash: "—", hellip: "…", laquo: "«", raquo: "»" };
const MARKS: Record<string, string> = { acute: "́", grave: "̀", circ: "̂", tilde: "̃", uml: "̈", cedil: "̧" };
function decode(text: string) {
  return text
    .replace(/&([a-z])(acute|grave|circ|tilde|uml|cedil);/gi, (_, letter: string, mark: string) => (letter + MARKS[mark.toLowerCase()]).normalize("NFC"))
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => String.fromCodePoint(Math.min(parseInt(hex, 16), 0x10ffff)))
    .replace(/&#(\d+);/g, (_, dec: string) => String.fromCodePoint(Math.min(Number(dec), 0x10ffff)))
    .replace(/&([a-z]+);/gi, (whole, name: string) => ENTITIES[name.toLowerCase()] ?? whole);
}

const SKIP = new Set(["script", "style", "noscript", "nav", "footer", "aside", "header", "form", "svg", "iframe", "template", "select", "button", "head"]);
const BLOCK = new Set(["p", "div", "section", "article", "main", "ul", "ol", "table", "tr", "blockquote", "pre", "br", "hr", "dl", "figure", "details"]);
const VOID = new Set(["br", "hr", "img", "input", "meta", "link", "area", "base", "col", "embed", "source", "track", "wbr"]);

/** Título e texto legível de uma página. Passa uma vez pelo HTML, sem executar nada (script e estilo são descartados). */
export function extractPage(html: string) {
  const source = html.slice(0, 600000);
  const title = decode((source.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").replace(/\s+/g, " ")).trim()
    || decode((source.match(/<meta[^>]+property=["']og:title["'][^>]*content=["']([^"']*)["']/i)?.[1] ?? "")).trim();
  // Se a página marca o conteúdo principal, só ele entra (sem menus e rodapés).
  const mainStart = source.search(/<(main|article)\b/i);
  const body = mainStart >= 0 ? source.slice(mainStart) : source;
  const out: string[] = [];
  let skip = 0;
  const stack: string[] = [];
  for (const token of body.match(/<!--[\s\S]*?-->|<[^>]*>|[^<]+/g) ?? []) {
    if (token.startsWith("<!--")) continue;
    if (token[0] !== "<") { if (!skip) out.push(token); continue; }
    const tag = token.match(/^<\s*(\/?)\s*([a-z][a-z0-9]*)/i);
    if (!tag) continue;
    const name = tag[2].toLowerCase();
    const closing = tag[1] === "/";
    if (SKIP.has(name)) {
      if (closing) { if (skip) { const at = stack.lastIndexOf(name); if (at >= 0) { stack.length = at; skip = stack.filter((entry) => SKIP.has(entry)).length; } } }
      else if (!token.endsWith("/>") && !VOID.has(name)) { stack.push(name); skip += 1; }
      continue;
    }
    if (skip) continue;
    if (/^h[1-6]$/.test(name)) out.push(closing ? "\n" : `\n\n${"#".repeat(Math.min(Number(name[1]) + 0, 3))} `);
    else if (name === "li") out.push(closing ? "" : "\n- ");
    else if (name === "td" || name === "th") out.push(closing ? " | " : "");
    else if (BLOCK.has(name)) out.push("\n");
  }
  const text = decode(out.join(""))
    .replace(/[ \t\f\v ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return { title: title.slice(0, 200), text: text.slice(0, KB_LIMITS.page), truncated: text.length > KB_LIMITS.page };
}

/** Mensagem para quem tentou importar uma página que não pôde ser lida. O Portal nunca tenta contornar login ou bloqueio. */
export function linkProblem(status: number, contentType: string) {
  if (status === 401 || status === 403) return "A página exige login ou bloqueia a leitura automática. O Portal não tenta contornar: copie o texto e cadastre como artigo.";
  if (status === 404 || status === 410) return "A página não existe mais (erro 404).";
  if (status === 429) return "O site pediu para esperar antes de nova leitura (muitos pedidos). Tente de novo mais tarde.";
  if (status >= 500) return `O site respondeu com erro (${status}). Tente de novo mais tarde.`;
  if (status && status !== 200) return `O site respondeu ${status} e a página não pôde ser lida.`;
  if (contentType && !/^(text\/html|application\/xhtml\+xml|text\/plain)/i.test(contentType)) return `O endereço não é uma página de texto (${contentType.split(";")[0]}). Para PDF, use o envio de arquivo.`;
  return "";
}

/** Texto sem aproveitamento (página que só monta o conteúdo com script) não vira artigo "pronto". */
export const MIN_PAGE_TEXT = 80;
export const EMPTY_PAGE_MESSAGE = "A página não tem texto que o Portal consiga ler (ela monta o conteúdo no navegador). Copie o texto e cadastre como artigo.";
