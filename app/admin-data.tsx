"use client";

// Administração › Dados e cópias: cópia de segurança e exportação.
import { useState } from "react";
import DatabaseBackup from "lucide-react/icons/database-backup";
import Download from "lucide-react/icons/download";
import ExportPanel from "./export-panel";
import { downloadXlsx, type SheetData } from "./xlsx-writer";

function todayInSaoPaulo() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Sao_Paulo" }).format(new Date());
}

/** Data gravada pelo banco (UTC, sem fuso) → horário de Brasília para leitura. */
function localStamp(value: string) {
  const date = new Date(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(value) ? `${value.replace(" ", "T")}Z` : value);
  return date.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function AdminData() {
  const today = todayInSaoPaulo();
  const [error, setError] = useState("");
  const [backingUp, setBackingUp] = useState(false);
  const [backupInfo, setBackupInfo] = useState("");

  async function downloadBackup() {
    setBackingUp(true);
    setError("");
    setBackupInfo("");
    try {
      const response = await fetch("/api/admin?view=backup", { cache: "no-store" });
      const data = await response.json() as { tables?: { name: string; columns: string[]; rows: unknown[][]; truncated: boolean }[]; generatedAt?: string; error?: string };
      if (!response.ok || !data.tables) throw new Error(data.error || "Não foi possível gerar a cópia.");
      const sheets: SheetData[] = [
        { name: "Sobre", columns: [{ header: "Informação", width: 28 }, { header: "Valor", width: 70 }], rows: [
          ["Gerado em", localStamp(data.generatedAt ?? new Date().toISOString())],
          ["Conteúdo", "Uma aba por tabela do Portal, com todas as linhas."],
          ["Fora da cópia", "Senhas, chaves de API do Jira, sessões de login e tentativas de login."],
          ...data.tables.filter((table) => table.truncated).map((table) => [`Atenção: ${table.name}`, "Tabela muito grande: só as primeiras 50.000 linhas."]),
        ] },
        ...data.tables.map((table) => ({
          name: table.name,
          columns: table.columns.map((column) => ({ header: column, width: Math.min(40, Math.max(10, column.length + 4)) })),
          rows: table.rows.map((row) => row.map((value) => (value === null || value === undefined ? null : typeof value === "number" ? value : String(value)))) as (string | number | null)[][],
        })),
      ];
      downloadXlsx(`copia-portal-${today}.xlsx`, sheets);
      const total = data.tables.reduce((sum, table) => sum + table.rows.length, 0);
      setBackupInfo(`Cópia baixada: ${data.tables.length} tabelas, ${total.toLocaleString("pt-BR")} linhas. Guarde o arquivo em local seguro: ele tem dados de clientes e da equipe.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível gerar a cópia.");
    } finally {
      setBackingUp(false);
    }
  }

  return <>
    <section className="admin-backup">
      <span><DatabaseBackup /></span>
      <div><h3>Cópia de segurança</h3><p>Baixa todos os dados do Portal num arquivo Excel, uma aba por tabela. Senhas, chaves do Jira e sessões de login ficam de fora. Recomendado uma vez por semana.</p>{backupInfo && <p className="admin-backup-ok">{backupInfo}</p>}</div>
      <button className="primary-button" onClick={downloadBackup} disabled={backingUp}><Download size={15} /> {backingUp ? "Gerando..." : "Baixar cópia"}</button>
    </section>

    {error && <p className="alert error" role="alert">{error}</p>}
    <ExportPanel />
  </>;
}
