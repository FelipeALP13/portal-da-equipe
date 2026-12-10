// PDF na base de conhecimento: regras puras (validação, texto por página, mensagens). O texto é extraído no navegador;
// o servidor só confere o arquivo e guarda, porque o plano gratuito da Cloudflare dá poucos milissegundos de processamento.

export const PDF_LIMITS = { bytes: 10 * 1024 * 1024, pages: 300, text: 100000, name: 120 };
export const PDF_BODY_LIMIT = PDF_LIMITS.text;
const PAGE_MARK = /^=== Página (\d+) ===$/;

/** O arquivo começa como um PDF de verdade (nome e tipo declarados não bastam). */
export function isPdfBytes(bytes: Uint8Array) {
  const head = String.fromCharCode(...bytes.slice(0, 1024));
  return head.includes("%PDF-");
}

/** Nome seguro para mostrar e baixar: sem caminho, sem caracteres de controle, termina em .pdf. */
export function pdfFileName(value: unknown) {
  const base = String(value ?? "").split(/[\\/]/).pop() ?? "";
  const clean = base.replace(/[\u0000-\u001f"<>:*?|]/g, " ").replace(/\s+/g, " ").trim().slice(0, PDF_LIMITS.name);
  const name = clean || "documento.pdf";
  return /\.pdf$/i.test(name) ? name : `${name}.pdf`;
}

const cleanPage = (text: string) => text.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, " ").replace(/[ \t\u00a0]+/g, " ").replace(/ *\n */g, "\n").replace(/\n{3,}/g, "\n\n").trim();

/** Junta as páginas num texto só, com marcador de página, até o limite. Páginas sem texto não entram. */
export function buildPdfBody(pages: readonly string[]) {
  const parts: string[] = [];
  let size = 0;
  let truncated = false;
  let withText = 0;
  for (let index = 0; index < pages.length; index++) {
    const text = cleanPage(String(pages[index] ?? ""));
    if (!text) continue;
    withText += 1;
    const block = `=== Página ${index + 1} ===\n${text}`;
    if (size + block.length > PDF_BODY_LIMIT) {
      const room = PDF_BODY_LIMIT - size;
      if (room > 80) parts.push(block.slice(0, room));
      truncated = true;
      break;
    }
    parts.push(block);
    size += block.length + 2;
  }
  return { body: parts.join("\n\n"), truncated, pagesWithText: withText };
}

/** O texto do artigo de PDF dividido por página (para o leitor mostrar e saltar). */
export function splitPdfPages(body: string) {
  const pages: { page: number; text: string }[] = [];
  for (const line of body.split("\n")) {
    const mark = line.match(PAGE_MARK);
    if (mark) pages.push({ page: Number(mark[1]), text: "" });
    else if (pages.length) pages[pages.length - 1].text += (pages[pages.length - 1].text ? "\n" : "") + line;
  }
  return pages.map((entry) => ({ page: entry.page, text: entry.text.trim() }));
}

/** O texto sem os marcadores de página (para resumos e buscas visuais). */
export const stripPageMarks = (body: string) => body.split("\n").filter((line) => !PAGE_MARK.test(line)).join("\n");

export const SCANNED_PDF_MESSAGE = "O PDF não tem texto selecionável (parece digitalizado). O arquivo foi guardado e dá para baixar, mas o Portal ainda não lê imagens (OCR), então a IA e a busca não o enxergam.";
export const TRUNCATED_PDF_MESSAGE = "O PDF era longo: o texto foi cortado no limite do Portal.";

/** Mensagem para o que o servidor recusa antes de guardar. Vazio = pode seguir. */
export function pdfProblem(input: { name: string; type: string; size: number; bytes: Uint8Array }) {
  if (!/\.pdf$/i.test(input.name) && input.type !== "application/pdf") return "Envie um arquivo PDF ou Markdown (.md).";
  if (input.size <= 0) return "O arquivo está vazio.";
  if (input.size > PDF_LIMITS.bytes) return `O PDF pode ter até ${PDF_LIMITS.bytes / 1024 / 1024} MB.`;
  if (!isPdfBytes(input.bytes)) return "O conteúdo do arquivo não é um PDF válido.";
  return "";
}
