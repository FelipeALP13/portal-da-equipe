// Catálogo de sistemas (tela Sistemas): regras puras, testadas, usadas no servidor e na tela.

export const SYSTEM_KINDS = { use: "A equipe usa", support: "A equipe atende" } as const;
export type SystemKind = keyof typeof SYSTEM_KINDS;
export const isSystemKind = (value: unknown): value is SystemKind => typeof value === "string" && Object.hasOwn(SYSTEM_KINDS, value);

export const SYSTEM_LIMITS = { name: 80, description: 300, url: 500, category: 40, ownerName: 80, username: 120, password: 200 };

export type SystemEntry = {
  id: number; name: string; description: string; url: string; category: string; kind: SystemKind; ownerName: string; ownerTeamId: number | null;
  active: boolean; iconUrl: string | null;
  /** Times que veem o usuário e a senha (além dos administradores). */
  teamIds: number[];
  canSeeLogin: boolean; username: string | null; hasPassword: boolean;
};

/**
 * O Portal só abre o endereço no navegador da pessoa (não acessa o sistema), então endereço da rede interna
 * vale. Só http e https, e sem usuário ou senha dentro do endereço.
 */
export function systemLinkError(value: string) {
  if (!value) return "Informe o endereço do sistema.";
  let url: URL;
  try { url = new URL(value); } catch { return "Informe o endereço completo, começando com http:// ou https://."; }
  if (url.protocol !== "http:" && url.protocol !== "https:") return "O endereço precisa começar com http:// ou https://.";
  if (url.username || url.password) return "Não coloque usuário ou senha dentro do endereço; use os campos próprios.";
  return null;
}

/** Usuário e senha: administradores e os times autorizados; "Somente leitura" nunca. */
export const canSeeSystemLogin = (viewer: { role: string; teamIds: readonly number[] }, allowedTeamIds: readonly number[]) =>
  viewer.role !== "viewer" && (viewer.role === "admin" || allowedTeamIds.some((id) => viewer.teamIds.includes(id)));

const fold = (value: string) => value.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR");

export type SystemFilters = { search: string; category: string; kind: "" | SystemKind; inactive: boolean };

export function filterSystems<T extends Pick<SystemEntry, "name" | "description" | "category" | "ownerName" | "url" | "kind" | "active">>(list: readonly T[], filters: SystemFilters) {
  const query = fold(filters.search.trim());
  return list.filter((entry) =>
    (filters.inactive || entry.active)
    && (!filters.category || entry.category === filters.category)
    && (!filters.kind || entry.kind === filters.kind)
    && (!query || fold(`${entry.name} ${entry.description} ${entry.category} ${entry.ownerName} ${entry.url}`).includes(query)));
}
