import type { GlossaryEntry } from "../types";

/**
 * Só os termos que o jogador vê na decisão (cabeçalho e cartões), em uma frase cada. Situações
 * raras (sem comparação, suporte limitado, cenário de ouro) se explicam no próprio aviso, e a
 * metodologia fica no "Como ler esta comparação". `late`: termo que só aparece do 3º item em diante.
 */
export const GLOSSARY: GlossaryEntry[] = [
  {
    term: "Item principal",
    definition: "Item completo que conta na ordem da build (1º, 2º, 3º…). Botas, componentes e consumíveis ficam fora da contagem.",
  },
  {
    term: "Componente",
    definition: "Parte da receita de um item principal. Comprar um componente adianta o item.",
  },
  {
    term: "Faltam X de ouro",
    definition: "Quanto ainda custa fechar o item, já descontando as partes que você tem.",
  },
  {
    term: "Objetivo",
    definition: "O que você quer priorizar: equilíbrio, dano, sobrevivência ou utilidade. Muda a ordem das opções, não o preço.",
  },
  {
    term: "Padrão do campeão",
    definition: "O que jogadores deste campeão costumam comprar nesta etapa da build, sem olhar a partida.",
    late: true,
  },
  {
    term: "% nesta partida",
    definition: "Chance de jogadores de elo alto comprarem o item numa situação como esta. Não é chance de vitória.",
    late: true,
  },
];
