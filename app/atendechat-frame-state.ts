// Estados da moldura do AtendeChat no Portal (máquina pura, testável). O Portal só mostra uma cobertura própria quando
// ELE falha (código negado, servidor fora do ar, moldura que não respondeu); os erros da moldura ela mesma mostra.
export type FrameStatus = "idle" | "loading" | "requesting" | "exchanging" | "connected" | "error" | "expired";
export type FrameState = { status: FrameStatus; message: string };

export const INITIAL_FRAME: FrameState = { status: "idle", message: "" };
/** Sem `atd:ready` neste tempo, a moldura é dada como sem resposta (bloqueada ou fora do ar). */
export const READY_TIMEOUT_MS = 15_000;
/** Sem resposta depois de mandar o código, a troca é dada como falha. */
export const EXCHANGE_TIMEOUT_MS = 20_000;
export const MIN_CODE_INTERVAL_MS = 2_000;

export type FrameEvent =
  | { type: "open" }
  | { type: "ready" }
  | { type: "code_sent" }
  | { type: "code_denied"; message: string }
  | { type: "session"; state: "ready" | "expired" | "error"; reason?: string }
  | { type: "timeout" }
  | { type: "retry" }
  | { type: "logout" };

export function frameReducer(state: FrameState, event: FrameEvent): FrameState {
  switch (event.type) {
    case "open": return state.status === "idle" ? { status: "loading", message: "" } : state;
    case "retry": return { status: "loading", message: "" };
    // A moldura avisou que está pronta: só então o Portal pede um código (um por vez).
    case "ready": return state.status === "requesting" || state.status === "exchanging" ? state : { status: "requesting", message: "" };
    case "code_sent": return state.status === "requesting" ? { status: "exchanging", message: "" } : state;
    case "code_denied": return { status: "error", message: event.message };
    case "session":
      if (event.state === "ready") return { status: "connected", message: "" };
      // A moldura avisa "expirou" logo depois de `atd:ready`; com um código já a caminho, o estado não retrocede.
      if (event.state === "expired") return state.status === "requesting" || state.status === "exchanging" ? state : { status: "expired", message: "" };
      // Erro da própria moldura: ela mostra a mensagem e o botão. O Portal só guarda o estado.
      return { status: "error", message: "" };
    case "timeout":
      if (state.status === "loading") return { status: "error", message: "O AtendeChat não respondeu. Confira se ele está no ar e tente de novo." };
      if (state.status === "exchanging") return { status: "error", message: "A entrada no AtendeChat demorou demais. Tente de novo." };
      return state;
    case "logout": return INITIAL_FRAME;
    default: return state;
  }
}

/** Quando o Portal deve mostrar a própria cobertura por cima da moldura. */
export const showsOverlay = (state: FrameState) => state.status === "error" && state.message !== "";
