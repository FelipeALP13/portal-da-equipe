"use client";

// Chamada do chat que acompanha a pessoa pelo Portal: começa numa conversa e continua numa janela flutuante
// enquanto ela navega por outras telas (como no Discord). Uma chamada por vez.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import Mic from "lucide-react/icons/mic";
import MicOff from "lucide-react/icons/mic-off";
import Video from "lucide-react/icons/video";
import VideoOff from "lucide-react/icons/video-off";
import MonitorUp from "lucide-react/icons/monitor-up";
import MonitorOff from "lucide-react/icons/monitor-off";
import PhoneOff from "lucide-react/icons/phone-off";
import Maximize2 from "lucide-react/icons/maximize-2";
import Minimize2 from "lucide-react/icons/minimize-2";
import { CallSession, type CallSnapshot } from "./call-session";
import { askConfirm } from "./confirm-dialog";

type ActiveCall = { topicId: number; title: string };
type CallApi = { active: ActiveCall | null; snapshot: CallSnapshot | null; join: (topicId: number, title: string, video: boolean) => Promise<void>; leave: () => void };

const CallContext = createContext<CallApi>({ active: null, snapshot: null, join: async () => {}, leave: () => {} });
export const useCall = () => useContext(CallContext);

export function CallProvider({ children }: { children: React.ReactNode }) {
  const session = useRef<CallSession | null>(null);
  const [active, setActive] = useState<ActiveCall | null>(null);
  const [snapshot, setSnapshot] = useState<CallSnapshot | null>(null);

  const leave = useCallback(() => {
    session.current?.hangUp();
    session.current = null;
    setActive(null);
    setSnapshot(null);
  }, []);

  const join = useCallback(async (topicId: number, title: string, video: boolean) => {
    if (session.current) {
      if (active?.topicId === topicId) return;
      if (!await askConfirm(`Sair da chamada em ${active?.title ?? "outra conversa"} e entrar nesta?`)) return;
      session.current.hangUp(false);
    }
    const next = new CallSession(topicId, (value) => { if (session.current === next) setSnapshot(value); });
    session.current = next;
    setActive({ topicId, title });
    setSnapshot(next.snapshot());
    await next.start(video);
  }, [active]);

  // Fechar a aba sai da chamada na hora (os outros não ficam esperando).
  useEffect(() => {
    const onUnload = () => session.current?.hangUp(false);
    window.addEventListener("pagehide", onUnload);
    return () => window.removeEventListener("pagehide", onUnload);
  }, []);

  const value = useMemo(() => ({ active, snapshot, join, leave }), [active, snapshot, join, leave]);
  const controls = useMemo<Controls>(() => ({ mic: () => session.current?.toggleMic(), camera: () => void session.current?.toggleCamera(), screen: () => void session.current?.toggleScreen() }), []);
  return <CallContext.Provider value={value}>
    {children}
    {active && snapshot && <CallWindow title={active.title} snapshot={snapshot} controls={controls} onLeave={leave} />}
  </CallContext.Provider>;
}

function Tile({ stream, name, muted, mirrored, mic, showVideo, screen }: { stream: MediaStream | null; name: string; muted: boolean; mirrored?: boolean; mic: boolean; showVideo: boolean; screen?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  // O navegador pode barrar som e vídeo que começam sozinhos: aí aparece um botão para liberar com um clique.
  const [blocked, setBlocked] = useState(false);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (video.srcObject !== stream) video.srcObject = stream;
    video.play().then(() => setBlocked(false)).catch(() => { if (!muted) setBlocked(true); });
  }, [stream, muted, showVideo]);
  return <figure className={`call-tile ${showVideo ? "video" : ""} ${screen ? "screen" : ""}`}>
    <video ref={ref} autoPlay playsInline muted={muted} className={mirrored && !screen ? "mirrored" : undefined} hidden={!showVideo} />
    {blocked && <button type="button" className="call-unblock" onClick={() => { void ref.current?.play().then(() => setBlocked(false)).catch(() => {}); }}>Ativar som e vídeo</button>}
    {!showVideo && <span className="call-tile-initial" aria-hidden="true">{name.trim().charAt(0).toUpperCase()}</span>}
    <figcaption>{!mic && <MicOff size={12} aria-label="Microfone desligado" />}{name}{screen ? " · tela" : ""}</figcaption>
  </figure>;
}

type Controls = { mic: () => void; camera: () => void; screen: () => void };

function CallWindow({ title, snapshot, controls, onLeave }: { title: string; snapshot: CallSnapshot; controls: Controls; onLeave: () => void }) {
  const [big, setBig] = useState(false);
  const { status, media, peers, local, error } = snapshot;
  const finished = status === "ended" || status === "full" || status === "error";
  const label = status === "connecting" ? "Conectando…" : status === "in-call" ? (peers.length ? `${peers.length + 1} na chamada` : "Esperando alguém entrar…") : status === "full" ? "Chamada cheia" : status === "ended" ? "Chamada encerrada" : "Não foi possível conectar";
  return <section className={`call-window ${big ? "big" : ""}`} aria-label={`Chamada em ${title}`}>
    <header><div><strong>{title}</strong><small aria-live="polite">{label}</small></div>
      <button type="button" className="call-icon" onClick={() => setBig((value) => !value)} aria-label={big ? "Diminuir a chamada" : "Aumentar a chamada"} title={big ? "Diminuir" : "Aumentar"}>{big ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>
    </header>
    {error && <p className="call-error" role="alert">{error}</p>}
    {!finished && <div className={`call-grid count-${Math.min(peers.length + 1, 6)}`}>
      <Tile stream={local} name="Você" muted mirrored mic={media.mic} showVideo={media.cam || media.screen} screen={media.screen} />
      {peers.map((peer) => <Tile key={peer.peerId} stream={peer.stream} name={peer.name} muted={false} mic={peer.media.mic} showVideo={peer.media.cam || peer.media.screen} screen={peer.media.screen} />)}
    </div>}
    <footer>
      {!finished ? <>
        <button type="button" className={`call-control ${media.mic ? "" : "off"}`} onClick={controls.mic} aria-pressed={!media.mic} aria-label={media.mic ? "Desligar microfone" : "Ligar microfone"} title={media.mic ? "Desligar microfone" : "Ligar microfone"}>{media.mic ? <Mic size={18} /> : <MicOff size={18} />}</button>
        <button type="button" className={`call-control ${media.cam ? "on" : ""}`} onClick={controls.camera} aria-pressed={media.cam} aria-label={media.cam ? "Desligar câmera" : "Ligar câmera"} title={media.cam ? "Desligar câmera" : "Ligar câmera"}>{media.cam ? <Video size={18} /> : <VideoOff size={18} />}</button>
        <button type="button" className={`call-control ${media.screen ? "on" : ""}`} onClick={controls.screen} aria-pressed={media.screen} aria-label={media.screen ? "Parar de mostrar a tela" : "Mostrar minha tela"} title={media.screen ? "Parar de mostrar a tela" : "Mostrar minha tela"}>{media.screen ? <MonitorOff size={18} /> : <MonitorUp size={18} />}</button>
        <button type="button" className="call-control hangup" onClick={onLeave} aria-label="Sair da chamada" title="Sair da chamada"><PhoneOff size={18} /></button>
      </> : <button type="button" className="secondary-button" onClick={onLeave}>Fechar</button>}
    </footer>
  </section>;
}
