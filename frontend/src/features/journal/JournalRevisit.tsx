import { useEffect, useId, useRef, useState } from "react";
import { api, type JournalRevisitQueue, type JournalStance } from "../../shared/api/client";
import { ErrorNotice } from "../../shared/ui/ErrorNotice";
import { GameIcon } from "../../shared/ui/GameIcon";
import { EntryChoice, EntrySnapshot } from "./JournalEntryCard";
import { daysAgo, formatDay } from "./journalText";
import { SkeletonList } from "../../shared/ui/Skeleton";

const TEXT_LIMIT = 1000;

/** Repetição espaçada (3, 10 e 30 dias): uma reflexão antiga por vez, "mantenho" ou "mudei de
 * ideia", com um comentário opcional. Cada revisita vale +5 XP. Mostra quantas já foram hoje e,
 * sem nada vencido, leva de volta às entradas. */
export function JournalRevisit({
  onDue,
  onRevisited,
  onShowEntries,
}: {
  onDue?: (due: number) => void;
  onRevisited?: () => void;
  onShowEntries?: () => void;
}) {
  const textId = useId();
  const [queue, setQueue] = useState<JournalRevisitQueue | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [stance, setStance] = useState<JournalStance | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(0);
  const [reload, setReload] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    const controller = new AbortController();
    api
      .getJournalRevisits(controller.signal)
      .then((next) => {
        setQueue(next);
        onDue?.(next.due);
      })
      .catch((caught) => {
        if (!controller.signal.aborted) setError(caught);
      });
    return () => controller.abort();
  }, [reload, onDue]);

  const entry = queue?.items[0] ?? null;

  async function submit() {
    if (!entry || !stance) return;
    setBusy(true);
    setError(null);
    try {
      await api.revisitJournal(entry.attemptId, stance, text.trim() || null);
      setStance(null);
      setText("");
      setDone((value) => value + 1);
      setReload((value) => value + 1);
      onRevisited?.();
      heading.current?.focus();
    } catch (caught) {
      setError(caught);
    } finally {
      setBusy(false);
    }
  }

  if (error && !queue) return <ErrorNotice error={error} onRetry={() => { setError(null); setReload((value) => value + 1); }} />;
  if (!queue) return <SkeletonList label="Carregando as revisitas…" rows={3} variant="panel" />;

  return (
    <div className="journal-revisit">
      <h3 ref={heading} tabIndex={-1} className="journal-revisit__heading" aria-live="polite">
        {entry
          ? `${queue.due} ${queue.due === 1 ? "reflexão para revisitar" : "reflexões para revisitar"}`
          : done
            ? "Revisitas em dia"
            : "Nada para revisitar agora"}
      </h3>
      {entry ? (
        <div className="journal-revisit__progress">
          <div className="journal-progress" aria-hidden="true">
            <span style={{ width: `${(100 * done) / (done + queue.due)}%` }} />
          </div>
          <p>{done} de {done + queue.due} hoje</p>
        </div>
      ) : null}
      {done ? (
        <p className="journal-revisit__done" role="status">
          <GameIcon name="check" size={16} /> {done === 1 ? "Revisita registrada" : `${done} revisitas registradas`} · +{5 * done} XP
        </p>
      ) : null}

      {entry ? (
        <article className="journal-revisit__card surface" aria-label="Reflexão para revisitar">
          <EntrySnapshot entry={entry} as="h4" />
          <EntryChoice entry={entry} />
          <figure className="journal-thought journal-thought--after">
            <figcaption>Você escreveu {entry.reflectedAt ? daysAgo(entry.reflectedAt) : ""}</figcaption>
            <blockquote>{entry.reflection}</blockquote>
          </figure>
          <fieldset className="journal-stance">
            <legend>Ainda concorda com o que escreveu?</legend>
            <div className="journal-stance__options">
              {([
                ["KEEP", "Mantenho", "check"],
                ["CHANGED", "Mudei de ideia", "arrow"],
              ] as const).map(([value, label, icon]) => (
                <label key={value} className={stance === value ? "journal-stance__option is-selected" : "journal-stance__option"}>
                  <input type="radio" name="journal-stance" value={value} checked={stance === value} onChange={() => setStance(value)} />
                  <GameIcon name={icon} size={16} /> {label}
                </label>
              ))}
            </div>
          </fieldset>
          {stance ? (
            <div className="journal-compose">
              <label htmlFor={textId}>{stance === "CHANGED" ? "O que mudou? (opcional)" : "Quer acrescentar algo? (opcional)"}</label>
              <textarea
                id={textId}
                rows={3}
                maxLength={TEXT_LIMIT}
                value={text}
                placeholder={stance === "CHANGED" ? "Ex.: hoje eu iria de resistência mágica, porque…" : "Ex.: continua valendo; vi de novo numa partida contra magos."}
                onChange={(event) => setText(event.target.value)}
              />
            </div>
          ) : null}
          <div className="journal-revisit__actions">
            <span className="journal-compose__count">
              Revisita {entry.revisit.done + 1} de {entry.revisit.total}. Vira uma nota datada; o texto original não muda.
            </span>
            <button type="button" className="button" disabled={!stance || busy} onClick={() => void submit()}>
              Registrar revisita <span className="journal-xp">+5 XP</span>
            </button>
          </div>
          {error ? <ErrorNotice error={error} /> : null}
        </article>
      ) : (
        <div className="journal-empty surface surface--pad">
          <GameIcon name="clock" size={28} />
          <p>
            {queue.nextDueAt
              ? `A próxima revisita vence em ${formatDay(queue.nextDueAt)}.`
              : "Revisitas aparecem 3 dias depois de cada reflexão, depois em 10 e em 30 dias."}
          </p>
          <p className="muted">Reler o que você pensou e dizer se ainda concorda ajuda a fixar o aprendizado.</p>
          {onShowEntries ? (
            <button type="button" className="button button--secondary" onClick={onShowEntries}>Ver as entradas</button>
          ) : null}
        </div>
      )}
    </div>
  );
}
