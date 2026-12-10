"use client";

import { useState } from "react";
import X from "lucide-react/icons/x";
import Sparkles from "lucide-react/icons/sparkles";
import ExternalLink from "lucide-react/icons/external-link";
import { ASK_LIMITS, type AskSource } from "./kb-ask";
import { KB_SOURCE_TYPES } from "./kb-source";

type Answer = { answer: string; sources: AskSource[]; found: boolean };

/** Pergunta em linguagem comum; a resposta vem com as fontes citadas, que abrem o artigo. */
export default function KbAskModal({ onClose, onOpen }: { onClose: () => void; onOpen: (articleId: number) => void }) {
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<Answer | null>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setResult(null);
    try {
      const response = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "askKb", question }) });
      const data = await response.json() as Partial<Answer> & { error?: string };
      if (!response.ok) throw new Error(data.error || "Não foi possível perguntar agora.");
      setResult({ answer: data.answer ?? "", sources: data.sources ?? [], found: data.found !== false });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Não foi possível perguntar agora.");
    } finally {
      setBusy(false);
    }
  }

  return <div className="modal-layer"><button className="backdrop" onClick={onClose} aria-label="Fechar janela" /><form className="modal kb-modal kb-ask" onSubmit={submit}>
    <div className="modal-head"><div><h2>Perguntar à base</h2><p>Escreva a dúvida como falaria com um colega. A IA responde só com o que está nos artigos que você pode ler e mostra de onde tirou cada informação.</p></div><button type="button" onClick={onClose} aria-label="Fechar"><X /></button></div>
    <div className="form-grid">
    <label className="full"><span>Sua pergunta</span><textarea autoFocus rows={3} maxLength={ASK_LIMITS.question} value={question} onChange={(event) => setQuestion(event.target.value)} placeholder="Ex.: como emito a segunda via de um boleto?" /></label>
    <p className="kb-ask-note full">Os trechos mais parecidos da base são enviados à Anthropic para montar a resposta. Não escreva senhas nem dados de clientes na pergunta.</p>
    {error && <p className="modal-error full">{error}</p>}
    {result && <div className="kb-ask-answer full" aria-live="polite">
      <h3>Resposta</h3>
      <div className="kb-text">{result.answer}</div>
      {result.found && !result.sources.length && <p className="kb-ask-note">A IA não indicou de qual artigo tirou a resposta. Confira na base antes de usar.</p>}
      {result.sources.length > 0 && <>
        <h3>Fontes</h3>
        <ol className="kb-ask-sources">
          {result.sources.map((source) => <li key={source.n} value={source.n}>
            <button type="button" className="link-button" onClick={() => onOpen(source.articleId)}>{source.title}</button>
            <span>{KB_SOURCE_TYPES[source.sourceType]}{source.place ? ` · ${source.place}` : ""}</span>
            {source.url && <a href={source.url} target="_blank" rel="noopener noreferrer nofollow" aria-label="Abrir a página original"><ExternalLink size={13} /></a>}
          </li>)}
        </ol>
        <p className="kb-ask-note">A resposta é da IA e pode errar. Confira nas fontes antes de repassar ao cliente.</p>
      </>}
    </div>}
    </div>
    <div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>Fechar</button><button className="primary-button" disabled={busy || question.trim().length < 5}><Sparkles size={14} /> {busy ? "Procurando na base..." : "Perguntar"}</button></div>
  </form></div>;
}
