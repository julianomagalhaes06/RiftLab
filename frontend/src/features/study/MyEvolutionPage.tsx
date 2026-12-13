import { useEffect, useMemo, useState } from "react";
import { api, type LearningAttemptSummary, type LearningProgress } from "../../shared/api/client";
import { isAbortError } from "../../shared/api/errors";
import { Link } from "../../shared/router/Link";
import { ErrorNotice } from "../../shared/ui/ErrorNotice";
import { GameIcon } from "../../shared/ui/GameIcon";
import { SkeletonList } from "../../shared/ui/Skeleton";
import { count } from "../../shared/text/count";
import { activityCalendar, intensity, monthShort, weekLabel, type ActivityCalendar } from "./evolution";
import "./study.css";
import { AchievementGrid, MissionList, NextAchievement, StreakBadge, XpBar } from "./Gamification";
import { useGamification } from "./useGamification";

const PAGE_SIZE = 50;
// Teto de segurança: a evolução é sobre o ritmo recente, não um relatório histórico completo;
// além disto, o Diário tem a lista inteira das decisões estudadas.
const MAX_ATTEMPTS = 500;
const WEEKS = 12;
const WEEKDAYS = ["seg", "", "qua", "", "sex", "", ""];
const DAY_TITLE = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "2-digit" });

/** Calendário de atividade (13/12/2026): um quadrado por dia, semanas em colunas (segunda em
 * cima). A cor diz quantas tentativas; o ponto, que houve reflexão. As metas da tela são em dias
 * (sequência, três dias seguidos, semana completa), e o calendário mostra a sequência e os buracos
 * de uma vez; as barras por semana escondiam os dias e sumiam com as semanas vazias. */
function ActivityGrid({ calendar }: { calendar: ActivityCalendar }) {
  const columns = calendar.weeks.length;
  return (
    <div className="activity">
      <div className="activity__grid" style={{ ["--weeks" as string]: columns }} aria-hidden="true">
        <span />
        {calendar.weeks.map((week, index) => {
          const monday = week.days[0].date;
          const previous = index > 0 ? calendar.weeks[index - 1].days[0].date : null;
          const show = previous === null || previous.getMonth() !== monday.getMonth();
          return <span key={week.weekStart} className="activity__month">{show ? monthShort(monday) : ""}</span>;
        })}
        {WEEKDAYS.map((label, row) => (
          <Row key={row} label={label} row={row} calendar={calendar} />
        ))}
      </div>
      <ul className="sr-only" aria-label="Estudo por semana">
        {calendar.weeks.filter((week) => week.attempts > 0).map((week) => {
          const days = week.days.filter((day) => day.attempts > 0).length;
          return (
            <li key={week.weekStart}>
              {weekLabel(week.weekStart)}: {count(week.attempts, "tentativa", "tentativas")}
              {week.reflections ? `, ${count(week.reflections, "reflexão", "reflexões")}` : ""}, {count(days, "dia", "dias")} com estudo
            </li>
          );
        })}
      </ul>
      <p className="activity__legend" aria-hidden="true">
        <span>Menos</span>
        {[0, 1, 2, 3, 4].map((level) => <span key={level} className={`activity__day activity__day--l${level}`} />)}
        <span>Mais</span>
        <span className="activity__legend-dot"><span className="activity__day activity__day--l2 has-reflection" /> com reflexão</span>
      </p>
    </div>
  );
}

function Row({ label, row, calendar }: { label: string; row: number; calendar: ActivityCalendar }) {
  return (
    <>
      <span className="activity__weekday">{label}</span>
      {calendar.weeks.map((week) => {
        const day = week.days[row];
        const classes = [
          "activity__day",
          `activity__day--l${day.future ? 0 : intensity(day.attempts)}`,
          day.reflections > 0 ? "has-reflection" : "",
          day.today ? "is-today" : "",
          day.future ? "is-future" : "",
        ].filter(Boolean).join(" ");
        const title = day.future
          ? undefined
          : `${DAY_TITLE.format(day.date)}: ${day.attempts ? count(day.attempts, "tentativa", "tentativas") : "sem estudo"}${day.reflections ? `, ${count(day.reflections, "reflexão", "reflexões")}` : ""}`;
        return <span key={day.key} className={classes} title={title} />;
      })}
    </>
  );
}

/** Minha evolução: nível, sequência e próxima conquista; o calendário de atividade das últimas 12
 * semanas; missões da semana e conquistas. Sem endpoint novo além dos já usados ali. */
export function MyEvolutionPage() {
  const [progress, setProgress] = useState<LearningProgress | null>(null);
  const [attempts, setAttempts] = useState<LearningAttemptSummary[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    api.getProgress(controller.signal).then(setProgress).catch(() => undefined);

    async function loadAttempts() {
      const collected: LearningAttemptSummary[] = [];
      let cursor: string | null = null;
      do {
        const page = await api.listAttempts({ cursor, limit: PAGE_SIZE }, controller.signal);
        collected.push(...page.items);
        cursor = page.nextCursor ?? null;
      } while (cursor !== null && collected.length < MAX_ATTEMPTS);
      if (!controller.signal.aborted) {
        setAttempts(collected);
        setError(null);
      }
    }
    loadAttempts().catch((caught: unknown) => {
      if (!controller.signal.aborted && !isAbortError(caught)) {
        setAttempts(null);
        setError(caught);
      }
    });
    return () => controller.abort();
  }, [retry]);

  const game = useGamification();
  const calendar = useMemo(() => (attempts ? activityCalendar(attempts, WEEKS) : null), [attempts]);
  const totals = progress ? progress.study.attempts + progress.transfer.attempts : null;
  const totalReflections = progress ? progress.study.reflections + progress.transfer.reflections : null;

  return (
    <div className="area-page study-page evolution-page">
      <header className="page-head">
        <p className="page-head__context">Modo estudo</p>
        <h2>Minha evolução</h2>
        <p className="page-head__lead">O seu ritmo de estudo: nível, dias seguidos, missões e conquistas.</p>
        <details className="how-to-read evolution-how">
          <summary>Como contamos</summary>
          <ul>
            <li><strong>Decisões estudadas</strong>: cada compra diferente que você respondeu no modo estudo. É o que dá XP.</li>
            <li><strong>Tentativas</strong>: cada resposta, contando quando você refaz a mesma decisão.</li>
            <li><strong>Reflexões</strong>: o texto que você escreve depois de ver a comparação.</li>
          </ul>
          <p>É uma contagem das suas respostas, não é nota nem estimativa de habilidade.</p>
        </details>
      </header>

      {game ? (
        <section className="surface evolution-summary" aria-label="Nível, sequência e próxima conquista">
          <div className="evolution-summary__cell">
            <XpBar game={game} showNext />
          </div>
          <div className="evolution-summary__cell">
            <StreakBadge game={game} />
          </div>
          <div className="evolution-summary__cell">
            <NextAchievement achievements={game.achievements} />
          </div>
        </section>
      ) : null}

      <section className="surface surface--pad evolution-activity" aria-labelledby="evolution-activity-title">
        <div className="evolution-activity__head">
          <h3 id="evolution-activity-title">Atividade</h3>
          <p className="muted">Últimas {WEEKS} semanas</p>
        </div>
        {error ? <ErrorNotice error={error} onRetry={() => setRetry((n) => n + 1)} retryLabel="Tentar novamente" /> : null}
        {!error && calendar === null ? <SkeletonList label="Carregando a atividade…" rows={2} variant="panel" /> : null}
        {!error && calendar !== null ? (
          calendar.attempts ? (
            <div className="evolution-activity__body">
              <ActivityGrid calendar={calendar} />
              <div className="evolution-stats">
                <dl>
                  <div><dt>Dias com estudo</dt><dd>{calendar.activeDays}</dd></div>
                  <div><dt>Tentativas</dt><dd>{calendar.attempts}</dd></div>
                  <div><dt>Reflexões</dt><dd>{calendar.reflections}</dd></div>
                </dl>
                {totals !== null ? (
                  <p className="evolution-stats__all">
                    Desde o início: {count(totals, "tentativa", "tentativas")} · {count(totalReflections ?? 0, "reflexão", "reflexões")}
                  </p>
                ) : null}
              </div>
            </div>
          ) : (
            <div className="evolution-empty">
              <GameIcon name="clock" size={28} />
              <h4>Sem estudo nas últimas {WEEKS} semanas</h4>
              <p>Cada decisão que você estuda vira um dia marcado aqui.</p>
              <Link to="/historico" className="button">Estudar uma decisão</Link>
            </div>
          )
        ) : null}
      </section>

      {game ? (
        <div className="evolution-goals">
          <section className="surface surface--pad evolution-missions" aria-labelledby="evolution-missions-title">
            <h3 id="evolution-missions-title" className="evolution-title"><GameIcon name="target" size={16} /> Missões da semana</h3>
            <MissionList missions={game.missions} />
          </section>
          <section className="surface surface--pad evolution-achievements" aria-labelledby="evolution-achievements-title">
            <h3 id="evolution-achievements-title" className="evolution-title">
              <GameIcon name="trophy" size={16} /> Conquistas <span className="muted">{game.achievements.filter((a) => a.unlocked).length}/{game.achievements.length}</span>
            </h3>
            <AchievementGrid achievements={game.achievements} />
          </section>
        </div>
      ) : null}
    </div>
  );
}
