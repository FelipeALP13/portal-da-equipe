// Quadro: quanto rolar quando o cartão arrastado chega perto de uma borda (regra pura, testada).
/** Pixels por quadro de animação: negativo volta, positivo avança, zero no meio. Passou da borda, vai no máximo. */
export function edgeSpeed(pointer: number, start: number, end: number, zone = 96, max = 22) {
  // Área pequena: as duas faixas não podem se encontrar no meio.
  const band = Math.min(zone, (end - start) / 3);
  if (band <= 0) return 0;
  const before = start + band - pointer;
  if (before > 0) return -Math.ceil(max * Math.min(1, before / band));
  const after = pointer - (end - band);
  return after > 0 ? Math.ceil(max * Math.min(1, after / band)) : 0;
}
