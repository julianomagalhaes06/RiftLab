import { useEffect, useRef, type CSSProperties } from "react";
import type { DecisionSummary } from "../../shared/api/client";
import { useRouter } from "../../shared/router/context";
import { Link } from "../../shared/router/Link";
import { decisionMode } from "../../shared/router/routes";
import { GameIcon } from "../../shared/ui/GameIcon";
import { decisionTimeMs, formatGameTime } from "./format";
import { entryOrigin } from "../../shared/router/intent";

/** Nome de cada passo: a ordem do item, o horário e se tem análise. Nunca o item comprado (CC-204). */
function stepName(d: DecisionSummary): string {
  const what = typeof d.mainItemOrdinal === "number" ? `${d.mainItemOrdinal}º item` : "Compra";
  return `${what} em ${formatGameTime(decisionTimeMs(d))}, ${d.eligible ? "analisável" : "sem análise"}`;
}

/**
 * Compras do participante nesta partida como passos iguais (11/12/2026), no lugar da linha
 * proporcional ao tempo: a casa da ordem do item (roxa quando analisável, hachurada quando não,
 * como no cartão da cobertura), o horário e o estado. O realce da compra atual desliza até o passo
 * novo. `currentId`: o momento pedido na URL, marcado já no clique, antes de a decisão chegar.
 */
export function DecisionStrip({ currentId, decisions }: { currentId: string; decisions: DecisionSummary[] }) {
  // Quem pulou para a análise continua nela ao trocar de momento; o padrão é o desafio.
  const { href } = useRouter();
  const mode = decisionMode(href) === "analysis" ? ("analysis" as const) : undefined;
  // A origem da partida segue de um momento para outro, para o Voltar continuar certo.
  const from = entryOrigin() ?? undefined;
  const scroller = useRef<HTMLDivElement>(null);
  const sorted = [...decisions].sort((a, b) => decisionTimeMs(a) - decisionTimeMs(b));
  const index = sorted.findIndex((d) => d.decisionId === currentId);

  // No celular os passos rolam dentro da faixa: o atual vem para o meio sem rolar a página.
  useEffect(() => {
    const box = scroller.current;
    const current = box?.querySelector<HTMLElement>('[aria-current="true"]')?.parentElement;
    if (!box || !current || box.scrollWidth <= box.clientWidth) return;
    const left = current.offsetLeft - (box.clientWidth - current.offsetWidth) / 2;
    const smooth = window.matchMedia?.("(prefers-reduced-motion: no-preference)").matches;
    box.scrollTo?.({ left, behavior: smooth ? "smooth" : "auto" });
  }, [currentId, sorted.length]);

  if (decisions.length < 2) return null;
  const previous = index > 0 ? sorted[index - 1] : null;
  const next = index >= 0 && index < sorted.length - 1 ? sorted[index + 1] : null;
  return (
    <nav className="decision-strip" aria-label="Outras compras deste participante">
      {previous ? (
        <Link
          to={{ name: "decision", decisionId: previous.decisionId, mode }}
          from={from}
          className="decision-strip__step"
          aria-label={`Compra anterior (${formatGameTime(decisionTimeMs(previous))})`}
        >
          <GameIcon name="arrow" size={16} className="decision-strip__back" />
        </Link>
      ) : (
        <span className="decision-strip__step decision-strip__step--off" aria-hidden="true">
          <GameIcon name="arrow" size={16} className="decision-strip__back" />
        </span>
      )}
      <div ref={scroller} className="decision-strip__scroll">
      <ol
        className="decision-strip__steps"
        style={{ "--count": String(sorted.length) } as CSSProperties}
      >
        {sorted.map((d) => {
          const current = d.decisionId === currentId;
          return (
            <li key={d.decisionId}>
              <Link
                to={{ name: "decision", decisionId: d.decisionId, mode }}
                from={from}
                className={`decision-strip__item${d.eligible ? " decision-strip__item--on" : ""}${current ? " decision-strip__item--current" : ""}`}
                aria-label={`${stepName(d)}${current ? " (atual)" : ""}`}
                aria-current={current ? "true" : undefined}
              >
                <span className="decision-strip__n" aria-hidden="true">
                  {typeof d.mainItemOrdinal === "number" ? `${d.mainItemOrdinal}º` : "•"}
                </span>
                <span className="decision-strip__text" aria-hidden="true">
                  <span className="decision-strip__time">{formatGameTime(decisionTimeMs(d))}</span>
                  <span className="decision-strip__state">{d.eligible ? "analisável" : "sem análise"}</span>
                </span>
              </Link>
            </li>
          );
        })}
        {/* Realce da compra atual: um só, que desliza do passo anterior para o novo. `--at` é o
            índice do passo; só transform anima. */}
        {index >= 0 ? (
          <li className="decision-strip__marker" aria-hidden="true" style={{ "--at": String(index) } as CSSProperties} />
        ) : null}
      </ol>
      </div>
      {next ? (
        <Link
          to={{ name: "decision", decisionId: next.decisionId, mode }}
          from={from}
          className="decision-strip__step"
          aria-label={`Próxima compra (${formatGameTime(decisionTimeMs(next))})`}
        >
          <GameIcon name="arrow" size={16} />
        </Link>
      ) : (
        <span className="decision-strip__step decision-strip__step--off" aria-hidden="true">
          <GameIcon name="arrow" size={16} />
        </span>
      )}
    </nav>
  );
}
