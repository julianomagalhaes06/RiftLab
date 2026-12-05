import type { AnalysisCandidate, AnalysisLate } from "../../shared/api/client";

/* Textos do late game usados pela comparação e pelo "Como ler" (fora do arquivo de componentes
   para o recarregamento rápido do Vite). */

/** Rótulo do papel do item na decisão de late game (no máximo um por cartão). */
export function lateRole(candidate: AnalysisCandidate, late?: AnalysisLate | null): string | null {
  if (!late) return null;
  if (candidate.isDefault) return "padrão do campeão";
  if (candidate.isDeviation) return late.claimStrong ? "mais comprado nesta situação" : "vale considerar nesta situação";
  return null;
}

/** Como o late game chegou na ordem (vai para o "Como ler esta comparação"). */
export function lateSummaryText(late: AnalysisLate): string {
  const parts = [
    `${late.ordinal}º item principal (botas fora da contagem)`,
    late.gatePassed
      ? "modelo contextual aprovado no teste pré-registrado: a ordem considera a composição, os itens dos inimigos, o placar e quem matou você. Descreve o que jogadores compram nessa situação; não promete vitória"
      : "sem modelo contextual aprovado para este patch: a ordem é o padrão do campeão nesta etapa",
  ];
  if (late.sourcePatch) parts.push(`referência do patch ${late.sourcePatch}`);
  if (late.championSupport > 0) parts.push(`${late.championSupport} decisões deste campeão nesta etapa`);
  return `${parts.join(" · ")}.`;
}
