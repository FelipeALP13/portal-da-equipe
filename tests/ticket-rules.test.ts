import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_SLA_RULES, hoursFor, parseSlaRules, slaRulesError } from "../app/ticket-rules.ts";
import { firstResponseHours, resolutionHours, resolutionStatus, slaStatus } from "../app/tickets.ts";

test("prazos: o padrão da regra é o mesmo que o Portal já usava", () => {
  assert.deepEqual(DEFAULT_SLA_RULES, { response: firstResponseHours, resolution: resolutionHours });
  assert.deepEqual(parseSlaRules(""), DEFAULT_SLA_RULES);
  assert.equal(parseSlaRules('{"response":{"critical":1,"high":-3,"normal":"x"}}').response.critical, 1);
  assert.equal(parseSlaRules('{"response":{"high":-3}}').response.high, 8);
});

test("prazos: validação da tela", () => {
  assert.equal(slaRulesError(DEFAULT_SLA_RULES), null);
  const change = (side: "response" | "resolution", urgency: string, value: unknown) => ({ ...DEFAULT_SLA_RULES, [side]: { ...DEFAULT_SLA_RULES[side], [urgency]: value } });
  assert.match(slaRulesError(change("response", "high", 0))!, /Alta/);
  assert.match(slaRulesError(change("response", "high", 1.5))!, /inteiras/);
  assert.match(slaRulesError(change("resolution", "low", 3000))!, /Baixa/);
  assert.match(slaRulesError(change("resolution", "critical", 1))!, /menor/);
  assert.match(slaRulesError(null)!, /inteiras/);
});

test("prazos: o chamado vale pelo que guardou, não pela regra do dia", () => {
  const rules = parseSlaRules('{"response":{"critical":10},"resolution":{"critical":20}}');
  const created = "2026-12-08T10:00:00Z", now = new Date("2026-12-08T15:00:00Z");
  const old = { urgency: "critical" as const, responseHours: 2, resolutionHours: 8, createdAt: created, firstResponseAt: null, resolvedAt: null, status: "open" as const };
  const fresh = { ...old, ...hoursFor(rules, "critical") };
  assert.equal(slaStatus(old, now).state, "breached");
  assert.equal(slaStatus(fresh, now).state, "ok");
  assert.equal(resolutionStatus(old, now)?.minutesLeft, 180);
  assert.equal(resolutionStatus(fresh, now)?.minutesLeft, 900);
});
