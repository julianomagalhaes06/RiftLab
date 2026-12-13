import { useEffect, useState } from "react";
import { api, type JournalPatterns as Patterns } from "../../shared/api/client";
import { ErrorNotice } from "../../shared/ui/ErrorNotice";
import { GameIcon } from "../../shared/ui/GameIcon";
import { SkeletonList } from "../../shared/ui/Skeleton";
import { Link } from "../../shared/router/Link";

const DIMENSIONS = [
  { value: "THEME", label: "Por tema do contexto" },
  { value: "OBJECTIVE", label: "Por objetivo" },
  { value: "CHAMPION", label: "Por campeão" },
] as const;

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

function monthLabel(key: string): string {
  const [year, month] = key.split("-").map(Number);
  return `${MONTHS[(month ?? 1) - 1]}/${String(year).slice(2)}`;
}

/** Padrões das próprias respostas com nota. Só com amostra mínima; cada número traz a contagem. */
export function JournalPatterns() {
  const [patterns, setPatterns] = useState<Patterns | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api
      .getJournalPatterns(controller.signal)
      .then(setPatterns)
      .catch((caught) => {
        if (!controller.signal.aborted) setError(caught);
      });
    return () => controller.abort();
  }, [reload]);

  if (error) return <ErrorNotice error={error} onRetry={() => { setError(null); setReload((value) => value + 1); }} />;
  if (!patterns) return <SkeletonList label="Carregando os padrões…" rows={3} variant="panel" />;

  if (patterns.status === "INSUFFICIENT") {
    const missing = Math.max(0, patterns.needed - patterns.graded);
    return (
      <div className="journal-empty surface surface--pad journal-patterns__wait">
        <GameIcon name="chart" size={28} />
        <h3>Os padrões aparecem com {patterns.needed} desafios respondidos</h3>
        <div className="journal-progress" role="progressbar" aria-valuemin={0} aria-valuemax={patterns.needed} aria-valuenow={patterns.graded} aria-label="Desafios com nota">
          <span style={{ width: `${(100 * patterns.graded) / patterns.needed}%` }} />
        </div>
        <p>
          Você tem {patterns.graded} de {patterns.needed}. {missing === 1 ? "Falta 1." : `Faltam ${missing}.`} Com pouca amostra,
          qualquer “padrão” seria acaso; por isso esperamos.
        </p>
        <Link to="/historico" className="button">Estudar uma decisão</Link>
      </div>
    );
  }

  const insights = patterns.insights ?? [];
  return (
    <div className="journal-patterns">
      <div className="journal-patterns__summary surface surface--pad">
        <div className="metric">
          <p className="metric__label">Achou a melhor opção</p>
          <p className="metric__value">{percent(patterns.rate ?? 0)}</p>
          <p className="metric__foot">{patterns.best} de {patterns.graded} desafios</p>
          <div className="metric__bar" aria-hidden="true"><span style={{ width: percent(patterns.rate ?? 0) }} /></div>
        </div>
        <p className="journal-patterns__caveat">São só as suas respostas: não é nota nem estimativa de habilidade.</p>
      </div>

      <section className="journal-patterns__block" aria-labelledby="journal-insights-title">
        <h3 id="journal-insights-title">O que se destaca</h3>
        {insights.length ? (
          <ul className="journal-insights">
            {insights.map((insight) => (
              <li key={`${insight.dimension}-${insight.key}`} className={`journal-insight journal-insight--${insight.kind.toLowerCase()}`}>
                <span className="journal-insight__icon" aria-hidden="true"><GameIcon name="arrow" size={16} /></span>
                <span>{insight.text}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="muted">Nenhum grupo se afasta da sua média em 15 pontos ou mais. Por enquanto, seu acerto é parecido em todos os contextos.</p>
        )}
      </section>

      {DIMENSIONS.map((dimension) => {
        const groups = (patterns.groups ?? []).filter((g) => g.dimension === dimension.value);
        if (!groups.length) return null;
        return (
          <section key={dimension.value} className="journal-patterns__block" aria-labelledby={`journal-dim-${dimension.value}`}>
            <h3 id={`journal-dim-${dimension.value}`}>{dimension.label}</h3>
            <ul className="journal-bars">
              {groups.map((group) => (
                <li key={group.key} className="journal-bar">
                  <span className="journal-bar__label">{group.label}</span>
                  <span className="journal-bar__track" aria-hidden="true">
                    <span className="journal-bar__fill" style={{ width: percent(group.rate) }} />
                    <span className="journal-bar__mark" style={{ left: percent(patterns.rate ?? 0) }} />
                  </span>
                  <span className="journal-bar__value">{group.best} de {group.count} · {percent(group.rate)}</span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <p className="journal-patterns__note muted">
        A marca na barra é a sua média geral. Grupos com menos de {patterns.minGroup} desafios ficam de fora.
      </p>

      <section className="journal-patterns__block" aria-labelledby="journal-months-title">
        <h3 id="journal-months-title">Ao longo dos meses</h3>
        <ol className="journal-months">
          {patterns.months.map((month) => {
            const max = Math.max(1, ...patterns.months.map((m) => m.count));
            return (
              <li key={month.month} className="journal-month">
                <span className="journal-month__col" aria-hidden="true">
                  <span className="journal-month__all" style={{ height: `${(100 * month.count) / max}%` }}>
                    <span className="journal-month__best" style={{ height: month.count ? `${(100 * month.best) / month.count}%` : 0 }} />
                  </span>
                </span>
                <span className="journal-month__label">{monthLabel(month.month)}</span>
                <span className="sr-only">: {month.count} desafios, {month.best} com a melhor opção</span>
                <span className="journal-month__value" aria-hidden="true">{month.count ? `${month.best}/${month.count}` : "—"}</span>
              </li>
            );
          })}
        </ol>
        <p className="journal-legend">
          <span className="journal-legend__swatch journal-legend__swatch--all" aria-hidden="true" /> desafios
          <span className="journal-legend__swatch journal-legend__swatch--best" aria-hidden="true" /> com a melhor opção
        </p>
      </section>
    </div>
  );
}
