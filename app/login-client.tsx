"use client";

import { useEffect, useRef, useState } from "react";
import Eye from "lucide-react/icons/eye";
import EyeOff from "lucide-react/icons/eye-off";
import LockKeyhole from "lucide-react/icons/lock-keyhole";
import UserRound from "lucide-react/icons/user-round";
import UsersRound from "lucide-react/icons/users-round";
import CircleAlert from "lucide-react/icons/circle-alert";
import { useRouter } from "next/navigation";
import { BrandLogo, useBrand } from "./brand-context";
import { BrandFooter } from "./brand-footer";
import { LOGIN_DEFAULTS } from "./brand-theme";
import { markTabSignedIn } from "./tab-session";
import { Lamp, LampAir, LampControls, useLampSound } from "./lamp-scene";
import { SeasonChip } from "./season-chip";

export default function LoginScreen() {
  const router = useRouter();
  const { brand } = useBrand();
  const [setupRequired, setSetupRequired] = useState<boolean | null>(null);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  // Segunda etapa: depois da senha certa, o código do aplicativo autenticador.
  const [challenge, setChallenge] = useState<string | null>(null);
  const [code, setCode] = useState("");
  // Hospedagem própria: código secreto de instalação, exigido só para criar o primeiro administrador.
  const [setupToken, setSetupToken] = useState("");
  // A cena: a luz começa apagada; puxar a corrente acende e revela o formulário.
  const [pulled, setLit] = useState(false);
  // Sem o abajur (Administração → Marca), o formulário já aparece.
  const lit = pulled || !brand.loginLamp;
  const [showHelp, setShowHelp] = useState(false);
  const lamp = useLampSound();
  const form = useRef<HTMLFormElement>(null);

  // Aceso: o cursor vai para o primeiro campo; em tela estreita, o formulário rola para a vista.
  useEffect(() => {
    if (!lit) return;
    const timer = window.setTimeout(() => {
      if (window.matchMedia("(max-width: 900px)").matches) form.current?.scrollIntoView({ behavior: "smooth", block: "start" });
      form.current?.querySelector<HTMLInputElement>("input")?.focus({ preventScroll: true });
    }, 520);
    return () => window.clearTimeout(timer);
  }, [lit, challenge, setupRequired]);

  useEffect(() => {
    fetch("/api/auth", { cache: "no-store" })
      .then(async (response) => {
        const data = await response.json() as { error?: string; authenticated?: boolean; setupRequired?: boolean };
        if (!response.ok) throw new Error(data.error || "Não foi possível verificar o acesso.");
        if (data.authenticated) router.replace("/painel");
        else setSetupRequired(Boolean(data.setupRequired));
      })
      .catch((reason) => {
        setError(reason instanceof Error ? reason.message : "Não foi possível verificar o acesso.");
        setSetupRequired(false);
      });
  }, [router]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(challenge ? { action: "login2fa", challenge, code } : { action: setupRequired ? "setup" : "login", name, email, username: username.trim(), password, ...(setupRequired ? { setupToken } : {}) }),
      });
      const data = await response.json() as { error?: string; twoFactor?: boolean; challenge?: string; restart?: boolean };
      if (!response.ok) {
        if (data.restart) { setChallenge(null); setCode(""); setPassword(""); }
        throw new Error(data.error || "Não foi possível entrar.");
      }
      if (data.twoFactor && data.challenge) {
        setChallenge(data.challenge);
        setPassword("");
        setLoading(false);
        return;
      }
      markTabSignedIn();
      router.push("/painel");
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Não foi possível entrar.");
      setLoading(false);
    }
  }

  const title = setupRequired ? ["Primeiro acesso.", "Vamos acender a casa."] : challenge ? ["Só mais um passo.", "Confirme que é você."]
    : [brand.loginTitle || LOGIN_DEFAULTS.loginTitle, brand.loginHighlight || (brand.loginLamp ? LOGIN_DEFAULTS.loginHighlight : "")];
  const look = {
    ...(brand.loginColor ? { "--lamp-base": brand.loginColor } : {}),
    ...(brand.loginBackground ? { "--login-background": brand.loginBackground } : {}),
    ...(brand.loginImageUrl ? { "--login-image": `url("${brand.loginImageUrl}")` } : {}),
  } as React.CSSProperties;

  return (
    <main className={["lamp-login", brand.loginLamp ? "" : "no-lamp", brand.loginImageUrl ? "has-image" : brand.loginBackground ? "has-background" : "", brand.loginSerif ? "" : "plain-title", brand.loginColor ? "custom-color" : ""].filter(Boolean).join(" ")} data-lit={lit ? "on" : "off"} style={look}>
      <div className="lamp-room" aria-hidden="true" />
      <LampAir />
      <header className="lamp-top">
        <span className="lamp-wordmark">{brand.name}</span>
        {brand.loginLamp && <LampControls {...lamp} />}
      </header>

      <div className="lamp-grid">
        {brand.loginLamp && <Lamp lit={lit} muted={lamp.muted} onToggle={() => setLit((value) => !value)} />}

        <div className="lamp-side">
          <form ref={form} className="lamp-card" onSubmit={submit} inert={!lit} aria-hidden={!lit}>
            <div className="lamp-card-head">
              <span className="lamp-mark"><BrandLogo fallback={<UsersRound />} /></span>
              <span className="lamp-card-brand">{brand.name}</span>
              {brand.loginLamp && <span className="lamp-badge">Aceso</span>}
            </div>
            <SeasonChip className="on-login" />
            <h1>{title[0]}<em>{title[1]}</em></h1>
            {!setupRequired && !challenge && brand.loginText && <p className="lamp-text">{brand.loginText}</p>}
            {setupRequired && <p className="lamp-text">Cadastre o administrador. Depois você cria os usuários da equipe e define cada permissão.</p>}
            {setupRequired && <>
              <label className="lamp-field"><span>Nome completo</span><span className="lamp-input"><input required autoComplete="name" value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex.: Ana Souza" /></span></label>
              <label className="lamp-field"><span>E-mail</span><span className="lamp-input"><input required type="email" autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="voce@empresa.com" /></span></label>
              <label className="lamp-field"><span>Código de instalação</span><span className="lamp-input"><input autoComplete="off" spellCheck={false} value={setupToken} onChange={(event) => setSetupToken(event.target.value)} placeholder="O código definido na hospedagem" /></span></label>
            </>}
            {challenge ? <>
              <label className="lamp-field"><span>Código do aplicativo autenticador</span><span className="lamp-input"><LockKeyhole aria-hidden="true" /><input required aria-invalid={Boolean(error)} inputMode="numeric" autoComplete="one-time-code" maxLength={11} value={code} onChange={(event) => setCode(event.target.value)} placeholder="6 números (ou código de recuperação)" /></span></label>
              <p className="lamp-text">Abra o aplicativo (Google Authenticator, Microsoft Authenticator…) e digite o código do Portal. Perdeu o celular? Use um dos códigos de recuperação.</p>
            </> : <>
              <label className="lamp-field"><span>Usuário</span><span className="lamp-input"><UserRound aria-hidden="true" /><input required aria-invalid={Boolean(error)} autoCapitalize="none" autoComplete="username" value={username} onChange={(event) => setUsername(event.target.value)} placeholder="Ex.: ana.souza" /></span></label>
              <label className="lamp-field"><span>Senha</span><span className="lamp-input"><LockKeyhole aria-hidden="true" /><input required aria-invalid={Boolean(error)} minLength={setupRequired ? 8 : 1} type={showPassword ? "text" : "password"} autoComplete={setupRequired ? "new-password" : "current-password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder={setupRequired ? "8+ caracteres, letras e números" : "Digite sua senha"} /><button type="button" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "Ocultar senha" : "Mostrar senha"}>{showPassword ? <EyeOff /> : <Eye />}</button></span></label>
            </>}
            {/* Não há "esqueci a senha" por e-mail: quem redefine é um administrador (Usuários → Redefinir senha). */}
            {!setupRequired && <div className="lamp-row">
              <button type="button" className="lamp-link" aria-expanded={showHelp} onClick={() => setShowHelp((value) => !value)}>{challenge ? "Perdeu o código?" : "Esqueceu a senha?"}</button>
            </div>}
            {showHelp && <p className="lamp-text" role="status">Peça para um administrador redefinir a sua senha (ou desligar a verificação em duas etapas) em Pessoas, aba Acessos.</p>}
            {error && <p className="lamp-error" role="alert"><CircleAlert aria-hidden="true" />{error}</p>}
            <button className="lamp-submit" disabled={loading || setupRequired === null}>{loading ? "Aguarde..." : setupRequired === null ? "Verificando..." : setupRequired ? "Criar acesso e entrar" : challenge ? "Confirmar código" : "Entrar"}<span aria-hidden="true">→</span></button>
            <small className="lamp-foot">{brand.loginNote || LOGIN_DEFAULTS.loginNote}</small>
            <BrandFooter className="brand-footer lamp-brand-footer" />
          </form>
          {/* Um erro ao abrir (sem conexão) precisa aparecer mesmo com a luz apagada. */}
          {!lit && error && <p className="lamp-error floating" role="alert"><CircleAlert aria-hidden="true" />{error}</p>}
        </div>
      </div>
    </main>
  );
}
