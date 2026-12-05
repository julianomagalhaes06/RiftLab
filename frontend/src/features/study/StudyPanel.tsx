import { useEffect, useRef, useState, type RefObject } from "react";
import {
  api,
  type AnalysisCandidate,
  type AnalysisReferenceSource,
  type AnalysisResult,
  type LearningAttempt,
  type LearningProgress,
  type ObjectiveForm,
} from "../../shared/api/client";
import { ErrorNotice } from "../../shared/ui/ErrorNotice";
import { ObjectivePicker } from "../objectives/ObjectivePicker";
import { ExportLinks, Reflection, ReviewerFeedback } from "../reports/AfterComparison";
import { objectiveLabel, objectiveOrigin } from "../objectives/objectiveText";
import { GlossaryDisclosure } from "../review/components/GlossaryDisclosure";
import { useItemName } from "../../shared/hooks/useItemName";
import { ItemIcon } from "../../shared/ui/ItemIcon";
import "../review/review.css";
import { count } from "../../shared/text/count";
import { CommitmentNote, LateChance, LateExplanation } from "./LateInsight";
import { lateRole, lateSummaryText } from "./lateText";

/**
 * Jornada de estudo de uma decisão (CC-304/305, docs/learning-design.md): escolher o
 * objetivo, escolher entre alternativas em ordem neutra (ou "não sei"), consultar pistas
 * e só então revelar a comparação. Antes de revelar não há posição, pontuação, custo nem
 * compra histórica na tela.
 */

const ENGINE_TEXT: Readonly<Record<string, string>> = {
  POPULARITY: "Popularidade nas decisões de referência deste campeão nesta etapa da build",
  RULES: "Regras explícitas (custo restante e composição inimiga)",
  LATE_CONTEXT: "Modelo de late game: padrão do campeão ajustado pelo contexto desta partida",
  LATE_PRIOR: "Padrão de late game do campeão nesta etapa da build",
};

const REASON_TEXT: Readonly<Record<string, string>> = {
  PATCH_UNSUPPORTED: "Não há regras de itens para o patch desta partida.",
  NO_LEGAL_CANDIDATES: "Nenhum item principal legal estava disponível neste momento.",
  INVALID_STATE: "O estado antes da compra não pôde ser reconstruído com segurança.",
  STATE_VERSION_INCOMPATIBLE:
    "Esta decisão foi preparada com uma versão anterior da reconstrução. Prepare a partida de novo para analisá-la.",
  STATE_MALFORMED: "O estado antes da compra está incompleto ou inválido e não pôde ser lido.",
  INVENTORY_UNCERTAIN: "O inventário antes desta compra é incerto.",
  OUT_OF_SCOPE: "Esta decisão está fora do recorte analisado.",
  NO_POPULARITY_FOR_CELL: "Não há decisões de referência deste campeão nesta etapa; a ordem vem das regras explícitas.",
  INHERITED_RULES_SUSPENDED: "Herança suspensa por divergências no inventário final deste patch.",
  RULES_CONFIRMED_FOR_MAIN_ITEMS:
    "As regras herdadas divergiram no inventário completo deste patch, mas foram confirmadas nos itens principais e seus componentes, que são os únicos que esta análise usa.",
  MISSING_CATALOG: "Catálogo de itens indisponível para o patch desta partida.",
  POPULARITY_INHERITANCE_UNAVAILABLE:
    "Não foi possível herdar as decisões de referência de um patch anterior; foi usado o critério de regras explícitas.",
  INHERITED_RULES_UNVERIFIED: "Ainda sem amostra suficiente para conferir as regras herdadas neste patch.",
  RECONSTRUCTION_RULES_INHERITED:
    "O inventário usa regras de reconstrução confirmadas num patch anterior, herdadas porque este patch ainda não tem confirmação própria nesta fila.",
  ITEM_RULES_INHERITED:
    "Os limites de itens (exclusividade) vêm do último patch revisado; itens que ele não cobre ficam fora das alternativas.",
  RULES_MEASURED_IN_SOLO_DUO:
    "As regras de inventário foram medidas em Solo/Duo; o Flex ainda não tem amostra suficiente para conferi-las.",
  POPULARITY_INHERITED: "As contagens de referência foram herdadas de um patch anterior e filtradas pelo catálogo desta decisão.",
  POPULARITY_SOURCE_CATALOG_IDENTITY_UNBOUND: "A referência anterior não identifica exatamente o catálogo de origem; foi usado o critério de regras explícitas.",
  POPULARITY_SOURCE_CATALOG_IDENTITY_INVALID: "A identidade do catálogo de origem da referência anterior é inválida; foi usado o critério de regras explícitas.",
  POPULARITY_SOURCE_CATALOG_NOT_FOUND: "O catálogo exato da referência anterior não está disponível; foi usado o critério de regras explícitas.",
  POPULARITY_SOURCE_CATALOG_IDENTITY_MISMATCH: "O catálogo não corresponde à identidade congelada da referência; foi usado o critério de regras explícitas.",
  POPULARITY_SOURCE_PATCH_NOT_PREVIOUS: "A referência não pertence a um patch numérico anterior; foi usado o critério de regras explícitas.",
  NO_INHERITED_POPULARITY_FOR_CELL: "Após o filtro do catálogo não restaram decisões de referência para esta célula; foi usado o critério de regras explícitas.",
  LATE_MODEL_GATE_FAILED: "O modelo contextual de late game não passou no teste pré-registrado (ou não está instalado); a ordem é só o padrão do campeão.",
  LATE_MODEL_INHERITED: "A referência de late game vem do último patch medido, não do patch desta partida.",
  INVENTORY_TOLERATED_NON_MAIN: "Botas, sentinelas ou consumíveis sem registro completo foram retirados do inventário; eles não mudam os itens principais possíveis.",
  ANCHOR_STATE_MISSING: "O momento em que esta escolha começou não pôde ser lido.",
};

function engineText(engine: string, referenceSource?: AnalysisReferenceSource | null): string {
  // Na herança, as decisões de referência são do patch de origem, não do patch da partida.
  if (engine === "POPULARITY" && referenceSource?.type === "INHERITED") {
    return `Popularidade nas decisões de referência do patch ${referenceSource.patch} deste campeão nesta etapa da build`;
  }
  return ENGINE_TEXT[engine] ?? engine;
}

function reasonText(code: string): string {
  return REASON_TEXT[code] ?? `Motivo: ${code}`;
}

const COST_SOURCE = "candidates.remainingCost";
const VISIBLE_REASONS = 2;

/** Um cartão por item: posição, ícone, nome, chance e no máximo uma marca; até dois motivos à
 * vista e o resto num "+N motivos". A fonte de cada motivo fica na dica e para leitores de tela. */
function ComparisonCard({ candidate, late, chosen, historical, label }: {
  candidate: AnalysisCandidate;
  late: AnalysisResult["late"];
  chosen: boolean;
  historical: boolean;
  label: string;
}) {
  const role = chosen
    ? "sua escolha"
    : candidate.isObjectivePick
      ? "para o seu objetivo"
      : lateRole(candidate, late);
  const reasons = (candidate.explanations ?? []).filter((explanation) => explanation.source !== COST_SOURCE);
  const visible = reasons.slice(0, VISIBLE_REASONS);
  const more = reasons.slice(VISIBLE_REASONS);
  const moved =
    !late && candidate.baseRank != null && candidate.baseRank !== candidate.rank
      ? candidate.baseRank > candidate.rank ? "subiu pelo objetivo" : "desceu pelo objetivo"
      : null;
  const meta = [
    candidate.remainingCost > 0 ? `faltam ${candidate.remainingCost} de ouro` : null,
    historical ? "comprado na partida" : null,
    moved,
  ].filter(Boolean);
  const reasonItem = (explanation: { text: string; source: string }) => (
    <li key={explanation.text} title={`Fonte: ${explanation.source}`}>
      {explanation.text}<span className="sr-only"> Fonte: {explanation.source}</span>
    </li>
  );
  const classes = [
    "comparison-card",
    candidate.rank === 1 ? "comparison-card--top" : "",
    candidate.isObjectivePick ? "comparison-card--objective" : "",
    chosen ? "comparison-list__item--chosen" : "",
  ].filter(Boolean).join(" ");
  return (
    <li className={classes}>
      <div className="comparison-card__head">
        <span className="comparison-card__rank" aria-hidden="true">{candidate.rank}º</span>
        <span className="comparison-card__slot"><ItemIcon itemId={candidate.itemId} /></span>
        <span className="comparison-card__title">
          <span className="sr-only">{candidate.rank}º. </span>
          <strong className="comparison-card__name">{label}</strong>
          {role ? (
            <span className={`comparison-card__role${chosen ? " tag-chosen" : ""}${candidate.isObjectivePick && !chosen ? " comparison-card__role--objective" : ""}`}>
              {role}
            </span>
          ) : null}
        </span>
        <LateChance candidate={candidate} late={late} />
      </div>
      {meta.length > 0 ? <p className="comparison-card__meta">{meta.join(" · ")}</p> : null}
      {visible.length > 0 ? <ul className="comparison-card__evidence">{visible.map(reasonItem)}</ul> : null}
      {more.length > 0 ? (
        <details className="comparison-card__more">
          <summary>+{more.length} {more.length === 1 ? "motivo" : "motivos"}</summary>
          <ul className="comparison-card__evidence">{more.map(reasonItem)}</ul>
        </details>
      ) : null}
    </li>
  );
}

export function Comparison({ comparison, selectedItemId, historicalItemId, headingRef, objectiveSource, commitment }: {
  comparison: AnalysisResult | null;
  selectedItemId?: number | null;
  historicalItemId?: number | null;
  headingRef: RefObject<HTMLHeadingElement | null>;
  objectiveSource?: string;
  commitment?: Record<string, unknown> | null;
}) {
  const name = useItemName();
  if (!comparison) {
    return null;
  }
  const candidates: AnalysisCandidate[] = comparison.candidates ?? [];
  const reasons = comparison.support?.reasonCodes ?? [];
  const referenceSource = comparison.support?.referenceSource;
  const objective = objectiveLabel(comparison.objective.priority);
  return (
    <section className="section comparison" aria-labelledby="comparison-heading">
      <div className="comparison__head">
        <h3 id="comparison-heading" ref={headingRef} tabIndex={-1}>
          Comparação
        </h3>
        <span className="chip">Objetivo: {objective}</span>
      </div>
      <CommitmentNote commitment={commitment} />
      {candidates.length === 0 ? (
        <div className="notice notice--info" role="note">
          <p>Não há comparação disponível para esta decisão.</p>
          <ul>
            {(reasons.length > 0 ? reasons : ["NO_LEGAL_CANDIDATES"]).map((code) => (
              <li key={code}>{reasonText(code)}</li>
            ))}
          </ul>
        </div>
      ) : (
        <>
          {candidates.length < 3 ? (
            <p className="muted">
              Só {candidates.length === 1 ? "1 alternativa legal" : `${candidates.length} alternativas legais`} neste
              momento.
            </p>
          ) : null}
          <ol className="comparison-list">
            {candidates.map((candidate) => (
              <ComparisonCard
                key={candidate.itemId}
                candidate={candidate}
                late={comparison.late}
                chosen={selectedItemId === candidate.itemId}
                historical={historicalItemId === candidate.itemId}
                label={name(candidate)}
              />
            ))}
          </ol>
          {historicalItemId != null ? (
            <p className="comparison__footnote">
              {!candidates.some((candidate) => candidate.itemId === historicalItemId)
                ? "A compra feita na partida não está entre as alternativas mostradas. "
                : ""}
              A compra feita na partida não é um gabarito: é só o que aconteceu.
            </p>
          ) : null}
        </>
      )}
      {comparison.late && candidates.length > 0 ? <LateExplanation analysisId={comparison.analysisId} /> : null}
      <details className="how-to-read comparison__method">
        <summary>Como ler esta comparação</summary>
        <ul className="comparison__method-list">
          <li>
            Objetivo: {objective} ({objectiveSource ?? objectiveOrigin(comparison.objective)}).
          </li>
          <li>Critério: {engineText(comparison.engine, referenceSource)}.</li>
          {comparison.late ? <li data-testid="late-summary">{lateSummaryText(comparison.late)}</li> : null}
          {referenceSource ? (
            <li data-testid="reference-source">
              {referenceSource.type === "INHERITED"
                ? `Referência da popularidade: patch ${referenceSource.patch} (herdada; filtrada pelo catálogo desta decisão).`
                : referenceSource.type === "OWN"
                  ? `Referência da popularidade: patch ${referenceSource.patch} (própria).`
                  : `Referência da popularidade do patch ${referenceSource.patch} não foi usada.`}
            </li>
          ) : null}
          {candidates.length > 0 ? reasons.map((code) => <li key={code}>{reasonText(code)}</li>) : null}
          <li>{comparison.scoreNote ?? "Pontuações são relativas a esta decisão; não são probabilidades."}</li>
          <li>A ordem usa o critério de referência disponível, não uma garantia do melhor item.</li>
        </ul>
        {comparison.engine === "RULES" && referenceSource?.type === "UNAVAILABLE" ? (
          <ul className="comparison__method-list" aria-label="Motivo da referência indisponível">
            {reasons.map((code) => <li key={code}>{reasonText(code)}</li>)}
          </ul>
        ) : null}
        <p className="comparison__versions">
          Versões: catálogo {comparison.versions.catalog} · critério {comparison.versions.ranking ?? comparison.engine} ·
          objetivo {comparison.versions.objective ?? "—"} · regras de itens {comparison.versions.itemRules ?? "—"} ·
          modelo {comparison.versions.model ?? "nenhum (baseline explícito)"}.
          {comparison.versions.registryFallback === "ACTIVE_ARTIFACT_HASH_MISMATCH"
            ? " A versão ativa do registro de modelos foi recusada porque o arquivo não confere com o hash registrado; a comparação usa o critério explícito."
            : ""}
        </p>
      </details>
    </section>
  );
}

const AFFORDABILITY_TEXT: Readonly<Record<string, string>> = {
  WITHIN_USER_BUDGET: "cabe no ouro informado",
  ABOVE_USER_BUDGET: "não cabe no ouro informado",
  UNKNOWN: "sem orçamento conhecido",
};

export function Scenario({ decisionId, comparison }: { decisionId: string; comparison: AnalysisResult | null }) {
  const name = useItemName();
  const [gold, setGold] = useState("");
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [error, setError] = useState<unknown>(null);
  if (!comparison || (comparison.candidates ?? []).length === 0) {
    return null;
  }
  const value = Number.parseInt(gold, 10);
  const valid = Number.isInteger(value) && value >= 0 && value <= 100000;
  return (
    <section className="section" aria-labelledby="scenario-heading">
      <h4 id="scenario-heading">Cenário: e se eu tivesse outro ouro?</h4>
      <p className="muted">O cenário é separado do histórico: não muda o que aconteceu na partida.</p>
      <div className="field">
        <label htmlFor="scenario-gold">Ouro</label>
        <input
          id="scenario-gold"
          className="form__input"
          inputMode="numeric"
          value={gold}
          onChange={(event) => setGold(event.target.value)}
        />
      </div>
      <div className="actions">
        <button
          type="button"
          className="button button--secondary"
          disabled={!valid}
          onClick={() =>
            api
              .createScenarioAnalysis(decisionId, comparison.objective, value, crypto.randomUUID())
              .then(setResult)
              .catch(setError)
          }
        >
          Simular cenário
        </button>
      </div>
      {error ? <ErrorNotice error={error} /> : null}
      {result ? (
        <ul className="comparison-list">
          {(result.candidates ?? []).map((candidate) => (
            <li key={candidate.itemId}>
              Cenário com {value} de ouro — <span className="item-with-icon"><ItemIcon itemId={candidate.itemId} /><span>{name(candidate)}</span></span>: faltam {candidate.remainingCost};{" "}
              {AFFORDABILITY_TEXT[candidate.affordability] ?? candidate.affordability}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

/**
 * Reanalisar com outro objetivo (UC03): a nova análise aparece separada e a comparação
 * anterior continua na tela; falha ou timeout da interpretação não a apagam.
 */
export function Reanalysis({ decisionId, comparison }: { decisionId: string; comparison: AnalysisResult | null }) {
  const name = useItemName();
  const [objective, setObjective] = useState<ObjectiveForm>(
    comparison?.objective ?? { priority: "BALANCED" },
  );
  const [result, setResult] = useState<AnalysisResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  if (!comparison || (comparison.candidates ?? []).length === 0) {
    return null;
  }
  return (
    <section className="section" aria-labelledby="reanalysis-heading">
      <h4 id="reanalysis-heading">Reanalisar com outro objetivo</h4>
      <p className="muted">
        A nova análise fica separada; a comparação acima não muda. O objetivo só reordena as
        alternativas legais pelos atributos do catálogo.
      </p>
      <ObjectivePicker idPrefix="reanalysis" value={objective} onChange={setObjective} />
      <div className="actions">
        <button
          type="button"
          className="button button--secondary"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            setError(null);
            api
              .createObjectiveAnalysis(decisionId, objective, crypto.randomUUID())
              .then(setResult)
              .catch(setError)
              .finally(() => setBusy(false));
          }}
        >
          Reanalisar
        </button>
      </div>
      {error ? <ErrorNotice error={error} /> : null}
      {result ? (
        <>
          <p className="muted">
            Nova análise — objetivo {objectiveLabel(result.objective.priority)} (
            {objectiveOrigin(result.objective)}):
          </p>
          <ol className="comparison-list">
            {(result.candidates ?? []).map((candidate) => (
              <li key={candidate.itemId}>
                <span className="item-with-icon"><ItemIcon itemId={candidate.itemId} /><span>{candidate.rank}. {name(candidate)}</span></span>
              </li>
            ))}
          </ol>
        </>
      ) : null}
    </section>
  );
}

/** Progresso local descritivo (CC-505): contagens, sem nota nem estimativa de habilidade. */
function Progress() {
  const [progress, setProgress] = useState<LearningProgress | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    api
      .getProgress(controller.signal)
      .then(setProgress)
      .catch(() => setProgress(null));
    return () => controller.abort();
  }, []);
  if (!progress || progress.study.attempts + progress.transfer.attempts === 0) {
    return null;
  }
  return (
    <p className="muted">
      Neste computador: {count(progress.study.attempts, "estudo", "estudos")}, {progress.study.reflections} com
      reflexão, {progress.study.usedHints} com pistas; {count(progress.transfer.attempts, "prática", "práticas")} sem
      pistas. São só contagens: não medem habilidade.
    </p>
  );
}

export function StudyPanel({ decisionId }: { decisionId: string }) {
  const name = useItemName();
  const [objective, setObjective] = useState<ObjectiveForm>({ priority: "BALANCED" });
  const [transfer, setTransfer] = useState(false);
  const [attempt, setAttempt] = useState<LearningAttempt | null>(null);
  const [choice, setChoice] = useState<number | "skip" | null>(null);
  const [rationale, setRationale] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  // O botão clicado some quando a tentativa avança; o foco vai para o próximo passo em vez
  // de cair no topo da página (teclado e leitor de tela).
  const studyHeading = useRef<HTMLHeadingElement>(null);
  const choiceLegend = useRef<HTMLLegendElement>(null);
  const hintList = useRef<HTMLUListElement>(null);
  const revealButton = useRef<HTMLButtonElement>(null);
  const comparisonHeading = useRef<HTMLHeadingElement>(null);
  const previous = useRef<LearningAttempt | null>(null);

  useEffect(() => {
    const before = previous.current;
    previous.current = attempt;
    if (attempt === null || before === attempt) {
      return;
    }
    if (before === null) {
      (choiceLegend.current ?? studyHeading.current)?.focus();
    } else if (attempt.status === "REVEALED" && before.status !== "REVEALED") {
      comparisonHeading.current?.focus();
    } else if (attempt.hintLevel > before.hintLevel) {
      hintList.current?.focus();
    } else if (attempt.status === "ANSWERED" && before.status === "OPEN") {
      revealButton.current?.focus();
    }
  }, [attempt]);

  async function run(action: () => Promise<LearningAttempt>) {
    setBusy(true);
    setError(null);
    try {
      setAttempt(await action());
    } catch (caught) {
      setError(caught);
    } finally {
      setBusy(false);
    }
  }

  if (attempt === null) {
    return (
      <section className="surface match-panel study-panel" aria-labelledby="study-heading">
        <h3 id="study-heading">Estudar esta decisão</h3>
        <p className="muted">Escolha o que você queria priorizar antes de ver as alternativas.</p>
        {!transfer ? <GlossaryDisclosure /> : null}
        <ObjectivePicker idPrefix="study" value={objective} onChange={setObjective} />
        <label className="radio-option">
          <input type="checkbox" checked={transfer} onChange={(event) => setTransfer(event.target.checked)} />
          Praticar sem pistas (transferência): use numa decisão diferente da que você estudou.
        </label>
        <Progress />
        <div className="actions">
          <button
            type="button"
            className="button"
            disabled={busy}
            onClick={() => run(() =>
                api.createAttempt(
                  decisionId,
                  objective,
                  crypto.randomUUID(),
                  undefined,
                  transfer ? "TRANSFER" : "STUDY",
                ),
              )}
          >
            Confirmar objetivo e começar
          </button>
        </div>
        {error ? <ErrorNotice error={error} /> : null}
      </section>
    );
  }

  const revealed = attempt.status === "REVEALED";
  const answered = attempt.status !== "OPEN";
  return (
    <section className="surface match-panel study-panel" aria-labelledby="study-heading">
      <h3 id="study-heading" ref={studyHeading} tabIndex={-1}>
        Estudar esta decisão
      </h3>
      {attempt.mode === "TRANSFER" ? <p className="muted">Modo sem pistas (transferência).</p> : null}
      {attempt.mode !== "TRANSFER" ? <GlossaryDisclosure /> : null}
      {attempt.options.length === 0 ? (
        <div className="notice notice--info" role="note">
          <p>Não há alternativas para estudar nesta decisão.</p>
          <ul>
            {(attempt.reasonCodes ?? []).map((code) => (
              <li key={code}>{reasonText(code)}</li>
            ))}
          </ul>
        </div>
      ) : (
        <fieldset className="field" disabled={answered || busy}>
          <legend ref={choiceLegend} tabIndex={-1}>
            Qual destas você compraria? (ordem sem significado)
          </legend>
          {attempt.options.map((option) => (
            <label key={option.itemId} className="radio-option">
              <input
                type="radio"
                name="choice"
                checked={answered ? attempt.selectedItemId === option.itemId : choice === option.itemId}
                onChange={() => setChoice(option.itemId)}
              />
              <span className="item-with-icon"><ItemIcon itemId={option.itemId} /><span>{name(option)}</span></span>
            </label>
          ))}
          <label className="radio-option">
            <input
              type="radio"
              name="choice"
              checked={answered ? attempt.skipped === true : choice === "skip"}
              onChange={() => setChoice("skip")}
            />
            Não sei
          </label>
          <label htmlFor="rationale">Por quê? (opcional)</label>
          <textarea
            id="rationale"
            maxLength={1000}
            value={answered ? (attempt.rationale ?? "") : rationale}
            onChange={(event) => setRationale(event.target.value)}
          />
        </fieldset>
      )}
      {(attempt.hints ?? []).length > 0 ? (
        <ul className="hint-text" ref={hintList} tabIndex={-1} aria-label="Pistas abertas">
          {(attempt.hints ?? []).map((hint) => (
            <li key={hint.text}>
              Pista {hint.level}: {hint.text}
            </li>
          ))}
        </ul>
      ) : null}
      <div className="actions">
        {!answered && attempt.options.length > 0 ? (
          <button
            type="button"
            className="button"
            disabled={choice === null || busy}
            onClick={() =>
              run(() =>
                api.answerAttempt(attempt.attemptId, {
                  itemId: choice === "skip" ? null : choice,
                  skipped: choice === "skip",
                  rationale: rationale.trim() || null,
                }),
              )
            }
          >
            Responder
          </button>
        ) : null}
        {!revealed && attempt.mode !== "TRANSFER" && attempt.options.length > 0 && attempt.hintLevel < 1 ? (
          <button
            type="button"
            className="button button--secondary"
            disabled={busy}
            onClick={() => run(() => api.hintAttempt(attempt.attemptId, 1))}
          >
            Pista: observar ameaças
          </button>
        ) : null}
        {!revealed && attempt.mode !== "TRANSFER" && attempt.options.length > 0 && attempt.hintLevel < 2 ? (
          <button
            type="button"
            className="button button--secondary"
            disabled={busy}
            onClick={() => run(() => api.hintAttempt(attempt.attemptId, 2))}
          >
            Pista: custo e atributos
          </button>
        ) : null}
        {!revealed ? (
          <button
            ref={revealButton}
            type="button"
            className="button button--secondary"
            disabled={busy}
            onClick={() => run(() => api.revealAttempt(attempt.attemptId))}
          >
            Revelar comparação
          </button>
        ) : null}
      </div>
      {error ? <ErrorNotice error={error} /> : null}
      {revealed ? <Comparison comparison={attempt.comparison ?? null} selectedItemId={attempt.selectedItemId} historicalItemId={attempt.historicalItemId} headingRef={comparisonHeading} commitment={attempt.commitment} /> : null}
      {revealed ? <Scenario decisionId={decisionId} comparison={attempt.comparison ?? null} /> : null}
      {revealed ? <Reanalysis decisionId={decisionId} comparison={attempt.comparison ?? null} /> : null}
      {revealed ? <Reflection attempt={attempt} onSaved={setAttempt} /> : null}
      {revealed ? <ExportLinks attempt={attempt} /> : null}
      {revealed ? <ReviewerFeedback attempt={attempt} /> : null}
    </section>
  );
}
