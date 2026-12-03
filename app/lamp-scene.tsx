"use client";

// Cena do login: um quarto escuro com um abajur de chão. Puxar a corrente (arrastando, clicando ou pelo
// teclado) acende a luz e revela o formulário. Tudo desenhado aqui (SVG e CSS), sem imagens.
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type PointerEvent as ReactPointerEvent } from "react";
import Volume2 from "lucide-react/icons/volume-2";
import VolumeX from "lucide-react/icons/volume-x";

export type LampTone = "amber" | "coral" | "brand";
const TONES: { value: LampTone; label: string }[] = [
  { value: "amber", label: "Luz âmbar" },
  { value: "coral", label: "Luz coral" },
  { value: "brand", label: "Luz na cor da marca" },
];
const TONE_KEY = "portal.lamp.tone";
const MUTE_KEY = "portal.lamp.muted";
const EVENT = "portal-lamp";

function subscribe(onChange: () => void) {
  window.addEventListener(EVENT, onChange);
  return () => window.removeEventListener(EVENT, onChange);
}
function stored(key: string) {
  try { return window.localStorage.getItem(key) ?? ""; } catch { return ""; }
}
function store(key: string, value: string) {
  try { window.localStorage.setItem(key, value); } catch { /* sem armazenamento: vale só agora */ }
  window.dispatchEvent(new Event(EVENT));
}

/** Cor da luz e som, guardados neste navegador. */
export function useLampPrefs() {
  const savedTone = useSyncExternalStore(subscribe, () => stored(TONE_KEY), () => "");
  const muted = useSyncExternalStore(subscribe, () => stored(MUTE_KEY) === "1", () => false);
  const [fallbackTone, setFallbackTone] = useState<LampTone>("amber");
  const tone: LampTone = savedTone === "coral" || savedTone === "brand" || savedTone === "amber" ? savedTone : fallbackTone;
  return {
    tone,
    muted,
    setTone: (value: LampTone) => { setFallbackTone(value); store(TONE_KEY, value); },
    toggleMuted: () => store(MUTE_KEY, muted ? "0" : "1"),
  };
}

/** "Clique" do interruptor, gerado na hora (sem arquivo de áudio). */
function click() {
  try {
    const audio = new AudioContext();
    const now = audio.currentTime;
    for (const [at, from] of [[0, 2200], [0.045, 1300]] as const) {
      const oscillator = audio.createOscillator();
      const gain = audio.createGain();
      oscillator.type = "square";
      oscillator.frequency.setValueAtTime(from, now + at);
      oscillator.frequency.exponentialRampToValueAtTime(180, now + at + 0.03);
      gain.gain.setValueAtTime(0.09, now + at);
      gain.gain.exponentialRampToValueAtTime(0.001, now + at + 0.04);
      oscillator.connect(gain).connect(audio.destination);
      oscillator.start(now + at);
      oscillator.stop(now + at + 0.05);
    }
    window.setTimeout(() => void audio.close(), 400);
  } catch { /* sem áudio: segue sem som */ }
}

export function LampControls({ tone, muted, setTone, toggleMuted }: ReturnType<typeof useLampPrefs>) {
  return <div className="lamp-controls">
    <div className="lamp-tones" role="group" aria-label="Cor da luz">
      {TONES.map((item) => <button key={item.value} type="button" className={`lamp-tone ${item.value}`} aria-label={item.label} title={item.label} aria-pressed={tone === item.value} onClick={() => setTone(item.value)} />)}
    </div>
    <button type="button" className="lamp-sound" onClick={toggleMuted} aria-pressed={!muted} aria-label={muted ? "Ligar o som do interruptor" : "Desligar o som do interruptor"} title={muted ? "Som desligado" : "Som ligado"}>
      {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
    </button>
  </div>;
}

/* ---------- Poeira, vaga-lumes e luzes desfocadas (posições fixas: iguais no servidor e no navegador) ---------- */
const spread = (index: number, seed: number) => ((index * seed + seed * 7) % 997) / 997;
const FIREFLIES = Array.from({ length: 16 }, (_, i) => ({ x: spread(i, 379), y: spread(i, 523), size: 3 + spread(i, 211) * 5, time: 9 + spread(i, 433) * 11, delay: -spread(i, 661) * 18 }));
const DUST = Array.from({ length: 46 }, (_, i) => ({ x: spread(i, 283), y: spread(i, 617), size: 1 + spread(i, 149) * 2.2, time: 8 + spread(i, 739) * 12, delay: -spread(i, 401) * 20 }));
const BOKEH = [
  { x: 88, y: 4, size: 200, ring: true }, { x: 50, y: 11, size: 124, ring: false }, { x: 98, y: 21, size: 68, ring: true },
  { x: 95, y: 57, size: 96, ring: false }, { x: 85, y: 70, size: 140, ring: false }, { x: 55, y: 66, size: 110, ring: false },
];

export function LampAir() {
  return <div className="lamp-air" aria-hidden="true">
    <div className="lamp-bokeh">{BOKEH.map((item, index) => <i key={index} className={item.ring ? "ring" : ""} style={{ left: `${item.x}%`, top: `${item.y}%`, width: item.size, height: item.size, animationDelay: `${-index * 1.7}s` }} />)}</div>
    <div className="lamp-dust">{DUST.map((item, index) => <i key={index} style={{ left: `${item.x * 52}%`, top: `${32 + item.y * 62}%`, width: item.size, height: item.size, animationDuration: `${item.time}s`, animationDelay: `${item.delay}s` }} />)}</div>
    <div className="lamp-fireflies">{FIREFLIES.map((item, index) => <i key={index} style={{ left: `${item.x * 100}%`, top: `${item.y * 100}%`, width: item.size, height: item.size, animationDuration: `${item.time}s`, animationDelay: `${item.delay}s` }} />)}</div>
  </div>;
}

/* ---------- Abajur e corrente ---------- */
const ANCHOR = { x: 172, y: 258 };
const CORD = 172;
const PULL_TO_TOGGLE = 26;
const PLEATS = 26;

export function Lamp({ lit, muted, onToggle }: { lit: boolean; muted: boolean; onToggle: () => void }) {
  const svg = useRef<SVGSVGElement>(null);
  const bead = useRef<SVGPathElement>(null);
  const handle = useRef<SVGGElement>(null);
  const motion = useRef({ angle: 0, spin: 0, stretch: 0, speed: 0, dragging: false, moved: 0, from: { x: 0, y: 0 }, frame: 0, last: 0 });

  // A corrente é desenhada direto no SVG (sem recriar a tela a cada quadro).
  const draw = useCallback(() => {
    const { angle, stretch } = motion.current;
    const length = CORD + stretch;
    const end = { x: ANCHOR.x + Math.sin(angle) * length, y: ANCHOR.y + Math.cos(angle) * length };
    const bend = { x: ANCHOR.x + Math.sin(angle) * length * 0.35, y: ANCHOR.y + length * 0.55 };
    bead.current?.setAttribute("d", `M ${ANCHOR.x} ${ANCHOR.y} Q ${bend.x} ${bend.y} ${end.x} ${end.y}`);
    handle.current?.setAttribute("transform", `translate(${end.x} ${end.y}) rotate(${(-angle * 180) / Math.PI})`);
  }, []);

  const settle = useCallback(() => {
    const state = motion.current;
    if (state.frame) return;
    state.last = performance.now();
    const step = (now: number) => {
      const dt = Math.min(0.032, (now - state.last) / 1000);
      state.last = now;
      if (!state.dragging) {
        // pêndulo (balanço) e mola (esticada), os dois amortecidos
        state.spin += (-38 * Math.sin(state.angle) - 1.5 * state.spin) * dt;
        state.angle += state.spin * dt;
        state.speed += (-420 * state.stretch - 13 * state.speed) * dt;
        state.stretch += state.speed * dt;
      }
      draw();
      const still = !state.dragging && Math.abs(state.angle) < 0.002 && Math.abs(state.spin) < 0.01 && Math.abs(state.stretch) < 0.2 && Math.abs(state.speed) < 1;
      if (still) { state.angle = 0; state.stretch = 0; state.frame = 0; draw(); return; }
      state.frame = requestAnimationFrame(step);
    };
    state.frame = requestAnimationFrame(step);
  }, [draw]);

  useEffect(() => {
    const state = motion.current;
    draw();
    return () => { cancelAnimationFrame(state.frame); state.frame = 0; };
  }, [draw]);

  const still = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  const toggle = () => {
    if (!muted) click();
    if (!still()) { motion.current.speed += 260; motion.current.spin += 0.9; settle(); }
    onToggle();
  };

  /** Ponto do ponteiro nas medidas do desenho. */
  const local = (event: ReactPointerEvent) => {
    const matrix = svg.current?.getScreenCTM();
    if (!matrix) return { x: event.clientX, y: event.clientY };
    const point = new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
    return { x: point.x, y: point.y };
  };

  const down = (event: ReactPointerEvent<HTMLButtonElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    const state = motion.current;
    state.dragging = true;
    state.moved = 0;
    state.from = local(event);
    settle();
  };
  const move = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const state = motion.current;
    if (!state.dragging) return;
    const point = local(event);
    const dy = point.y - state.from.y;
    const dx = point.x - state.from.x;
    state.moved = Math.max(state.moved, Math.hypot(dx, dy));
    state.stretch = Math.max(-12, Math.min(90, dy));
    state.angle = Math.max(-0.9, Math.min(0.9, Math.atan2(dx, CORD + state.stretch)));
    state.spin = 0;
    state.speed = 0;
  };
  const up = () => {
    const state = motion.current;
    if (!state.dragging) return;
    state.dragging = false;
    // Puxão para baixo (ou um toque simples) alterna a luz; arrastar de lado só balança.
    if (state.stretch >= PULL_TO_TOGGLE || state.moved < 5) toggle();
    else settle();
  };

  const topAt = (t: number) => 72 + t * 156;
  const bottomAt = (t: number) => 32 + t * 236;

  return <div className="lamp-stage">
    <svg ref={svg} className="lamp-svg" viewBox="0 0 300 780" aria-hidden="true">
      <defs>
        <linearGradient id="lamp-shade-on" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" className="lamp-s-edge" /><stop offset=".45" className="lamp-s-mid" /><stop offset=".62" className="lamp-s-mid" /><stop offset="1" className="lamp-s-edge" />
        </linearGradient>
        <linearGradient id="lamp-shade-glow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#fff" stopOpacity=".55" /></linearGradient>
        <linearGradient id="lamp-cone" x1="0" y1="0" x2="0" y2="1"><stop offset="0" className="lamp-s-cone" stopOpacity=".34" /><stop offset="1" className="lamp-s-cone" stopOpacity="0" /></linearGradient>
        <linearGradient id="lamp-brass" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#5c4318" /><stop offset=".45" stopColor="#e8c878" /><stop offset="1" stopColor="#6b4e1d" /></linearGradient>
        <linearGradient id="lamp-wood" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#3b1f10" /><stop offset=".5" stopColor="#9a5c34" /><stop offset="1" stopColor="#3b1f10" /></linearGradient>
      </defs>

      <polygon className="lamp-light lamp-cone" points="34,240 266,240 620,510 700,780 -320,780 -300,392" fill="url(#lamp-cone)" />
      <ellipse className="lamp-floor" cx="150" cy="764" rx="150" ry="14" />
      <path className="lamp-cable" d="M150 745 C 128 766, 60 764, -40 764" />

      <g className="lamp-body">
        {/* tripé */}
        <path d="M148 492 L 62 752" stroke="url(#lamp-wood)" strokeWidth="9" strokeLinecap="round" />
        <path d="M150 492 L 152 736" stroke="url(#lamp-wood)" strokeWidth="6" strokeLinecap="round" opacity=".7" />
        <path d="M152 492 L 240 752" stroke="url(#lamp-wood)" strokeWidth="9" strokeLinecap="round" />
        {[[62, 752], [240, 752], [152, 736]].map(([x, y]) => <path key={`${x}`} d={`M${x} ${y - 12} L ${x + (x < 150 ? -4 : x > 154 ? 4 : 0)} ${y + 2}`} stroke="url(#lamp-brass)" strokeWidth="10" strokeLinecap="round" />)}
        {/* haste e ferragens */}
        <rect x="147" y="258" width="6" height="214" fill="url(#lamp-brass)" />
        <rect x="140" y="466" width="20" height="30" rx="4" fill="url(#lamp-brass)" />
        <rect x="160" y="478" width="12" height="5" fill="url(#lamp-brass)" /><circle cx="174" cy="480" r="5" fill="url(#lamp-brass)" />
        <rect x="139" y="240" width="22" height="20" rx="4" fill="url(#lamp-brass)" />
        <rect x="159" y="254" width="14" height="6" rx="2" fill="url(#lamp-brass)" />
        <path d="M150 52 V 30" stroke="url(#lamp-brass)" strokeWidth="4" /><circle cx="150" cy="26" r="7" fill="url(#lamp-brass)" />
        <path d="M132 52 Q 150 34 168 52" fill="none" stroke="url(#lamp-brass)" strokeWidth="2.5" />
      </g>

      {/* cúpula pregueada: apagada e acesa uma sobre a outra, para a luz surgir suavemente */}
      <g className="lamp-shade-off">
        <path d="M72 52 L 228 52 L 268 232 Q 150 258 32 232 Z" fill="#14141b" />
        {Array.from({ length: PLEATS }, (_, i) => <path key={i} d={`M${topAt(i / PLEATS) + 3} 53 L ${bottomAt(i / PLEATS) + 4} 236`} stroke={i % 2 ? "#262735" : "#1b1c26"} strokeWidth="4" />)}
      </g>
      <g className="lamp-light">
        <path d="M72 52 L 228 52 L 268 232 Q 150 258 32 232 Z" fill="url(#lamp-shade-on)" />
        <path d="M72 52 L 228 52 L 268 232 Q 150 258 32 232 Z" fill="url(#lamp-shade-glow)" />
        {Array.from({ length: PLEATS + 1 }, (_, i) => <path key={i} d={`M${topAt(i / PLEATS)} 52 L ${bottomAt(i / PLEATS)} ${232 + Math.sin((i / PLEATS) * Math.PI) * 12}`} stroke="#6b3412" strokeOpacity=".36" strokeWidth="1.8" />)}
        {Array.from({ length: PLEATS }, (_, i) => <path key={`h${i}`} d={`M${topAt((i + 0.5) / PLEATS)} 54 L ${bottomAt((i + 0.5) / PLEATS)} ${230 + Math.sin(((i + 0.5) / PLEATS) * Math.PI) * 12}`} stroke="#fff" strokeOpacity=".24" strokeWidth="2.4" />)}
        <ellipse cx="150" cy="238" rx="108" ry="11" className="lamp-mouth" />
      </g>
      <ellipse cx="150" cy="52" rx="78" ry="7" className="lamp-rim" />
      <path d="M32 232 Q 150 258 268 232" className="lamp-rim" />

      {/* corrente: desenhada pelo código acima */}
      <path ref={bead} className="lamp-chain" d={`M ${ANCHOR.x} ${ANCHOR.y} L ${ANCHOR.x} ${ANCHOR.y + CORD}`} />
      <g ref={handle} transform={`translate(${ANCHOR.x} ${ANCHOR.y + CORD})`}>
        <circle r="3.4" cy="2" fill="url(#lamp-brass)" />
        <path d="M-5 8 Q 0 5 5 8 L 7 34 Q 0 40 -7 34 Z" fill="url(#lamp-wood)" />
        <rect x="-5" y="8" width="10" height="4" fill="url(#lamp-brass)" />
      </g>
    </svg>

    <button type="button" className="lamp-pull" aria-pressed={lit} aria-label={lit ? "Puxar a corrente para apagar a luz" : "Puxar a corrente para acender a luz"}
      onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { motion.current.dragging = false; settle(); }}
      onClick={(event) => { if (event.detail === 0) toggle(); }} />
    <span className="lamp-hint" aria-hidden="true">{lit ? "Puxe de novo para apagar" : "Puxe a corrente"}</span>
  </div>;
}
