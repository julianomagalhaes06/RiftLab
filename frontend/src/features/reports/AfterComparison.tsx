import { useEffect, useRef, useState } from "react";
import {
  api,
  type FeedbackResult,
  type LearningAttempt,
} from "../../shared/api/client";
import { ErrorNotice } from "../../shared/ui/ErrorNotice";
import { Select } from "../../shared/ui/Select";
import { GameIcon } from "../../shared/ui/GameIcon";

/**
 * Depois da comparação (CC-505): reflexão (uma vez), exportação rastreável e julgamento
 * opcional de revisor por rubrica. Nada disso altera a análise nem alimenta treino.
 */

const REFLECTION_LIMIT = 1000;
export const RUBRIC_VERSION = "rubric_v1";
const GRADES: ReadonlyArray<{ value: string; label: string }> = [
  { value: "3", label: "3 — adequada ao contexto" },
  { value: "2", label: "2 — razoável, com ressalvas" },
  { value: "1", label: "1 — fraca para o contexto" },
  { value: "0", label: "0 — inadequada" },
  { value: "abstain", label: "Abster-se" },
];

/** Começos de frase (andaime de reflexão): ajudam a sair do branco e a escrever algo
 * específico sobre ameaça e orçamento; tocar um deles só preenche o campo. */
const STARTERS = [
  "Se o inimigo tivesse mais dano mágico, eu…",
  "Com menos ouro, eu…",
  "Eu manteria a escolha porque…",
  "Eu trocaria para… porque…",
] as const;

export function Reflection({
  attempt,
  onSaved,
  compact = false,
}: {
  attempt: LearningAttempt;
  onSaved: (attempt: LearningAttempt) => void;
  /** Dentro das abas: a aba já dá o nome; sem cabeçalho repetido. */
  compact?: boolean;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [justSaved, setJustSaved] = useState(false);
  const savedText = useRef<HTMLParagraphElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    // O campo sumiu; o foco vai para a reflexão gravada, mas só com o modal ainda aberto: se a
    // pessoa já fechou, o foco é do botão que o abriu (o efeito pode rodar depois do fechamento).
    const saved = savedText.current;
    const dialog = saved?.closest("dialog");
    if (justSaved && saved && (!dialog || dialog.open)) saved.focus();
  }, [justSaved]);
  const start = (starter: string) => {
    const next = text.trim() ? `${text.trimEnd()} ${starter}` : starter;
    setText(next.slice(0, REFLECTION_LIMIT));
    requestAnimationFrame(() => {
      const box = field.current;
      if (box) {
        box.focus();
        box.setSelectionRange(box.value.length, box.value.length);
      }
    });
  };
  return (
    <section className="learn-card learn-reflection" aria-labelledby={compact ? undefined : "reflection-heading"}>
      {compact ? null : (
        <header className="learn-card__head">
          <span className="learn-card__icon" aria-hidden="true"><GameIcon name="book" size={20} /></span>
          <div>
            <h4 id="reflection-heading" className="learn-card__title">Reflexão</h4>
            <p className="learn-card__sub">Pense no que a análise mostrou e escreva em poucas linhas.</p>
          </div>
        </header>
      )}
      {attempt.reflection ? (
        <div className="learn-success">
          <span className="learn-success__icon" aria-hidden="true"><GameIcon name="check" size={18} /></span>
          <div>
            <p ref={savedText} tabIndex={-1} className="learn-success__text">
              Sua reflexão registrada: <q>{attempt.reflection}</q>
            </p>
            <p className="learn-success__xp"><span className="practice-xp">+15 XP pela reflexão</span></p>
          </div>
        </div>
      ) : (
        <div className="learn-reflection__form">
          <label htmlFor="reflection-text" className="learn-reflection__prompt">
            O que mudaria na sua escolha se a ameaça ou o orçamento fosse diferente?
          </label>
          <div className="learn-reflection__starters" role="group" aria-label="Começos de frase">
            {STARTERS.map((starter) => (
              <button key={starter} type="button" className="learn-chip" onClick={() => start(starter)}>
                {starter}
              </button>
            ))}
          </div>
          <textarea
            ref={field}
            id="reflection-text"
            className="learn-input learn-reflection__text"
            aria-describedby="reflection-meta"
            maxLength={REFLECTION_LIMIT}
            rows={3}
            placeholder="Toque num começo de frase acima ou escreva do seu jeito"
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          <div className="learn-card__footer">
            <p id="reflection-meta" className="learn-card__meta">
              <GameIcon name="lock" size={14} />
              <span>{text.length}/{REFLECTION_LIMIT} caracteres. Registrada uma vez; fica no seu Diário, onde você pode acrescentar notas.</span>
            </p>
            <div className="learn-card__actions">
              <span className="practice-xp">+15 XP</span>
              <button
                type="button"
                className="button"
                disabled={busy || text.trim().length === 0}
                onClick={() => {
                  setBusy(true);
                  setError(null);
                  api
                    .reflectAttempt(attempt.attemptId, text.trim())
                    .then((saved) => {
                      onSaved(saved);
                      setJustSaved(true);
                    })
                    .catch(setError)
                    .finally(() => setBusy(false));
                }}
              >
                Registrar reflexão
              </button>
            </div>
          </div>
        </div>
      )}
      {error ? <ErrorNotice error={error} /> : null}
    </section>
  );
}

export function ReviewerFeedback({ attempt }: { attempt: LearningAttempt }) {
  const candidates = attempt.comparison?.candidates ?? [];
  const [itemId, setItemId] = useState<number | null>(candidates[0]?.itemId ?? null);
  const [grade, setGrade] = useState("2");
  const [reason, setReason] = useState("");
  const [alias, setAlias] = useState("");
  const [saved, setSaved] = useState<FeedbackResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  if (!attempt.analysisId || candidates.length === 0) {
    return null;
  }
  const analysisId = attempt.analysisId;
  const valid = itemId !== null && reason.trim().length > 0 && alias.trim().length > 0;
  return (
    <details className="learn-review">
      <summary className="learn-review__summary">
        <GameIcon name="users" size={16} />
        <span>Avaliação de revisor (opcional)</span>
      </summary>
      <p className="learn-card__sub">
        Para quem revisa a análise com a rubrica {RUBRIC_VERSION}. É uma opinião registrada, não
        nota automática do aluno, e não é usada para treinar modelos. Use um pseudônimo.
      </p>
      <div className="learn-review__grid">
        <div className="learn-field">
        <label htmlFor="feedback-item">Alternativa</label>
        <Select
          wrapperClassName="learn-select"
          id="feedback-item"
          value={itemId ?? ""}
          onChange={(event) => setItemId(Number(event.target.value))}
        >
          {candidates.map((candidate) => (
            <option key={candidate.itemId} value={candidate.itemId}>
              {candidate.name ?? `Item ${candidate.itemId}`}
            </option>
          ))}
        </Select>
        </div>
        <div className="learn-field">
        <label htmlFor="feedback-grade">Nota</label>
        <Select wrapperClassName="learn-select" id="feedback-grade" value={grade} onChange={(event) => setGrade(event.target.value)}>
          {GRADES.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
        </div>
        <div className="learn-field learn-field--wide">
        <label htmlFor="feedback-reason">Motivo</label>
        <textarea
          className="learn-input"
          id="feedback-reason"
          maxLength={1000}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
        </div>
        <div className="learn-field">
        <label htmlFor="feedback-alias">Pseudônimo do revisor</label>
        <input className="learn-input" id="feedback-alias" type="text" maxLength={80} value={alias} onChange={(event) => setAlias(event.target.value)} />
        </div>
      </div>
      <div className="learn-card__actions">
        <button
          type="button"
          className="button"
          disabled={!valid || busy}
          onClick={() => {
            setBusy(true);
            setError(null);
            api
              .submitFeedback(
                analysisId,
                {
                  itemId: itemId ?? 0,
                  grade: grade === "abstain" ? null : Number(grade),
                  reason: reason.trim(),
                  rubricVersion: RUBRIC_VERSION,
                  reviewerAlias: alias.trim(),
                },
                crypto.randomUUID(),
              )
              .then((result) =>
                setSaved((list) => [...list.filter((f) => f.feedbackId !== result.feedbackId), result]),
              )
              .catch(setError)
              .finally(() => setBusy(false));
          }}
        >
          Registrar julgamento
        </button>
      </div>
      {error ? <ErrorNotice error={error} /> : null}
      <div aria-live="polite">
        {saved.length > 0 ? (
          <ul>
            {saved.map((feedback) => (
              <li key={feedback.feedbackId}>
                Julgamento registrado:{" "}
                {candidates.find((c) => c.itemId === feedback.itemId)?.name ?? feedback.itemId} —{" "}
                {feedback.grade === null || feedback.grade === undefined ? "abstenção" : `nota ${feedback.grade}`}{" "}
                (revisor {feedback.reviewerRef})
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </details>
  );
}
