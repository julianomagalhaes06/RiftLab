import { useEffect, useState, type FormEvent } from "react";
import { api, type AnalysisCandidate, type AnalysisLate, type ExplanationResult } from "../../shared/api/client";
import { ErrorNotice } from "../../shared/ui/ErrorNotice";
import { GameIcon } from "../../shared/ui/GameIcon";
import { formatGameTime } from "../matches/format";

/**
 * Late game (CC-1504/1505): chance de cada item, o porquê com fontes e, depois de revelar,
 * quando a escolha foi feita. Tudo vem do servidor; a tela só traduz. Desde 01/12/2026 a tela
 * mostra o dado e uma frase curta; a metodologia fica no "Como ler esta comparação".
 */

const percent = (value: number | null | undefined) =>
  value == null ? null : `${Math.round(value * 100)}%`;

/** Chance estimada nesta partida (número grande) e a do padrão do campeão (legenda). */
export function LateChance({ candidate, late }: { candidate: AnalysisCandidate; late?: AnalysisLate | null }) {
  if (!late) return null;
  const now = percent(candidate.probability);
  const usual = percent(candidate.baseProbability);
  if (!now && !usual) return null;
  const shown = late.gatePassed ? now : usual;
  return (
    <span
      className="comparison-card__chance"
      title="Chance estimada de jogadores de elo alto comprarem este item nesta situação, entre os itens plausíveis."
    >
      <strong>{shown}</strong>
      <small>{late.gatePassed ? (usual ? `nesta partida · ${usual} no padrão` : "nesta partida") : "no padrão"}</small>
    </span>
  );
}

function Sentences({ result }: { result: ExplanationResult }) {
  const titles = new Map((result.facts ?? []).map((fact) => [fact.id, fact.title]));
  return (
    <ul className="late-explanation__answer">
      {(result.sentences ?? []).map((sentence) => {
        const sources = sentence.sources.map((id) => titles.get(id) ?? id).join("; ");
        return (
          <li key={sentence.text} title={`Fonte: ${sources}`}>
            {sentence.text}<span className="sr-only"> Fonte: {sources}</span>
          </li>
        );
      })}
    </ul>
  );
}

function answerNote(result: ExplanationResult): string {
  const codes = result.reasonCodes ?? [];
  if (result.status === "SELECTED") return "Fatos escolhidos pelo modelo local, entre os desta decisão, para a sua pergunta.";
  if (codes.includes("QUESTION_NOT_COVERED")) return "Nenhum fato desta decisão responde diretamente a essa pergunta. Este é o resumo dos fatos.";
  if (codes.includes("TIMEOUT")) return "O modelo local não respondeu a tempo. Este é o resumo dos fatos.";
  if (codes.includes("MODEL_DISABLED")) return "O modelo local está desligado. Este é o resumo dos fatos.";
  return "O modelo local não conseguiu escolher os fatos. Este é o resumo dos fatos.";
}

/** Por que esta recomendação: o resumo dos fatos aparece sozinho; uma pergunta livre pede ao
 * modelo local que escolha os fatos que respondem a ela (ele não redige texto). */
export function LateExplanation({ analysisId }: { analysisId: string }) {
  const [summary, setSummary] = useState<{ analysisId: string; result: ExplanationResult } | null>(null);
  const [answer, setAnswer] = useState<{ question: string; result: ExplanationResult } | null>(null);
  const [asking, setAsking] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [question, setQuestion] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    api.explainAnalysis(analysisId, null, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setSummary({ analysisId, result }); })
      .catch(() => undefined); // sem resumo, a pergunta continua disponível
    return () => controller.abort();
  }, [analysisId]);

  async function submit(event: FormEvent) {
    event.preventDefault();
    const text = question.trim();
    if (!text) return;
    setAsking(true);
    setError(null);
    try {
      setAnswer({ question: text, result: await api.explainAnalysis(analysisId, text) });
    } catch (caught) {
      setError(caught);
    } finally {
      setAsking(false);
    }
  }

  const base = summary?.analysisId === analysisId ? summary.result : null;
  const facts = (answer?.result ?? base)?.facts ?? [];
  return (
    <section className="section late-explanation" aria-labelledby="late-explanation-heading" aria-busy={asking}>
      <h4 id="late-explanation-heading">Por que esta recomendação?</h4>
      {base ? <Sentences result={base} /> : <p className="muted" role="status">Juntando os fatos desta decisão…</p>}
      <form className="field late-explanation__form" onSubmit={submit}>
        <label htmlFor="late-question">Pergunte sobre esta decisão</label>
        <div className="late-explanation__ask">
          <input
            id="late-question"
            type="text"
            maxLength={300}
            value={question}
            placeholder="Ex.: por que não um item de Resistência Mágica?"
            onChange={(event) => setQuestion(event.target.value)}
          />
          <button type="submit" className="button" disabled={asking || !question.trim()}>
            Perguntar
          </button>
        </div>
      </form>
      {asking ? (
        <p className="late-explanation__thinking" role="status">
          O modelo local está escolhendo os fatos que respondem à sua pergunta…
        </p>
      ) : null}
      {answer && !asking ? (
        <div className="late-explanation__reply" aria-live="polite">
          <p className="late-explanation__question">“{answer.question}”</p>
          <Sentences result={answer.result} />
          <p className="late-explanation__note">{answerNote(answer.result)}</p>
        </div>
      ) : null}
      {facts.length > 0 ? (
        <details className="how-to-read">
          <summary>Fatos considerados ({facts.length})</summary>
          <ul className="late-explanation__facts">
            {facts.map((fact) => (
              <li key={fact.id}>
                <strong>{fact.title}:</strong> {fact.text}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {error ? <ErrorNotice error={error} /> : null}
    </section>
  );
}

type Commitment = {
  kind?: string;
  sharePaid?: number | null;
  anchorTimestampMs?: number | null;
  completedAtMs?: number | null;
  pathStartItemName?: string | null;
  pathStartTimestampMs?: number | null;
};

const KIND_TEXT: Readonly<Record<string, string>> = {
  FORCED: "Já estava decidido: nenhum outro item aproveitava o ouro pago.",
  SHARED: "Outro item ainda aproveitava os mesmos componentes.",
  OPEN: "Comprado inteiro de uma vez, sem componentes antes.",
};

/** Depois de revelar: quando a escolha foi feita, numa linha (momento, caminho, quanto já estava pago). */
export function CommitmentNote({ commitment }: { commitment?: Record<string, unknown> | null }) {
  if (!commitment) return null;
  const c = commitment as Commitment;
  const paid = percent(c.sharePaid ?? null);
  const parts = [
    c.anchorTimestampMs != null ? `decisão em ${formatGameTime(c.anchorTimestampMs)}` : null,
    c.pathStartItemName && c.pathStartTimestampMs != null
      ? `começou com ${c.pathStartItemName} em ${formatGameTime(c.pathStartTimestampMs)}`
      : null,
    c.completedAtMs != null ? `pronto em ${formatGameTime(c.completedAtMs)}` : null,
    paid ? `${paid} já pago` : null,
  ].filter(Boolean);
  return (
    <p className="late-commitment" data-testid="commitment-note">
      <GameIcon name="clock" size={18} />
      <span>
        <strong>Quando você decidiu:</strong> {parts.join(" · ")}.
        {c.kind && KIND_TEXT[c.kind] ? <span className="late-commitment__kind"> {KIND_TEXT[c.kind]}</span> : null}
      </span>
    </p>
  );
}
