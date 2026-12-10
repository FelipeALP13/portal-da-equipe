// Leitura do texto de um PDF no navegador (o servidor gratuito não tem tempo de processamento para isso).
// Carrega o pdf.js só quando alguém escolhe um arquivo, e nada do PDF sai do computador antes de o usuário salvar.
import { PDF_LIMITS } from "./kb-pdf";

export type PdfRead = { pages: string[]; pageCount: number };

/** O pdf.js pronto para uso. Sem arquivo de worker separado: o próprio pacote roda na página, igual no desenvolvimento
 *  e na versão publicada (nada de arquivo extra para a política de segurança de conteúdo). */
export async function loadPdfjs() {
  const pdfjs = await import("pdfjs-dist");
  const globals = globalThis as { pdfjsWorker?: unknown };
  if (!globals.pdfjsWorker) globals.pdfjsWorker = await import("pdfjs-dist/build/pdf.worker.min.mjs");
  return pdfjs;
}

export async function readPdfText(file: File, onProgress?: (done: number, total: number) => void): Promise<PdfRead> {
  const pdfjs = await loadPdfjs();
  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({ data, enableXfa: false, stopAtErrors: false });
  let document;
  try {
    document = await task.promise;
  } catch (error) {
    const name = error instanceof Error ? error.name : "";
    console.error("Leitura do PDF falhou", error);
    if (name === "PasswordException") throw new Error("O PDF tem senha. Remova a senha e envie de novo: o Portal não guarda nem tenta abrir arquivos protegidos.");
    if (name === "InvalidPDFException" || name === "FormatError") throw new Error("O arquivo não é um PDF válido ou está corrompido.");
    throw new Error("Não foi possível ler o PDF.");
  }
  try {
    const pageCount = document.numPages;
    if (pageCount > PDF_LIMITS.pages) throw new Error(`O PDF tem ${pageCount} páginas; o limite é ${PDF_LIMITS.pages}.`);
    const pages: string[] = [];
    let size = 0;
    for (let number = 1; number <= pageCount; number++) {
      const page = await document.getPage(number);
      const content = await page.getTextContent();
      const text = content.items.map((item) => ("str" in item ? item.str + (item.hasEOL ? "\n" : " ") : "")).join("");
      pages.push(text);
      page.cleanup();
      size += text.length;
      onProgress?.(number, pageCount);
      // Já passou do que o Portal guarda: o resto das páginas não precisa ser lido.
      if (size > PDF_LIMITS.text * 2) { for (let rest = number + 1; rest <= pageCount; rest++) pages.push(""); break; }
    }
    return { pages, pageCount };
  } finally {
    await task.destroy();
  }
}
