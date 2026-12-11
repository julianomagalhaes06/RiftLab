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

/** Diário de reflexões (06/12/2026): o que a pessoa escreveu em cada desafio, guardado na conta.
 * Uma área por vez, em abas com endereço próprio (/diario, ?aba=revisitar, ?aba=padroes). */
export function JournalPage({ tab }: { tab: JournalTab }) {
  const { navigate } = useRouter();
  const [entries, setEntries] = useState<number | null>(null);
  const [due, setDue] = useState<number | null>(null);
  const refs = useRef<Partial<Record<JournalTab, HTMLButtonElement | null>>>({});

  // O número de revisitas vencidas aparece na aba, mesmo com outra aba aberta.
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

  return (
    <div className="area-page journal-page">
      <header className="page-head">
        <p className="page-head__context">Modo estudo</p>
        <h2>Diário</h2>
        <p className="page-head__lead">
          Cada decisão que você estudou, com o seu porquê e as reflexões, guardados na sua conta. O texto original fica como você escreveu;
          acrescente notas e revisite para ver como o seu pensamento mudou.
        </p>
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

      <div role="tabpanel" id={`journal-panel-${tab}`} aria-labelledby={`journal-tab-${tab}`} className="journal-panel">
        {tab === "entries" ? <JournalEntries onEntries={onEntries} /> : null}
        {tab === "revisit" ? <JournalRevisit onDue={onDue} /> : null}
        {tab === "patterns" ? <JournalPatterns /> : null}
      </div>
    </div>
  );
}
