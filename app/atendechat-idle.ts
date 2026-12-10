// Inatividade da moldura do AtendeChat: quando descarregá-la. Regras puras (sem navegador), testáveis.
// A moldura fica montada, escondida, nas trocas de módulo. Depois de 30 minutos fora do Atendimento ela é removida, a menos
// que haja mensagem não enviada (o texto digitado nunca é descartado). Ao voltar, monta de novo e entra pelo login único.
export const IDLE_UNLOAD_MS = 30 * 60 * 1000;
/** De quanto em quanto tempo conferir se já é hora. */
export const IDLE_CHECK_MS = 30 * 1000;

/** Só no desenvolvimento: `localStorage["atd.idleMs"]` encurta o prazo para os testes (mínimo 5 s). Em produção é ignorado. */
export function idleLimitMs(storage: Pick<Storage, "getItem"> | null | undefined, dev: boolean): number {
  if (!dev) return IDLE_UNLOAD_MS;
  const value = Number(storage?.getItem?.("atd.idleMs"));
  return Number.isFinite(value) && value >= 5000 ? value : IDLE_UNLOAD_MS;
}

/**
 * Descarrega só se a pessoa saiu do Atendimento (`leftAt`), já passou o prazo e não há nada por enviar.
 * `leftAt` nulo = está no Atendimento (ou nunca saiu): nunca descarrega.
 */
export function shouldUnload(input: { leftAt: number | null; now: number; dirty: boolean; limitMs: number }): boolean {
  if (input.leftAt === null || input.dirty) return false;
  return input.now - input.leftAt >= input.limitMs;
}
