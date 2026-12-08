// Prazos de SLA configuráveis (Administração → Chamados). Regras puras, testadas, usadas no servidor e na tela.
// Cada chamado guarda os prazos com que nasceu: mudar a regra vale só para o que for criado depois
// (ou para o chamado que mudar de urgência).
import type { TicketUrgency } from "./tickets";

export type SlaRules = { response: Record<TicketUrgency, number>; resolution: Record<TicketUrgency, number> };

export const DEFAULT_SLA_RULES: SlaRules = {
  response: { critical: 2, high: 8, normal: 24, low: 72 },
  resolution: { critical: 8, high: 48, normal: 120, low: 240 },
};

export const MAX_SLA_HOURS = 2160;
const URGENCIES: [TicketUrgency, string][] = [["critical", "Crítica"], ["high", "Alta"], ["normal", "Normal"], ["low", "Baixa"]];

const isHours = (value: unknown): value is number => typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= MAX_SLA_HOURS;

/** O que está salvo (texto JSON) → regra válida; o que faltar ou vier errado volta ao padrão. */
export function parseSlaRules(raw: string | null | undefined): SlaRules {
  let data: Partial<Record<keyof SlaRules, Record<string, unknown>>> = {};
  try { data = raw ? JSON.parse(raw) as typeof data : {}; } catch { data = {}; }
  const side = (key: keyof SlaRules) => Object.fromEntries(URGENCIES.map(([urgency]) => {
    const value = data?.[key]?.[urgency];
    return [urgency, isHours(value) ? value : DEFAULT_SLA_RULES[key][urgency]];
  })) as Record<TicketUrgency, number>;
  return { response: side("response"), resolution: side("resolution") };
}

/** Confere o que veio da tela. Devolve a mensagem do problema ou null. */
export function slaRulesError(input: unknown) {
  const data = input as Partial<Record<keyof SlaRules, Record<string, unknown>>> | null;
  for (const [urgency, label] of URGENCIES) {
    const response = data?.response?.[urgency], resolution = data?.resolution?.[urgency];
    if (!isHours(response) || !isHours(resolution)) return `${label}: informe horas inteiras entre 1 e ${MAX_SLA_HOURS}.`;
    if (resolution < response) return `${label}: o prazo de solução não pode ser menor que o de primeira resposta.`;
  }
  return null;
}

/** Os dois prazos que o chamado dessa urgência guarda. */
export const hoursFor = (rules: SlaRules, urgency: TicketUrgency) => ({ responseHours: rules.response[urgency], resolutionHours: rules.resolution[urgency] });

/** Para o histórico, com nomes de tela. */
export const slaRuleValues = (rules: SlaRules) => Object.fromEntries(URGENCIES.map(([urgency, label]) => [label, `resposta ${rules.response[urgency]} h, solução ${rules.resolution[urgency]} h`]));
