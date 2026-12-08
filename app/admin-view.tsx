"use client";

// Administração: cada assunto numa seção, com menu próprio. Só administradores (o servidor confere em cada rota).
import { useEffect, useState } from "react";
import { AdminAudit } from "./admin-audit";
import { AdminData } from "./admin-data";
import type { AdminSection } from "./admin-overview";
import { AdminJira, AdminOverviewPanel, AdminRoles } from "./admin-sections";
import { AiSettingsPanel } from "./ai-panels";
import { BrandPanel } from "./brand-panel";
import { IntegrationsPanel } from "./integrations-panel";
import type { MemberAccess } from "./member-access";
import { ModulesPanel } from "./modules-panel";
import PeopleView from "./people-view";
import { AdminTicketRules, AdminTicketTypes } from "./admin-tickets";

const SAVED = "portal.admin";
const MENU: { group: string; items: [AdminSection, string][] }[] = [
  { group: "Geral", items: [["overview", "Visão geral"]] },
  { group: "Pessoas", items: [["users", "Usuários"], ["teams", "Times"], ["roles", "Perfis e permissões"]] },
  { group: "Sistema", items: [["brand", "Marca"], ["modules", "Módulos"], ["tickets", "Chamados"], ["integrations", "Integrações"]] },
  { group: "Segurança e dados", items: [["audit", "Auditoria"], ["data", "Dados e cópias"]] },
];

function saved(): AdminSection {
  try {
    const value = window.sessionStorage.getItem(SAVED) as AdminSection | null;
    return value && MENU.some((entry) => entry.items.some(([key]) => key === value)) ? value : "overview";
  } catch { return "overview"; }
}

export default function AdminView({ access }: { access: MemberAccess }) {
  const [section, setSection] = useState<AdminSection>(saved);
  useEffect(() => { try { window.sessionStorage.setItem(SAVED, section); } catch { /* só preferência */ } }, [section]);

  return <div className="admin-layout">
    <nav className="admin-nav" aria-label="Seções da Administração">
      {MENU.map((entry) => <div key={entry.group}>
        <small>{entry.group}</small>
        {entry.items.map(([key, label]) => <button key={key} type="button" className={section === key ? "active" : ""} aria-current={section === key ? "page" : undefined} onClick={() => setSection(key)}
          ref={section === key ? (button) => button?.scrollIntoView({ block: "nearest", inline: "nearest" }) : undefined}>{label}</button>)}
      </div>)}
    </nav>
    <div className="admin-page">
      {section === "overview" && <AdminOverviewPanel onGo={setSection} />}
      {section === "users" && <PeopleView key="access" only="access" access={access} />}
      {section === "teams" && <PeopleView key="teams" only="teams" />}
      {section === "roles" && <AdminRoles members={access.members} onEdit={access.onEditMember} />}
      {section === "brand" && <BrandPanel />}
      {section === "modules" && <ModulesPanel />}
      {section === "tickets" && <><AdminTicketRules /><AdminTicketTypes /></>}
      {section === "integrations" && <><AdminJira /><IntegrationsPanel /><AiSettingsPanel /></>}
      {section === "audit" && <AdminAudit />}
      {section === "data" && <AdminData />}
    </div>
  </div>;
}
