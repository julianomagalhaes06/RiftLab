import { useEffect, useRef, useState, type CSSProperties, type RefObject } from "react";
import {
  api,
  type AnalysisCandidate,
  type AnalysisReferenceSource,
  type AnalysisResult,
  type LearningAttempt,
  type ObjectivePriority,
} from "../../shared/api/client";
import { ErrorNotice } from "../../shared/ui/ErrorNotice";
import { AssistantDock } from "../assistant/AssistantDock";
import { OBJECTIVES, objectiveLabel, objectiveOrigin } from "../objectives/objectiveText";
import { GlossaryDisclosure, GlossaryTerms } from "../review/components/GlossaryDisclosure";
import { useItemName } from "../../shared/hooks/useItemName";
import { useSlowWait } from "../../shared/hooks/useSlowWait";
import { ItemIcon } from "../../shared/ui/ItemIcon";
import "../review/review.css";
import { GameIcon } from "../../shared/ui/GameIcon";
import { CommitmentNote, LateChance, LateExplanation } from "./LateInsight";
import { PracticeHints } from "./PracticeHints";
import { LearnDialog } from "./LearnHub";
import { confidenceText, lateRole, lateSummaryText } from "./lateText";

/**
 * Desafio de uma decisão (CC-304/305, docs/learning-design.md; desafio em etapas 06/12/2026):
 * escolher o objetivo nas mini abas, escolher entre o melhor item e distratores coerentes do
 * mesmo objetivo (ordem neutra, ou "não sei"), consultar pistas, receber o veredito e só então
 * abrir a análise completa. Antes de responder não há posição, pontuação, custo nem compra
 * histórica na tela; o objetivo por texto fica no assistente da análise, não aqui.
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
  LATE_ORDINAL_PRIOR: "Nesta etapa da build a ordem é o padrão do campeão: no teste pré-registrado, o padrão acertou mais que o modelo contextual.",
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
    <li className={classes} style={{ "--enter-order": candidate.rank - 1 } as CSSProperties}>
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

export function Comparison({ comparison, selectedItemId, historicalItemId, headingRef, objectiveSource, commitment, terms = false }: {
  comparison: AnalysisResult | null;
  selectedItemId?: number | null;
  historicalItemId?: number | null;
  headingRef: RefObject<HTMLHeadingElement | null>;
  objectiveSource?: string;
  commitment?: Record<string, unknown> | null;
  /** Termos da tela dentro do "Como ler" (análise direta; a prática tem o próprio glossário). */
  terms?: boolean;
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
          {(() => {
            const doubt = confidenceText(comparison.late, (itemId) => {
              const found = candidates.find((candidate) => candidate.itemId === itemId);
              return found ? name(found) : `item ${itemId}`;
            });
            return doubt ? (
              <p className="notice notice--info comparison__doubt" role="note" data-testid="late-confidence">
                <GameIcon name="info" size={16} />
                <span>{doubt}</span>
              </p>
            ) : null;
          })()}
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
        {terms ? <>
          <h4 className="comparison__method-title">O que significa cada termo</h4>
          <GlossaryTerms late={comparison.late != null} />
          <h4 className="comparison__method-title">Como a ordem é montada</h4>
        </> : null}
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

export { Scenario } from "./ScenarioExplorer";

/**
 * Reanalisar com outro objetivo (UC03): a nova análise aparece separada e a comparação
 * anterior continua na tela; falha ou timeout da interpretação não a apagam.
 */
/** Progresso local descritivo (CC-505): contagens, sem nota nem estimativa de habilidade. */
/** Etapas do desafio: a ordem é o próprio método (escolher, ser julgado, depois aprender). */
const STEPS = ["Objetivo", "Escolha", "Veredito", "Aprender"] as const;

function PracticeSteps({ current }: { current: number }) {
  return (
    <ol className="practice-steps" aria-label="Etapas do desafio">
      {STEPS.map((step, index) => (
        <li
          key={step}
          className={index < current ? "practice-steps__step is-done" : index === current ? "practice-steps__step is-current" : "practice-steps__step"}
          aria-current={index === current ? "step" : undefined}
        >
          <span className="practice-steps__dot" aria-hidden="true">{index + 1}</span>
          <span className="practice-steps__label">{step}</span>
          {index < current ? <span className="sr-only"> (feito)</span> : null}
        </li>
      ))}
    </ol>
  );
}

/** Mini abas do objetivo: escolher uma já monta o desafio daquele objetivo. Depois do veredito,
 * outra aba começa um desafio novo (a tentativa anterior fica salva). */
function ObjectiveTabs({ value, disabled, pending, onPick }: {
  value: ObjectivePriority | null;
  disabled: boolean;
  /** Objetivo cujo desafio está sendo montado agora (indicador girando na aba). */
  pending: ObjectivePriority | null;
  onPick: (priority: ObjectivePriority) => void;
}) {
  const current = OBJECTIVES.find((option) => option.value === value);
  return (
    <div className="practice-objective">
      <div className="practice-tabs" role="group" aria-labelledby="practice-objective-label">
        <span id="practice-objective-label" className="practice-tabs__label">Objetivo desta compra</span>
        {OBJECTIVES.map((option) => (
          <button
            key={option.value}
            type="button"
            className="practice-tabs__tab"
            aria-pressed={value === option.value}
            aria-busy={pending === option.value || undefined}
            disabled={disabled}
            onClick={() => onPick(option.value)}
          >
            {pending === option.value ? <span className="practice-spinner" aria-hidden="true" /> : null}
            {option.label}
          </button>
        ))}
      </div>
      <p className="practice-objective__hint">
        {current ? `${current.label}: ${current.hint}.` : "Escolha um objetivo para montar o desafio."}
      </p>
    </div>
  );
}

/** Enquanto o desafio do objetivo é montado: o que está acontecendo, em texto, e cartões-esqueleto
 * no lugar das opções (a tela não pula quando elas chegam). Numa espera longa, uma linha a mais. */
function PracticeLoading({ label, slow }: { label: string; slow: boolean }) {
  return (
    <div className="practice-loading" role="status" aria-live="polite">
      <p className="practice-loading__text">
        <span className="practice-spinner" aria-hidden="true" />
        Montando o desafio de {label.toLowerCase()}…
      </p>
      {slow ? (
        <p className="practice-loading__slow">O modelo está comparando as alternativas desta compra. Leva alguns segundos.</p>
      ) : null}
      <div className="practice-choices" aria-hidden="true">
        {[0, 1, 2, 3].map((card) => (
          <span key={card} className="practice-choice practice-choice--skeleton">
            <span className="skeleton-bone practice-choice__bone-icon" />
            <span className="skeleton-bone skeleton-bone--label" />
            <span className="skeleton-bone" />
          </span>
        ))}
      </div>
    </div>
  );
}

const GRADE: Readonly<Record<string, { badge: string; className: string }>> = {
  BEST: { badge: "Melhor", className: "practice-choice--best" },
  GOOD: { badge: "Boa", className: "practice-choice--good" },
  WEAK: { badge: "Serve menos aqui", className: "practice-choice--weak" },
};

type Option = LearningAttempt["options"][number];

function ChoiceCard({ option, order, name, checked, answered, chosen, onChange }: {
  option: Option;
  order: number;
  name: string;
  checked: boolean;
  answered: boolean;
  chosen: boolean;
  onChange: () => void;
}) {
  const grade = answered && option.grade ? GRADE[option.grade] : null;
  const classes = ["practice-choice", checked ? "practice-choice--checked" : "", grade?.className ?? ""].filter(Boolean).join(" ");
  return (
    <label className={classes} style={{ "--enter-order": order } as CSSProperties}>
      <input type="radio" name="choice" className="practice-choice__input" checked={checked} onChange={onChange} />
      <span className="practice-choice__icon"><ItemIcon itemId={option.itemId} /></span>
      <span className="practice-choice__name">{name}</span>
      {grade ? (
        <span className="practice-choice__result">
          <span className="practice-choice__badge">
            {option.grade === "BEST" ? <GameIcon name="star" size={14} /> : null}
            {grade.badge}
          </span>
          {option.share != null ? <span className="practice-choice__share">{percent(option.share)} nesta partida</span> : null}
          {option.why ? <span className="practice-choice__why">{option.why}</span> : null}
        </span>
      ) : null}
      {chosen ? <span className="practice-choice__mine">Sua escolha</span> : null}
    </label>
  );
}

/** "Não sei" como mais um cartão do mesmo grupo de rádios: tracejado, para não competir com os
 * itens, mas no mesmo lugar onde o olhar já está. */
function SkipCard({ checked, order, onChange }: { checked: boolean; order: number; onChange: () => void }) {
  const classes = ["practice-choice", "practice-choice--skip", checked ? "practice-choice--checked" : ""].filter(Boolean).join(" ");
  return (
    <label className={classes} style={{ "--enter-order": order } as CSSProperties}>
      <input type="radio" name="choice" className="practice-choice__input" checked={checked} onChange={onChange} aria-label="Não sei" aria-describedby="practice-skip-help" />
      <span className="practice-choice__icon practice-choice__icon--skip" aria-hidden="true">?</span>
      <span className="practice-choice__name">Não sei</span>
      <span id="practice-skip-help" className="practice-choice__help">Ver a resposta sem chutar</span>
    </label>
  );
}

function percent(value: number): string {
  return `${Math.round(value * 100)}%`;
}

/** Veredito logo depois de responder: a nota da escolha, a melhor opção e o porquê em números
 * reais (chance nesta partida e atributos que servem ao objetivo). Não é nota de habilidade. */
function Verdict({ attempt, name, headingRef }: {
  attempt: LearningAttempt;
  name: (option: Option) => string;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const verdict = attempt.verdict;
  if (!verdict) return null;
  const best = attempt.options.find((option) => option.itemId === verdict.bestItemId);
  const chosen = attempt.options.find((option) => option.itemId === attempt.selectedItemId);
  const goal = objectiveLabel(attempt.objective?.priority).toLowerCase();
  const forGoal = attempt.objective?.priority === "BALANCED" ? "neste momento" : `para ${goal}`;
  const bestName = best ? name(best) : "O 1º item da análise";
  // A melhor para o objetivo nem sempre é a mais comum: quando a escolhida aparece mais, o
  // porquê vem dos atributos, não da chance (senão o texto contradiria o veredito).
  const compare = (() => {
    if (!best || !chosen || chosen === best) return "";
    if (best.share != null && chosen.share != null && chosen.share < best.share) {
      return ` ${name(chosen)} aparece em ${percent(chosen.share)} das partidas parecidas; ${bestName}, em ${percent(best.share)}.`;
    }
    if (!best.why) return "";
    const common = chosen.share != null ? ` (${percent(chosen.share)})` : "";
    return ` ${name(chosen)} é mais comum em partidas parecidas${common}, mas ${bestName} traz ${best.why}${chosen.why ? `, contra ${chosen.why}` : ""}.`;
  })();
  const text: Record<string, { title: string; body: string; icon: "trophy" | "star" | "target" | "info" }> = {
    BEST: { title: "Melhor escolha!", body: `${bestName} era o item que mais servia ${forGoal} nesta partida.${best?.why ? ` Ele traz ${best.why}.` : ""}`, icon: "trophy" },
    GOOD: { title: "Boa escolha, mas havia uma melhor", body: `${bestName} servia mais ${forGoal}.${compare}`, icon: "star" },
    WEAK: { title: "Serve ao objetivo, mas pesa menos aqui", body: `${bestName} era a melhor opção ${forGoal}.${compare}`, icon: "target" },
    SKIPPED: { title: "Sem resposta desta vez", body: `${bestName} era a melhor opção ${forGoal}. Na próxima, arrisque um palpite: errar também ensina.`, icon: "info" },
  };
  const view = text[verdict.grade] ?? text.SKIPPED;
  return (
    <section className={`practice-verdict practice-verdict--${verdict.grade.toLowerCase()}`} aria-labelledby="practice-verdict-heading">
      <span className="practice-verdict__icon" aria-hidden="true"><GameIcon name={view.icon} size={26} /></span>
      <div className="practice-verdict__body">
        <h4 id="practice-verdict-heading" ref={headingRef} tabIndex={-1}>{view.title}</h4>
        <p>{view.body}</p>
        {attempt.rationale ? (
          <figure className="practice-verdict__mine">
            <figcaption>Seu raciocínio</figcaption>
            <blockquote>{attempt.rationale}</blockquote>
          </figure>
        ) : null}
        {verdict.grade !== "SKIPPED" ? (
          verdict.repeat ? (
            // Repetição: a resposta já era conhecida, então o desafio vale como treino, sem XP.
            <p className="practice-verdict__xp">
              <span className="practice-xp practice-xp--muted">Sem XP novo</span>
              <span className="practice-verdict__note">Você já tinha respondido esta decisão; refazer serve para treinar.</span>
            </p>
          ) : (
            <p className="practice-verdict__xp">
              <span className="practice-xp">+20 XP por estudar</span>
              {verdict.grade === "BEST" ? <span className="practice-xp practice-xp--gold">+15 XP pela melhor escolha</span> : null}
              <span className="practice-verdict__note">uma vez por decisão</span>
            </p>
          )
        ) : null}
      </div>
    </section>
  );
}

export function StudyPanel({ decisionId, onOpenAnalysis }: { decisionId: string; onOpenAnalysis?: () => void }) {
  const name = useItemName();
  const [priority, setPriority] = useState<ObjectivePriority | null>(null);
  const [transfer, setTransfer] = useState(false);
  const [attempt, setAttempt] = useState<LearningAttempt | null>(null);
  const [choice, setChoice] = useState<number | "skip" | null>(null);
  const [rationale, setRationale] = useState("");
  // Qual ação espera resposta agora: cada uma mostra o próprio retorno visual.
  const [pending, setPending] = useState<null | "start" | "answer" | "hint" | "reveal">(null);
  const busy = pending !== null;
  const slowStart = useSlowWait(pending === "start", `start:${priority ?? ""}`, 3000);
  const [error, setError] = useState<unknown>(null);
  // O botão clicado some quando a tentativa avança; o foco vai para o próximo passo em vez
  // de cair no topo da página (teclado e leitor de tela).
  const choiceLegend = useRef<HTMLLegendElement>(null);
  const hintList = useRef<HTMLUListElement>(null);
  const verdictHeading = useRef<HTMLHeadingElement>(null);
  const learnButton = useRef<HTMLButtonElement>(null);
  const previous = useRef<LearningAttempt | null>(null);
  const [learnOpen, setLearnOpen] = useState(false);

  useEffect(() => {
    const before = previous.current;
    previous.current = attempt;
    if (attempt === null || before === attempt) {
      return;
    }
    if (before === null || before.attemptId !== attempt.attemptId) {
      choiceLegend.current?.focus();
    } else if (attempt.hintLevel > before.hintLevel) {
      hintList.current?.focus();
    } else if (attempt.status === "ANSWERED" && before.status === "OPEN") {
      (verdictHeading.current ?? learnButton.current)?.focus();
    }
  }, [attempt]);

  async function run(kind: "start" | "answer" | "hint", action: () => Promise<LearningAttempt>) {
    setPending(kind);
    setError(null);
    try {
      setAttempt(await action());
    } catch (caught) {
      setError(caught);
    } finally {
      setPending(null);
    }
  }

  /** Abre "Continue aprendendo": na primeira vez revela a análise (registra a revelação). */
  async function openLearn() {
    if (attempt === null) return;
    if (attempt.status !== "REVEALED") {
      setPending("reveal");
      setError(null);
      try {
        setAttempt(await api.revealAttempt(attempt.attemptId));
      } catch (caught) {
        setError(caught);
        return;
      } finally {
        setPending(null);
      }
    }
    setLearnOpen(true);
  }

  function start(next: ObjectivePriority) {
    setLearnOpen(false);
    setPriority(next);
    setChoice(null);
    setRationale("");
    void run("start", () => api.createAttempt(decisionId, { priority: next }, crypto.randomUUID(), undefined, transfer ? "TRANSFER" : "STUDY"));
  }

  const revealed = attempt?.status === "REVEALED";
  const answered = attempt !== null && attempt.status !== "OPEN";
  const selected = typeof choice === "number" ? attempt?.options.find((option) => option.itemId === choice) : undefined;
  const step = attempt === null ? 0 : revealed ? 3 : answered ? 2 : 1;
  // Durante o desafio aberto, trocar de objetivo descartaria a escolha: as abas travam até o
  // veredito (ou até revelar), quando outra aba vira um desafio novo.
  const tabsLocked = busy || (attempt !== null && !answered && attempt.options.length > 0);
  const goal = attempt?.objective?.priority;
  const question = goal && goal !== "BALANCED"
    ? `Qual item serve melhor a ${objectiveLabel(goal).toLowerCase()} nesta partida?`
    : "Qual item você compraria neste momento?";
  return (
    <section className="surface match-panel study-panel practice" aria-labelledby="study-heading">
      <div className="practice__head">
        <h3 id="study-heading">Desafio desta decisão</h3>
        <PracticeSteps current={step} />
      </div>
      <ObjectiveTabs value={priority} disabled={tabsLocked} pending={pending === "start" ? priority : null} onPick={start} />
      {pending === "start" && priority ? <PracticeLoading label={objectiveLabel(priority)} slow={slowStart} /> : null}
      {attempt === null ? (
        <label className="practice-transfer">
          <input type="checkbox" checked={transfer} disabled={busy} onChange={(event) => setTransfer(event.target.checked)} />
          Sem pistas: para uma decisão que você ainda não estudou
        </label>
      ) : null}
      {/* Glossário curto até revelar (depois, os termos ficam no "Como ler" da comparação);
          o modo sem pistas não tem glossário. */}
      {(attempt === null ? !transfer : attempt.mode !== "TRANSFER" && !revealed) ? <GlossaryDisclosure /> : null}
      {pending !== "start" && attempt !== null && attempt.options.length === 0 ? (
        <div className="notice notice--info" role="note">
          <p>Não há alternativas para estudar nesta decisão.</p>
          <ul>
            {(attempt.reasonCodes ?? []).map((code) => (
              <li key={code}>{reasonText(code)}</li>
            ))}
          </ul>
        </div>
      ) : null}
      {pending !== "start" && attempt !== null && attempt.options.length > 0 ? (
        <fieldset className="practice-challenge" disabled={answered || busy} key={attempt.attemptId}>
          <legend ref={choiceLegend} tabIndex={-1} className="practice-challenge__question">{question}</legend>
          <p className="practice-challenge__sub">
            {attempt.mode === "TRANSFER" ? "Sem pistas. " : ""}Todos são plausíveis aqui, mas só um é o melhor. A ordem não tem significado.
          </p>
          <div className="practice-choices">
            {attempt.options.map((option, index) => (
              <ChoiceCard
                key={option.itemId}
                option={option}
                order={index}
                name={name(option)}
                checked={answered ? attempt.selectedItemId === option.itemId : choice === option.itemId}
                answered={answered}
                chosen={answered && attempt.selectedItemId === option.itemId}
                onChange={() => setChoice(option.itemId)}
              />
            ))}
            {!answered ? <SkipCard checked={choice === "skip"} order={attempt.options.length} onChange={() => setChoice("skip")} /> : null}
          </div>
          {!answered && attempt.mode !== "TRANSFER" && attempt.hintLevel < 2 ? (
            <div className="practice-help">
              <p className="practice-help__label" aria-live="polite">
                {pending === "hint" ? <><span className="practice-spinner" aria-hidden="true" />Abrindo a pista…</> : "Em dúvida? Abra uma pista:"}
              </p>
              {attempt.hintLevel < 1 ? (
                <button type="button" className="practice-help__button" onClick={() => run("hint", () => api.hintAttempt(attempt.attemptId, 1))}>
                  <GameIcon name="users" size={16} /> Pista: observar ameaças
                </button>
              ) : null}
              <button type="button" className="practice-help__button" onClick={() => run("hint", () => api.hintAttempt(attempt.attemptId, 2))}>
                <GameIcon name="coin" size={16} /> Pista: custo e atributos
              </button>
            </div>
          ) : null}
        </fieldset>
      ) : null}
      {pending !== "start" && (attempt?.hints ?? []).length > 0 ? (
        <PracticeHints hints={attempt?.hints ?? []} options={attempt?.options ?? []} name={name} listRef={hintList} />
      ) : null}
      {attempt !== null && !answered && selected ? (
        <div className="practice-rationale-box">
          <label htmlFor="rationale" className="practice-rationale__label">
            Por que {name(selected)}? <span className="practice-rationale__optional">opcional</span>
          </label>
          <p id="rationale-help" className="practice-rationale__help">
            Uma frase basta. Ela volta no veredito, ao lado do porquê da melhor opção, para você comparar o seu raciocínio.
          </p>
          <textarea
            id="rationale"
            className="practice-rationale"
            aria-describedby="rationale-help"
            placeholder="Ex.: o time inimigo tem muito dano mágico"
            maxLength={1000}
            rows={2}
            disabled={busy}
            value={rationale}
            onChange={(event) => setRationale(event.target.value)}
          />
        </div>
      ) : null}
      {pending !== "start" && attempt !== null && answered ? <Verdict attempt={attempt} name={name} headingRef={verdictHeading} /> : null}
      {pending !== "start" && attempt !== null && attempt.options.length > 0 ? (
        <div className="actions practice-actions">
          {!answered ? (
            <button
              type="button"
              className="button"
              disabled={choice === null || busy}
              onClick={() =>
                run("answer", () =>
                  api.answerAttempt(attempt.attemptId, {
                    itemId: choice === "skip" ? null : choice,
                    skipped: choice === "skip",
                    rationale: choice === "skip" ? null : rationale.trim() || null,
                  }),
                )
              }
            >
              {pending === "answer" ? <><span className="practice-spinner" aria-hidden="true" />Conferindo sua escolha…</> : "Confirmar escolha"}
            </button>
          ) : (
            <>
              <button ref={learnButton} type="button" className="button" disabled={busy} onClick={() => void openLearn()}>
                {pending === "reveal" ? <><span className="practice-spinner" aria-hidden="true" />Abrindo…</> : <><GameIcon name="book" size={16} /> Continuar aprendendo</>}
              </button>
              {onOpenAnalysis ? (
                <button type="button" className="practice-actions__link" onClick={onOpenAnalysis}>
                  Ver a análise completa
                </button>
              ) : null}
            </>
          )}
          {!answered && choice === null ? <p className="practice-actions__note">Escolha um item ou "Não sei" para confirmar.</p> : null}
          {answered ? <p className="practice-actions__note">Ou escolha outro objetivo acima para um desafio novo.</p> : null}
        </div>
      ) : null}
      {error ? <ErrorNotice error={error} /> : null}
      {/* Sem a comparação inteira aqui: os cartões e o veredito já mostram nota, chance e
          atributos. O "porquê" e a reflexão ficam no modal; a comparação completa, no modo
          Analisar decisão. */}
      {attempt !== null && revealed ? (
        <LearnDialog attempt={attempt} open={learnOpen} onClose={() => setLearnOpen(false)} onSaved={setAttempt} returnFocus={learnButton} />
      ) : null}
      {/* Assistente só depois de revelar: perguntar antes entregaria a resposta do exercício. */}
      {attempt !== null && revealed && attempt.comparison && (attempt.comparison.candidates ?? []).length > 0 ? (
        <AssistantDock
          questionAnalysisId={attempt.comparison.late ? attempt.comparison.analysisId : null}
          objective={attempt.objective ?? undefined}
          onObjective={async (next) => {
            const other = await api.createObjectiveAnalysis(decisionId, next, crypto.randomUUID());
            const order = (other.candidates ?? []).slice(0, 3).map((candidate) => `${candidate.rank}. ${name(candidate)}`);
            return order.length > 0
              ? `Com o objetivo ${objectiveLabel(next.priority)}, a ordem seria: ${order.join(" · ")}. A sua comparação não muda.`
              : `Com o objetivo ${objectiveLabel(next.priority)}, não há alternativas para comparar.`;
          }}
        />
      ) : null}
    </section>
  );
}
