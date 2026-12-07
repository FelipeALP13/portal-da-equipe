// Movimentação em lote (Chamados e Demandas): o que vai acontecer com cada item antes de confirmar.
// Cada módulo tem o próprio planejamento (tickets.ts e tasks.ts) e devolve este formato.
export type BulkItem<Changes> = { id: number; kind: "move" | "same" | "blocked"; changes: Changes; reason: string };
