// Arquivo Markdown (.md) na base de conhecimento: regras puras (validação, leitura do texto, título).
// O texto do arquivo vira o texto do artigo; o arquivo em si não é guardado (o artigo guarda as versões).

export const MD_LIMITS = { bytes: 300 * 1024, text: 100000 };

export const isMarkdownName = (name: string) => /\.(md|markdown)$/i.test(name);

/** Mensagem para o que o servidor recusa antes de ler. Vazio = pode seguir. */
export function markdownProblem(input: { name: string; size: number }) {
  if (!isMarkdownName(input.name)) return "Envie um arquivo Markdown (.md).";
  if (input.size <= 0) return "O arquivo está vazio.";
  if (input.size > MD_LIMITS.bytes) return `O arquivo Markdown pode ter até ${MD_LIMITS.bytes / 1024} KB.`;
  return "";
}

/** Lê os bytes como texto UTF-8. Arquivo binário ou em outra codificação é recusado em vez de virar lixo na base. */
export function decodeMarkdown(bytes: Uint8Array): { text: string; truncated: boolean } | { error: string } {
  if (bytes.includes(0)) return { error: "O arquivo parece binário, não um texto Markdown." };
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return { error: "O arquivo não está em UTF-8. Salve-o como UTF-8 e envie de novo." };
  }
  text = text.replace(/^﻿/, "").replace(/\r\n?/g, "\n").replace(/[\u0001-\u0008\u000b\u000c\u000e-\u001f]/g, " ").replace(/\n{4,}/g, "\n\n\n").trim();
  if (text.length < 10) return { error: "O arquivo tem pouco texto: escreva pelo menos uma frase." };
  return { text: text.slice(0, MD_LIMITS.text), truncated: text.length > MD_LIMITS.text };
}

/** Título do artigo: `title:` do cabeçalho do arquivo, o primeiro título (# ...) ou o nome do arquivo. */
export function markdownTitle(text: string, fileName: string) {
  const front = text.match(/^---\n([\s\S]*?)\n---(?:\n|$)/);
  const fromFront = front?.[1].match(/^title:\s*["']?(.+?)["']?\s*$/im)?.[1];
  const heading = text.split("\n").find((line) => /^#{1,3}\s+\S/.test(line))?.replace(/^#{1,3}\s+/, "").replace(/[*`]/g, "");
  const name = fileName.split(/[\\/]/).pop()?.replace(/\.(md|markdown)$/i, "").replace(/[-_]+/g, " ").trim();
  return (fromFront || heading || name || "Documento Markdown").replace(/\s+/g, " ").trim();
}

export const TRUNCATED_MD_MESSAGE = "O arquivo era longo: o texto foi cortado no limite do Portal.";
