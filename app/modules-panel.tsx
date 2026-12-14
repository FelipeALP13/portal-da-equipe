"use client";

// Administração → Módulos: liga ou desliga as partes opcionais do Portal.
import { useState } from "react";
import { useModules } from "./modules-context";
import type { Modules } from "./modules";

const OPTIONS: { key: keyof Modules; label: string; description: string }[] = [
  { key: "copa", label: "Copa: estoque e compras", description: "Itens da copa, lista de compras, pedidos da equipe e relatórios." },
  { key: "maintenance", label: "Manutenção do escritório", description: "Pedidos de conserto e acompanhamento." },
  { key: "planning", label: "Planejamento Anual", description: "Plano do ano com objetivos, iniciativas e documento oficial. Só administradores e líderes de time veem." },
];

export function ModulesPanel() {
  const { modules, setModules } = useModules();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: "success" | "error"; text: string } | null>(null);

  async function change(key: keyof Modules, on: boolean) {
    const next = { ...modules, [key]: on };
    setBusy(true);
    setMessage(null);
    try {
      const response = await fetch("/api/modules", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "save", ...next }) });
      const data = await response.json() as { modules?: Modules; error?: string };
      if (!response.ok || !data.modules) throw new Error(data.error || "Não foi possível salvar.");
      setModules(data.modules);
      setMessage({ tone: "success", text: "Salvo. Quem já está com o Portal aberto vê a mudança ao recarregar a página." });
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof Error ? error.message : "Não foi possível salvar." });
    } finally {
      setBusy(false);
    }
  }

  return <section className="report-card modules-panel">
    <h3>Módulos</h3>
    <p className="muted">Desligar esconde o módulo para toda a equipe. Nada é apagado: ao ligar de novo, os dados voltam como estavam.</p>
    <ul>{OPTIONS.map((option) => <li key={option.key}>
      <label>
        <input type="checkbox" checked={modules[option.key]} disabled={busy} onChange={(event) => void change(option.key, event.target.checked)} />
        <span><strong>{option.label}</strong><small>{option.description}</small></span>
      </label>
    </li>)}</ul>
    {message && <p className={`alert ${message.tone}`} role="status">{message.text}</p>}
  </section>;
}
