"use client";

// Uma chamada em andamento no navegador: entra na sala (WebSocket), abre uma conexão direta (WebRTC) com
// cada pessoa e cuida de microfone, câmera e tela. Usa a "negociação educada" do WebRTC: quando os dois
// lados pedem conexão ao mesmo tempo, um cede, e ninguém trava.
import { ICE_SERVERS, isPolite, type CallMedia, type CallPeer, type ServerMessage } from "./call-rules";

export type RemotePeer = CallPeer & { stream: MediaStream };
export type CallStatus = "connecting" | "in-call" | "full" | "ended" | "error";
/** ringing: ligação numa conversa direta esperando a outra pessoa; answered: alguém já entrou nesta chamada. */
export type CallSnapshot = { status: CallStatus; error: string; media: CallMedia; local: MediaStream | null; peers: RemotePeer[]; ringing: boolean; answered: boolean };

type Link = { pc: RTCPeerConnection; peer: CallPeer; stream: MediaStream; makingOffer: boolean; ignoreOffer: boolean; video: RTCRtpSender | null };

export class CallSession {
  private socket: WebSocket | null = null;
  private me = "";
  private links = new Map<string, Link>();
  private audio: MediaStreamTrack | null = null;
  private camera: MediaStreamTrack | null = null;
  private screen: MediaStreamTrack | null = null;
  private local = new MediaStream();
  private media: CallMedia = { mic: true, cam: false, screen: false };
  private status: CallStatus = "connecting";
  private error = "";
  private ringing = false;
  private answered = false;

  constructor(private topicId: number, private onChange: (snapshot: CallSnapshot) => void) {}

  snapshot(): CallSnapshot {
    return { status: this.status, error: this.error, media: { ...this.media }, local: this.local, peers: [...this.links.values()].map((link) => ({ ...link.peer, stream: link.stream })), ringing: this.ringing, answered: this.answered };
  }
  private emit() { this.onChange(this.snapshot()); }
  private fail(message: string) { this.status = "error"; this.error = message; this.emit(); this.hangUp(false); }

  async start(withVideo: boolean) {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true }, video: withVideo ? { width: { ideal: 1280 }, height: { ideal: 720 } } : false });
      this.audio = stream.getAudioTracks()[0] ?? null;
      this.camera = stream.getVideoTracks()[0] ?? null;
      this.media = { mic: Boolean(this.audio), cam: Boolean(this.camera), screen: false };
      this.rebuildLocal();
    } catch {
      return this.fail("Não deu para usar o microfone. Libere o microfone (e a câmera) para o Portal no navegador e tente de novo.");
    }
    try {
      const response = await fetch("/api/calls", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "ticket", topicId: this.topicId }) });
      const data = await response.json() as { ticket?: string; ringTo?: number | null; error?: string };
      if (!response.ok || !data.ticket) return this.fail(data.error || "Não foi possível entrar na chamada.");
      this.ringing = Boolean(data.ringTo);
      const url = new URL("/api/calls/socket", window.location.href);
      url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
      url.searchParams.set("ticket", data.ticket);
      const socket = new WebSocket(url);
      this.socket = socket;
      socket.onmessage = (event) => { if (typeof event.data === "string") void this.receive(JSON.parse(event.data) as ServerMessage); };
      socket.onclose = () => { if (this.status === "connecting" || this.status === "in-call") { this.status = this.status === "connecting" ? "error" : "ended"; if (!this.error && this.status === "error") this.error = "A conexão com a sala caiu."; this.hangUp(false); this.emit(); } };
    } catch {
      this.fail("Não foi possível entrar na chamada.");
    }
  }

  private send(message: unknown) { if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message)); }

  private async receive(message: ServerMessage) {
    if (message.type === "full") { this.status = "full"; this.error = "A chamada já está com 6 pessoas, o máximo."; this.hangUp(false); this.emit(); return; }
    if (message.type === "welcome") {
      this.me = message.you;
      this.status = "in-call";
      this.send({ type: "media", media: this.media });
      // Quem chega oferece a conexão a cada um que já estava; quem já estava só responde (sem pedido cruzado).
      for (const peer of message.peers) this.connect(peer, true);
      if (message.peers.length) { this.answered = true; this.ringing = false; }
      this.emit();
      return;
    }
    if (message.type === "joined") { this.connect(message.peer, false); this.answered = true; this.ringing = false; this.emit(); return; }
    if (message.type === "left") { this.disconnect(message.peerId); this.emit(); return; }
    if (message.type === "media") { const link = this.links.get(message.peerId); if (link) { link.peer = { ...link.peer, media: message.media }; this.emit(); } return; }
    if (message.type === "signal") await this.signal(message.from, message.data as { description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit });
  }

  private connect(peer: CallPeer, offerer: boolean) {
    if (this.links.has(peer.peerId)) return;
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const link: Link = { pc, peer, stream: new MediaStream(), makingOffer: false, ignoreOffer: false, video: null };
    this.links.set(peer.peerId, link);
    // Sempre um canal de áudio e um de vídeo: ligar câmera ou tela depois só troca a faixa, sem renegociar.
    // Quem oferece cria os dois canais; quem responde usa os canais que chegam na oferta (ver signal()).
    if (offerer) {
      pc.addTransceiver(this.audio ?? "audio", { direction: "sendrecv", streams: [this.local] });
      link.video = pc.addTransceiver(this.videoTrack() ?? "video", { direction: "sendrecv", streams: [this.local] }).sender;
    }
    pc.ontrack = (event) => { if (!link.stream.getTracks().includes(event.track)) link.stream.addTrack(event.track); this.emit(); };
    pc.onicecandidate = (event) => { if (event.candidate) this.send({ type: "signal", to: peer.peerId, data: { candidate: event.candidate.toJSON() } }); };
    pc.onnegotiationneeded = async () => {
      try {
        link.makingOffer = true;
        await pc.setLocalDescription();
        this.send({ type: "signal", to: peer.peerId, data: { description: pc.localDescription?.toJSON() } });
      } catch (error) { console.error("call offer failed", error); } finally { link.makingOffer = false; }
    };
    pc.onconnectionstatechange = () => { if (pc.connectionState === "failed") pc.restartIce(); };
  }

  private async signal(from: string, data: { description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit }) {
    const link = this.links.get(from);
    if (!link) return;
    const { pc } = link;
    try {
      if (data.description) {
        const collision = data.description.type === "offer" && (link.makingOffer || pc.signalingState !== "stable");
        link.ignoreOffer = !isPolite(this.me, from) && collision;
        if (link.ignoreOffer) return;
        await pc.setRemoteDescription(data.description);
        if (data.description.type === "offer") {
          // Primeira oferta recebida: liga o microfone e o vídeo nos canais que vieram nela.
          if (!link.video) {
            const [audio, video] = pc.getTransceivers();
            if (audio) { audio.direction = "sendrecv"; await audio.sender.replaceTrack(this.audio); audio.sender.setStreams(this.local); }
            if (video) { video.direction = "sendrecv"; await video.sender.replaceTrack(this.videoTrack()); video.sender.setStreams(this.local); link.video = video.sender; }
          }
          await pc.setLocalDescription();
          this.send({ type: "signal", to: from, data: { description: pc.localDescription?.toJSON() } });
        }
      } else if (data.candidate) {
        try { await pc.addIceCandidate(data.candidate); } catch (error) { if (!link.ignoreOffer) throw error; }
      }
    } catch (error) { console.error("call signal failed", error); }
  }

  private disconnect(peerId: string) {
    const link = this.links.get(peerId);
    if (!link) return;
    link.pc.close();
    this.links.delete(peerId);
  }

  private videoTrack() { return this.screen ?? this.camera; }
  private rebuildLocal() {
    const tracks = [this.audio, this.videoTrack()].filter((track): track is MediaStreamTrack => Boolean(track));
    this.local = new MediaStream(tracks);
  }
  private async pushVideo() {
    this.rebuildLocal();
    const track = this.videoTrack();
    await Promise.all([...this.links.values()].map((link) => link.video?.replaceTrack(track).catch((error) => console.error("call video swap failed", error))));
    this.media = { ...this.media, cam: Boolean(this.camera) && !this.screen, screen: Boolean(this.screen) };
    this.send({ type: "media", media: this.media });
    this.emit();
  }

  toggleMic() {
    if (!this.audio) return;
    this.audio.enabled = !this.audio.enabled;
    this.media = { ...this.media, mic: this.audio.enabled };
    this.send({ type: "media", media: this.media });
    this.emit();
  }

  async toggleCamera() {
    if (this.camera) { this.camera.stop(); this.camera = null; return this.pushVideo(); }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { width: { ideal: 1280 }, height: { ideal: 720 } } });
      this.camera = stream.getVideoTracks()[0] ?? null;
      await this.pushVideo();
    } catch { this.error = "Não deu para ligar a câmera. Confira se ela está liberada para o Portal."; this.emit(); }
  }

  async toggleScreen() {
    if (this.screen) { this.screen.stop(); this.screen = null; return this.pushVideo(); }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
      const track = stream.getVideoTracks()[0] ?? null;
      if (!track) return;
      track.contentHint = "detail";
      // Parou pelo botão do próprio navegador ("Parar de compartilhar").
      track.onended = () => { if (this.screen === track) { this.screen = null; void this.pushVideo(); } };
      this.screen = track;
      await this.pushVideo();
    } catch { /* cancelou a escolha da tela */ }
  }

  /** Encerra por conta própria, com um recado na janela (ex.: ninguém atendeu). */
  endWith(message: string) {
    this.status = "ended";
    this.error = message;
    this.hangUp(false);
    this.emit();
  }

  hangUp(notify = true) {
    for (const peerId of [...this.links.keys()]) this.disconnect(peerId);
    for (const track of [this.audio, this.camera, this.screen]) track?.stop();
    this.audio = this.camera = this.screen = null;
    const socket = this.socket;
    this.socket = null;
    if (socket && socket.readyState <= WebSocket.OPEN) socket.close(1000, "Saiu");
    if (notify) { this.status = "ended"; this.emit(); }
  }
}
