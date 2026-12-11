import type { DecisionState } from "../../shared/api/client";

/** Hoje o modelo analisa a partir do 3º item principal (o 1º e o 2º só de alguns atiradores). */
export const FIRST_ANALYZED = 3;
/** Sub-motivos que só valem para o 1º e o 2º item: do 3º em diante, campeão e rota não contam. */
export const EARLY_ITEM_ONLY = new Set(["ROLE_OUT_OF_SCOPE", "CHAMPION_OUT_OF_SCOPE", "ROLE_UNKNOWN"]);

export type Reason = NonNullable<DecisionState["reasons"]>[number];

/**
 * O 1º ou o 2º item fora da cobertura: o caso da trilha. Outro motivo junto (inventário incerto,
 * por exemplo) não muda nada, porque a compra ficaria sem análise de qualquer jeito; assim o 1º e
 * o 2º item têm sempre a mesma tela.
 */
export function earlyItemOnly(decision: DecisionState): boolean {
  const ordinal = decision.mainItemOrdinal;
  if (typeof ordinal !== "number" || ordinal >= FIRST_ANALYZED) return false;
  const scope = (decision.reasons ?? []).filter((r) => r.code === "OUT_OF_SCOPE");
  if (scope.length !== 1) return false;
  const subs = scope[0].subReasons ?? [];
  return subs.length > 0 && subs.every((s) => EARLY_ITEM_ONLY.has(s));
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
