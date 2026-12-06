import { useState, type CSSProperties } from "react";
import { api, type AnalysisResult } from "../../shared/api/client";
import { useItemName } from "../../shared/hooks/useItemName";
import { ErrorNotice } from "../../shared/ui/ErrorNotice";
import { GameIcon } from "../../shared/ui/GameIcon";
import { ItemIcon } from "../../shared/ui/ItemIcon";

const AFFORDABILITY_TEXT: Readonly<Record<string, string>> = {
  WITHIN_USER_BUDGET: "cabe no ouro informado",
  ABOVE_USER_BUDGET: "não cabe no ouro informado",
  UNKNOWN: "sem orçamento conhecido",
};

const STEP = 50;
const MAX_GOLD = 100000;

/** Topo do controle deslizante: 1,5× o item mais caro que falta, em múltiplos de 500. */
function sliderMax(costs: number[]): number {
  const top = Math.max(1000, ...costs) * 1.5;
  return Math.min(MAX_GOLD, Math.ceil(top / 500) * 500);
}

/**
 * Cenário "e se eu tivesse outro ouro?" (06/12/2026, referência: aprender mexendo, à moda do
 * Brilliant). Controle deslizante e campo numérico sincronizados, atalhos com o ouro que falta
 * para cada item e resultado visual: quanto do item o ouro cobre e se cabe. O cenário é
 * separado do histórico: não muda o que aconteceu na partida.
 */
export function Scenario({
  decisionId,
  comparison,
  compact = false,
  onSimulated,
}: {
  decisionId: string;
  comparison: AnalysisResult | null;
  /** Dentro das abas: a aba já dá o nome; sem cabeçalho repetido. */
  compact?: boolean;
  onSimulated?: () => void;
}) {
  const name = useItemName();
  const [gold, setGold] = useState("");
  const [result, setResult] = useState<{ gold: number; analysis: AnalysisResult } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const candidates = comparison?.candidates ?? [];
  if (!comparison || candidates.length === 0) {
    return null;
  }
  const value = Number.parseInt(gold, 10);
  const valid = Number.isInteger(value) && value >= 0 && value <= MAX_GOLD;
  const costs = candidates.map((candidate) => candidate.remainingCost);
  const max = sliderMax(costs);
  const presets = candidates.filter((candidate) => candidate.remainingCost > 0).slice(0, 3);
  return (
    <section className="learn-card learn-scenario" aria-labelledby={compact ? undefined : "scenario-heading"}>
      {compact ? (
        <p className="learn-card__sub">Mexa no ouro e veja o que passa a caber. O cenário é separado do histórico: não muda o que aconteceu na partida.</p>
      ) : (
        <header className="learn-card__head">
          <span className="learn-card__icon" aria-hidden="true"><GameIcon name="coin" size={20} /></span>
          <div>
            <h4 id="scenario-heading" className="learn-card__title">E se você tivesse outro ouro?</h4>
            <p className="learn-card__sub">Mexa no ouro e veja o que passa a caber. O cenário é separado do histórico: não muda o que aconteceu na partida.</p>
          </div>
        </header>
      )}
      <div className="learn-scenario__controls">
        <div className="learn-scenario__amount">
          <label htmlFor="scenario-gold" className="learn-scenario__label">Ouro</label>
          <input
            id="scenario-gold"
            className="learn-input learn-scenario__number"
            inputMode="numeric"
            placeholder="0"
            value={gold}
            onChange={(event) => setGold(event.target.value.replace(/\D/g, "").slice(0, 6))}
          />
          <span className="learn-scenario__unit">de ouro</span>
        </div>
        <input
          type="range"
          className="learn-range"
          aria-label="Ouro no controle deslizante"
          min={0}
          max={max}
          step={STEP}
          value={valid ? Math.min(value, max) : 0}
          style={{ "--fill": (valid ? Math.min(value, max) : 0) / max } as CSSProperties}
          onChange={(event) => setGold(event.target.value)}
        />
        <div className="learn-range__scale" aria-hidden="true">
          <span>0</span>
          <span>{max}</span>
        </div>
        {presets.length > 0 ? (
          <div className="learn-scenario__presets" role="group" aria-label="Atalhos: o ouro que falta para cada item">
            {presets.map((candidate) => (
              <button
                key={candidate.itemId}
                type="button"
                className="learn-chip"
                aria-pressed={value === candidate.remainingCost}
                onClick={() => setGold(String(candidate.remainingCost))}
              >
                <ItemIcon itemId={candidate.itemId} />
                <span>{name(candidate)} · {candidate.remainingCost}</span>
              </button>
            ))}
          </div>
        ) : null}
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
              .createScenarioAnalysis(decisionId, comparison.objective, value, crypto.randomUUID())
              .then((analysis) => {
                setResult({ gold: value, analysis });
                onSimulated?.();
              })
              .catch(setError)
              .finally(() => setBusy(false));
          }}
        >
          Simular cenário
        </button>
      </div>
      {error ? <ErrorNotice error={error} /> : null}
      <div aria-live="polite">
        {result ? (
          <div className="learn-scenario__result">
            <p className="learn-scenario__result-title">Cenário com {result.gold} de ouro</p>
            <ol className="learn-scenario__items">
              {(result.analysis.candidates ?? []).map((candidate, index) => {
                const fits = candidate.affordability === "WITHIN_USER_BUDGET";
                const cover = candidate.remainingCost > 0 ? Math.min(1, result.gold / candidate.remainingCost) : 1;
                const missing = Math.max(0, candidate.remainingCost - result.gold);
                return (
                  <li key={candidate.itemId} className={fits ? "learn-scenario__item is-fit" : "learn-scenario__item"} style={{ "--enter-order": index } as CSSProperties}>
                    <span className="learn-scenario__rank" aria-hidden="true">{index + 1}</span>
                    <ItemIcon itemId={candidate.itemId} />
                    <div className="learn-scenario__item-body">
                      <p className="learn-scenario__item-name">{name(candidate)}</p>
                      <span className="learn-scenario__bar" aria-hidden="true">
                        <span style={{ "--fill": cover } as CSSProperties} />
                      </span>
                      <p className="learn-scenario__item-note">
                        {missing > 0 ? `faltam ${missing} de ouro de ${candidate.remainingCost}` : `custa ${candidate.remainingCost} de ouro`}
                      </p>
                    </div>
                    <span className={fits ? "learn-badge learn-badge--fit" : "learn-badge"}>
                      {fits ? <GameIcon name="check" size={12} /> : null}
                      {AFFORDABILITY_TEXT[candidate.affordability] ?? candidate.affordability}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>
        ) : null}
      </div>
    </section>
  );
}
