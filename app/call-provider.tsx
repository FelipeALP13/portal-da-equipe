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
import Phone from "lucide-react/icons/phone";
import PhoneIncoming from "lucide-react/icons/phone-incoming";
import { LOBBY_PING, LOBBY_PING_MS, RING_MS, parseLobbyMessage } from "./call-rules";
import { useLiveRefresh } from "./live";
import { desktopNotify, playRing } from "./notify-sound";

type ActiveCall = { topicId: number; title: string };
type CallApi = { active: ActiveCall | null; snapshot: CallSnapshot | null; join: (topicId: number, title: string, video: boolean) => Promise<void>; leave: () => void };

const CallContext = createContext<CallApi>({ active: null, snapshot: null, join: async () => {}, leave: () => {} });
export const useCall = () => useContext(CallContext);

export function CallProvider({ children }: { children: React.ReactNode }) {
  const session = useRef<CallSession | null>(null);
  const [active, setActive] = useState<ActiveCall | null>(null);
  const [snapshot, setSnapshot] = useState<CallSnapshot | null>(null);

  // Ligação numa conversa direta que ninguém atendeu: registra "Chamada perdida" uma vez só.
  const missedSent = useRef(false);
  const reportMissed = useCallback(() => {
    const current = session.current?.snapshot();
    if (!active || !current?.ringing || current.answered || missedSent.current) return;
    missedSent.current = true;
    void fetch("/api/calls", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "missed", topicId: active.topicId }), keepalive: true }).catch(() => {});
  }, [active]);

  const leave = useCallback(() => {
    reportMissed();
    session.current?.hangUp();
    session.current = null;
    setActive(null);
    setSnapshot(null);
  }, [reportMissed]);

  // Quem liga: 45 s chamando sem ninguém atender, a chamada termina sozinha e vira chamada perdida.
  const ringing = Boolean(snapshot?.ringing && snapshot.status === "in-call" && !snapshot.answered);
  useEffect(() => {
    if (!ringing) return;
    const timer = window.setTimeout(() => {
      reportMissed();
      session.current?.endWith("Ninguém atendeu. Ficou como chamada perdida na conversa.");
    }, RING_MS);
    return () => window.clearTimeout(timer);
  }, [ringing, reportMissed]);

  const join = useCallback(async (topicId: number, title: string, video: boolean) => {
    if (session.current) {
      if (active?.topicId === topicId) return;
      if (!await askConfirm(`Sair da chamada em ${active?.title ?? "outra conversa"} e entrar nesta?`)) return;
      session.current.hangUp(false);
    }
    const next = new CallSession(topicId, (value) => { if (session.current === next) setSnapshot(value); });
    session.current = next;
    missedSent.current = false;
    setActive({ topicId, title });
    setSnapshot(next.snapshot());
    await next.start(video);
  }, [active]);

  // Fechar a aba sai da chamada na hora (os outros não ficam esperando).
  useEffect(() => {
    const onUnload = () => { reportMissed(); session.current?.hangUp(false); };
    window.addEventListener("pagehide", onUnload);
    return () => window.removeEventListener("pagehide", onUnload);
  }, [reportMissed]);

  const value = useMemo(() => ({ active, snapshot, join, leave }), [active, snapshot, join, leave]);
  const controls = useMemo<Controls>(() => ({ mic: () => session.current?.toggleMic(), camera: () => void session.current?.toggleCamera(), screen: () => void session.current?.toggleScreen() }), []);
  return <CallContext.Provider value={value}>
    {children}
    {active && snapshot && <CallWindow title={active.title} snapshot={snapshot} controls={controls} onLeave={leave} />}
    <IncomingCalls busyTopic={active?.topicId ?? null} onAnswer={(topicId, name, video) => void join(topicId, name, video)} />
  </CallContext.Provider>;
}

type Ringing = { topicId: number; callerName: string; since: string };

/** Quem recebe: "Fulano está te ligando", com toque repetido, até atender, recusar ou parar de tocar. */
function IncomingCalls({ busyTopic, onAnswer }: { busyTopic: number | null; onAnswer: (topicId: number, name: string, video: boolean) => void }) {
  const [ringing, setRinging] = useState<Ringing[]>([]);
  const [dismissed, setDismissed] = useState<string[]>([]);
  // Toques que chegaram pela portaria valem por uns segundos mesmo antes de a sala registrar quem ligou.
  const fresh = useRef(new Map<number, number>());
  const check = useCallback(async () => {
    try {
      const response = await fetch("/api/calls", { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json() as { ringing?: Ringing[] };
      const server = data.ringing ?? [];
      setRinging((current) => {
        const keep = current.filter((entry) => Date.now() - (fresh.current.get(entry.topicId) ?? 0) < 8000 && !server.some((other) => other.topicId === entry.topicId));
        const next = [...server, ...keep];
        return JSON.stringify(current) === JSON.stringify(next) ? current : next;
      });
    } catch { /* tenta de novo na próxima */ }
  }, []);

  // Portaria: conexão parada com o servidor que avisa "está te ligando" na hora (e "parou de tocar").
  // Se cair (rede, servidor novo), reconecta sozinha, cada vez esperando um pouco mais.
  useEffect(() => {
    let stopped = false;
    let socket: WebSocket | null = null;
    let ping: number | null = null;
    let retry: number | null = null;
    let wait = 3000;
    const connect = async () => {
      if (stopped) return;
      try {
        const response = await fetch("/api/calls", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "lobby" }) });
        const data = await response.json() as { ticket?: string };
        if (!response.ok || !data.ticket || stopped) throw new Error("sem bilhete");
        const url = new URL("/api/calls/socket", window.location.href);
        url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
        url.searchParams.set("ticket", data.ticket);
        socket = new WebSocket(url);
        socket.onopen = () => { wait = 3000; ping = window.setInterval(() => { if (socket?.readyState === WebSocket.OPEN) socket.send(LOBBY_PING); }, LOBBY_PING_MS); };
        socket.onmessage = (event) => {
          if (typeof event.data !== "string") return;
          const message = parseLobbyMessage(event.data);
          if (!message) return;
          if (message.type === "ring") {
            fresh.current.set(message.topicId, Date.now());
            setRinging((current) => [...current.filter((entry) => entry.topicId !== message.topicId), { topicId: message.topicId, callerName: message.callerName, since: message.since }]);
          } else setRinging((current) => current.filter((entry) => entry.topicId !== message.topicId));
        };
        socket.onclose = () => { if (ping) window.clearInterval(ping); ping = null; schedule(); };
      } catch { schedule(); }
    };
    const schedule = () => { if (stopped) return; retry = window.setTimeout(() => { void connect(); }, wait); wait = Math.min(wait * 2, 60000); };
    void connect();
    return () => { stopped = true; if (retry) window.clearTimeout(retry); if (ping) window.clearInterval(ping); socket?.close(); };
  }, []);
  // Alguém começou uma ligação: a atualização ao vivo avisa a área "calls" e aqui confere se é para você.
  useLiveRefresh(check, ["calls"]);
  useEffect(() => {
    const first = window.setTimeout(() => { void check(); }, 1500);
    const onFocus = () => { void check(); };
    window.addEventListener("focus", onFocus);
    return () => { window.clearTimeout(first); window.removeEventListener("focus", onFocus); };
  }, [check]);

  const call = ringing.find((entry) => entry.topicId !== busyTopic && !dismissed.includes(`${entry.topicId}:${entry.since}`)) ?? null;
  const key = call ? `${call.topicId}:${call.since}` : "";
  // Tocando: toque a cada 3 s, aviso do sistema se a aba estiver escondida, e nova conferência a cada 5 s
  // (para parar de tocar quando quem ligou desistir). Para sozinho quando passa o tempo da ligação.
  useEffect(() => {
    if (!call) return;
    playRing();
    desktopNotify("Portal da Equipe", `📞 ${call.callerName} está te ligando`);
    const ring = window.setInterval(playRing, 3000);
    const recheck = window.setInterval(() => { void check(); }, 5000);
    const stop = window.setTimeout(() => setDismissed((current) => [...current, key]), Math.max(0, RING_MS - (Date.now() - Date.parse(call.since))));
    return () => { window.clearInterval(ring); window.clearInterval(recheck); window.clearTimeout(stop); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!call) return null;
  const answer = (video: boolean) => { setDismissed((current) => [...current, key]); onAnswer(call.topicId, call.callerName, video); };
  return <section className="call-incoming" role="alertdialog" aria-label={`${call.callerName} está te ligando`}>
    <span className="call-incoming-icon" aria-hidden="true"><PhoneIncoming size={22} /></span>
    <div><strong>{call.callerName}</strong><small>está te ligando…</small></div>
    <div className="call-incoming-actions">
      <button type="button" className="call-control hangup" onClick={() => setDismissed((current) => [...current, key])} aria-label="Recusar" title="Recusar"><PhoneOff size={18} /></button>
      <button type="button" className="call-control" onClick={() => answer(true)} aria-label="Atender com vídeo" title="Atender com vídeo"><Video size={18} /></button>
      <button type="button" className="call-control answer" onClick={() => answer(false)} aria-label="Atender" title="Atender"><Phone size={18} /></button>
    </div>
  </section>;
}


/** Um quadro da chamada: câmera (ou a inicial de quem está sem câmera) ou a tela compartilhada. Sempre sem som:
 * o som de cada pessoa toca à parte (PeerAudio), para não tocar duas vezes quando há câmera e tela. */
function Tile({ stream, name, mic, showVideo, screen, mirrored, main }: { stream: MediaStream | null; name: string; mic: boolean; showVideo: boolean; screen?: boolean; mirrored?: boolean; main?: boolean }) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (video.srcObject !== stream) video.srcObject = stream;
    if (stream) void video.play().catch(() => {});
  }, [stream, showVideo]);
  return <figure className={`call-tile ${showVideo ? "video" : ""} ${screen ? "screen" : ""} ${main ? "main" : ""}`}>
    <video ref={ref} autoPlay playsInline muted className={mirrored && !screen ? "mirrored" : undefined} hidden={!showVideo} />
    {!showVideo && <span className="call-tile-initial" aria-hidden="true">{name.trim().charAt(0).toUpperCase()}</span>}
    <figcaption>{!screen && !mic && <MicOff size={12} aria-label="Microfone desligado" />}{screen ? (name === "Você" ? "Sua tela" : `Tela de ${name}`) : name}</figcaption>
  </figure>;
}

/** O som de uma pessoa. Se o navegador barrar o som que começa sozinho, avisa para liberar com um clique. */
function PeerAudio({ stream, onBlocked }: { stream: MediaStream; onBlocked: (blocked: boolean) => void }) {
  const ref = useRef<HTMLAudioElement>(null);
  const tracks = stream.getAudioTracks().length;
  useEffect(() => {
    const audio = ref.current;
    if (!audio || !tracks) return;
    if (audio.srcObject !== stream) audio.srcObject = stream;
    audio.play().then(() => onBlocked(false)).catch(() => onBlocked(true));
  }, [stream, tracks, onBlocked]);
  return <audio ref={ref} autoPlay />;
}

type Controls = { mic: () => void; camera: () => void; screen: () => void };
type Frame = { key: string; stream: MediaStream | null; name: string; mic: boolean; showVideo: boolean; screen?: boolean; mirrored?: boolean };

function CallWindow({ title, snapshot, controls, onLeave }: { title: string; snapshot: CallSnapshot; controls: Controls; onLeave: () => void }) {
  const [big, setBig] = useState(false);
  const [topbar, setTopbar] = useState(0);
  // Grande, a janela fica só na área de conteúdo: abaixo da barra do topo (a altura dela muda com a tela).
  useEffect(() => {
    const bar = document.querySelector<HTMLElement>(".app-shell .topbar");
    if (!big || !bar) return;
    const measure = () => setTopbar(Math.round(bar.getBoundingClientRect().height));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(bar);
    return () => observer.disconnect();
  }, [big]);
  const [blocked, setBlocked] = useState(false);
  const onBlocked = useCallback((value: boolean) => setBlocked(value), []);
  const { status, media, peers, local, error } = snapshot;
  const finished = status === "ended" || status === "full" || status === "error";
  const label = status === "connecting" ? "Conectando…" : status === "in-call" ? (peers.length ? `${peers.length + 1} na chamada` : snapshot.ringing ? "Chamando…" : "Esperando alguém entrar…") : status === "full" ? "Chamada cheia" : status === "ended" ? "Chamada encerrada" : "Não foi possível conectar";

  // Câmeras de todos e, à parte, as telas compartilhadas. Com tela, ela fica em destaque e as câmeras ao lado.
  const cameras: Frame[] = [
    { key: "me", stream: local.cam, name: "Você", mic: media.mic, showVideo: media.cam && Boolean(local.cam), mirrored: true },
    ...peers.map((peer) => ({ key: peer.peerId, stream: peer.cam, name: peer.name, mic: peer.media.mic, showVideo: peer.media.cam && Boolean(peer.cam) })),
  ];
  const screens: Frame[] = [
    ...peers.filter((peer) => peer.media.screen && peer.screen).map((peer) => ({ key: `${peer.peerId}-tela`, stream: peer.screen, name: peer.name, mic: true, showVideo: true, screen: true })),
    ...(media.screen && local.screen ? [{ key: "me-tela", stream: local.screen, name: "Você", mic: true, showVideo: true, screen: true }] : []),
  ];
  const [spotlight, ...otherScreens] = screens;
  const strip = [...otherScreens, ...cameras];
  return <section className={`call-window ${big ? "big" : ""}`} style={big && topbar ? { "--call-top": `${topbar + 12}px` } as React.CSSProperties : undefined} aria-label={`Chamada em ${title}`}>
    <header><div><strong>{title}</strong><small aria-live="polite">{label}</small></div>
      {blocked && <button type="button" className="call-unblock" onClick={() => { document.querySelectorAll<HTMLAudioElement>(".call-window audio").forEach((audio) => { void audio.play().then(() => setBlocked(false)).catch(() => {}); }); }}>Ativar som</button>}
      <button type="button" className="call-icon" onClick={() => setBig((value) => !value)} aria-label={big ? "Diminuir a chamada" : "Aumentar a chamada"} title={big ? "Diminuir" : "Aumentar"}>{big ? <Minimize2 size={16} /> : <Maximize2 size={16} />}</button>
    </header>
    {error && <p className="call-error" role="alert">{error}</p>}
    {!finished && (spotlight
      ? <div className="call-stage spotlight">
        <Tile stream={spotlight.stream} name={spotlight.name} mic={spotlight.mic} showVideo screen main />
        <div className="call-strip">{strip.map(({ key, ...frame }) => <Tile key={key} {...frame} />)}</div>
      </div>
      : <div className={`call-stage grid count-${Math.min(cameras.length, 6)}`}>{cameras.map(({ key, ...frame }) => <Tile key={key} {...frame} />)}</div>)}
    {!finished && peers.map((peer) => <PeerAudio key={peer.peerId} stream={peer.audio} onBlocked={onBlocked} />)}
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
