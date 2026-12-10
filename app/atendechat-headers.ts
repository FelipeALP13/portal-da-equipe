// Cabeçalhos de segurança do Portal que dependem de o AtendeChat poder aparecer dentro dele (entrega 3.2).
// Regras puras (sem banco e sem rede): usadas pelo Worker, pelo next.config e pelos testes, para os dois lugares
// nunca divergirem (duas políticas de conteúdo valem pela mais restritiva).

/** Origem do AtendeChat (`http(s)://host[:porta]`, sem caminho, usuário ou senha). Vazio se não for uma origem válida. */
export function frameOrigin(value: unknown): string {
  try {
    const url = new URL(String(value ?? ""));
    if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password) return "";
    return url.origin;
  } catch {
    return "";
  }
}

/** O endereço salvo pelo administrador só pode ser embutido se a origem dele for a permitida no ambiente. */
export function frameUrlAllowed(savedUrl: string, allowedOrigin: string): boolean {
  const allowed = frameOrigin(allowedOrigin);
  return Boolean(allowed) && frameOrigin(savedUrl) === allowed;
}

/**
 * Política de conteúdo do Worker (a de segurança básica). O Portal continua sem poder ser embutido (`frame-ancestors 'none'`);
 * só ganha `frame-src` para a origem do AtendeChat, quando configurada.
 */
export function workerCsp(origin: string): string {
  return `frame-ancestors 'none'; object-src 'none'; base-uri 'self'${origin ? `; frame-src ${origin}` : ""}`;
}

/**
 * Política de conteúdo final: a que já veio na resposta (a do `next.config.ts`, com `default-src 'self'`) ganha `frame-src` só
 * para a origem do AtendeChat, no próprio Worker e em tempo de execução (nenhuma variável de build). Sem política, vale a básica.
 * Quem já traz `frame-src` não é alterado.
 */
export function withFrameSrc(existing: string | null, origin: string): string {
  if (!existing) return workerCsp(origin);
  if (!origin || /(^|;)\s*frame-src\b/i.test(existing)) return existing;
  return `${existing.replace(/;\s*$/, "")}; frame-src ${origin}`;
}

/**
 * Câmera, microfone e cópia para a área de transferência: do Portal e, quando configurado, da moldura do AtendeChat
 * (voz e anexos). Sem origem configurada, só o Portal, como sempre foi.
 */
export function permissionsPolicy(origin: string): string {
  const to = (name: string) => (origin ? `${name}=(self "${origin}")` : `${name}=(self)`);
  return `${to("camera")}, ${to("microphone")}, display-capture=(self), geolocation=(), payment=()${origin ? `, clipboard-write=(self "${origin}")` : ""}`;
}

/** Atributo `allow` do iframe: só o que o AtendeChat usa e só para a origem dele. */
export const frameAllow = (origin: string): string => (origin ? `microphone ${origin}; camera ${origin}; clipboard-write ${origin}` : "");

/** Restrições do iframe. Sem `allow-top-navigation`: a moldura nunca navega a janela do Portal. */
export const FRAME_SANDBOX = "allow-scripts allow-same-origin allow-forms allow-popups-to-escape-sandbox";
