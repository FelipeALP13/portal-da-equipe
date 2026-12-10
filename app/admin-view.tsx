"use client";

// Administração: cada assunto numa seção, com menu próprio. Só administradores (o servidor confere em cada rota).
import { useEffect, useState } from "react";
import { AdminAudit } from "./admin-audit";
import { AdminData } from "./admin-data";
import type { AdminSection } from "./admin-overview";
import { AdminJira, AdminOverviewPanel, AdminRoles } from "./admin-sections";
import { AiSettingsPanel } from "./ai-panels";
import { AtendechatPanel } from "./atendechat-panel";
import { BrandPanel } from "./brand-panel";
import { IntegrationsPanel } from "./integrations-panel";
import type { MemberAccess } from "./member-access";
import { ModulesPanel } from "./modules-panel";
import PeopleView from "./people-view";
import { AdminTicketRules, AdminTicketTypes } from "./admin-tickets";
import { NavList } from "./nav-list";
import Blocks from "lucide-react/icons/blocks";
import Database from "lucide-react/icons/database";
import LayoutDashboard from "lucide-react/icons/layout-dashboard";
import Palette from "lucide-react/icons/palette";
import Plug from "lucide-react/icons/plug";
import ScrollText from "lucide-react/icons/scroll-text";
import Ticket from "lucide-react/icons/ticket";
import UserRoundCog from "lucide-react/icons/user-round-cog";
import Users from "lucide-react/icons/users";
import UsersRound from "lucide-react/icons/users-round";

const SAVED = "portal.admin";
type MenuItem = { key: AdminSection; label: string; hint: string; icon: typeof Users };
const MENU: { group: string; items: MenuItem[] }[] = [
  { group: "Geral", items: [{ key: "overview", label: "Visão geral", hint: "Resumo e pontos de atenção", icon: LayoutDashboard }] },
  { group: "Pessoas", items: [
    { key: "users", label: "Usuários", hint: "Quem entra e com qual perfil", icon: Users },
    { key: "teams", label: "Times", hint: "Equipes e seus líderes", icon: UsersRound },
    { key: "roles", label: "Perfis e permissões", hint: "O que cada perfil pode fazer", icon: UserRoundCog },
  ] },
  { group: "Sistema", items: [
    { key: "brand", label: "Marca", hint: "Nome, logo, cores e tela de entrada", icon: Palette },
    { key: "modules", label: "Módulos", hint: "Quais telas a equipe vê", icon: Blocks },
    { key: "tickets", label: "Chamados", hint: "Prazos e tipos de chamado", icon: Ticket },
    { key: "integrations", label: "Integrações", hint: "Jira, AtendeChat e IA", icon: Plug },
  ] },
  { group: "Segurança e dados", items: [
    { key: "audit", label: "Auditoria", hint: "Quem fez o quê e quando", icon: ScrollText },
    { key: "data", label: "Dados e cópias", hint: "Cópia de segurança e exportação", icon: Database },
  ] },
];

function saved(): AdminSection {
  try {
    const value = window.sessionStorage.getItem(SAVED) as AdminSection | null;
    return value && MENU.some((entry) => entry.items.some((item) => item.key === value)) ? value : "overview";
  } catch { return "overview"; }
}

export default function AdminView({ access }: { access: MemberAccess }) {
  const [section, setSection] = useState<AdminSection>(saved);
  useEffect(() => { try { window.sessionStorage.setItem(SAVED, section); } catch { /* só preferência */ } }, [section]);

  return <div className="admin-layout">
    <NavList className="admin-nav" label="Seções da Administração" value={section} onChange={setSection} activeRef={(button) => button?.scrollIntoView({ block: "nearest", inline: "nearest" })}
      groups={MENU.map((entry) => ({ title: entry.group, items: entry.items.map((item) => ({ key: item.key, label: item.label, hint: item.hint, icon: <item.icon size={16} aria-hidden="true" /> })) }))} />
    <div className="admin-page">
      {section === "overview" && <AdminOverviewPanel onGo={setSection} />}
      {section === "users" && <PeopleView key="access" only="access" access={access} />}
      {section === "teams" && <PeopleView key="teams" only="teams" />}
      {section === "roles" && <AdminRoles members={access.members} onEdit={access.onEditMember} />}
      {section === "brand" && <BrandPanel />}
      {section === "modules" && <ModulesPanel />}
      {section === "tickets" && <><AdminTicketRules /><AdminTicketTypes /></>}
      {section === "integrations" && <><AdminJira /><AtendechatPanel /><IntegrationsPanel /><AiSettingsPanel /></>}
      {section === "audit" && <AdminAudit />}
      {section === "data" && <AdminData />}
    </div>
  </div>;
}
