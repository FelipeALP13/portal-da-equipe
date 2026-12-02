export const MIN_PASSWORD_LENGTH = 8;

const commonPasswords = new Set([
  "12345678",
  "password",
  "senha123",
  "admin123",
  "qwerty123",
  "123456789",
]);

export function normalizeUsername(value: string) {
  return value.trim().toLocaleLowerCase("pt-BR").replace(/\s+/g, "");
}

export function passwordPolicyError(value: string) {
  if (value.length < MIN_PASSWORD_LENGTH) return `A senha precisa ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`;
  if (!/[a-zA-ZÀ-ÿ]/.test(value) || !/\d/.test(value)) return "A senha precisa combinar letras e números.";
  if (commonPasswords.has(value.toLocaleLowerCase("pt-BR"))) return "Escolha uma senha menos comum.";
  return null;
}

export function validatePassword(value: string) {
  return passwordPolicyError(value) === null;
}

export const MIN_SETUP_TOKEN_LENGTH = 24;

/** Compara dois segredos pelo resumo (tempo igual, sem revelar onde diferem). */
async function sameSecret(given: string, expected: string) {
  const digest = async (value: string) => new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  const [a, b] = await Promise.all([digest(given), digest(expected)]);
  let diff = 0;
  for (let index = 0; index < a.length; index += 1) diff |= a[index] ^ b[index];
  return diff === 0;
}

/**
 * Quem pode criar o primeiro administrador: no computador de desenvolvimento, qualquer um; no Portal publicado,
 * só quem tem o código de instalação (SETUP_TOKEN, 24+ caracteres). Nada que o navegador mande em cabeçalho
 * conta: cabeçalho qualquer pessoa inventa.
 */
export async function setupAllowed({ devLocal, expected, given }: { devLocal: boolean; expected: string; given: string }) {
  if (devLocal) return true;
  return expected.length >= MIN_SETUP_TOKEN_LENGTH && Boolean(given) && sameSecret(given, expected);
}
