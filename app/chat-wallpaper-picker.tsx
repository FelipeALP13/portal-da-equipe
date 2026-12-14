"use client";

// Escolha do fundo das conversas: fundos prontos ou uma foto própria (com véu ajustável para manter a leitura).
import { useEffect, useRef, useState } from "react";
import ImagePlus from "lucide-react/icons/image-plus";
import X from "lucide-react/icons/x";
import { seasonCycleId } from "./season";
import { useSeason } from "./use-season";
import { CHAT_WALLPAPER_EVENT, CHAT_WALLPAPER_KEY, DEFAULT_WALLPAPER, PHOTO_VEIL_DEFAULT, PHOTO_VEIL_MAX, PHOTO_VEIL_MIN, clampVeil, parseWallpaper, CHAT_WALLPAPER_SEASON_KEY, SEASONAL_WALLPAPERS, effectiveWallpaper, parseSeasonWallpaper, wallpaperPresets, wallpaperStyle, type SeasonWallpaper, type ChatWallpaper } from "./chat-wallpaper";

function readStored() { try { return parseWallpaper(window.localStorage.getItem(CHAT_WALLPAPER_KEY)); } catch { return parseWallpaper(null); } }

function readSeason() { try { return parseSeasonWallpaper(window.localStorage.getItem(CHAT_WALLPAPER_SEASON_KEY)); } catch { return null; } }

/** Fundo escolhido, igual em todas as conversas abertas (chat e painel lateral). */
function storeLocal(next: ChatWallpaper) {
  try { window.localStorage.setItem(CHAT_WALLPAPER_KEY, JSON.stringify(next)); } catch { /* sem armazenamento: vale até fechar */ }
  window.dispatchEvent(new Event(CHAT_WALLPAPER_EVENT));
}
function storeSeason(next: SeasonWallpaper) {
  try { window.localStorage.setItem(CHAT_WALLPAPER_SEASON_KEY, JSON.stringify(next)); } catch { /* sem armazenamento: vale até fechar */ }
  window.dispatchEvent(new Event(CHAT_WALLPAPER_EVENT));
}

// A escolha fica no servidor (acompanha a pessoa em qualquer aparelho) e numa cópia no navegador, para o
// fundo aparecer na hora. O servidor é lido uma vez por página aberta; salvar espera a pessoa parar de mexer.
let serverLoad: Promise<void> | null = null;
let saveTimer: number | null = null;
function loadFromServer() {
  serverLoad ??= fetch("/api/chat-wallpaper", { cache: "no-store" })
    .then((response) => (response.ok ? response.json() as Promise<{ wallpaper: ChatWallpaper | null; season?: SeasonWallpaper | null }> : { wallpaper: null, season: null }))
    .then(({ wallpaper, season }) => {
      if (season && JSON.stringify(season) !== JSON.stringify(readSeason())) storeSeason(season);
      const local = readStored();
      if (wallpaper && JSON.stringify(wallpaper) !== JSON.stringify(local)) storeLocal(wallpaper);
      // Escolhido antes de existir a cópia no servidor: sobe a escolha deste navegador.
      else if (!wallpaper && JSON.stringify(local) !== JSON.stringify(DEFAULT_WALLPAPER)) saveToServer(local);
    })
    .catch(() => { serverLoad = null; });
  return serverLoad;
}
function saveToServer(next: ChatWallpaper, season?: string) {
  if (saveTimer) window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    saveTimer = null;
    void fetch("/api/chat-wallpaper", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ wallpaper: next, ...(season ? { season } : {}) }) }).catch(() => {});
  }, 600);
}

/**
 * Fundo que vale agora, igual em todas as conversas abertas (chat e painel lateral) e em todos os aparelhos.
 * Devolve também a escolha de sempre, para a foto guardada continuar à mão durante o Natal.
 */
export function useChatWallpaper(): [ChatWallpaper, (next: ChatWallpaper) => void, ChatWallpaper] {
  const [usual, setUsual] = useState<ChatWallpaper>(() => parseWallpaper(null));
  const [chosen, setChosen] = useState<SeasonWallpaper | null>(null);
  const season = useSeason();
  const cycle = season.enabled ? seasonCycleId(season.day) : null;
  useEffect(() => {
    const sync = () => { setUsual(readStored()); setChosen(readSeason()); };
    const first = window.setTimeout(sync, 0);
    void loadFromServer();
    window.addEventListener(CHAT_WALLPAPER_EVENT, sync);
    window.addEventListener("storage", sync);
    return () => { window.clearTimeout(first); window.removeEventListener(CHAT_WALLPAPER_EVENT, sync); window.removeEventListener("storage", sync); };
  }, []);
  const save = (next: ChatWallpaper) => {
    if (cycle) { setChosen({ cycle, wallpaper: next }); storeSeason({ cycle, wallpaper: next }); }
    else { setUsual(next); storeLocal(next); }
    saveToServer(next, cycle ?? undefined);
  };
  return [effectiveWallpaper(usual, chosen, cycle), save, usual];
}

export function ChatWallpaperPicker({ wallpaper, usual, onChange, onClose, upload }: { wallpaper: ChatWallpaper; usual: ChatWallpaper; onChange: (next: ChatWallpaper) => void; onClose: () => void; upload: (file: File) => Promise<{ url: string }> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const photo = wallpaper.kind === "photo" ? wallpaper : null;
  const season = useSeason();
  // Durante o Natal a foto de sempre continua à mão: um clique usa, outro troca.
  const kept = !photo && usual.kind === "photo" ? usual : null;

  async function sendPhoto(file: File | undefined) {
    if (!file) return;
    setBusy(true); setError("");
    try { const { url } = await upload(file); onChange({ kind: "photo", url, veil: photo?.veil ?? PHOTO_VEIL_DEFAULT }); }
    catch (err) { setError(err instanceof Error ? err.message : "Não foi possível enviar a foto."); }
    finally { setBusy(false); if (fileRef.current) fileRef.current.value = ""; }
  }

  return <div className="modal-layer"><button className="backdrop" onClick={onClose} aria-label="Fechar janela" /><section className="modal chat-wallpaper-modal" role="dialog" aria-label="Fundo das conversas">
    <div className="modal-head"><div><h2>Fundo das conversas</h2><p>Vale para todos os canais e conversas, só para você, em qualquer computador ou celular.</p></div><button type="button" onClick={onClose} aria-label="Fechar"><X /></button></div>
    <div className="chat-wallpaper-body">
    <div className="chat-wallpaper-grid" role="group" aria-label="Fundos prontos">
      {wallpaperPresets.filter((preset) => season.enabled || !SEASONAL_WALLPAPERS.includes(preset.id)).map((preset) => { const on = wallpaper.kind === "preset" && wallpaper.id === preset.id; return <button key={preset.id} type="button" className={on ? "active" : ""} aria-pressed={on} onClick={() => onChange({ kind: "preset", id: preset.id })}>
        <span className="chat-wallpaper-swatch cv-posts" data-wallpaper={preset.id} aria-hidden="true" />{preset.label}
      </button>; })}
      <button type="button" className={photo ? "active" : ""} aria-pressed={Boolean(photo)} disabled={busy} onClick={() => (kept ? onChange(kept) : fileRef.current?.click())}>
        <span className="chat-wallpaper-swatch cv-posts photo" style={photo || kept ? wallpaperStyle((photo ?? kept)!) : undefined} aria-hidden="true">{!photo && !kept && <ImagePlus size={20} />}</span>{busy ? "Enviando…" : photo ? "Trocar foto" : "Sua foto"}
      </button>
      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" hidden aria-label="Escolher foto para o fundo" onChange={(event) => void sendPhoto(event.target.files?.[0])} />
    </div>
    {photo && <label className="chat-wallpaper-veil"><span>Foto mais suave <small>(o texto fica mais fácil de ler)</small></span>
      <input type="range" min={PHOTO_VEIL_MIN} max={PHOTO_VEIL_MAX} step={5} value={photo.veil} onChange={(event) => onChange({ ...photo, veil: clampVeil(event.target.value) })} />
    </label>}
    {error && <p className="chat-wallpaper-error" role="alert">{error}</p>}
    <p className="chat-wallpaper-hint">Foto em PNG, JPG, GIF ou WebP de até 8 MB. Ela fica guardada no Portal como as imagens do chat.</p>
    </div>
    <div className="modal-actions"><button type="button" className="primary-button" onClick={onClose}>Pronto</button></div>
  </section></div>;
}
