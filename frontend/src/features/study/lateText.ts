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
    late.priorReason === "ORDINAL_BELOW_PRIOR"
      ? `nesta etapa a ordem é o padrão do campeão: no teste pré-registrado, o padrão acertou mais que o modelo contextual no ${late.ordinal}º item`
      : late.gatePassed
      ? "modelo contextual aprovado no teste pré-registrado: a ordem considera a composição, os itens dos inimigos, o placar e quem matou você. Descreve o que jogadores compram nessa situação; não promete vitória"
      : "sem modelo contextual aprovado para este patch: a ordem é o padrão do campeão nesta etapa",
  ];
  if (late.sourcePatch) parts.push(`referência do patch ${late.sourcePatch}`);
  if (late.championSupport > 0) parts.push(`${late.championSupport} decisões deste campeão nesta etapa`);
  return `${parts.join(" · ")}.`;
}

/** Confiança honesta (auditoria de 01/12/2026, M3): o que dizer quando o modelo está em dúvida.
 * A chance do 1º item é calibrada, então ela mesma é a medida: perto de 25% acerta 1 em 4. */
export function confidenceText(late: AnalysisLate | null | undefined, name: (itemId: number) => string): string | null {
  const confidence = late?.confidence;
  if (!confidence || confidence.level === "CLEAR") return null;
  const top = Math.round(confidence.topProbability * 100);
  if (confidence.level === "SPLIT") {
    const names = confidence.itemIds.map(name);
    const list = names.length > 1 ? `${names.slice(0, -1).join(", ")} e ${names[names.length - 1]}` : names[0];
    return `O modelo está dividido entre ${list}: as chances ficam a menos de 5 pontos uma da outra. Nesta situação, jogadores de elo alto se dividem; a ordem entre eles não diz muito.`;
  }
  return `Nenhuma opção se destaca: a mais provável tem ${top}% de chance. Use a comparação como referência, não como resposta.`;
}
