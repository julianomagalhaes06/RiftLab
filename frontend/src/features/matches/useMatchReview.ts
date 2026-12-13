import { useEffect, useState } from "react";
import { api, type MatchReview, type ReviewPurchase } from "../../shared/api/client";
import { isAbortError } from "../../shared/api/errors";

/** Rótulos da comparação com jogadores do mesmo campeão e rota (popularidade, não qualidade). */
export const REVIEW_LABEL_TEXT: Record<NonNullable<ReviewPurchase["label"]>, string> = {
  COMMON: "Comum",
  ALTERNATIVE: "Alternativa",
  UNCOMMON: "Incomum",
  NO_REFERENCE: "Sem referência",
};

export function sharePercent(value: number | null | undefined): string {
  return value == null ? "–" : `${Math.round(value * 100)}%`;
}

export type MatchReviewLoad = { key: string; review: MatchReview | null; failed: boolean };

/** Revisão da partida para um participante; null enquanto carrega (ou sem partida ainda). */
export function useMatchReview(matchId: string | null, participantId: number | null): MatchReviewLoad | null {
  const [state, setState] = useState<MatchReviewLoad | null>(null);
  const key = matchId !== null && participantId !== null ? `${matchId}#${participantId}` : null;
  useEffect(() => {
    if (key === null || matchId === null || participantId === null) return undefined;
    const controller = new AbortController();
    api
      .getMatchReview(matchId, participantId, controller.signal)
      .then((review) => setState({ key, review, failed: false }))
      .catch((error: unknown) => {
        if (!isAbortError(error)) setState({ key, review: null, failed: true });
      });
    return () => controller.abort();
  }, [matchId, participantId, key]);
  return key !== null && state?.key === key ? state : null;
}
