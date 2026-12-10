"use client";

import { useState } from "react";
import Building2 from "lucide-react/icons/building-2";
import Siren from "lucide-react/icons/siren";
import ClientsView from "./clients-view";
import IncidentsView from "./incidents-view";
import { NavTabs } from "./nav-tabs";

export type ClientsTab = "clients" | "incidents";

/** Clientes e sistemas, com os incidentes (quedas e problemas graves) numa aba ao lado. */
export default function ClientsArea({ initialTab = "clients", onOpenTask, onOpenTicket }: { initialTab?: ClientsTab; onOpenTask: (taskId: number) => void; onOpenTicket: (ticketId: number) => void }) {
  const [tab, setTab] = useState<ClientsTab>(initialTab);
  return <div className="sprints-page">
    <NavTabs className="tasks-scope" label="Seções" value={tab} onChange={setTab} items={[{ key: "clients", label: "Clientes", icon: <Building2 size={14} /> }, { key: "incidents", label: "Incidentes", icon: <Siren size={14} /> }]} />
    {tab === "clients" ? <ClientsView onOpenTask={onOpenTask} onOpenTicket={onOpenTicket} /> : <IncidentsView />}
  </div>;
}
