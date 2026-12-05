import { useEffect, useState, type CSSProperties } from "react";
import { api, type AnalysisCandidate, type AnalysisLate, type ExplanationResult } from "../../shared/api/client";
import type { components } from "../../shared/api/types";
import { GameIcon } from "../../shared/ui/GameIcon";
import { ItemIcon } from "../../shared/ui/ItemIcon";
import { formatGameTime } from "../matches/format";

/**
 * Late game (CC-1504/1505): chance de cada item, o porquê com fontes e, depois de revelar,
 * quando a escolha foi feita. Tudo vem do servidor; a tela só traduz. Desde 01/12/2026 a tela
 * mostra o dado e uma frase curta; a metodologia fica no "Como ler esta comparação".
 */

type ExplanationFact = components["schemas"]["ExplanationFact"];
type CaseBreakdown = components["schemas"]["CaseBreakdown"];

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

type Explained = { text: string; sources: string[]; fact?: ExplanationFact };

function sourceTitle(sentence: Explained): string {
  return `Fonte: ${sentence.fact?.title ?? sentence.sources.join("; ")}`;
}

/** Situações parecidas como barras: ícone, nome, barra relativa ao mais comprado e a porcentagem;
 * o item do cartão fica destacado (e entra no fim quando não está entre os três). */
function CaseBars({ breakdown, title }: { breakdown: CaseBreakdown; title: string }) {
  const rows = [...(breakdown.items ?? [])];
  const focus = breakdown.focus;
  if (focus && !rows.some((row) => row.itemId === focus.itemId)) rows.push(focus);
  const top = Math.max(...rows.map((row) => row.share), 0.0001);
  return (
    <div className="late-why__block" title={`Fonte: ${title}`}>
      <p className="late-why__label">
        <GameIcon name="users" size={16} />
        Em {breakdown.sample} partidas parecidas
      </p>
      <p className="late-why__sub">
        {breakdown.situation} · {breakdown.scope === "champion" ? "deste campeão" : "da mesma rota"}
      </p>
      <ul className="share-bars">
        {rows.map((row) => (
          <li key={row.itemId} className={focus?.itemId === row.itemId ? "share-bars__row is-focus" : "share-bars__row"}>
            <span className="share-bars__icon"><ItemIcon itemId={row.itemId} /></span>
            <span className="share-bars__name">{row.name}</span>
            <span className="share-bars__track" aria-hidden="true">
              <span className="share-bars__fill" style={{ "--share": `${(row.share / top) * 100}%` } as CSSProperties} />
            </span>
            <span className="share-bars__value">{percent(row.share)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Por que esta recomendação: três blocos curtos (o que pesou nesta partida, partidas parecidas
 * em barras e uma dica), montados dos fatos da decisão. Perguntas vão para o assistente. */
export function LateExplanation({ analysisId }: { analysisId: string }) {
  const [summary, setSummary] = useState<{ analysisId: string; result: ExplanationResult } | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    api.explainAnalysis(analysisId, null, controller.signal)
      .then((result) => { if (!controller.signal.aborted) setSummary({ analysisId, result }); })
      .catch(() => undefined); // sem resumo, a comparação continua completa
    return () => controller.abort();
  }, [analysisId]);

  const result = summary?.analysisId === analysisId ? summary.result : null;
  if (!result) {
    return (
      <section className="section late-why" aria-labelledby="late-why-heading">
        <h4 id="late-why-heading">Por que esta recomendação?</h4>
        <p className="muted" role="status">Juntando os fatos desta decisão…</p>
      </section>
    );
  }
  const facts = new Map((result.facts ?? []).map((fact) => [fact.id, fact]));
  const sentences: Explained[] = (result.sentences ?? []).map((sentence) => ({
    ...sentence,
    fact: facts.get(sentence.sources[0]),
  }));
  const triggers = sentences.filter((sentence) => sentence.fact?.kind === "TRIGGER");
  const similar = sentences.find((sentence) => sentence.fact?.kind === "CASE");
  const tip = sentences.find((sentence) => sentence.fact?.kind === "CARD");
  const headline = sentences.find((sentence) => sentence.fact?.kind === "ANALYSIS");
  return (
    <section className="section late-why" aria-labelledby="late-why-heading">
      <h4 id="late-why-heading">Por que esta recomendação?</h4>
      <div className="late-why__grid">
        {triggers.length > 0 ? (
          <div className="late-why__block">
            <p className="late-why__label"><GameIcon name="crosshair" size={16} />O que pesou nesta partida</p>
            <ul className="late-why__list">
              {triggers.map((sentence) => (
                <li key={sentence.text} title={sourceTitle(sentence)}>
                  {sentence.text}<span className="sr-only"> {sourceTitle(sentence)}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {similar?.fact?.breakdown ? (
          <CaseBars breakdown={similar.fact.breakdown} title={similar.fact.title} />
        ) : similar ? (
          <div className="late-why__block" title={sourceTitle(similar)}>
            <p className="late-why__label"><GameIcon name="users" size={16} />Em partidas parecidas</p>
            <p className="late-why__text">{similar.text}</p>
          </div>
        ) : null}
        {tip ? (
          <div className="late-why__block late-why__block--tip" title={sourceTitle(tip)}>
            <p className="late-why__label"><GameIcon name="book" size={16} />Dica</p>
            <p className="late-why__text">{tip.text}</p>
          </div>
        ) : null}
        {triggers.length === 0 && !similar && !tip && headline ? <p className="late-why__text">{headline.text}</p> : null}
      </div>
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
