// Fundo das conversas do chat, escolhido por cada pessoa: um dos fundos prontos ou uma foto própria.
// Regras puras e testadas; a escolha fica no navegador (localStorage) e vale para o chat e o painel lateral.

export const CHAT_WALLPAPER_KEY = "portal.chat.wallpaper";
export const CHAT_WALLPAPER_EVENT = "portal:chat-wallpaper";

export const wallpaperPresets = [
  { id: "listras", label: "Padrão" },
  { id: "liso", label: "Liso" },
  { id: "pontos", label: "Pontos" },
  { id: "traco", label: "Traço" },
  { id: "degrade", label: "Degradê" },
  { id: "natal", label: "Natal" },
] as const;
export type WallpaperPreset = (typeof wallpaperPresets)[number]["id"];

/** Fundos que só aparecem para escolher durante o Natal. Quem já escolheu continua com ele salvo; fora do período ele se mostra como o Padrão. */
export const SEASONAL_WALLPAPERS: readonly WallpaperPreset[] = ["natal"];

/** Fundos da janela de escolha. No período do tema o Natal é o padrão: vem primeiro e ocupa o lugar do "Padrão". Fora dele, o Natal não aparece. */
export function pickerPresets(seasonOn: boolean) {
  if (!seasonOn) return wallpaperPresets.filter((preset) => !SEASONAL_WALLPAPERS.includes(preset.id));
  return wallpaperPresets.filter((preset) => preset.id !== "listras").sort((a, b) => Number(b.id === "natal") - Number(a.id === "natal"));
}

/** O fundo pronto `id` é o que está valendo? No período, quem está no "Padrão" está vendo o Natal. */
export function isPresetOn(wallpaper: ChatWallpaper, id: WallpaperPreset, seasonOn: boolean) {
  if (wallpaper.kind !== "preset") return false;
  return (seasonOn && wallpaper.id === "listras" ? "natal" : wallpaper.id) === id;
}

/** Quanto a cor do chat cobre a foto (em %): mais alto = foto mais suave e texto mais fácil de ler. */
export const PHOTO_VEIL_MIN = 50;
export const PHOTO_VEIL_MAX = 90;
export const PHOTO_VEIL_DEFAULT = 75;

export type ChatWallpaper = { kind: "preset"; id: WallpaperPreset } | { kind: "photo"; url: string; veil: number };
export const DEFAULT_WALLPAPER: ChatWallpaper = { kind: "preset", id: "listras" };

/** Só fotos guardadas pelo próprio Portal (nada de endereço de outro site). */
export function isChatPhotoUrl(url: unknown): url is string {
  return typeof url === "string" && /^\/api\/media\?key=media(%2F|\/)chat(%2F|\/)[\w-]+\.(png|jpg|gif|webp)$/i.test(url);
}

export const clampVeil = (value: unknown) => {
  const number = Math.round(Number(value));
  return Number.isFinite(number) ? Math.min(PHOTO_VEIL_MAX, Math.max(PHOTO_VEIL_MIN, number)) : PHOTO_VEIL_DEFAULT;
};

/** Lê o que ficou guardado; qualquer coisa estranha volta ao fundo padrão. */
export function parseWallpaper(raw: string | null | undefined): ChatWallpaper {
  if (!raw) return DEFAULT_WALLPAPER;
  try {
    const value = JSON.parse(raw) as Record<string, unknown>;
    if (value.kind === "preset" && wallpaperPresets.some((preset) => preset.id === value.id)) return { kind: "preset", id: value.id as WallpaperPreset };
    if (value.kind === "photo" && isChatPhotoUrl(value.url)) return { kind: "photo", url: value.url, veil: clampVeil(value.veil) };
  } catch { /* volta ao padrão */ }
  return DEFAULT_WALLPAPER;
}

/** Estilo da área das mensagens: a foto fica atrás de um véu na cor do chat, para o texto continuar legível. */
export function wallpaperStyle(wallpaper: ChatWallpaper): Record<string, string> | undefined {
  if (wallpaper.kind !== "photo") return undefined;
  const veil = `color-mix(in srgb, var(--cv-canvas) ${clampVeil(wallpaper.veil)}%, transparent)`;
  return { backgroundImage: `linear-gradient(${veil}, ${veil}), url("${wallpaper.url}")`, backgroundSize: "cover", backgroundPosition: "center" };
}
