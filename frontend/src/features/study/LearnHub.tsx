import { useRef, useState, type KeyboardEvent } from "react";
import type { LearningAttempt } from "../../shared/api/client";
import { GameIcon, type GameIconName } from "../../shared/ui/GameIcon";
import { Reflection } from "../reports/AfterComparison";
import { Scenario } from "./ScenarioExplorer";

type Tab = "reflect" | "scenario";

/**
 * "Continue aprendendo" (06/12/2026): depois da análise, as atividades ficam em abas em vez
 * de formulários empilhados (referências: a tela de fim de lição do Duolingo, que mostra o XP e o
 * próximo passo, e o aprender mexendo do Brilliant). Uma atividade por vez; a aba diz quanto vale
 * e marca quando foi feita. Os painéis ficam montados (texto digitado não se perde ao trocar).
 * Abas no padrão WAI-ARIA: setas e Home/End trocam, só a aba ativa entra no Tab.
 */
export function LearnHub({
  attempt,
  decisionId,
  onSaved,
}: {
  attempt: LearningAttempt;
  decisionId: string;
  onSaved: (attempt: LearningAttempt) => void;
}) {
  const hasScenario = (attempt.comparison?.candidates ?? []).length > 0;
  const [simulated, setSimulated] = useState(false);
  const tabs: { id: Tab; label: string; icon: GameIconName; badge: string; reward: boolean; done: boolean }[] = [
    { id: "reflect", label: "Refletir", icon: "book", badge: "+15 XP", reward: true, done: Boolean(attempt.reflection) },
    ...(hasScenario
      ? [{ id: "scenario" as const, label: "E se o ouro fosse outro?", icon: "coin" as const, badge: "Explorar", reward: false, done: simulated }]
      : []),
  ];
  const [current, setCurrent] = useState<Tab>("reflect");
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const move = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const last = tabs.length - 1;
    const next =
      event.key === "ArrowRight" ? (index === last ? 0 : index + 1)
      : event.key === "ArrowLeft" ? (index === 0 ? last : index - 1)
      : event.key === "Home" ? 0
      : event.key === "End" ? last
      : null;
    if (next === null) return;
    event.preventDefault();
    setCurrent(tabs[next].id);
    refs.current[tabs[next].id]?.focus();
  };
  const done = tabs.filter((tab) => tab.done).length;
  return (
    <section className="learn-hub" aria-labelledby="learn-hub-heading">
      <header className="learn-hub__head">
        <div>
          <h4 id="learn-hub-heading" className="learn-hub__title">Continue aprendendo</h4>
          <p className="learn-hub__sub">Atividades curtas para fixar o que a análise mostrou.</p>
        </div>
        <p className="learn-hub__progress" aria-label={`${done} de ${tabs.length} atividades feitas`}>
          {tabs.map((tab) => (
            <span key={tab.id} className={tab.done ? "learn-hub__pip is-done" : "learn-hub__pip"} aria-hidden="true" />
          ))}
          <span aria-hidden="true">{done}/{tabs.length}</span>
        </p>
      </header>
      {tabs.length > 1 ? (
        <div className="learn-tabs" role="tablist" aria-label="Atividades depois da análise">
          {tabs.map((tab, index) => {
            const selected = tab.id === current;
            return (
              <button
                key={tab.id}
                ref={(node) => { refs.current[tab.id] = node; }}
                type="button"
                role="tab"
                id={`learn-tab-${tab.id}`}
                aria-selected={selected}
                aria-controls={`learn-panel-${tab.id}`}
                tabIndex={selected ? 0 : -1}
                className={selected ? "learn-tabs__tab is-selected" : "learn-tabs__tab"}
                onClick={() => setCurrent(tab.id)}
                onKeyDown={(event) => move(event, index)}
              >
                <GameIcon name={tab.icon} size={16} />
                <span className="learn-tabs__label">{tab.label}</span>
                <span className={tab.done ? "learn-tabs__badge is-done" : tab.reward ? "learn-tabs__badge" : "learn-tabs__badge is-neutral"}>
                  {tab.done ? <><GameIcon name="check" size={12} /> Feita</> : tab.badge}
                </span>
              </button>
            );
          })}
        </div>
      ) : null}
      <div
        role={tabs.length > 1 ? "tabpanel" : undefined}
        id="learn-panel-reflect"
        aria-labelledby={tabs.length > 1 ? "learn-tab-reflect" : undefined}
        hidden={current !== "reflect"}
        className="learn-hub__panel"
      >
        <Reflection attempt={attempt} onSaved={onSaved} compact />
      </div>
      {hasScenario ? (
        <div role="tabpanel" id="learn-panel-scenario" aria-labelledby="learn-tab-scenario" hidden={current !== "scenario"} className="learn-hub__panel">
          <Scenario decisionId={decisionId} comparison={attempt.comparison ?? null} compact onSimulated={() => setSimulated(true)} />
        </div>
      ) : null}
    </section>
  );
}
