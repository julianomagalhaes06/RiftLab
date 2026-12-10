import { useId, useRef, useState } from "react";
import { api, type JournalEntry, type ObjectivePriority } from "../../shared/api/client";
import { ItemVersionContext, useItemName } from "../../shared/hooks/useItemName";
import { Link } from "../../shared/router/Link";
import { ErrorNotice } from "../../shared/ui/ErrorNotice";
import { GameIcon } from "../../shared/ui/GameIcon";
import { ItemIcon } from "../../shared/ui/ItemIcon";
import { ChampionAvatar } from "../history/ChampionAvatar";
import { formatGameTime } from "../matches/format";
import { objectiveLabel } from "../objectives/objectiveText";
import { championTitle, formatDay, GRADE_LABELS } from "./journalText";

const NOTE_LIMIT = 1000;

type Champion = NonNullable<JournalEntry["champion"]>;

/** O retrato do diário usa o mesmo avatar do Histórico (iniciais quando não há imagem). */
export function JournalAvatar({ champion, size }: { champion: Champion; size: number }) {
  const asset = champion.dataDragonVersion && champion.imageFile
    ? { name: champion.name, dataDragonVersion: champion.dataDragonVersion, imageFile: champion.imageFile }
    : null;
  return <ChampionAvatar participant={{ championId: champion.championId, champion: asset }} size={size} />;
}

/** Retrato do momento: campeão, minuto, data, objetivo e inimigos. */
export function EntrySnapshot({ entry, headingId, as: Heading = "h3" }: { entry: JournalEntry; headingId?: string; as?: "h3" | "h4" }) {
  return (
    <div className="journal-snapshot">
      {entry.champion ? <JournalAvatar champion={entry.champion} size={48} /> : <span className="journal-snapshot__blank" aria-hidden="true"><GameIcon name="crosshair" size={20} /></span>}
      <div className="journal-snapshot__text">
        <Heading id={headingId} className="journal-snapshot__title">
          {championTitle(entry)} aos {formatGameTime(entry.timestampMs)}
        </Heading>
        <p className="journal-snapshot__meta">
          {formatDay(entry.createdAt)} · Objetivo {objectiveLabel(entry.objective as ObjectivePriority)}
        </p>
      </div>
      {entry.enemies?.length ? (
        <ul className="journal-snapshot__enemies" aria-label={`Inimigos: ${entry.enemies.map((e) => e.name).join(", ")}`}>
          {entry.enemies.map((enemy) => (
            <li key={enemy.championId} title={enemy.name}>
              <JournalAvatar champion={enemy} size={26} />
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** A escolha, a nota do veredito e, quando outra, a melhor opção. Os ícones dos itens usam a
 * versão do catálogo que a entrada já traz nos retratos (sem ela, o quadro ficava vazio). */
export function EntryChoice({ entry }: { entry: JournalEntry }) {
  const name = useItemName();
  const grade = entry.grade ?? null;
  const version = entry.champion?.dataDragonVersion
    ?? entry.enemies?.find((enemy) => enemy.dataDragonVersion)?.dataDragonVersion
    ?? null;
  return (
    <ItemVersionContext value={version}>
    <div className="journal-choice">
      <p className="journal-choice__row">
        {entry.skipped || entry.selectedItemId == null ? (
          <span className="journal-choice__item"><span className="journal-choice__skip" aria-hidden="true">?</span> Sua escolha: Não sei</span>
        ) : (
          <span className="journal-choice__item">
            <ItemIcon itemId={entry.selectedItemId} />
            <span>Sua escolha: <strong>{name({ itemId: entry.selectedItemId, name: entry.selectedName })}</strong></span>
          </span>
        )}
        {grade ? <span className={`journal-grade journal-grade--${grade.toLowerCase()}`}>{GRADE_LABELS[grade]}</span> : null}
      </p>
      {entry.bestItemId != null && entry.bestItemId !== entry.selectedItemId ? (
        <p className="journal-choice__row journal-choice__row--best">
          <span className="journal-choice__item">
            <ItemIcon itemId={entry.bestItemId} />
            <span>Melhor nesta partida: <strong>{name({ itemId: entry.bestItemId, name: entry.bestName })}</strong></span>
          </span>
        </p>
      ) : null}
    </div>
    </ItemVersionContext>
  );
}

function Notes({ entry }: { entry: JournalEntry }) {
  const notes = entry.notes ?? [];
  if (!notes.length) return null;
  return (
    <ol className="journal-notes" aria-label="Notas e revisitas">
      {notes.map((note) => (
        <li key={note.noteId} className={note.kind === "REVISIT" ? "journal-note journal-note--revisit" : "journal-note"}>
          <p className="journal-note__meta">
            <GameIcon name={note.kind === "REVISIT" ? "clock" : "plus"} size={14} />
            {note.kind === "REVISIT"
              ? `Revisita em ${formatDay(note.createdAt)} · ${note.stance === "KEEP" ? "mantenho" : "mudei de ideia"}`
              : `Nota em ${formatDay(note.createdAt)}`}
          </p>
          {note.text ? <p className="journal-note__text">{note.text}</p> : null}
        </li>
      ))}
    </ol>
  );
}

export function EntryCard({
  entry,
  onChange,
  onErase,
}: {
  entry: JournalEntry;
  onChange: (entry: JournalEntry) => void;
  onErase: (entry: JournalEntry) => void;
}) {
  const headingId = useId();
  const noteId = useId();
  const [composing, setComposing] = useState(false);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const addButton = useRef<HTMLButtonElement>(null);
  const revisit = entry.revisit;

  async function save() {
    const clean = text.trim();
    if (!clean) return;
    setBusy(true);
    setError(null);
    try {
      onChange(await api.addJournalNote(entry.attemptId, clean));
      setText("");
      setComposing(false);
      addButton.current?.focus();
    } catch (caught) {
      setError(caught);
    } finally {
      setBusy(false);
    }
  }

  return (
    <article className="journal-entry" aria-labelledby={headingId}>
      <EntrySnapshot entry={entry} headingId={headingId} />
      {entry.themes?.length ? (
        <ul className="journal-themes" aria-label="Temas">
          {entry.themes.map((theme) => <li key={theme.code} className="journal-theme">{theme.label}</li>)}
        </ul>
      ) : null}
      <EntryChoice entry={entry} />
      <div className="journal-thoughts">
        {entry.rationale ? (
          <figure className="journal-thought">
            <figcaption>Antes · seu porquê</figcaption>
            <blockquote>{entry.rationale}</blockquote>
          </figure>
        ) : null}
        {entry.reflection ? (
          <figure className="journal-thought journal-thought--after">
            <figcaption>Depois · sua reflexão</figcaption>
            <blockquote>{entry.reflection}</blockquote>
          </figure>
        ) : null}
      </div>
      <Notes entry={entry} />
      {composing ? (
        <div className="journal-compose">
          <label htmlFor={noteId}>Nota de hoje</label>
          <textarea
            id={noteId}
            value={text}
            maxLength={NOTE_LIMIT}
            rows={3}
            autoFocus
            placeholder="Ex.: revendo a partida, a cura deles pesou mais do que eu achava."
            onChange={(event) => setText(event.target.value)}
          />
          <div className="journal-compose__row">
            <span className="journal-compose__count">{text.length}/{NOTE_LIMIT}. O texto original não muda; a nota fica com a data.</span>
            <button type="button" className="button button--secondary" onClick={() => { setComposing(false); setText(""); addButton.current?.focus(); }}>Cancelar</button>
            <button type="button" className="button" disabled={busy || !text.trim()} onClick={() => void save()}>Salvar nota</button>
          </div>
          {error ? <ErrorNotice error={error} /> : null}
        </div>
      ) : null}
      <footer className="journal-entry__foot">
        {revisit && revisit.done < revisit.total && entry.reflection ? (
          <span className="journal-entry__revisit">
            <GameIcon name="clock" size={14} /> Revisitas {revisit.done}/{revisit.total}
            {revisit.dueAt ? ` · próxima em ${formatDay(revisit.dueAt)}` : ""}
          </span>
        ) : revisit && revisit.done >= revisit.total ? (
          <span className="journal-entry__revisit is-done"><GameIcon name="check" size={14} /> Revisitas concluídas</span>
        ) : <span />}
        <div className="journal-entry__actions">
          {!composing ? (
            <button ref={addButton} type="button" className="journal-link" onClick={() => setComposing(true)}>
              <GameIcon name="plus" size={14} /> Acrescentar nota
            </button>
          ) : null}
          <Link to={{ name: "decision", decisionId: entry.decisionId }} className="journal-link">
            Abrir a decisão
          </Link>
          <button type="button" className="journal-link journal-link--danger" onClick={() => onErase(entry)}>
            Apagar
          </button>
        </div>
      </footer>
    </article>
  );
}
