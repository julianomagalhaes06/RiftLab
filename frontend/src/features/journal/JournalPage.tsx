import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from "react";
import { api } from "../../shared/api/client";
import { useRouter } from "../../shared/router/context";
import type { JournalTab } from "../../shared/router/routes";
import { GameIcon, type GameIconName } from "../../shared/ui/GameIcon";
import { JournalEntries } from "./JournalEntries";
import { JournalPatterns } from "./JournalPatterns";
import { JournalRevisit } from "./JournalRevisit";

const TABS: ReadonlyArray<{ id: JournalTab; label: string; icon: GameIconName }> = [
  { id: "entries", label: "Entradas", icon: "book" },
  { id: "revisit", label: "Revisitar", icon: "clock" },
  { id: "patterns", label: "Padrões", icon: "chart" },
];

/** Diário de reflexões (06/12/2026; reformulado em 13/12/2026): o que a pessoa escreveu em cada
 * desafio, guardado na conta. Uma área por vez, em abas com endereço próprio (/diario,
 * ?aba=revisitar, ?aba=padroes). Uma aba já aberta fica montada (escondida) ao trocar: voltar a
 * ela não recarrega nem pisca o esqueleto. */
export function JournalPage({ tab }: { tab: JournalTab }) {
  const { navigate } = useRouter();
  const [entries, setEntries] = useState<number | null>(null);
  const [due, setDue] = useState<number | null>(null);
  const [visited, setVisited] = useState<ReadonlySet<JournalTab>>(() => new Set([tab]));
  // Cada revisita registrada muda a entrada (contagem e nota nova): as Entradas releem por trás.
  const [revision, setRevision] = useState(0);
  const refs = useRef<Partial<Record<JournalTab, HTMLButtonElement | null>>>({});

  if (!visited.has(tab)) setVisited(new Set([...visited, tab]));

  // O número de revisitas vencidas aparece na aba e no aviso, mesmo com outra aba aberta.
  useEffect(() => {
    const controller = new AbortController();
    api.getJournalRevisits(controller.signal).then((queue) => setDue(queue.due)).catch(() => undefined);
    return () => controller.abort();
  }, []);

  const select = (next: JournalTab, focus = false) => {
    navigate({ name: "journal", tab: next }, { replace: true });
    if (focus) refs.current[next]?.focus();
  };

  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = TABS.length - 1;
    const next =
      event.key === "ArrowRight" ? (index === last ? 0 : index + 1)
      : event.key === "ArrowLeft" ? (index === 0 ? last : index - 1)
      : event.key === "Home" ? 0
      : event.key === "End" ? last
      : null;
    if (next === null) return;
    event.preventDefault();
    select(TABS[next].id, true);
  };

  const onEntries = useCallback((count: number) => setEntries(count), []);
  const onDue = useCallback((count: number) => setDue(count), []);
  const onRevisited = useCallback(() => setRevision((value) => value + 1), []);

  return (
    <div className="area-page journal-page">
      <header className="page-head">
        <p className="page-head__context">Modo estudo</p>
        <h2>Diário</h2>
        <p className="page-head__lead">O seu porquê e as reflexões de cada decisão estudada, guardados na sua conta.</p>
        <details className="how-to-read journal-how">
          <summary>Como funciona</summary>
          <ul>
            <li>O texto original fica como você escreveu. Para dizer algo novo, acrescente uma nota: ela fica com a data.</li>
            <li>Cada reflexão volta para você revisitar 3, 10 e 30 dias depois. Dizer se ainda concorda ajuda a fixar o aprendizado.</li>
            <li>Com 10 desafios respondidos, a aba Padrões mostra em que contextos você acerta mais e menos.</li>
          </ul>
        </details>
      </header>

      <div className="learn-tabs journal-tabs" role="tablist" aria-label="Áreas do diário">
        {TABS.map((item, index) => {
          const selected = item.id === tab;
          const badge = item.id === "entries" ? entries : item.id === "revisit" ? due : null;
          return (
            <button
              key={item.id}
              ref={(node) => { refs.current[item.id] = node; }}
              type="button"
              role="tab"
              id={`journal-tab-${item.id}`}
              aria-selected={selected}
              aria-controls={`journal-panel-${item.id}`}
              tabIndex={selected ? 0 : -1}
              className={selected ? "learn-tabs__tab is-selected" : "learn-tabs__tab"}
              onClick={() => select(item.id)}
              onKeyDown={(event) => move(event, index)}
            >
              <GameIcon name={item.icon} size={16} />
              <span className="learn-tabs__label">{item.label}</span>
              {badge ? (
                <span className={item.id === "revisit" ? "learn-tabs__badge" : "learn-tabs__badge is-neutral"}>
                  {badge}
                  <span className="sr-only">{item.id === "revisit" ? " para revisitar hoje" : badge === 1 ? " entrada" : " entradas"}</span>
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {TABS.filter((item) => visited.has(item.id)).map((item) => (
        <div
          key={item.id}
          role="tabpanel"
          id={`journal-panel-${item.id}`}
          aria-labelledby={`journal-tab-${item.id}`}
          className="journal-panel"
          hidden={item.id !== tab}
        >
          {item.id === "entries" ? (
            <>
              {due ? (
                <div className="journal-due" role="note">
                  <span className="journal-due__icon"><GameIcon name="clock" size={18} /></span>
                  <p className="journal-due__text">
                    <strong>{due === 1 ? "1 reflexão para revisitar hoje" : `${due} reflexões para revisitar hoje`}</strong>
                    <span>Reler o que você pensou e dizer se ainda concorda vale +5 XP.</span>
                  </p>
                  <button type="button" className="button journal-due__action" onClick={() => select("revisit")}>
                    Revisitar
                  </button>
                </div>
              ) : null}
              <JournalEntries onEntries={onEntries} revision={revision} />
            </>
          ) : null}
          {item.id === "revisit" ? <JournalRevisit onDue={onDue} onRevisited={onRevisited} onShowEntries={() => select("entries")} /> : null}
          {item.id === "patterns" ? <JournalPatterns /> : null}
        </div>
      ))}
    </div>
  );
}
