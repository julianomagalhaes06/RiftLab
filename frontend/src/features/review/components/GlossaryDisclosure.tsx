import { GLOSSARY } from "../data/glossary";

/**
 * Lista curta de termos em grade. `late` filtra pelo tipo de análise: `false` esconde os termos
 * do late game; sem valor (antes de saber o momento), mostra todos.
 */
export function GlossaryTerms({ late }: { late?: boolean }) {
  const entries = late === false ? GLOSSARY.filter((entry) => !entry.late) : GLOSSARY;
  return (
    <dl className="glossary__list">
      {entries.map((entry) => (
        <div className="glossary__entry" key={entry.term}>
          <dt>{entry.term}</dt>
          <dd>{entry.definition}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * <details>/<summary> nativos: operavel por teclado (Enter/Espaço) e leitor de
 * tela sem depender de hover ou JavaScript de abrir/fechar. Usado onde ainda não há
 * comparação (prática antes de revelar e protótipo); na análise, os termos ficam no
 * "Como ler esta comparação".
 */
export function GlossaryDisclosure({ late }: { late?: boolean }) {
  return (
    <details className="glossary">
      <summary>Glossário</summary>
      <GlossaryTerms late={late} />
    </details>
  );
}
