// Visão geral da Administração: o que merece atenção, a partir de números que o servidor conta. Regra pura (testada).

export type AdminNumbers = {
  activeMembers: number; inactiveMembers: number; admins: number; adminsWithoutTwoStep: number; membersWithoutTeam: number;
  teams: number; teamsWithoutLead: number; activeSessions: number; peopleSeen7: number; peopleSeen30: number;
  openTasks: Record<string, number>; openTickets: Record<string, number>; newTasks30: number; newTickets30: number;
  failedLogins7: number; lastBackupAt: string | null;
  jira: { name: string; active: boolean; lastSyncAt: string | null; failing: boolean }[];
  /** Encerramentos de sessão no AtendeChat parados (várias tentativas ou mais de 1 hora). */
  stalledRevocations?: number;
};

export type AdminSection = "overview" | "users" | "teams" | "roles" | "integrations" | "brand" | "modules" | "tickets" | "audit" | "data";
export type AdminAlert = { text: string; section: AdminSection };

const BACKUP_DAYS = 7;
const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

export function adminAlerts(numbers: AdminNumbers, now: number): AdminAlert[] {
  const alerts: AdminAlert[] = [];
  const add = (condition: boolean, section: AdminSection, text: string) => { if (condition) alerts.push({ section, text }); };
  const failing = numbers.jira.filter((account) => account.active && account.failing);
  add(failing.length > 0, "integrations", `Jira com erro na última busca: ${failing.map((account) => account.name).join(", ")}.`);
  add(!numbers.lastBackupAt || now - Date.parse(numbers.lastBackupAt) > BACKUP_DAYS * 86400000, "data", numbers.lastBackupAt ? `A última cópia de segurança tem mais de ${BACKUP_DAYS} dias.` : "Nenhuma cópia de segurança foi baixada ainda.");
  add((numbers.stalledRevocations ?? 0) > 0, "integrations", `${plural(numbers.stalledRevocations ?? 0, "encerramento de sessão no AtendeChat está parado", "encerramentos de sessão no AtendeChat estão parados")}: a pessoa pode continuar conectada. Abra Integrações.`);
  add(numbers.adminsWithoutTwoStep > 0, "users", `${plural(numbers.adminsWithoutTwoStep, "administrador não usa", "administradores não usam")} a verificação em duas etapas.`);
  add(numbers.admins === 1, "users", "Só há um administrador. Se essa pessoa perder o acesso, ninguém administra o Portal.");
  add(numbers.teamsWithoutLead > 0, "teams", `${plural(numbers.teamsWithoutLead, "time sem líder", "times sem líder")}.`);
  add(numbers.membersWithoutTeam > 0, "teams", `${plural(numbers.membersWithoutTeam, "pessoa ativa sem time", "pessoas ativas sem time")}.`);
  add(numbers.failedLogins7 > 0, "audit", `${plural(numbers.failedLogins7, "tentativa de login com falha", "tentativas de login com falha")} nos últimos 7 dias.`);
  return alerts;
}
