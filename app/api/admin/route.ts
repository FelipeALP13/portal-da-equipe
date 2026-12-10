import { and, count, desc, eq, gt, gte, inArray, like, lte, notInArray, or, sql } from "drizzle-orm";
import { getDb } from "../../../db";
import { atendechatRevocations, auditLogs, jiraConnections, members, sessions, tasks, teamMembers, teams, tickets } from "../../../db/schema";
import type { AdminNumbers } from "../../admin-overview";
import { checkSession } from "../../session-policy";
import { parseSlaRules, slaRulesError, slaRuleValues } from "../../ticket-rules";
import { loadSlaRules, loadTypeRules, saveSlaRules, saveTypeRules } from "../../ticket-rules-store";
import { mergeTypeRules, typeRuleValues } from "../../ticket-types";
import { getSessionMember } from "../../auth-session";
import { auditDenied, writeAudit } from "../../audit";
import { actionsInGroup, describeAction, type AuditGroup } from "../../audit-labels";
import { hasTrustedOrigin } from "../../request-security";
import { readJsonBody } from "../../api-input";

function json(body: unknown, status = 200) {
  return Response.json(body, { status, headers: { "Cache-Control": "no-store" } });
}

// Tabelas que nunca entram na cópia (sessões, travas, tentativas de login, controle de migrações).
const SKIP_TABLES = new Set(["sessions", "auth_rate_limits", "password_reset_tokens", "app_settings", "inventory_locks", "d1_migrations", "__drizzle_migrations", "_cf_KV", "_cf_METADATA", "sqlite_sequence", "review_submissions", "pulse_submissions", "chat_messages", "chat_reactions", "chat_reads", "chat_presence", "chat_topic_reads", "login_challenges", "push_subscriptions", "chat_scheduled", "poll_votes"]);
// Colunas secretas que nunca saem do servidor.
const SECRET_COLUMNS: Record<string, string[]> = { members: ["password_hash", "password_salt", "calendar_token_hash", "totp_secret", "totp_recovery"], jira_connections: ["api_token", "lock_until"], client_systems: ["password_enc"], company_systems: ["password_enc"], one_on_ones: ["private_notes"], integration_keys: ["key_hash"], tickets: ["survey_token"] };
const MAX_ROWS_PER_TABLE = 50000;

// Limites em UTC no mesmo formato gravado pelo banco ("AAAA-MM-DD HH:MM:SS"); a tela converte do horário de Brasília.
const isoStamp = (value: string | null) => (value && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(value) ? value : null);

/** Datas do banco vêm como "AAAA-MM-DD HH:MM:SS" ou ISO; a tela recebe sempre ISO. */
const toIso = (value: string | null) => (value && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(value) ? `${value.replace(" ", "T")}Z` : value);

async function overview(db: ReturnType<typeof getDb>) {
  const stamp = (days: number) => new Date(Date.now() - days * 86400000).toISOString().slice(0, 19).replace("T", " ");
  const [people, links, teamRows, openSessions, openTasks, openTickets, [newTasks], [newTickets], [failed], [backup], seen, jira, recent, [stalled]] = await Promise.all([
    db.select({ id: members.id, role: members.role, active: members.active, twoStep: members.totpEnabledAt }).from(members),
    db.select({ teamId: teamMembers.teamId, memberId: teamMembers.memberId, isLead: teamMembers.isLead }).from(teamMembers),
    db.select({ id: teams.id }).from(teams),
    db.select({ createdAt: sessions.createdAt, expiresAt: sessions.expiresAt, lastSeenAt: sessions.lastSeenAt }).from(sessions).where(gt(sessions.expiresAt, new Date().toISOString())),
    db.select({ status: tasks.status, total: count() }).from(tasks).where(notInArray(tasks.status, ["done", "canceled"])).groupBy(tasks.status),
    db.select({ status: tickets.status, total: count() }).from(tickets).where(notInArray(tickets.status, ["resolved", "canceled"])).groupBy(tickets.status),
    db.select({ total: count() }).from(tasks).where(gte(sql`datetime(${tasks.createdAt})`, stamp(30))),
    db.select({ total: count() }).from(tickets).where(gte(sql`datetime(${tickets.createdAt})`, stamp(30))),
    db.select({ total: count() }).from(auditLogs).where(and(inArray(auditLogs.action, ["login_failed", "login_blocked"]), gte(auditLogs.createdAt, stamp(7)))),
    db.select({ at: auditLogs.createdAt }).from(auditLogs).where(eq(auditLogs.action, "backup_downloaded")).orderBy(desc(auditLogs.createdAt)).limit(1),
    db.select({ userId: auditLogs.actorUserId, last: sql<string>`max(datetime(${auditLogs.createdAt}))` }).from(auditLogs).where(and(inArray(auditLogs.action, ["login", "login_new_place"]), gte(auditLogs.createdAt, stamp(30)))).groupBy(auditLogs.actorUserId),
    db.select({ name: jiraConnections.name, active: jiraConnections.active, lastSyncAt: jiraConnections.lastSyncAt, lastError: jiraConnections.lastError }).from(jiraConnections),
    db.select().from(auditLogs).where(inArray(auditLogs.action, [...actionsInGroup("people"), ...actionsInGroup("data"), ...actionsInGroup("integration")])).orderBy(desc(auditLogs.id)).limit(8),
    // Encerramentos de sessão no AtendeChat parados (8 tentativas ou 1 hora). Sem a tabela, conta zero.
    db.select({ total: count() }).from(atendechatRevocations).where(and(eq(atendechatRevocations.status, "pending"), or(gte(atendechatRevocations.attempts, 8), lte(atendechatRevocations.createdAt, new Date(Date.now() - 3600000).toISOString())))).catch(() => [{ total: 0 }]),
  ]);
  const active = people.filter((person) => person.active);
  const withTeam = new Set(links.map((link) => link.memberId));
  const withLead = new Set(links.filter((link) => link.isLead && active.some((person) => person.id === link.memberId)).map((link) => link.teamId));
  const admins = active.filter((person) => person.role === "admin");
  const byStatus = (rows: { status: string; total: number }[]) => Object.fromEntries(rows.map((row) => [row.status, row.total]));
  const numbers: AdminNumbers = {
    activeMembers: active.length, inactiveMembers: people.length - active.length,
    admins: admins.length, adminsWithoutTwoStep: admins.filter((person) => !person.twoStep).length,
    membersWithoutTeam: active.filter((person) => !withTeam.has(person.id)).length,
    teams: teamRows.length, teamsWithoutLead: teamRows.filter((team) => !withLead.has(team.id)).length,
    // A mesma regra do login: sem uso há 12 horas, a sessão já não vale.
    activeSessions: openSessions.filter((session) => checkSession(session, Date.now()).valid).length,
    peopleSeen7: seen.filter((row) => row.last >= stamp(7)).length, peopleSeen30: seen.length,
    openTasks: byStatus(openTasks), openTickets: byStatus(openTickets), newTasks30: newTasks.total, newTickets30: newTickets.total,
    failedLogins7: failed.total, stalledRevocations: stalled?.total ?? 0, lastBackupAt: toIso(backup?.at ?? null),
    jira: jira.map((account) => ({ name: account.name, active: account.active, lastSyncAt: toIso(account.lastSyncAt), failing: Boolean(account.lastError) })),
  };
  return { numbers, recent: recent.map((row) => ({ id: row.id, actorName: row.actorName, label: describeAction(row.action).label, details: row.details, createdAt: toIso(row.createdAt) })) };
}

export async function GET(request: Request) {
  try {
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member?.active) return json({ error: "Entre com seu usuário e senha para acessar o sistema." }, 401);
    if (member.role !== "admin") {
      await auditDenied(db, member, "Abrir a Administração");
      return json({ error: "Somente administradores." }, 403);
    }
    const params = new URL(request.url).searchParams;
    const view = params.get("view");

    if (view === "overview") return json(await overview(db));
    if (view === "ticketRules") return json({ rules: await loadSlaRules(db), types: await loadTypeRules(db) });

    if (view === "audit") {
      const from = isoStamp(params.get("from"));
      const to = isoStamp(params.get("to"));
      const group = params.get("group") as AuditGroup | null;
      const query = String(params.get("q") ?? "").trim().slice(0, 60);
      const limit = Math.min(Math.max(Number(params.get("limit")) || 50, 1), 2000);
      const offset = Math.max(Math.trunc(Number(params.get("offset"))) || 0, 0);
      const result = params.get("result");
      const filters = [];
      if (from) filters.push(gte(auditLogs.createdAt, from));
      if (to) filters.push(lte(auditLogs.createdAt, to));
      if (group) {
        const actions = actionsInGroup(group);
        if (actions.length) filters.push(inArray(auditLogs.action, actions));
      }
      if (result === "denied") filters.push(eq(auditLogs.result, "denied"));
      if (query) {
        const pattern = `%${query.replace(/[%_]/g, "")}%`;
        filters.push(or(like(auditLogs.actorName, pattern), like(auditLogs.details, pattern), like(auditLogs.origin, pattern), like(auditLogs.beforeValue, pattern), like(auditLogs.afterValue, pattern), eq(auditLogs.requestId, query)));
      }
      const where = filters.length ? and(...filters) : undefined;
      const [rows, [{ total }]] = await Promise.all([
        db.select().from(auditLogs).where(where).orderBy(desc(auditLogs.createdAt), desc(auditLogs.id)).limit(limit).offset(offset),
        db.select({ total: count() }).from(auditLogs).where(where),
      ]);
      return json({
        entries: rows.map((row) => {
          const info = describeAction(row.action);
          return { id: row.id, actorName: row.actorName, action: row.action, label: info.label, group: info.group, sensitive: Boolean(info.sensitive), targetType: row.targetType, targetId: row.targetId, details: row.details, createdAt: row.createdAt, before: row.beforeValue, after: row.afterValue, result: row.result, origin: row.origin, requestId: row.requestId };
        }),
        total,
      });
    }

    if (view === "backup") {
      // Todas as tabelas do banco, menos as de controle; colunas secretas removidas.
      const tables = await db.all<{ name: string }>(sql`select name from sqlite_master where type = 'table' and name not like 'sqlite_%' and name not like '_cf_%' order by name`);
      const result: { name: string; columns: string[]; rows: unknown[][]; truncated: boolean }[] = [];
      for (const { name } of tables) {
        if (SKIP_TABLES.has(name) || !/^[a-z_][a-z0-9_]*$/i.test(name)) continue;
        const rows = await db.all<Record<string, unknown>>(sql.raw(`select * from "${name}" limit ${MAX_ROWS_PER_TABLE + 1}`));
        const secret = new Set(SECRET_COLUMNS[name] ?? []);
        const columns = rows.length ? Object.keys(rows[0]).filter((column) => !secret.has(column)) : [];
        result.push({ name, columns, rows: rows.slice(0, MAX_ROWS_PER_TABLE).map((row) => columns.map((column) => row[column] ?? null)), truncated: rows.length > MAX_ROWS_PER_TABLE });
      }
      await writeAudit(db, { actorUserId: member.userId, actorName: member.name, action: "backup_downloaded", targetType: "database", details: `${result.length} tabelas, ${result.reduce((sum, table) => sum + table.rows.length, 0)} linhas` }).catch((error) => console.error("audit log failed", error));
      return json({ generatedAt: new Date().toISOString(), tables: result });
    }

    return json({ error: "Escolha o que consultar." }, 400);
  } catch (error) {
    console.error("admin request failed", error);
    return json({ error: "Não foi possível concluir esta operação agora." }, 500);
  }
}

/** Registra no histórico que alguém exportou o próprio histórico. */
export async function POST(request: Request) {
  try {
    if (!hasTrustedOrigin(request)) return json({ error: "Origem da solicitação não autorizada." }, 403);
    const db = getDb();
    const member = await getSessionMember(db);
    if (!member?.active || member.role !== "admin") {
      if (member?.active) await auditDenied(db, member, "Mudar configurações da Administração");
      return json({ error: "Somente administradores." }, 403);
    }
    const body = await readJsonBody(request, 8 * 1024 * 1024);
    if (body instanceof Response) return body;
    if (body.action === "saveTicketTypes") {
      const previous = await loadTypeRules(db);
      const merged = mergeTypeRules(previous, body.types, () => `c_${crypto.randomUUID().replaceAll("-", "").slice(0, 8)}`);
      if ("error" in merged) return json({ error: merged.error }, 400);
      await saveTypeRules(db, merged.rules);
      await writeAudit(db, { actorUserId: member.userId, actorName: member.name, action: "ticket_types_updated", targetType: "setting", details: "Tipos de chamado", before: typeRuleValues(previous), after: typeRuleValues(merged.rules) }).catch((error) => console.error("audit log failed", error));
      return json({ types: merged.rules });
    }
    if (body.action === "saveTicketRules") {
      const problem = slaRulesError(body.rules);
      if (problem) return json({ error: problem }, 400);
      const previous = await loadSlaRules(db);
      const rules = parseSlaRules(JSON.stringify(body.rules));
      await saveSlaRules(db, rules);
      await writeAudit(db, { actorUserId: member.userId, actorName: member.name, action: "ticket_rules_updated", targetType: "setting", details: "Prazos de SLA", before: slaRuleValues(previous), after: slaRuleValues(rules) }).catch((error) => console.error("audit log failed", error));
      return json({ rules });
    }
    if (body.action !== "auditExported") return json({ error: "Ação desconhecida." }, 400);
    await writeAudit(db, { actorUserId: member.userId, actorName: member.name, action: "audit_exported", targetType: "audit", details: String(body.details ?? "").slice(0, 200) });
    return json({ ok: true });
  } catch (error) {
    console.error("admin request failed", error);
    return json({ error: "Não foi possível concluir esta operação agora." }, 500);
  }
}
