"use client";

import { useCallback, useEffect, useState } from "react";
import Link2 from "lucide-react/icons/link-2";
import { askConfirm } from "./confirm-dialog";

type Person = { id: number; name: string; role: string; active: boolean };
type AtendechatUser = { id: number; name: string; email: string; profile: string };
type LinkRow = { memberId: number; atendechatUserId: number; atendechatUserName: string; linkedByName: string; createdAt: string; status: "ok" | "missing" | null; currentName: string | null; pendingRevocation: boolean };
type LinksData = { configured: boolean; atendechatError: string | null; atendechatUsers: AtendechatUser[] | null; people: Person[]; links: LinkRow[] };
type Revocation = { id: number; atendechatUserId: number; memberName: string; reasonLabel: string; scope: string; attempts: number; lastError: string; stalled: boolean; createdAt: string; completedAt: string | null; completedBy: string | null; requestedByName: string };
type RevocationsData = { pending: Revocation[]; done: Revocation[] };

const when = (value: string | null) => value ? new Date(value).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "nunca";

async function post(path: string, payload: Record<string, unknown>) {
  const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
  const data = await response.json().catch(() => ({})) as { error?: string; pendingRevocation?: boolean; ok?: boolean };
  if (!response.ok) throw new Error(data.error || "Não foi possível concluir.");
  return data;
}

/** Administração → Integrações: quem é quem entre o Portal e o AtendeChat, e os pedidos de encerrar sessões ainda não entregues. */
export function AtendechatLinksPanel() {
  const [links, setLinks] = useState<LinksData | null>(null);
  const [revocations, setRevocations] = useState<RevocationsData | null>(null);
  const [choice, setChoice] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    try {
      const [first, second] = await Promise.all([fetch("/api/atendechat/links", { cache: "no-store" }), fetch("/api/atendechat/revocations", { cache: "no-store" })]);
      const linksData = await first.json() as LinksData & { error?: string };
      if (!first.ok) throw new Error(linksData.error || "Não foi possível carregar os vínculos.");
      setLinks(linksData);
      const revData = await second.json() as RevocationsData & { error?: string };
      if (second.ok) setRevocations(revData);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível carregar os vínculos.");
    }
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => { void load(); }, 0); return () => window.clearTimeout(timer); }, [load]);

  async function run(key: string, work: () => Promise<string>) {
    setBusy(key); setError(""); setNotice("");
    try { setNotice(await work()); await load(); } catch (err) { setError(err instanceof Error ? err.message : "Não foi possível concluir."); } finally { setBusy(null); }
  }

  if (!links) return <section className="report-card ai-settings">{error ? <p className="modal-error" role="alert">{error}</p> : <div className="loading-list"><span /></div>}</section>;

  const byMember = new Map(links.links.map((row) => [row.memberId, row]));
  const takenUsers = new Set(links.links.map((row) => row.atendechatUserId));
  const users = links.atendechatUsers;
  const pending = revocations?.pending ?? [];

  const attach = (person: Person, current?: LinkRow) => run(`link-${person.id}`, async () => {
    const userId = Number(choice[person.id]);
    if (!userId) throw new Error("Escolha o usuário do AtendeChat.");
    const result = await post("/api/atendechat/links", { action: "link", memberId: person.id, atendechatUserId: userId });
    setChoice((value) => ({ ...value, [person.id]: "" }));
    return current ? `Vínculo de ${person.name} trocado.${result.pendingRevocation ? " As sessões do usuário antigo ainda estão sendo encerradas." : ""}` : `${person.name} agora abre o AtendeChat com esse usuário.`;
  });
  const detach = async (person: Person) => {
    if (!(await askConfirm(`Desfazer o vínculo de ${person.name}? As sessões dela abertas pelo Portal no AtendeChat serão encerradas. O login próprio dela no AtendeChat não muda.`, { confirmLabel: "Desfazer vínculo", danger: true }))) return;
    await run(`unlink-${person.id}`, async () => { const result = await post("/api/atendechat/links", { action: "unlink", memberId: person.id }); return result.pendingRevocation ? "Vínculo desfeito. O AtendeChat não respondeu: o encerramento das sessões ficou pendente e será tentado de novo." : "Vínculo desfeito e sessões encerradas."; });
  };
  const endSessions = async (person: Person, all: boolean) => {
    const message = all
      ? `Encerrar todas as sessões de ${person.name} no AtendeChat? Isso inclui o login próprio dela no AtendeChat: ela terá de entrar de novo com a senha.`
      : `Encerrar as sessões de ${person.name} abertas pelo Portal? O login próprio dela no AtendeChat continua.`;
    if (!(await askConfirm(message, { confirmLabel: "Encerrar sessões", danger: true }))) return;
    await run(`end-${person.id}-${all}`, async () => { const result = await post("/api/atendechat/links", { action: "endSessions", memberId: person.id, scope: all ? "all" : "sso", confirm: all ? true : undefined }); return result.pendingRevocation ? "O AtendeChat não respondeu: o encerramento ficou pendente e será tentado de novo." : "Sessões encerradas."; });
  };

  return <section className="report-card ai-settings">
    <div className="report-card-head"><div><h3><Link2 size={16} /> Vínculos com o AtendeChat</h3><p>Cada pessoa entra no AtendeChat como o usuário que você ligar aqui. O Portal nunca liga por e-mail ou nome: cada par é escolha sua. Quem não tem vínculo não consegue abrir o Atendimento.</p></div></div>

    {!links.configured && <p className="modal-error" role="alert">O Portal ainda não tem o segredo e o endereço do servidor do AtendeChat configurados (variáveis PORTAL_SSO_SECRET e ATENDECHAT_API_URL do Portal). Sem isso não é possível ligar pessoas.</p>}
    {links.configured && links.atendechatError && <p className="modal-error" role="alert">Não consegui consultar o AtendeChat agora: {links.atendechatError} Você ainda vê os vínculos salvos, mas não pode ligar ou trocar até ele responder.</p>}
    {notice && <p className="sessions-notice" role="status">{notice}</p>}
    {error && <p className="modal-error" role="alert">{error}</p>}

    <ul className="link-cards" aria-label="Pessoas do Portal e seus usuários do AtendeChat">{links.people.map((person) => {
        const link = byMember.get(person.id);
        const options = (users ?? []).filter((user) => !takenUsers.has(user.id) || user.id === link?.atendechatUserId);
        const picker = <span className="inline-actions">
          <select aria-label={`Usuário do AtendeChat de ${person.name}`} value={choice[person.id] ?? ""} disabled={!users || !person.active || busy !== null} onChange={(event) => setChoice((value) => ({ ...value, [person.id]: event.target.value }))}>
            <option value="">{link ? "Trocar por..." : "Escolha o usuário..."}</option>
            {options.filter((user) => user.id !== link?.atendechatUserId).map((user) => <option key={user.id} value={user.id}>{user.name} · {user.email}</option>)}
          </select>
          <button type="button" className="secondary-button" disabled={!choice[person.id] || busy !== null} onClick={() => void attach(person, link)}>{link ? "Trocar" : "Ligar"}</button>
        </span>;
        return <li key={person.id} className="link-card">
          <div className="link-card-who"><strong>{person.name}</strong>{!person.active && <em> (desativada)</em>}</div>
          <div className="link-card-user">{link
            ? <>{link.currentName ?? link.atendechatUserName} <em>(usuário {link.atendechatUserId})</em>
              {link.status === "missing" && <><br /><strong className="modal-error">Esse usuário não existe mais, foi desativado ou saiu da empresa. Troque o vínculo.</strong></>}
              {link.pendingRevocation && <><br /><em>Aguardando encerrar as sessões antigas. Enquanto isso, o Atendimento fica fechado para este usuário.</em></>}
              <br /><em>Ligado por {link.linkedByName || "administrador"} em {when(link.createdAt)}</em></>
            : <em>Sem vínculo</em>}</div>
          <div className="link-card-actions">
            {picker}
            {link && <span className="inline-actions">
              <button type="button" className="secondary-button" disabled={busy !== null} onClick={() => void endSessions(person, false)}>Encerrar sessões</button>
              <button type="button" className="secondary-button" disabled={busy !== null} onClick={() => void endSessions(person, true)}>Encerrar todas as sessões</button>
              <button type="button" className="primary-button danger-button" disabled={busy !== null} onClick={() => void detach(person)}>Desfazer vínculo</button>
            </span>}
          </div>
        </li>;
      })}</ul>

    <div className="atendechat-bridge">
      <h4>Encerramentos de sessão pendentes</h4>
      {pending.length === 0 ? <p className="ai-note">Nenhum. Quando você desfaz um vínculo, desativa ou exclui uma pessoa, ou ela perde o acesso ao Atendimento, o Portal pede ao AtendeChat que encerre as sessões dela. Se o AtendeChat estiver fora do ar, o pedido fica aqui e é tentado de novo.</p>
        : <ul className="link-cards" aria-label="Encerramentos pendentes">{pending.map((item) => <li key={item.id} className="link-card">
            <div className="link-card-who"><strong>{item.memberName || "Pessoa excluída"}</strong> <em>(usuário {item.atendechatUserId})</em></div>
            <div className="link-card-user">{item.reasonLabel}{item.scope === "all" ? " · todas as sessões" : ""}<br /><em>Pedido em {when(item.createdAt)} por {item.requestedByName}</em><br />{item.stalled ? <strong className="modal-error">Parada: precisa de atenção.</strong> : "Tentando de novo."} {item.attempts} tentativa{item.attempts === 1 ? "" : "s"}.{item.lastError ? <><br /><em>{item.lastError}</em></> : null}</div>
            <div className="link-card-actions"><span className="inline-actions">
              <button type="button" className="secondary-button" disabled={busy !== null} onClick={() => void run(`retry-${item.id}`, async () => { const result = await post("/api/atendechat/revocations", { action: "retry", id: item.id }); return result.ok ? "Sessões encerradas no AtendeChat." : "O AtendeChat ainda não respondeu."; })}>Tentar agora</button>
              <button type="button" className="secondary-button" disabled={busy !== null} onClick={async () => { if (await askConfirm(`Marcar como resolvida? Faça isso só depois de encerrar as sessões de ${item.memberName || "essa pessoa"} pelo próprio AtendeChat.`, { confirmLabel: "Marcar como resolvida" })) await run(`resolve-${item.id}`, async () => { await post("/api/atendechat/revocations", { action: "resolve", id: item.id, confirm: true }); return "Marcada como resolvida."; }); }}>Marcar como resolvida</button>
            </span></div>
          </li>)}</ul>}
      {(revocations?.done.length ?? 0) > 0 && <p className="ai-note">Últimos concluídos: {revocations!.done.slice(0, 5).map((item) => `${item.memberName || "Pessoa excluída"} (${when(item.completedAt)}, ${item.completedBy === "manual" ? "manual" : "automático"})`).join(" · ")}</p>}
    </div>
  </section>;
}
