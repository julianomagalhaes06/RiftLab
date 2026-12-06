import { useEffect, useRef, useState } from "react";
import { api, type AnalysisResult, type ObjectiveForm } from "../../shared/api/client";
import { ErrorNotice } from "../../shared/ui/ErrorNotice";
import { useRouter } from "../../shared/router/context";
import { decisionMode } from "../../shared/router/routes";
import { GameIcon } from "../../shared/ui/GameIcon";
import { useSlowWait } from "../../shared/hooks/useSlowWait";
import { AssistantDock } from "../assistant/AssistantDock";
import { objectiveLabel, objectiveOrigin } from "../objectives/objectiveText";
import { Comparison, Scenario, StudyPanel } from "./StudyPanel";

/** Esqueleto da comparação com o formato dos três cartões: a primeira análise entra no lugar
 * reservado, sem empurrar o resto da tela (06/12/2026). */
function ComparisonSkeleton() {
  return <>
    <p role="status" className="sr-only">Analisando as alternativas disponíveis…</p>
    <div className="comparison-skeleton" aria-hidden="true">
      <span className="skeleton-bone skeleton-bone--label comparison-skeleton__title" />
      <ol className="comparison-list">
        {[0, 1, 2].map((card) => (
          <li key={card} className="comparison-card comparison-card--skeleton">
            <span className="comparison-skeleton__head">
              <span className="comparison-skeleton__slot" />
              <span className="skeleton-bone skeleton-bone--label" />
            </span>
            <span className="skeleton-bone comparison-skeleton__chance" />
            <span className="skeleton-bone" />
          </li>
        ))}
      </ol>
    </div>
  </>;
}

/** Ao trocar de momento ou de objetivo, a comparação anterior fica até a nova chegar (sem esvaziar
 * o painel) e só esmaece numa espera longa. Cada visita (momento + objetivo) usa uma chave de
 * idempotência nova; tentar de novo reaproveita a da visita. O objetivo muda pelo assistente. */
function DirectAnalysis({ decisionId }: { decisionId: string }) {
  const [objective, setObjective] = useState<ObjectiveForm>({ priority: "BALANCED" });
  const visitKey = `${decisionId}|${objective.priority}|${objective.parserVersion ?? ""}`;
  const [loaded, setLoaded] = useState<{ visitKey: string; result: AnalysisResult } | null>(null);
  const [failure, setFailure] = useState<{ visitKey: string; error: unknown } | null>(null);
  const [retry, setRetry] = useState(0);
  const visit = useRef<{ visitKey: string; requestKey: string } | null>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (visit.current?.visitKey !== visitKey) visit.current = { visitKey, requestKey: crypto.randomUUID() };
    const { requestKey } = visit.current;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(20000)]);
    api.createObjectiveAnalysis(decisionId, objective, requestKey, signal)
      .then((data) => { if (!controller.signal.aborted) setLoaded({ visitKey, result: data }); })
      .catch((caught: unknown) => { if (!controller.signal.aborted) setFailure({ visitKey, error: caught }); });
    return () => controller.abort();
  }, [decisionId, objective, visitKey, retry]);
  // Trocar de momento volta ao objetivo equilibrado (cada decisão começa do zero).
  const [objectiveDecision, setObjectiveDecision] = useState(decisionId);
  if (objectiveDecision !== decisionId) {
    setObjectiveDecision(decisionId);
    setObjective({ priority: "BALANCED" });
  }
  const current = loaded?.visitKey === visitKey ? loaded.result : null;
  const error = failure?.visitKey === visitKey ? failure.error : null;
  const stale = !current && !error ? loaded?.result ?? null : null;
  const result = current ?? stale;
  const slow = useSlowWait(stale !== null, visitKey);
  const applyObjective = async (next: ObjectiveForm) => {
    setObjective(next);
    return `Pronto: a comparação agora usa o objetivo ${objectiveLabel(next.priority)}.`;
  };
  return <section className="surface match-panel study-panel" aria-labelledby="direct-analysis-heading" aria-busy={!current && !error} data-waiting={slow}>
    <div className="study-panel__head">
      <h3 id="direct-analysis-heading">Análise da decisão</h3>
      <p>As alternativas para este momento, sem exercício. Para mudar o objetivo ou perguntar algo, use o assistente.</p>
    </div>
    {!result && !error ? <ComparisonSkeleton /> : null}
    {stale ? <p role="status" className="sr-only">Analisando as alternativas deste momento…</p> : null}
    {error ? <ErrorNotice error={error} retryLabel="Tentar análise novamente" onRetry={() => { setFailure(null); setRetry((value) => value + 1); }} /> : null}
    {result && !error ? <>
      {/* Termos, critério e versões ficam juntos no "Como ler esta comparação", depois dos cartões. */}
      <Comparison comparison={result} headingRef={heading} objectiveSource={objectiveOrigin(result.objective)} terms />
      {/* E se...: outro ouro; o objetivo muda pelo assistente. Trocar de momento zera o cartão (key). */}
      <div className="what-if what-if--single" key={result.analysisId}>
        <Scenario decisionId={result.decisionId} comparison={result} />
      </div>
    </> : null}
    <AssistantDock
      questionAnalysisId={result?.late && (result.candidates ?? []).length > 0 ? result.analysisId : null}
      objective={objective}
      onObjective={applyObjective}
    />
  </section>;
}

/** A decisão abre no desafio (praticar primeiro, depois aprender com a análise, 06/12/2026);
 * `?mode=analysis` abre direto a análise para quem só quer consultar. */
export function DecisionExperience({ decisionId }: { decisionId: string }) {
  const { href, navigate } = useRouter();
  const practice = decisionMode(href) === "practice";
  return <>
    {/* Dois caminhos como cartões, na ordem do aprendizado: praticar e depois analisar. */}
    <div className="decision-mode" role="group" aria-label="Modo de revisão">
      <button type="button" className="decision-mode__card" aria-pressed={practice} aria-describedby="mode-practice-desc" onClick={() => navigate(`/decisions/${decisionId}`)}>
        <GameIcon name="target" size={22} />
        <span className="decision-mode__title">Praticar decisão</span>
        <span id="mode-practice-desc" className="decision-mode__desc" aria-hidden="true">Escolha o item antes de ver a resposta e receba um veredito.</span>
      </button>
      <button type="button" className="decision-mode__card" aria-pressed={!practice} aria-describedby="mode-analyze-desc" onClick={() => navigate(`/decisions/${decisionId}?mode=analysis`)}>
        <GameIcon name="chart" size={22} />
        <span className="decision-mode__title">Analisar decisão</span>
        <span id="mode-analyze-desc" className="decision-mode__desc" aria-hidden="true">Ver as alternativas e por que cada uma aparece.</span>
      </button>
    </div>
    {practice ? <>
      <p className="practice-intro">
        Primeiro você escolhe, depois aprende com a análise.{" "}
        <a className="practice-intro__skip" href={`/decisions/${decisionId}?mode=analysis`} onClick={(event) => { event.preventDefault(); navigate(`/decisions/${decisionId}?mode=analysis`); }}>
          Pular para a análise
        </a>
      </p>
      <StudyPanel key={decisionId} decisionId={decisionId} onOpenAnalysis={() => navigate(`/decisions/${decisionId}?mode=analysis`)} />
    </> : <DirectAnalysis decisionId={decisionId} />}
  </>;
}
