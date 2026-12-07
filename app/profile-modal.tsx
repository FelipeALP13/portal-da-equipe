"use client";

// Meu perfil: janela grande com a identidade ao lado e o resto em seções. As seções ficam sempre montadas
// (escondidas quando não são a atual): trocar de seção não perde o que está sendo digitado nem os códigos
// de recuperação, e não repete consultas. Dados, imagem e senha vão em "Salvar perfil"; o resto vale na hora.
import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import Image from "next/image";
import Activity from "lucide-react/icons/activity";
import Bot from "lucide-react/icons/bot";
import Camera from "lucide-react/icons/camera";
import Palette from "lucide-react/icons/palette";
import ShieldCheck from "lucide-react/icons/shield-check";
import UserRound from "lucide-react/icons/user-round";
import X from "lucide-react/icons/x";
import { ActivityHeatmap } from "./activity-heatmap";
import { passwordPolicyError } from "./auth-policy";
import { personIcons, roleLabel, uploadImage, VisualEditor, type CurrentUser } from "./dashboard-shared";
import McpAccess from "./mcp-access";
import { OPEN_TOUR_EVENT } from "./product-tour";
import PushPanel from "./push-panel";
import SessionsPanel from "./sessions-panel";
import { TeamChip } from "./tasks-view";
import ThemePicker from "./theme-picker";
import TwoFactorPanel from "./two-factor-panel";

type Section = "data" | "security" | "look" | "ai" | "activity";

const SECTIONS: { key: Section; label: string; hint: string; icon: ReactNode }[] = [
  { key: "data", label: "Meus dados", hint: "Como você aparece nos registros e para a equipe.", icon: <UserRound size={18} /> },
  { key: "security", label: "Segurança", hint: "Senha, verificação em duas etapas e aparelhos conectados.", icon: <ShieldCheck size={18} /> },
  { key: "look", label: "Aparência e avisos", hint: "Tema, avisos no celular e o tour. Estas opções valem na hora.", icon: <Palette size={18} /> },
  { key: "ai", label: "Conectar uma IA", hint: "Chaves pessoais para uma IA agir por você. Valem na hora.", icon: <Bot size={18} /> },
  { key: "activity", label: "Minha atividade", hint: "O que você fez no último ano.", icon: <Activity size={18} /> },
];

type Extra = { memberId: number; jobTitle: string; phone: string; teams: { name: string; color: string; isLead: boolean }[] };

export default function ProfileModal({ user, saving, onClose, onSubmit }: { user: CurrentUser; saving: boolean; onClose: () => void; onSubmit: (payload: Record<string, unknown>, success: string) => Promise<string | null> }) {
  const [section, setSection] = useState<Section>("data");
  const [name, setName] = useState(user.name);
  const [email, setEmail] = useState(user.email);
  const [username, setUsername] = useState(user.username ?? "");
  const [currentPassword, setCurrentPassword] = useState("");
  const [password, setPassword] = useState("");
  const [avatarIcon, setAvatarIcon] = useState(user.avatarIcon ?? "👤");
  const [avatarKey] = useState<string | null>(user.avatarKey ?? null);
  const [avatarMode, setAvatarMode] = useState<"icon" | "image">(user.avatarKey ? "image" : "icon");
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [extra, setExtra] = useState<Extra | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");

  // Cargo, telefone e times vêm da área Pessoas.
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/people", { cache: "no-store" });
        if (!response.ok) return;
        const people = await response.json() as { people: { id: number; jobTitle: string; phone: string }[]; teams: { name: string; color: string; members: { memberId: number; isLead: boolean }[] }[]; me: { id: number } };
        const mine = people.people.find((person) => person.id === people.me.id);
        if (!cancelled && mine) setExtra({
          memberId: mine.id,
          jobTitle: mine.jobTitle,
          phone: mine.phone,
          teams: people.teams.flatMap((team) => team.members.filter((row) => row.memberId === mine.id).map((row) => ({ name: team.name, color: team.color, isLead: row.isLead }))),
        });
      } catch { /* sem a área Pessoas, o perfil continua funcionando */ }
    })();
    return () => { cancelled = true; };
  }, []);

  // No celular as seções rolam de lado: a escolhida fica à vista.
  const sections = useRef<HTMLElement>(null);
  useEffect(() => { sections.current?.querySelector('[aria-current="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" }); }, [section]);

  // Esc fecha, a não ser que o recorte da foto ou uma confirmação esteja por cima.
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => { if (event.key === "Escape" && !event.defaultPrevented && document.querySelectorAll(".modal-layer").length === 1) onClose(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // A foto grande ao lado mostra o que está escolhido, antes mesmo de salvar.
  const localPhoto = useMemo(() => (avatarFile ? URL.createObjectURL(avatarFile) : ""), [avatarFile]);
  useEffect(() => () => { if (localPhoto) URL.revokeObjectURL(localPhoto); }, [localPhoto]);
  const photo = avatarMode === "image" ? localPhoto || (avatarKey ? `/api/media?key=${encodeURIComponent(avatarKey)}` : "") : "";

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    try {
      setError("");
      setUploading(true);
      const passwordError = password ? passwordPolicyError(password) : null;
      if (passwordError) { setSection("security"); throw new Error(passwordError); }
      if (password && !currentPassword) { setSection("security"); throw new Error("Informe sua senha atual para criar uma nova senha."); }
      const uploadedKey = avatarMode === "image" && avatarFile ? await uploadImage(avatarFile, "profile") : avatarMode === "image" ? avatarKey : null;
      // Cargo e telefone moram em Pessoas; salva antes, porque o onSubmit fecha a janela.
      if (extra) {
        const response = await fetch("/api/people", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "updatePerson", memberId: extra.memberId, jobTitle: extra.jobTitle, phone: extra.phone }) });
        if (!response.ok) throw new Error(((await response.json()) as { error?: string }).error || "Não foi possível salvar cargo e telefone.");
      }
      const failure = await onSubmit({ action: "updateProfile", name, email, username, currentPassword, password, avatarIcon, avatarKey: uploadedKey }, "Perfil e acesso atualizados.");
      if (failure) throw new Error(failure);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível salvar.");
    } finally {
      setUploading(false);
    }
  }

  // Campo obrigatório numa seção escondida: abre a seção para o navegador poder apontar o erro.
  function showInvalid(event: React.FormEvent) {
    const field = event.target as HTMLInputElement;
    const hidden = field.closest<HTMLElement>("[data-section]")?.dataset.section as Section | undefined;
    if (!hidden || hidden === section) return;
    setSection(hidden);
    window.setTimeout(() => field.reportValidity(), 60);
  }

  // Enter nos campos que valem na hora (código, nome da chave) não pode salvar e fechar o perfil.
  const keepOpen = (event: KeyboardEvent) => { if (event.key === "Enter" && (event.target as HTMLElement).tagName === "INPUT") event.preventDefault(); };
  const current = SECTIONS.find((item) => item.key === section)!;
  const panel = (key: Section, children: ReactNode, instant = false) => <div className="account-section form-grid" data-section={key} hidden={section !== key} onKeyDown={instant ? keepOpen : undefined}>{children}</div>;

  return <div className="modal-layer">
    <button type="button" className="backdrop" onClick={onClose} aria-label="Fechar janela" />
    <form className="modal account-modal" role="dialog" aria-modal="true" aria-label="Meu perfil" onSubmit={submit} onInvalidCapture={showInvalid}>
      <aside className="account-side">
        <div className="account-identity">
          <button type="button" className="account-photo" onClick={() => setSection("data")} aria-label="Trocar imagem" title="Trocar imagem">
            {photo ? <Image src={photo} alt="" fill sizes="128px" unoptimized /> : <span aria-hidden="true">{avatarIcon || name.slice(0, 2).toUpperCase()}</span>}
            <i aria-hidden="true"><Camera size={15} /></i>
          </button>
          <h2>{name || "Sem nome"}</h2>
          {extra?.jobTitle && <p>{extra.jobTitle}</p>}
          <b className="account-role">{roleLabel(user.role)}</b>
          {extra && (extra.teams.length ? <div className="account-teams">{extra.teams.map((team) => <TeamChip key={team.name} team={team} lead={team.isLead} />)}</div> : <small>Você ainda não está em nenhum time. Peça a um administrador para incluir você.</small>)}
        </div>
        <nav className="account-nav" ref={sections} aria-label="Seções do perfil">
          {SECTIONS.map((item) => <button key={item.key} type="button" aria-current={section === item.key ? "true" : undefined} onClick={() => setSection(item.key)}>{item.icon}<span>{item.label}</span></button>)}
        </nav>
      </aside>

      <div className="account-main">
        <header className="account-head">
          <div><h3>{current.label}</h3><p>{current.hint}</p></div>
          <button type="button" onClick={onClose} aria-label="Fechar"><X /></button>
        </header>

        <div className="account-body">
          {panel("data", <>
            <VisualEditor label="Sua imagem" icons={personIcons} mode={avatarMode} setMode={setAvatarMode} icon={avatarIcon} setIcon={setAvatarIcon} imageKey={avatarKey} file={avatarFile} setFile={setAvatarFile} />
            <label className="full"><span>Nome</span><input required value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex.: Ana Souza" /></label>
            <label><span>Usuário</span><input required minLength={3} autoCapitalize="none" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Ex.: ana" /></label>
            <label><span>E-mail</span><input required type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="ana@empresa.com" /></label>
            {extra && <>
              <label><span>Cargo</span><input maxLength={60} value={extra.jobTitle} onChange={(event) => setExtra({ ...extra, jobTitle: event.target.value })} placeholder="Ex.: Analista de Suporte" /></label>
              <label><span>Telefone ou ramal</span><input maxLength={30} inputMode="tel" value={extra.phone} onChange={(event) => setExtra({ ...extra, phone: event.target.value })} placeholder="Ex.: (11) 98765-4321" /></label>
            </>}
          </>)}
          {panel("security", <>
            <div className="password-change full"><div><strong>Alterar senha</strong><small>Deixe os dois campos vazios para manter a senha atual. A nova senha deve ter 8+ caracteres, letras e números.</small></div><div className="password-change-fields"><label><span>Senha atual</span><input type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} placeholder="Sua senha atual" /></label><label><span>Nova senha</span><input type="password" autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="8+ caracteres, letras e números" /><small className={password && passwordPolicyError(password) ? "field-error" : ""}>{password ? passwordPolicyError(password) || "Senha válida." : "Mínimo de 8 caracteres, com letras e números."}</small></label></div></div>
            <div className="account-stack full" onKeyDown={keepOpen}><TwoFactorPanel /><SessionsPanel /></div>
          </>)}
          {panel("look", <>
            <ThemePicker />
            <PushPanel />
            <div className="tour-again full"><div><strong>Tour do Portal</strong><small>Mostra de novo onde fica cada coisa: menu, demandas, chamados, busca, chat e avisos.</small></div><button type="button" className="secondary-button" onClick={() => { onClose(); window.setTimeout(() => window.dispatchEvent(new Event(OPEN_TOUR_EVENT)), 250); }}>Ver o tour</button></div>
          </>, true)}
          {panel("ai", <McpAccess />, true)}
          {panel("activity", <div className="full"><ActivityHeatmap title="Sua atividade no último ano" /></div>)}
        </div>

        <footer className="account-foot">
          {error ? <p className="modal-error" role="alert">{error}</p> : <span />}
          <button type="button" className="secondary-button" onClick={onClose}>Cancelar</button>
          <button className="primary-button" disabled={saving || uploading}>{saving || uploading ? "Salvando..." : "Salvar perfil"}</button>
        </footer>
      </div>
    </form>
  </div>;
}
