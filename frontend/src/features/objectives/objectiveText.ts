import type { ObjectiveForm, ObjectivePriority } from "../../shared/api/client";

/** Rótulos e origem do objetivo (CC-504), compartilhados pelo seletor e pela comparação. */

export const OBJECTIVES: ReadonlyArray<{ value: ObjectivePriority; label: string; hint: string }> = [
  { value: "BALANCED", label: "Equilibrado", hint: "sem preferência por um tipo de atributo" },
  { value: "SURVIVAL", label: "Sobrevivência", hint: "armadura, resistência mágica e vida" },
  { value: "DAMAGE", label: "Dano", hint: "dano, crítico, velocidade de ataque e penetração" },
  { value: "UTILITY", label: "Utilidade", hint: "aceleração de habilidade, mana e mobilidade" },
];

export const TEXT_LIMIT = 500;

export function objectiveLabel(priority: ObjectivePriority | undefined): string {
  return OBJECTIVES.find((o) => o.value === priority)?.label ?? String(priority ?? "—");
}

export function objectiveOrigin(objective: ObjectiveForm): string {
  return objective.parserVersion
    ? `de texto confirmado (interpretador ${objective.parserVersion})`
    : "escolhido no formulário";
}

/** Quem interpretou o texto e por que ele não virou objetivo (seletor e assistente). */
export const PROVIDER_TEXT: Readonly<Record<string, string>> = {
  RULES: "regras fixas, sem modelo de linguagem",
  LOCAL_MODEL: "modelo de linguagem local",
};

export const NEEDS_INPUT_TEXT: Readonly<Record<string, string>> = {
  TIMEOUT: "A interpretação demorou demais.",
  PROVIDER_ERROR: "O interpretador não respondeu.",
  INVALID_MODEL_OUTPUT: "O interpretador devolveu uma resposta fora do formato aceito.",
  AMBIGUOUS_OR_OUT_OF_SCOPE:
    "O texto cita mais de uma prioridade sem dizer qual vem primeiro, só exclui opções ou não fala da compra.",
};
