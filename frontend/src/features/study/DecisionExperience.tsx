import { useEffect, useRef, useState } from "react";
import { api, type AnalysisResult, type ObjectiveForm } from "../../shared/api/client";
import { ErrorNotice } from "../../shared/ui/ErrorNotice";
import { useRouter } from "../../shared/router/context";
import { GlossaryDisclosure } from "../review/components/GlossaryDisclosure";
import { GameIcon } from "../../shared/ui/GameIcon";
import { useSlowWait } from "../../shared/hooks/useSlowWait";
import { AssistantDock } from "../assistant/AssistantDock";
import { objectiveLabel, objectiveOrigin } from "../objectives/objectiveText";
import { Comparison, Scenario, StudyPanel } from "./StudyPanel";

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
    {/* O "Como ler esta comparação" (critério, referência e versões) fica dentro da comparação. */}
    <GlossaryDisclosure />
    {!result && !error ? <p role="status">Analisando as alternativas disponíveis…</p> : null}
    {stale ? <p role="status" className="sr-only">Analisando as alternativas deste momento…</p> : null}
    {error ? <ErrorNotice error={error} retryLabel="Tentar análise novamente" onRetry={() => { setFailure(null); setRetry((value) => value + 1); }} /> : null}
    {result && !error ? <>
      <Comparison comparison={result} headingRef={heading} objectiveSource={objectiveOrigin(result.objective)} />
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

export function DecisionExperience({ decisionId }: { decisionId: string }) {
  const { href, navigate } = useRouter();
  const practice = new URLSearchParams(href.split("?")[1]).get("mode") === "practice";
  return <>
    {/* Dois caminhos como cartões: ver a análise ou praticar antes de ver. */}
    <div className="decision-mode" role="group" aria-label="Modo de revisão">
      <button type="button" className="decision-mode__card" aria-pressed={!practice} aria-describedby="mode-analyze-desc" onClick={() => navigate(`/decisions/${decisionId}`)}>
        <GameIcon name="chart" size={22} />
        <span className="decision-mode__title">Analisar decisão</span>
        <span id="mode-analyze-desc" className="decision-mode__desc" aria-hidden="true">Ver as alternativas e por que cada uma aparece.</span>
      </button>
      <button type="button" className="decision-mode__card" aria-pressed={practice} aria-describedby="mode-practice-desc" onClick={() => navigate(`/decisions/${decisionId}?mode=practice`)}>
        <GameIcon name="target" size={22} />
        <span className="decision-mode__title">Praticar decisão</span>
        <span id="mode-practice-desc" className="decision-mode__desc" aria-hidden="true">Escolher o item antes de ver a resposta, como um desafio.</span>
      </button>
    </div>
    {practice ? <>
      <p className="muted">Prática opcional: escolha antes de revelar. Se já viu a análise desta decisão, use outra para praticar sem influência. Trocar de modo reinicia a visualização; registros já salvos são preservados.</p>
      <StudyPanel key={decisionId} decisionId={decisionId} />
    </> : <DirectAnalysis decisionId={decisionId} />}
  </>;
}
