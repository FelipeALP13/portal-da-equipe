"use client";

// Pessoas › Acessos (só administradores): login, perfil, ativar, desconectar, duas etapas e excluir.
// A busca e o filtro de time vêm da barra de Pessoas; o servidor confere a permissão em cada ação.
import { askConfirm, showNotice } from "./confirm-dialog";
import { endMemberSessions } from "./sessions-panel";
import { resetMemberTwoFactor } from "./two-factor-panel";
import ShieldOff from "lucide-react/icons/shield-off";
import LogOut from "lucide-react/icons/log-out";
import Pencil from "lucide-react/icons/pencil";
import Search from "lucide-react/icons/search";
import Trash2 from "lucide-react/icons/trash-2";
import { type MemberRole, type Member, type CurrentUser, MemberVisual } from "./dashboard-shared";

export type MemberAccess = {
  members: Member[];
  currentUser: CurrentUser | null;
  saving: boolean;
  onAddMember: () => void;
  onEditMember: (member: Member) => void;
  onDeleteMember: (member: Member) => void;
  onUpdateRole: (userId: string, role: MemberRole) => void;
  onUpdateActive: (userId: string, active: boolean) => void;
};

export function AccessTable({ members, layout, currentUser, saving, onEditMember, onDeleteMember, onUpdateRole, onUpdateActive }: Omit<MemberAccess, "onAddMember"> & { layout: "cards" | "list" }) {
  return <div className="team-panel">
    <details className="access-profiles">
      <summary>O que cada perfil pode fazer</summary>
      <div className="permission-cards">
        <article><strong>Administrador</strong><p>Acesso total: cria usuários, monta os times, edita a escala, atende qualquer chamado e pode excluir demandas e chamados.</p></article>
        <article><strong>Membro</strong><p>Cria e edita demandas, abre chamados e atende os do seu time. No estoque e na escala, faz o que o administrador liberar.</p></article>
        <article><strong>Somente leitura</strong><p>Consulta demandas, chamados, escala, estoque e pessoas, sem alterar nada.</p></article>
      </div>
    </details>
    {members.length ? <div className={`team-table ${layout === "cards" ? "cards" : ""}`}>
      <div className="team-table-head"><span>Usuário</span><span>Permissão</span><span>Status</span><span>Entrada</span><span>Ações</span></div>
      {members.map((member) => <div className="team-row" key={member.userId}>
        <div className="member-cell"><MemberVisual member={member} /><div><strong>{member.name}</strong><small>@{member.username || "acesso-pendente"} · {member.email}{member.userId === currentUser?.userId ? " · você" : ""}</small></div></div>
        <select aria-label={`Permissão de ${member.name}`} disabled={saving || member.userId === currentUser?.userId} value={member.role} onChange={(event) => onUpdateRole(member.userId, event.target.value as MemberRole)}><option value="admin">Administrador</option><option value="member">Membro</option><option value="viewer">Somente leitura</option></select>
        <button className={`access-toggle ${member.active ? "active" : "inactive"}`} disabled={saving || member.userId === currentUser?.userId} onClick={() => onUpdateActive(member.userId, !member.active)}>{member.active ? "Ativo" : "Desativado"}</button>
        <span className="member-date">{new Intl.DateTimeFormat("pt-BR").format(new Date(member.createdAt))}</span>
        <div className="member-actions"><button className="member-edit" disabled={member.userId === currentUser?.userId} onClick={async () => {
          if (!await askConfirm(`Desconectar ${member.name} de todos os aparelhos? A pessoa vai precisar entrar de novo com a senha.`)) return;
          try { const ended = await endMemberSessions(member.id); await showNotice(ended ? `${member.name} foi desconectado(a) de ${ended} ${ended === 1 ? "aparelho" : "aparelhos"}.` : `${member.name} não estava conectado(a) em nenhum aparelho.`); } catch (err) { await showNotice(err instanceof Error ? err.message : "Não foi possível desconectar."); }
        }} aria-label={`Desconectar ${member.name} de todos os aparelhos`} title="Desconectar de todos os aparelhos"><LogOut size={15} /></button><button className="member-edit" disabled={member.userId === currentUser?.userId} onClick={async () => {
          if (!await askConfirm(`Desligar a verificação em duas etapas de ${member.name}? Use só se a pessoa perdeu o celular e os códigos de recuperação. Ela entra só com a senha até ligar de novo.`)) return;
          try { await resetMemberTwoFactor(member.id); await showNotice(`Verificação em duas etapas de ${member.name} desligada. A pessoa foi avisada.`); } catch (err) { await showNotice(err instanceof Error ? err.message : "Não foi possível desligar."); }
        }} aria-label={`Desligar a verificação em duas etapas de ${member.name}`} title="Desligar a verificação em duas etapas (perdeu o celular)"><ShieldOff size={15} /></button><button className="member-edit" disabled={member.userId === currentUser?.userId} onClick={() => onEditMember(member)} aria-label={`Editar acesso de ${member.name}`} title={member.userId === currentUser?.userId ? "Use Meu perfil" : "Editar acesso"}><Pencil size={15} /></button><button className="member-delete" disabled={member.userId === currentUser?.userId} onClick={() => onDeleteMember(member)} aria-label={`Excluir ${member.name}`} title="Excluir membro"><Trash2 size={15} /></button></div>
      </div>)}
    </div> : <div className="empty-state compact"><Search /><h3>Ninguém encontrado</h3><p>Ajuste a busca ou o filtro de time.</p></div>}
    <p className="team-access-note">O usuário e a senha dão acesso ao sistema. As permissões são verificadas novamente pelo servidor em cada operação.</p>
  </div>;
}
