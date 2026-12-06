import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import type { LearningAttempt } from "../../shared/api/client";
import { useItemName } from "../../shared/hooks/useItemName";
import { GameIcon, type GameIconName } from "../../shared/ui/GameIcon";
import { ItemIcon } from "../../shared/ui/ItemIcon";
import { Reflection, ReviewerFeedback } from "../reports/AfterComparison";
import { CommitmentNote, LateExplanation } from "./LateInsight";

type Tab = "why" | "reflect";

/** Entender a resposta: só o que os cartões do desafio não mostram (o que pesou na partida,
 * partidas parecidas, a dica, quando a escolha foi feita e o que foi comprado). A comparação
 * completa fica no modo Analisar decisão, para não repetir os mesmos itens. */
function WhyPanel({ attempt }: { attempt: LearningAttempt }) {
  const name = useItemName();
  const comparison = attempt.comparison;
  const candidates = comparison?.candidates ?? [];
  const best = attempt.options.find((option) => option.itemId === attempt.verdict?.bestItemId) ?? candidates[0];
  const historical = attempt.historicalItemId;
  const historicalItem = historical != null
    ? attempt.options.find((option) => option.itemId === historical) ?? candidates.find((candidate) => candidate.itemId === historical) ?? { itemId: historical }
    : null;
  const reasons = !comparison?.late ? (candidates.find((candidate) => candidate.itemId === best?.itemId)?.explanations ?? []) : [];
  return (
    <div className="learn-why">
      <CommitmentNote commitment={attempt.commitment} />
      {historicalItem ? (
        <p className="learn-why__bought">
          <span className="learn-why__bought-icon"><ItemIcon itemId={historicalItem.itemId} /></span>
          <span>
            Na partida, a compra foi <strong>{name(historicalItem)}</strong>. Não é um gabarito: é só o que aconteceu.
          </span>
        </p>
      ) : null}
      {comparison?.late && candidates.length > 0 ? <LateExplanation analysisId={comparison.analysisId} /> : null}
      {reasons.length > 0 && best ? (
        <section className="learn-why__reasons" aria-labelledby="learn-why-reasons">
          <h5 id="learn-why-reasons">Por que {name(best)}</h5>
          <ul>
            {reasons.map((reason) => <li key={reason.text}>{reason.text}</li>)}
          </ul>
        </section>
      ) : null}
      <ReviewerFeedback attempt={attempt} />
    </div>
  );
}

/**
 * "Continue aprendendo" em modal (06/12/2026): abre a partir do veredito, sem empilhar a
 * página. `<dialog>` nativo: prende o foco, Esc fecha, o fundo fica inerte; no celular vira uma
 * folha que sobe de baixo. Fechar só esconde: o texto da reflexão não se perde. Duas abas
 * (WAI-ARIA, setas e Home/End): entender a resposta e refletir (+15 XP).
 */
export function LearnDialog({
  attempt,
  open,
  onClose,
  onSaved,
  returnFocus,
}: {
  attempt: LearningAttempt;
  open: boolean;
  onClose: () => void;
  onSaved: (attempt: LearningAttempt) => void;
  returnFocus: RefObject<HTMLElement | null>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useRef<HTMLHeadingElement>(null);
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const [current, setCurrent] = useState<Tab>("why");
  // A explicação busca dados ao montar: monta na primeira abertura e fica (reabrir não refaz).
  const [seen, setSeen] = useState(false);
  const tabs: { id: Tab; label: string; icon: GameIconName; badge: string | null; done: boolean }[] = [
    { id: "why", label: "Entender a resposta", icon: "info", badge: null, done: false },
    { id: "reflect", label: "Refletir", icon: "book", badge: "+15 XP", done: Boolean(attempt.reflection) },
  ];

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    if (open && !node.open) {
      setSeen(true);
      node.showModal();
      title.current?.focus();
    } else if (!open && node.open) {
      node.close();
    }
  }, [open]);

  // Fecha o <dialog> primeiro (o fundo deixa de ser inerte) e só então, no evento "close",
  // avisa a tela e devolve o foco ao botão: vale para Esc, fundo, X e "Voltar ao desafio".
  const close = () => dialog.current?.close();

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

  return (
    <dialog
      ref={dialog}
      className="learn-dialog"
      aria-labelledby="learn-dialog-title"
      onClose={() => {
        onClose();
        returnFocus.current?.focus();
      }}
      onClick={(event) => {
        if (event.target === dialog.current) close(); // clique no fundo escurecido
      }}
    >
      <div className="learn-dialog__sheet">
        <header className="learn-dialog__head">
          <span className="learn-dialog__grip" aria-hidden="true" />
          <div>
            <h3 id="learn-dialog-title" ref={title} tabIndex={-1} className="learn-dialog__title">Continue aprendendo</h3>
            <p className="learn-dialog__sub">Entenda a resposta e registre o que você levaria para a próxima partida.</p>
          </div>
          <button type="button" className="learn-dialog__close" aria-label="Fechar" onClick={close}>
            <GameIcon name="close" size={18} />
          </button>
        </header>
        <div className="learn-tabs" role="tablist" aria-label="Atividades depois do veredito">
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
                {tab.done ? (
                  <span className="learn-tabs__badge is-done"><GameIcon name="check" size={12} /> Feita</span>
                ) : tab.badge ? (
                  <span className="learn-tabs__badge">{tab.badge}</span>
                ) : null}
              </button>
            );
          })}
        </div>
        <div className="learn-dialog__body">
          <div role="tabpanel" id="learn-panel-why" aria-labelledby="learn-tab-why" hidden={current !== "why"} className="learn-hub__panel">
            {seen ? <WhyPanel attempt={attempt} /> : null}
          </div>
          <div role="tabpanel" id="learn-panel-reflect" aria-labelledby="learn-tab-reflect" hidden={current !== "reflect"} className="learn-hub__panel">
            <Reflection attempt={attempt} onSaved={onSaved} compact />
          </div>
        </div>
        <footer className="learn-dialog__foot">
          <button type="button" className="button button--secondary" onClick={close}>Voltar ao desafio</button>
        </footer>
      </div>
    </dialog>
  );
}
