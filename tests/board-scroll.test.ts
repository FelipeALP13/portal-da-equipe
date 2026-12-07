import { test } from "node:test";
import assert from "node:assert/strict";
import { edgeSpeed } from "../app/board-scroll.ts";

test("quadro: no meio não rola; perto da borda rola, e mais rápido quanto mais perto", () => {
  assert.equal(edgeSpeed(500, 0, 1000), 0);
  assert.ok(edgeSpeed(950, 0, 1000) > 0);
  assert.ok(edgeSpeed(990, 0, 1000) > edgeSpeed(950, 0, 1000));
  assert.ok(edgeSpeed(20, 0, 1000) < 0);
});

test("quadro: passar da borda usa a velocidade máxima, e área estreita mantém um meio parado", () => {
  assert.equal(edgeSpeed(1400, 0, 1000), 22);
  assert.equal(edgeSpeed(-50, 0, 1000), -22);
  assert.equal(edgeSpeed(60, 0, 120), 0);
  assert.equal(edgeSpeed(10, 5, 5), 0);
});
