import { test } from "node:test";
import assert from "node:assert/strict";
import { MERGED_GROUPS, menuKeyFor } from "../app/section-groups.ts";

test("menu enxuto: cada tela juntada pertence a uma entrada só, e a entrada é uma das abas", () => {
  const seen = new Set<string>();
  for (const group of MERGED_GROUPS) {
    assert.ok(group.tabs.some((item) => item.tab === group.entry), `${group.label}: a entrada precisa ser uma das abas`);
    for (const item of group.tabs) { assert.equal(seen.has(item.tab), false, `${item.tab} em dois grupos`); seen.add(item.tab); }
  }
});

test("menu enxuto: a tela aberta acende a entrada certa do menu", () => {
  assert.equal(menuKeyFor("calendar"), "agenda", "Calendário fica dentro de Agenda");
  assert.equal(menuKeyFor("sprints"), "projects");
  assert.equal(menuKeyFor("admin"), "admin", "Administração é uma tela só; os acessos ficam em Pessoas");
  assert.equal(menuKeyFor("portalReports"), "help");
  assert.equal(menuKeyFor("tasks"), "tasks", "telas que não foram juntadas ficam como estão");
});
