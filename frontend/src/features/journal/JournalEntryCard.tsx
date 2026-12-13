import { useId, useRef, useState } from "react";
import { api, type JournalEntry, type JournalGrade, type ObjectivePriority } from "../../shared/api/client";
import { ItemVersionContext, useItemName } from "../../shared/hooks/useItemName";
import { useRouter } from "../../shared/router/context";
import { Link } from "../../shared/router/Link";
import { ErrorNotice } from "../../shared/ui/ErrorNotice";
import { GameIcon, type GameIconName } from "../../shared/ui/GameIcon";
import { ItemIcon } from "../../shared/ui/ItemIcon";
import { Menu } from "../../shared/ui/Menu";
import { ChampionAvatar } from "../history/ChampionAvatar";
import { formatGameTime } from "../matches/format";
import { objectiveLabel } from "../objectives/objectiveText";
import { championTitle, formatDay, GRADE_LABELS } from "./journalText";

const NOTE_LIMIT = 1000;
/** Acima disto, o texto aparece em 4 linhas com "Ler tudo" (a lista fica legível). */
const LONG_TEXT = 280;

type Champion = NonNullable<JournalEntry["champion"]>;

const GRADE_ICON: Record<JournalGrade, GameIconName> = { BEST: "star", GOOD: "check", WEAK: "alert", SKIPPED: "info" };

/** O retrato do diário usa o mesmo avatar do Histórico (iniciais quando não há imagem). */
export function JournalAvatar({ champion, size }: { champion: Champion; size: number }) {
  const asset = champion.dataDragonVersion && champion.imageFile
    ? { name: champion.name, dataDragonVersion: champion.dataDragonVersion, imageFile: champion.imageFile }
    : null;
  return <ChampionAvatar participant={{ championId: champion.championId, champion: asset }} size={size} />;
}

/** Retrato do momento: campeão, minuto, data, objetivo e, à direita, contra quem. */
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
        <div className="journal-snapshot__vs">
          <span className="journal-snapshot__vs-label" aria-hidden="true">contra</span>
          <ul className="journal-snapshot__enemies" aria-label={`Inimigos: ${entry.enemies.map((e) => e.name).join(", ")}`}>
            {entry.enemies.map((enemy) => (
              <li key={enemy.championId} title={enemy.name}>
                <JournalAvatar champion={enemy} size={26} />
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

/** A nota do veredito como texto com ícone e cor (sem pílula com borda). */
function GradeTag({ grade }: { grade: JournalGrade }) {
  return (
    <span className={`journal-grade journal-grade--${grade.toLowerCase()}`}>
      <GameIcon name={GRADE_ICON[grade]} size={14} />{GRADE_LABELS[grade]}
    </span>
  );
}

/** Faixa do veredito: a sua escolha (com a nota) e, quando outra, a melhor opção. Os ícones dos
 * itens usam a versão do catálogo que a entrada já traz nos retratos (sem ela, o quadro ficava
 * vazio). */
export function EntryChoice({ entry }: { entry: JournalEntry }) {
  const name = useItemName();
  const grade = entry.grade ?? null;
  const version = entry.champion?.dataDragonVersion
    ?? entry.enemies?.find((enemy) => enemy.dataDragonVersion)?.dataDragonVersion
    ?? null;
  const skipped = entry.skipped || entry.selectedItemId == null;
  const best = entry.bestItemId != null && entry.bestItemId !== entry.selectedItemId ? entry.bestItemId : null;
  return (
    <ItemVersionContext value={version}>
      <div className={best !== null ? "journal-choice journal-choice--two" : "journal-choice"}>
        <div className="journal-choice__pick">
          {skipped ? (
            <span className="journal-choice__skip" aria-hidden="true">?</span>
          ) : (
            <ItemIcon itemId={entry.selectedItemId as number} />
          )}
          <p className="journal-choice__text">
            <span className="journal-choice__label">Sua escolha</span>
            {/* A nota vai na linha do nome, alinhada pela base do texto (não pelo meio do bloco). */}
            <span className="journal-choice__name">
              <strong>{skipped ? "Não sei" : name({ itemId: entry.selectedItemId as number, name: entry.selectedName })}</strong>
              {/* "Não sei" já é o nome da escolha: a nota igual ao lado só repetiria. */}
              {grade && !(skipped && grade === "SKIPPED") ? <GradeTag grade={grade} /> : null}
            </span>
          </p>
        </div>
        {best !== null ? (
          <div className="journal-choice__best">
            <GameIcon name="arrow" size={16} className="journal-choice__arrow" />
            <ItemIcon itemId={best} />
            <p className="journal-choice__text">
              <span className="journal-choice__label">Melhor nesta partida</span>
              <strong>{name({ itemId: best, name: entry.bestName })}</strong>
            </p>
          </div>
        ) : null}
      </div>
    </ItemVersionContext>
  );
}

/** Antes ou depois; texto longo em 4 linhas com "Ler tudo". */
function Thought({ label, text, after = false }: { label: string; text: string; after?: boolean }) {
  const [open, setOpen] = useState(false);
  const long = text.length > LONG_TEXT;
  return (
    <figure className={after ? "journal-thought journal-thought--after" : "journal-thought"}>
      <figcaption>{label}</figcaption>
      <blockquote className={long && !open ? "is-clamped" : undefined}>{text}</blockquote>
      {long ? (
        <button type="button" className="journal-readmore" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
          {open ? "Mostrar menos" : "Ler tudo"}
        </button>
      ) : null}
    </figure>
  );
}

/** Notas e revisitas em linha do tempo: a mais recente à vista; as anteriores com um toque (na
 * impressão, todas). */
function Notes({ entry }: { entry: JournalEntry }) {
  const [all, setAll] = useState(false);
  const notes = entry.notes ?? [];
  if (!notes.length) return null;
  const lastIndex = notes.length - 1;
  return (
    <div className="journal-notes-wrap">
      <ol className="journal-notes" aria-label="Notas e revisitas">
        {notes.map((note, index) => (
          <li
            key={note.noteId}
            className={[
              "journal-note",
              note.kind === "REVISIT" ? "journal-note--revisit" : "",
              !all && index !== lastIndex ? "is-older" : "",
            ].filter(Boolean).join(" ")}
          >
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
      {notes.length > 1 ? (
        <button type="button" className="journal-readmore" aria-expanded={all} onClick={() => setAll((value) => !value)}>
          {all ? "Mostrar só a mais recente" : `Ver as ${notes.length} notas`}
        </button>
      ) : null}
    </div>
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
  const { navigate } = useRouter();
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
    <article className="journal-entry surface" aria-labelledby={headingId}>
      <EntrySnapshot entry={entry} headingId={headingId} as="h4" />
      <EntryChoice entry={entry} />
      {entry.themes?.length ? (
        <p className="journal-themes">
          <span className="journal-themes__label">Contexto</span>
          <span>{entry.themes.map((theme) => theme.label).join(" · ")}</span>
        </p>
      ) : null}
      {entry.rationale || entry.reflection ? (
        <div className="journal-thoughts">
          {entry.rationale ? <Thought label="Antes · seu porquê" text={entry.rationale} /> : null}
          {entry.reflection ? (
            <Thought label="Depois · sua reflexão" text={entry.reflection} after />
          ) : !composing ? (
            <div className="journal-thought journal-thought--missing">
              <p>Sem reflexão nesta decisão. Acrescente uma nota com o que você pensa hoje.</p>
            </div>
          ) : null}
        </div>
      ) : null}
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
            <button type="button" className="button button--secondary journal-action" onClick={() => { setComposing(false); setText(""); addButton.current?.focus(); }}>Cancelar</button>
            <button type="button" className="button journal-action" disabled={busy || !text.trim()} onClick={() => void save()}>Salvar nota</button>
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
            <button ref={addButton} type="button" className="button button--secondary journal-action" onClick={() => setComposing(true)}>
              <GameIcon name="plus" size={16} /> Acrescentar nota
            </button>
          ) : null}
          <Link to={{ name: "decision", decisionId: entry.decisionId }} className="button button--secondary journal-action">
            Abrir a decisão <GameIcon name="arrow" size={16} />
          </Link>
          <Menu
            label="Mais ações"
            icon="more"
            iconOnly
            placement="up"
            items={[
              {
                label: "Ver a partida",
                icon: "map",
                onSelect: () => navigate({ name: "historyMatch", matchId: entry.matchId, participantId: entry.participantId }, { from: "diario" }),
              },
              { label: "Apagar entrada", icon: "trash", danger: true, onSelect: () => onErase(entry) },
            ]}
          />
        </div>
      </footer>
    </article>
  );
}
