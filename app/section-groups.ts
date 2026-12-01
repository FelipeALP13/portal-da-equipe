// Menu enxuto (visual novo): quais telas viram uma entrada só no menu. Regras puras (testadas).

export type MergedTab = "agenda" | "calendar" | "projects" | "sprints" | "team" | "admin" | "help" | "portalReports";

/** Grupos de telas que o menu enxuto mostra como uma entrada só (a `entry` é a que aparece no menu). */
export const MERGED_GROUPS: { entry: MergedTab; label: string; tabs: { tab: MergedTab; label: string }[] }[] = [
  { entry: "agenda", label: "Agenda", tabs: [{ tab: "agenda", label: "Minha agenda" }, { tab: "calendar", label: "Calendário da equipe" }] },
  { entry: "projects", label: "Projetos e sprints", tabs: [{ tab: "projects", label: "Projetos" }, { tab: "sprints", label: "Sprints e retros" }] },
  { entry: "team", label: "Administração", tabs: [{ tab: "team", label: "Usuários e permissões" }, { tab: "admin", label: "Marca e segurança" }] },
  { entry: "help", label: "Ajuda", tabs: [{ tab: "help", label: "Manual" }, { tab: "portalReports", label: "Reportar problema" }] },
];

/** A entrada do menu que representa a tela aberta (ex.: Calendário → Agenda). */
export function menuKeyFor(tab: string) {
  return MERGED_GROUPS.find((group) => group.tabs.some((entry) => entry.tab === tab))?.entry ?? tab;
}
