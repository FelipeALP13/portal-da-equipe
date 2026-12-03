// Contas dos gráficos da Visão geral nova (puras e testadas). Sem imports: os testes usam direto.

export type Point = { x: number; y: number };

/** Um ponto por valor, espalhados na largura; o zero fica embaixo e o maior valor da escala, em cima. */
export function plotPoints(values: readonly number[], max: number, width: number, height: number): Point[] {
  const top = Math.max(1, max);
  const step = values.length > 1 ? width / (values.length - 1) : 0;
  return values.map((value, index) => ({
    x: values.length > 1 ? index * step : width / 2,
    y: height - (Math.min(Math.max(value, 0), top) / top) * height,
  }));
}

/** Linha suave entre os pontos, sem passar do valor de nenhum deles (as alças ficam na horizontal). */
export function smoothPath(points: readonly Point[]) {
  const round = (value: number) => Math.round(value * 10) / 10;
  return points.map((point, index) => {
    if (!index) return `M${round(point.x)} ${round(point.y)}`;
    const previous = points[index - 1];
    const middle = round((previous.x + point.x) / 2);
    return `C${middle} ${round(previous.y)} ${middle} ${round(point.y)} ${round(point.x)} ${round(point.y)}`;
  }).join(" ");
}

/** Parte (0 a 100) que está no prazo; sem nada em aberto, null (não há o que medir). */
export function onTimePercent(total: number, late: number) {
  if (total <= 0) return null;
  return Math.round(((total - Math.min(Math.max(late, 0), total)) / total) * 100);
}
