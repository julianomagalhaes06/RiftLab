/* Roteamento do assistente (fora do arquivo de componentes para o recarregamento rápido do Vite). */

const QUESTION_START = /^(por ?que|porque|pq|qual|quais|quando|como|o que|vale|devo|deveria|e se|faz sentido|seria|é melhor)\b/i;

/** Pergunta (vai para a explicação) ou objetivo (vai para o interpretador). */
export function looksLikeQuestion(text: string): boolean {
  const phrase = text.trim();
  return phrase.endsWith("?") || QUESTION_START.test(phrase);
}
