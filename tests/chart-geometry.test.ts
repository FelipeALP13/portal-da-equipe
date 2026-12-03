import assert from "node:assert/strict";
import test from "node:test";
import { onTimePercent, plotPoints, smoothPath } from "../app/chart-geometry.ts";

test("os pontos vão de ponta a ponta, com o maior valor no topo", () => {
  assert.deepEqual(plotPoints([0, 5, 10], 10, 100, 50), [{ x: 0, y: 50 }, { x: 50, y: 25 }, { x: 100, y: 0 }]);
});

test("tudo zero fica na base, sem dividir por zero", () => {
  assert.deepEqual(plotPoints([0, 0], 0, 10, 20), [{ x: 0, y: 20 }, { x: 10, y: 20 }]);
});

test("a linha suave começa no primeiro ponto e usa alças na horizontal", () => {
  assert.equal(smoothPath([{ x: 0, y: 10 }, { x: 10, y: 0 }]), "M0 10 C5 10 5 0 10 0");
  assert.equal(smoothPath([]), "");
});

test("parte no prazo", () => {
  assert.equal(onTimePercent(4, 1), 75);
  assert.equal(onTimePercent(3, 9), 0);
  assert.equal(onTimePercent(0, 0), null);
});
