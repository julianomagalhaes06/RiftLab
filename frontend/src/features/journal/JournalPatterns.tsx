import { useEffect, useState } from "react";
import { api, type JournalPatterns as Patterns, type JournalThemeCode } from "../../shared/api/client";
import { ErrorNotice } from "../../shared/ui/ErrorNotice";
import { GameIcon } from "../../shared/ui/GameIcon";
import { SkeletonList } from "../../shared/ui/Skeleton";
import { Link } from "../../shared/router/Link";

type Group = NonNullable<Patterns["groups"]>[number];
type Insight = NonNullable<Patterns["insights"]>[number];
type Dimension = Group["dimension"];

const DIMENSIONS: { value: Dimension; label: string }[] = [
  { value: "THEME", label: "Tema" },
  { value: "OBJECTIVE", label: "Objetivo" },
  { value: "CHAMPION", label: "Campeão" },
];
/** O contexto dito como situação de jogo, para o cartão se ler sozinho ("Jogando de Yuumi"). */
const THEME_CONTEXT: Record<JournalThemeCode, string> = {
  MAGIC_DAMAGE: "Contra muito dano mágico",
  PHYSICAL_DAMAGE: "Contra muito dano físico",
  HEALING: "Contra bastante cura",
  TANKS: "Contra tanques",
  HARD_CC: "Contra muito controle",
  ASSASSINS: "Contra assassinos",
  LOW_GOLD: "Com pouco ouro",
  LATE_GAME: "No fim de jogo (30+ min)",
};
const OBJECTIVE_CONTEXT: Record<string, string> = {
  BALANCED: "Com objetivo equilibrado",
  SURVIVAL: "Com objetivo de sobrevivência",
  DAMAGE: "Com objetivo de dano",
  UTILITY: "Com objetivo de utilidade",
};

function contextTitle(group: Group): string {
  if (group.dimension === "CHAMPION") return `Jogando de ${group.label}`;
  if (group.dimension === "OBJECTIVE") return OBJECTIVE_CONTEXT[group.key] ?? `Com o objetivo ${group.label}`;
  return THEME_CONTEXT[group.key as JournalThemeCode] ?? group.label;
}

const MONTHS = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
/** Até 4 pontos da média conta como "na média": a barra vira só um traço neutro. */
const EVEN = 4;
/** Destaque a partir de 15 pontos (PATTERN_GAP no backend). */
const GAP = 15;

function pct(value: number): number {
  return Math.round(value * 100);
}

function monthLabel(key: string): string {
  const [year, month] = key.split("-").map(Number);
  return `${MONTHS[(month ?? 1) - 1]}/${String(year).slice(2)}`;
}

/** Diferença em pontos entre os percentuais mostrados (a conta bate com o que a pessoa lê). */
function gapOf(rate: number, overall: number): number {
  return pct(rate) - pct(overall);
}

function gapPhrase(points: number): string {
  if (Math.abs(points) <= EVEN) return "na sua média";
  return `${Math.abs(points)} pontos ${points > 0 ? "acima" : "abaixo"} da sua média`;
}

/** Anel da taxa geral: o arco é a fração de desafios em que achou a melhor opção. */
function ScoreRing({ rate }: { rate: number }) {
  const radius = 42;
  const length = 2 * Math.PI * radius;
  return (
    <svg className="journal-score__ring" viewBox="0 0 100 100" aria-hidden="true">
      <circle className="journal-score__track" cx="50" cy="50" r={radius} />
      {rate > 0 ? (
        <circle
          className="journal-score__arc"
          cx="50"
          cy="50"
          r={radius}
          strokeDasharray={`${length * rate} ${length}`}
          transform="rotate(-90 50 50)"
        />
      ) : null}
    </svg>
  );
}

/** Cartão do destaque: a situação, duas barras (o próprio contexto × sua média) e a contagem por extenso. */
function Highlight({ insight, group, overall }: { insight: Insight; group: Group | undefined; overall: number }) {
  const tone = insight.kind === "STRONGER" ? "up" : "down";
  // Sem o grupo (não deveria acontecer), fica a frase do servidor.
  if (!group) return <li className={`journal-highlight journal-highlight--${tone}`}><p>{insight.text}</p></li>;
  return (
    <li className={`journal-highlight journal-highlight--${tone}`}>
      <p className="journal-highlight__title">{contextTitle(group)}</p>
      <dl className="journal-highlight__bars">
        <div className="journal-highlight__bar journal-highlight__bar--here">
          <dt>{group.label}</dt>
          <dd>
            <span className="journal-highlight__track" aria-hidden="true"><span style={{ width: `${pct(group.rate)}%` }} /></span>
            <span className="journal-highlight__rate">{pct(group.rate)}%</span>
          </dd>
        </div>
        <div className="journal-highlight__bar journal-highlight__bar--avg">
          <dt>Sua média</dt>
          <dd>
            <span className="journal-highlight__track" aria-hidden="true"><span style={{ width: `${pct(overall)}%` }} /></span>
            <span className="journal-highlight__rate">{pct(overall)}%</span>
          </dd>
        </div>
      </dl>
      <p className="journal-highlight__foot">Acertou {group.best} de {group.count} desafios</p>
    </li>
  );
}

function HighlightList({ items, groups, overall }: { items: Insight[]; groups: Group[]; overall: number }) {
  return (
    <ul className="journal-highlights">
      {items.map((insight) => (
        <Highlight
          key={`${insight.dimension}-${insight.key}`}
          insight={insight}
          group={groups.find((g) => g.dimension === insight.dimension && g.key === insight.key)}
          overall={overall}
        />
      ))}
    </ul>
  );
}

/** Uma linha por grupo: a barra sai da linha da média para a direita (acima) ou a esquerda (abaixo). */
function CompareRow({ group, overall, scale }: { group: Group; overall: number; scale: number }) {
  const points = gapOf(group.rate, overall);
  const tone = Math.abs(points) <= EVEN ? "even" : points > 0 ? "up" : "down";
  const width = tone === "even" ? undefined : `${(50 * Math.min(Math.abs(points), scale)) / scale}%`;
  const style = tone === "up" ? { left: "50%", width } : tone === "down" ? { right: "50%", width } : undefined;
  return (
    <li className={`journal-compare__row journal-compare__row--${tone}`}>
      <span className="journal-compare__label">{group.label}</span>
      <span className="journal-compare__track" aria-hidden="true">
        <span className="journal-compare__bar" style={style} />
      </span>
      <span className="journal-compare__value">
        {pct(group.rate)}%
        <span className="journal-compare__count" aria-hidden="true">{group.best}/{group.count}</span>
        <span className="sr-only">, {group.best} de {group.count} desafios, {gapPhrase(points)}</span>
      </span>
    </li>
  );
}

/** Padrões das próprias respostas com nota. Só com amostra mínima; cada número traz a contagem. */
export function JournalPatterns() {
  const [patterns, setPatterns] = useState<Patterns | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [reload, setReload] = useState(0);
  const [dimension, setDimension] = useState<Dimension | null>(null);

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

  const overall = patterns.rate ?? 0;
  const groups = patterns.groups ?? [];
  const insights = patterns.insights ?? [];
  const weaker = insights.filter((i) => i.kind === "WEAKER");
  const stronger = insights.filter((i) => i.kind === "STRONGER");
  const available = DIMENSIONS.filter((d) => groups.some((g) => g.dimension === d.value));
  const current = available.find((d) => d.value === dimension) ?? available[0];
  const rows = groups.filter((g) => g.dimension === current?.value).sort((a, b) => b.rate - a.rate || b.count - a.count);
  // Mesma escala em todas as dimensões (trocar a aba não muda o tamanho das barras); mínimo de 20 pontos.
  const scale = Math.max(20, Math.ceil(Math.max(0, ...groups.map((g) => Math.abs(gapOf(g.rate, overall)))) / 10) * 10);
  // Meses: a partir do primeiro com desafio; com um mês só ainda não há evolução para mostrar.
  const first = patterns.months.findIndex((m) => m.count > 0);
  const months = first < 0 ? [] : patterns.months.slice(first);
  const showMonths = months.filter((m) => m.count > 0).length >= 2;
  const peak = Math.max(1, ...months.map((m) => m.count));

  return (
    <div className="journal-patterns">
      <div className="journal-patterns__top">
        <section className="journal-patterns__block" aria-labelledby="journal-overall-title">
          <h3 id="journal-overall-title">Sua média</h3>
          <div className="journal-score surface surface--pad">
            <div className="journal-score__dial">
              <ScoreRing rate={overall} />
              <p className="journal-score__value">{pct(overall)}%</p>
            </div>
            <div className="journal-score__text">
              <p className="journal-score__label">Achou a melhor opção</p>
              <p className="journal-score__foot">em {patterns.best} de {patterns.graded} desafios</p>
            </div>
          </div>
        </section>

        <div className="journal-patterns__highlights">
          {weaker.length ? (
            <section className="journal-patterns__block" aria-labelledby="journal-weaker-title">
              <h3 id="journal-weaker-title" className="journal-highlights__title journal-highlights__title--down">
                <span className="journal-highlights__icon" aria-hidden="true"><GameIcon name="arrow" size={14} /></span>
                Onde você acerta menos
              </h3>
              <HighlightList items={weaker} groups={groups} overall={overall} />
            </section>
          ) : null}
          {stronger.length ? (
            <section className="journal-patterns__block" aria-labelledby="journal-stronger-title">
              <h3 id="journal-stronger-title" className="journal-highlights__title journal-highlights__title--up">
                <span className="journal-highlights__icon" aria-hidden="true"><GameIcon name="arrow" size={14} /></span>
                Onde você acerta mais
              </h3>
              <HighlightList items={stronger} groups={groups} overall={overall} />
            </section>
          ) : null}
          {!insights.length ? (
            <section className="journal-patterns__block" aria-labelledby="journal-insights-title">
              <h3 id="journal-insights-title">Onde você acerta mais e menos</h3>
              <p className="muted">Nenhum contexto fica {GAP} pontos longe da sua média. Por enquanto, seu acerto é parecido em todos.</p>
            </section>
          ) : null}
        </div>
      </div>

      {current ? (
        <section className="journal-patterns__block journal-patterns__compare" aria-labelledby="journal-compare-title">
          <div className="journal-compare__head">
            <h3 id="journal-compare-title">Comparado com a sua média</h3>
            {available.length > 1 ? (
              <div className="segmented journal-compare__dims" role="group" aria-label="Agrupar por">
                {available.map((d) => (
                  <button key={d.value} type="button" aria-pressed={d.value === current.value} onClick={() => setDimension(d.value)}>
                    {d.label}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
          <div className="journal-compare">
            <p className="journal-compare__axis" aria-hidden="true">
              <span className="journal-compare__axis-scale">
                <span>← acerta menos</span>
                <span className="journal-compare__axis-mid">sua média {pct(overall)}%</span>
                <span>acerta mais →</span>
              </span>
            </p>
            <ul className="journal-compare__rows" aria-label={`Por ${current.label.toLowerCase()}`}>
              {rows.map((group) => <CompareRow key={group.key} group={group} overall={overall} scale={scale} />)}
            </ul>
          </div>
        </section>
      ) : null}

      {showMonths ? (
        <section className="journal-patterns__block" aria-labelledby="journal-months-title">
          <h3 id="journal-months-title">Por mês</h3>
          <ol className="journal-months" style={{ gridTemplateColumns: `repeat(${months.length}, minmax(0, 1fr))` }}>
            {months.map((month) => (
              <li key={month.month} className="journal-month">
                <span className="journal-month__col" aria-hidden="true">
                  <span className="journal-month__all" style={{ height: `${(100 * month.count) / peak}%` }}>
                    <span className="journal-month__best" style={{ height: month.count ? `${(100 * month.best) / month.count}%` : 0 }} />
                  </span>
                </span>
                <span className="journal-month__label">{monthLabel(month.month)}</span>
                <span className="sr-only">: {month.count} desafios, {month.best} com a melhor opção</span>
                <span className="journal-month__value" aria-hidden="true">{month.count ? `${month.best}/${month.count}` : "—"}</span>
              </li>
            ))}
          </ol>
          <p className="journal-legend">
            <span className="journal-legend__swatch journal-legend__swatch--all" aria-hidden="true" /> desafios
            <span className="journal-legend__swatch journal-legend__swatch--best" aria-hidden="true" /> com a melhor opção
          </p>
        </section>
      ) : null}

      <details className="how-to-read journal-patterns__how">
        <summary>Como ler estes números</summary>
        <ul>
          <li>São só as suas respostas: não é nota nem estimativa de habilidade.</li>
          <li>Cada contexto é comparado com a sua média geral ({pct(overall)}%).</li>
          <li>Destaque é o contexto que fica {GAP} pontos ou mais longe da média.</li>
          <li>Contextos com menos de {patterns.minGroup} desafios ficam de fora.</li>
        </ul>
      </details>
    </div>
  );
}
