import type { DecisionState } from "../../shared/api/client";

/** Hoje o modelo analisa a partir do 3º item principal (o 1º e o 2º só de alguns atiradores). */
export const FIRST_ANALYZED = 3;
/** Sub-motivos que só valem para o 1º e o 2º item: do 3º em diante, campeão e rota não contam. */
export const EARLY_ITEM_ONLY = new Set(["ROLE_OUT_OF_SCOPE", "CHAMPION_OUT_OF_SCOPE", "ROLE_UNKNOWN"]);

export type Reason = NonNullable<DecisionState["reasons"]>[number];

/** A compra ficou de fora só por ser o 1º ou o 2º item: o caso da trilha. */
export function earlyItemOnly(decision: DecisionState): boolean {
  const reasons = decision.reasons ?? [];
  const ordinal = decision.mainItemOrdinal;
  if (reasons.length !== 1 || reasons[0].code !== "OUT_OF_SCOPE") return false;
  const subs = reasons[0].subReasons ?? [];
  return typeof ordinal === "number" && ordinal < FIRST_ANALYZED && subs.length > 0 && subs.every((s) => EARLY_ITEM_ONLY.has(s));
}

/**
 * Motivos que valem para esta compra. Do 3º item em diante campeão e rota não restringem: uma
 * extração antiga com inventário incerto ainda os listava, e a tela culpava a cobertura.
 */
export function shownReasons(decision: DecisionState): Reason[] {
  const reasons = decision.reasons ?? [];
  const ordinal = decision.mainItemOrdinal;
  if (typeof ordinal !== "number" || ordinal < FIRST_ANALYZED) return reasons;
  return reasons.flatMap((r) => {
    if (r.code !== "OUT_OF_SCOPE") return [r];
    const subs = (r.subReasons ?? []).filter((s) => !EARLY_ITEM_ONLY.has(s));
    return subs.length ? [{ ...r, subReasons: subs }] : [];
  });
}

/** Selo do topo para quem não tem análise: não é erro, é o limite atual do modelo. */
export function coverageChip(decision: DecisionState): string {
  return shownReasons(decision).some((r) => r.code === "OUT_OF_SCOPE") ? "Fora da cobertura" : "Sem análise";
}
