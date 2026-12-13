import { useId } from "react";
import type { MatchParticipant } from "../../shared/api/client";
import { useItemName } from "../../shared/hooks/useItemName";
import { Link } from "../../shared/router/Link";
import { GameIcon } from "../../shared/ui/GameIcon";
import { ItemIcon } from "../../shared/ui/ItemIcon";
import { count } from "../../shared/text/count";
import { championName, roleLabel } from "./format";
import { REVIEW_LABEL_TEXT, sharePercent, type MatchReviewLoad } from "./useMatchReview";
import { matchTabPath } from "./origin";
import { entryOrigin } from "../../shared/router/intent";

/** Compra sem análise do modelo, mas com a revisão da partida: mostra a comparação com
 * jogadores do mesmo campeão e rota (a mesma da aba Revisão), para a página da compra não ficar
 * só no aviso de cobertura. Popularidade, não avaliação. Sem comparação pronta, não aparece. */
export function PurchaseComparison({
  review: state,
  decisionId,
  ordinal,
  timestampMs,
  participant,
}: {
  /** Revisão da partida (useMatchReview), buscada uma vez pela página e mantida ao trocar de compra. */
  review: MatchReviewLoad | null;
  decisionId: string;
  /** Reserva para link antigo (extração anterior): a mesma compra pela etapa e pelo instante. */
  ordinal?: number | null;
  timestampMs?: number;
  participant: MatchParticipant | null;
}) {
  const titleId = useId();
  const itemName = useItemName();
  if (state === null) {
    // Mesma altura do cartão pronto: o aviso de cobertura logo abaixo não pula quando ele chega.
    return <div className="surface purchase-compare purchase-compare--loading" aria-busy="true" role="status">
      <span className="sr-only">Carregando a comparação com outros jogadores…</span>
    </div>;
  }
  const purchases = state.review?.purchases ?? [];
  const purchase = purchases.find((p) => p.decisionId === decisionId)
    ?? purchases.find((p) => p.ordinal === ordinal && p.timestampMs === timestampMs);
  if (!purchase || purchase.status !== "READY" || !purchase.label || purchase.label === "NO_REFERENCE") return null;
  const tone = purchase.label.toLowerCase();
  const top = (purchase.referenceTop ?? []).slice(0, 3);
  const mineInTop = top.some((item) => item.itemId === purchase.itemId);
  const rows = mineInTop ? top : [...top, { itemId: purchase.itemId, share: purchase.share ?? 0 }];
  const widest = Math.max(...rows.map((row) => row.share), 0.01);
  const who = participant ? championName(participant) : "este campeão";
  const role = state.review?.role ? roleLabel(state.review.role).replace(/ \(bot\)$/, "").toLowerCase() : null;
  const rank = purchase.rank === 1 ? "a mais comum" : purchase.rank ? `${purchase.rank}ª mais comum` : "fora das mais comuns";
  return (
    <section className="surface purchase-compare" aria-labelledby={titleId}>
      <div className="purchase-compare__head">
        <GameIcon name="users" size={18} />
        <h3 id={titleId}>Como outros jogadores de {who}{role ? ` (${role})` : ""} compraram o {purchase.ordinal}º item</h3>
        <span className={`review-chip review-chip--${tone}`}>{REVIEW_LABEL_TEXT[purchase.label]}</span>
      </div>
      <p className="purchase-compare__mine">
        <strong>{itemName({ itemId: purchase.itemId })}</strong>: {sharePercent(purchase.share)} de {count(purchase.support ?? 0, "jogador", "jogadores")}, {rank}.
      </p>
      <ol className="purchase-compare__bars" aria-label={`Mais comprados no ${purchase.ordinal}º item`}>
        {rows.map((row) => {
          const mine = row.itemId === purchase.itemId;
          return (
            <li key={row.itemId} className={mine ? "purchase-compare__bar is-mine" : "purchase-compare__bar"}>
              <ItemIcon itemId={row.itemId} />
              <span className="purchase-compare__name">{itemName({ itemId: row.itemId })}{mine ? <small> · sua compra</small> : null}</span>
              <span className="purchase-compare__track" aria-hidden="true"><span style={{ width: `${(100 * row.share) / widest}%` }} /></span>
              <b>{sharePercent(row.share)}</b>
            </li>
          );
        })}
      </ol>
      <p className="purchase-compare__note">
        <GameIcon name="info" size={14} />
        <span>Mostra se a escolha é comum entre jogadores parecidos, não se foi certa.</span>
        {state.review ? (
          <Link
            to={matchTabPath(state.review.matchId, state.review.participantId, "revisao", entryOrigin() ?? undefined)}
            from={entryOrigin() ?? undefined}
            className="arrow-link"
          >
            Ver a revisão da partida
          </Link>
        ) : null}
      </p>
    </section>
  );
}
