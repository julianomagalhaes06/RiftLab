"""POST /api/v1/analyses, GET /api/v1/analyses/{id} (docs/contracts.md).
Schema-only: nenhuma rota montada nesta etapa (CC-301-304, CC-401-405)."""

from __future__ import annotations

from typing import Literal
from uuid import UUID

from pydantic import Field, model_validator

from riftlab.shared.api.common import MINIMUM_ANALYSIS_REASON_CODES, CamelModel
from riftlab.shared.api.enums import AnalysisEngine, AnalysisStatus, BudgetSource
from riftlab.shared.api.objectives import ObjectiveForm

BUDGET_GOLD_MIN = 0
BUDGET_GOLD_MAX = 100_000


class UserProvidedBudget(CamelModel):
    """docs/contracts.md: Budget opcional {gold: inteiro 0..100000, source:
    USER_PROVIDED}. source e Literal fixo: o cliente nunca pode declarar
    FRAME_ESTIMATE/UNKNOWN, que so o servidor atribui — "fonte de orcamento do
    servidor nao e sobrescrita, cria cenario separado"."""

    gold: int = Field(ge=BUDGET_GOLD_MIN, le=BUDGET_GOLD_MAX)
    source: Literal[BudgetSource.USER_PROVIDED] = BudgetSource.USER_PROVIDED


class AnalysisRequest(CamelModel):
    """{decisionId,objective,budget?} + Idempotency-Key (header HTTP, fora do
    corpo). Reenvio da mesma chave com corpo identico e idempotente (200);
    corpo divergente e 409 IDEMPOTENCY_CONFLICT — validado no handler, nao
    neste schema de corpo."""

    decision_id: UUID
    objective: ObjectiveForm
    budget: UserProvidedBudget | None = None


class AnalysisVersions(CamelModel):
    model: UUID | None = None  # None quando nao ha modelo ativo (baseline explicito)
    catalog: str = Field(min_length=1, max_length=40)
    features: str = Field(min_length=1, max_length=20)
    candidates: str = Field(min_length=1, max_length=20)
    ranking: str | None = Field(default=None, max_length=40)  # CC-303
    objective: str | None = Field(default=None, max_length=40)  # CC-304
    item_rules: str | None = Field(default=None, max_length=60)
    registry_version: UUID | None = None  # CC-405: versão ativa do registro (baseline ou modelo)
    # CC-601: por que não há versão ativa utilizável (NO_ACTIVE_VERSION ou
    # ACTIVE_ARTIFACT_HASH_MISMATCH, arquivo do modelo ativo corrompido); nulo quando há.
    registry_fallback: str | None = Field(default=None, max_length=40)


class AnalysisQuality(CamelModel):
    """frameAgeMs e None quando nao ha snapshot anterior para estimar (ex.:
    budgetSource=UNKNOWN) — ausencia real e mascara null, nunca 0 inventado
    (docs/domain-model.md, mesmo padrao de shared.api.matches.DecisionState).
    Idade negativa continua rejeitada quando o valor esta presente."""

    budget_source: BudgetSource
    frame_age_ms: int | None = Field(default=None, ge=0)
    warnings: list[str] = Field(default_factory=list)
    # CC-505: ouro informado no cenário manual (budgetSource=USER_PROVIDED); nulo fora dele.
    user_gold: int | None = Field(default=None, ge=0, le=100000)


class AnalysisReferenceSource(CamelModel):
    """Origem explícita das contagens que ordenaram candidatos."""

    type: Literal["OWN", "INHERITED", "UNAVAILABLE"]
    patch: str = Field(min_length=1, max_length=20)
    ranking_version: str = Field(min_length=1, max_length=40)
    dataset_sha256: str | None = Field(default=None, pattern=r"^[0-9a-f]{64}$")
    catalog_id: UUID | None = None
    catalog_sha256: str | None = Field(default=None, pattern=r"^[0-9a-f]{64}$")
    data_dragon_version: str | None = Field(default=None, max_length=40)
    mapping_version: str | None = Field(default=None, max_length=80)
    raw_hash: str | None = Field(default=None, pattern=r"^[0-9a-f]{64}$")
    curation_rules_version: str | None = Field(default=None, max_length=80)


class AnalysisSupport(CamelModel):
    """level nao e enumerado por completo em docs/contracts.md (so o exemplo
    "LIMITED"); reasonCodes e lista aberta ("minimos", ver
    common.MINIMUM_ANALYSIS_REASON_CODES)."""

    level: str = Field(min_length=1, max_length=40)
    reason_codes: list[str] = Field(default_factory=list)
    legal_candidates: int | None = Field(default=None, ge=0)
    reference_decisions: int | None = Field(default=None, ge=0)
    reference_source: AnalysisReferenceSource | None = None


class AnalysisExplanation(CamelModel):
    """CC-305: frase determinística e o campo real/versão de onde vem."""

    text: str = Field(min_length=1, max_length=300)
    source: str = Field(min_length=1, max_length=80)


class AnalysisCandidate(CamelModel):
    item_id: int = Field(ge=0)
    name: str | None = None
    rank: int = Field(ge=1)
    base_rank: int | None = Field(default=None, ge=1)  # ordem antes do objetivo (CC-304)
    score: float
    remaining_cost: int = Field(ge=0)
    affordability: str = Field(min_length=1, max_length=20)
    evidence_codes: list[str] = Field(default_factory=list)
    tags: list[str] = Field(default_factory=list)  # atributos do catálogo (públicos)
    explanations: list[AnalysisExplanation] = Field(default_factory=list)
    # CC-1504 (late game): probabilidade estimada entre os itens plausíveis, a do padrão, o
    # lift (log da razão) e os papéis do item na decisão. Nulos fora do late game.
    probability: float | None = Field(default=None, ge=0, le=1)
    base_probability: float | None = Field(default=None, ge=0, le=1)
    lift: float | None = None
    is_default: bool | None = None
    is_deviation: bool | None = None
    # Item plausível que mais serve ao objetivo do jogador (dano, sobrevivência, utilidade),
    # escolhido entre todos os candidatos pelos atributos; pode estar fora do top 3.
    is_objective_pick: bool | None = None


class LateConfidence(CamelModel):
    """Auditoria de 01/12/2026 (M3): SPLIT quando itens ficam a menos de 5 p.p. do 1º (todos
    em `itemIds`); LOW quando o 1º tem menos de 30% sem empate; CLEAR nos demais casos. A
    probabilidade é calibrada no teste, então ela mesma é a medida de dúvida."""

    level: Literal["CLEAR", "SPLIT", "LOW"]
    item_ids: list[int] = Field(min_length=1, max_length=3)
    top_probability: float = Field(ge=0, le=1)


class AnalysisLate(CamelModel):
    """CC-1504: resumo do late game. `defaultItemId` é o item mais comum para o campeão nesta
    etapa; `deviationItemIds`, os que esta partida pede bem mais que o normal (lift ≥ log 1,5 e
    probabilidade ≥ 5%); `claimStrong` libera a frase forte só se o teste do gate a sustentou."""

    version: str = Field(min_length=1, max_length=40)
    ordinal: int = Field(ge=1, le=6)
    default_item_id: int = Field(ge=1)
    deviation_item_ids: list[int] = Field(default_factory=list)
    gate_passed: bool
    claim_strong: bool = False
    source_patch: str = Field(min_length=1, max_length=20)
    plausible_candidates: int = Field(ge=0)
    champion_support: int = Field(ge=0)
    # M4: o modelo é aprovado, mas nesta etapa a ordem é o padrão (ORDINAL_BELOW_PRIOR: no
    # teste único, o padrão acertou mais que o modelo nesta ordem de item).
    context_used: bool = True
    prior_reason: Literal["ORDINAL_BELOW_PRIOR"] | None = None
    confidence: LateConfidence | None = None


class AnalysisResult(CamelModel):
    """GET /analyses/{id}: resultado imutavel. Invariante de
    docs/contracts.md: "Sem evidencia: candidates=[] e reasonCodes
    obrigatorio" — status != AVAILABLE implica candidates vazio e ao menos um
    reason code."""

    analysis_id: UUID
    decision_id: UUID
    status: AnalysisStatus
    engine: AnalysisEngine
    objective: ObjectiveForm
    versions: AnalysisVersions
    quality: AnalysisQuality
    support: AnalysisSupport
    candidates: list[AnalysisCandidate] = Field(default_factory=list)
    score_note: str | None = None
    late: AnalysisLate | None = None

    @model_validator(mode="after")
    def _no_candidates_without_evidence(self) -> AnalysisResult:
        if self.status != AnalysisStatus.AVAILABLE:
            if self.candidates:
                raise ValueError(
                    "candidates deve ser vazio quando status != AVAILABLE (docs/contracts.md)"
                )
            if not self.support.reason_codes:
                raise ValueError(
                    "reasonCodes e obrigatorio quando nao ha evidencia (docs/contracts.md)"
                )
        return self


class ExplanationRequest(CamelModel):
    """CC-1505: pergunta opcional sobre a decisão (até 300 caracteres); sem pergunta, explica
    por que o item mais indicado faz sentido nesta partida."""

    question: str | None = Field(default=None, min_length=1, max_length=300)


class CaseItemShare(CamelModel):
    item_id: int = Field(ge=0)
    name: str = Field(min_length=1, max_length=120)
    share: float = Field(ge=0, le=1)


class CaseBreakdown(CamelModel):
    """Situações parecidas como dado: quantas decisões, qual situação, os itens mais comprados
    (com a fração) e o item em foco, para a tela mostrar barras em vez da frase."""

    sample: int = Field(ge=1)
    scope: Literal["champion", "role"]
    situation: str = Field(min_length=1, max_length=200)
    items: list[CaseItemShare] = Field(default_factory=list, max_length=3)
    focus: CaseItemShare | None = None


class ExplanationFact(CamelModel):
    id: str = Field(min_length=1, max_length=120)
    kind: Literal["ANALYSIS", "TRIGGER", "CARD", "CASE", "ITEM", "ABILITY"]
    title: str = Field(min_length=1, max_length=200)
    text: str = Field(min_length=1, max_length=2000)
    breakdown: CaseBreakdown | None = None


class ExplanationSentence(CamelModel):
    text: str = Field(min_length=1, max_length=400)
    sources: list[str] = Field(min_length=1)


class ExplanationResult(CamelModel):
    """Resposta fundamentada: cada frase é o texto de um fato e cita a fonte. Sem pergunta, a
    resposta é a determinística (RULES). Com pergunta, `SELECTED` quando o modelo local escolheu
    os fatos que respondem; senão volta à determinística, com o motivo em `reasonCodes`
    (QUESTION_NOT_COVERED, TIMEOUT, MODEL_DISABLED...)."""

    analysis_id: UUID
    version: str = Field(min_length=1, max_length=40)
    provider: Literal["LOCAL_MODEL", "RULES"]
    status: Literal["SELECTED", "DETERMINISTIC"]
    sentences: list[ExplanationSentence] = Field(default_factory=list)
    facts: list[ExplanationFact] = Field(default_factory=list)
    reason_codes: list[str] = Field(default_factory=list)


__all__ = [
    "MINIMUM_ANALYSIS_REASON_CODES",
    "CaseBreakdown",
    "CaseItemShare",
    "ExplanationFact",
    "ExplanationRequest",
    "ExplanationResult",
    "ExplanationSentence",
    "AnalysisCandidate",
    "AnalysisExplanation",
    "AnalysisLate",
    "AnalysisQuality",
    "AnalysisReferenceSource",
    "AnalysisRequest",
    "AnalysisResult",
    "AnalysisSupport",
    "AnalysisVersions",
    "UserProvidedBudget",
]
