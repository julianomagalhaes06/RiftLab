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

/** Revisão da partida para um participante; null enquanto carrega. */
export function useMatchReview(matchId: string, participantId: number) {
  const [state, setState] = useState<{ key: string; review: MatchReview | null; failed: boolean } | null>(null);
  const key = `${matchId}#${participantId}`;
  useEffect(() => {
    const controller = new AbortController();
    api
      .getMatchReview(matchId, participantId, controller.signal)
      .then((review) => setState({ key, review, failed: false }))
      .catch((error: unknown) => {
        if (!isAbortError(error)) setState({ key, review: null, failed: true });
      });
    return () => controller.abort();
  }, [matchId, participantId, key]);
  return state?.key === key ? state : null;
}
