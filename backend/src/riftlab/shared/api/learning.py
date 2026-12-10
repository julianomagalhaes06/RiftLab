"""Contrato de aprendizagem RF13-16 (docs/contracts.md, docs/domain-model.md
"Tentativa de aprendizagem"). Schema-only: nenhuma rota montada nesta etapa
(infraestrutura de tentativa comeca em CC-304)."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any, Literal
from uuid import UUID

from pydantic import Field, model_validator

from riftlab.shared.api.analyses import AnalysisResult
from riftlab.shared.api.common import CamelModel
from riftlab.shared.api.enums import LearningAttemptState
from riftlab.shared.api.objectives import ObjectiveForm

RATIONALE_MAX_LENGTH = 1000


class LearningAttemptCreateRequest(CamelModel):
    """{decisionId, objective} + Idempotency-Key -> 201."""

    decision_id: UUID
    objective: ObjectiveForm
    # CC-505: TRANSFER é a tentativa independente sem pistas (docs/learning-design.md, passo 8).
    mode: Literal["STUDY", "TRANSFER"] = "STUDY"


PracticeGrade = Literal["BEST", "GOOD", "WEAK"]


class LearningAttemptOption(CamelModel):
    """Alternativa exibida antes do reveal: "sem rank/score/evidence que
    revele ordem, sem compra historica; ordem estavel aleatorizada por
    tentativa" (docs/contracts.md). Só depois de responder (study_v2) vêm a nota da opção,
    a chance estimada nesta partida (late game) e os atributos que servem ao objetivo."""

    item_id: int = Field(ge=0)
    name: str | None = None
    grade: PracticeGrade | None = None
    share: float | None = Field(default=None, ge=0, le=1)
    why: str | None = None


class LearningAttemptVerdict(CamelModel):
    """Julgamento da resposta (study_v2): a nota da escolha e qual era a melhor para o
    objetivo. SKIPPED quando a pessoa respondeu "Não sei"."""

    grade: Literal["BEST", "GOOD", "WEAK", "SKIPPED"]
    best_item_id: int | None = None
    # A pessoa já tinha respondido esta decisão antes: a tentativa não dá XP novo.
    repeat: bool = False


class LearningHintChampion(CamelModel):
    """Inimigo da pista 1: nome e retrato (catálogo mais recente; nulos sem catálogo)."""

    champion_id: int
    name: str = Field(min_length=1, max_length=80)
    data_dragon_version: str | None = None
    image_file: str | None = None


class LearningHintThreat(CamelModel):
    """Números do time inimigo, os mesmos da análise: parte mágica do dano (0..1), campeões
    com cura, tanques, controles fortes e assassinos."""

    magic_share: float = Field(ge=0, le=1)
    healers: int | None = Field(default=None, ge=0)
    tanks: int | None = Field(default=None, ge=0)
    hard_cc: int | None = Field(default=None, ge=0)
    assassins: int | None = Field(default=None, ge=0)


class LearningHintStat(CamelModel):
    """Atributo real do item (perfil do patch): chave, valor, rótulo e se é percentual."""

    key: str = Field(min_length=1, max_length=40)
    value: float = Field(ge=0)
    label: str = Field(min_length=1, max_length=60)
    percent: bool = False


class LearningAttemptHint(CamelModel):
    """Pista curada (CC-304): fatos disponíveis, nunca um vencedor.

    Desde 06/12/2026 as pistas trazem também os dados para a forma visual: THREAT (inimigos,
    divisão do dano e traços) e ITEM (ouro que falta e atributos). `text` descreve o mesmo para
    leitor de tela e para clientes antigos."""

    level: int = Field(ge=1, le=2)
    text: str = Field(min_length=1, max_length=400)
    source: str = Field(min_length=1, max_length=80)
    kind: Literal["THREAT", "ITEM"] | None = None
    enemies: list[LearningHintChampion] = Field(default_factory=list)
    threat: LearningHintThreat | None = None
    item_id: int | None = None
    remaining_cost: int | None = None
    stats: list[LearningHintStat] = Field(default_factory=list)
    tags: list[str] = Field(default_factory=list)


class LearningAttemptPublicState(CamelModel):
    """Estado publico da tentativa (GET .../{id} e resposta de POST
    .../{id}). context nao tem forma fechada em nenhum doc ainda (o "estado
    imediatamente anterior a decisao" concreto e responsabilidade de
    CC-203/204/304) — mantido como objeto opaco aqui, proposital."""

    attempt_id: UUID
    status: LearningAttemptState
    context: dict[str, Any]
    options: list[LearningAttemptOption]
    verdict: LearningAttemptVerdict | None = None  # só depois de responder
    hint_level: int = Field(ge=0, le=2)
    analysis_id: UUID | None = None
    decision_id: UUID | None = None
    objective: ObjectiveForm | None = None
    selected_item_id: int | None = None
    skipped: bool = False
    rationale: str | None = None
    reason_codes: list[str] = Field(default_factory=list)
    hints: list[LearningAttemptHint] = Field(default_factory=list)
    comparison: AnalysisResult | None = None  # só depois de REVEALED
    historical_item_id: int | None = None  # compra histórica, só depois de REVEALED
    # CC-1501: compromisso da compra (classificação FORCED/SHARED/OPEN, parte já paga, início
    # do caminho), só depois de REVEALED.
    commitment: dict[str, Any] | None = None
    mode: Literal["STUDY", "TRANSFER"] = "STUDY"
    reflection: str | None = None  # CC-505: registrada uma vez, depois da revelação

    @model_validator(mode="after")
    def _analysis_id_only_after_reveal(self) -> LearningAttemptPublicState:
        has_analysis = self.analysis_id is not None
        revealed = self.status == LearningAttemptState.REVEALED
        if (
            has_analysis
            or self.comparison is not None
            or self.historical_item_id
            or self.commitment is not None
        ) and not revealed:
            raise ValueError(
                "analysisId so pode aparecer apos REVEALED (docs/domain-model.md: "
                "analysis_id nullable ate revelacao)"
            )
        if self.status == LearningAttemptState.OPEN and (
            self.verdict is not None or any(o.grade or o.share or o.why for o in self.options)
        ):
            raise ValueError("nota e veredito só depois de responder")
        return self


class LearningAttemptAnswerRequest(CamelModel):
    """{itemId ou null, rationale?, skipped:boolean}; se not skipped, item
    obrigatorio (docs/contracts.md). rationale maximo 1000 caracteres,
    contratual."""

    item_id: int | None = Field(default=None, ge=0)
    rationale: str | None = Field(default=None, max_length=RATIONALE_MAX_LENGTH)
    skipped: bool = False

    @model_validator(mode="after")
    def _item_required_unless_skipped(self) -> LearningAttemptAnswerRequest:
        if not self.skipped and self.item_id is None:
            raise ValueError("itemId obrigatorio quando skipped=false (docs/contracts.md)")
        return self


class LearningAttemptHintRequest(CamelModel):
    """{level:1|2} — nunca um terceiro nivel; nunca muda ordem nem revela
    ranking (docs/contracts.md)."""

    level: Literal[1, 2]


class LearningAttemptRevealRequest(CamelModel):
    """{explicit:true} — reveal so e valido com confirmacao explicita, nunca
    implicito; Literal[True] rejeita explicit:false em vez de apenas ignorar."""

    explicit: Literal[True]


class LearningAttemptReflectionRequest(CamelModel):
    """CC-505: "o que mudaria se a ameaça ou o orçamento fosse diferente?" — uma vez,
    depois da revelação; até 1000 caracteres."""

    reflection: str = Field(min_length=1, max_length=RATIONALE_MAX_LENGTH)


class LearningProgressCounts(CamelModel):
    attempts: int = Field(ge=0)
    answered: int = Field(ge=0)
    skipped: int = Field(ge=0)
    revealed: int = Field(ge=0)
    used_hints: int = Field(ge=0)
    reflections: int = Field(ge=0)


class LearningProgress(CamelModel):
    """CC-505: progresso local descritivo (contagens). Não é nota, elo nem estimativa de
    habilidade; tentativas não alimentam treino."""

    study: LearningProgressCounts
    transfer: LearningProgressCounts


class LearningAttemptSummary(CamelModel):
    """Uma linha da listagem (biblioteca de decisões, minha evolução): só o que
    identifica e data a tentativa, sem o conteúdo pedagógico (contexto, opções,
    pistas) — quem quiser isso abre `GET /{attemptId}` ou `/decisao/{decisionId}`.
    `reflection` fica de fora de propósito: é texto do usuário, não um resumo."""

    attempt_id: UUID
    decision_id: UUID
    match_id: str
    participant_id: int
    status: LearningAttemptState
    mode: Literal["STUDY", "TRANSFER"]
    skipped: bool
    has_reflection: bool
    analysis_id: UUID | None = None
    created_at: datetime
    revealed_at: datetime | None = None


class LearningGoal(CamelModel):
    """Conquista ou missão: progresso até o alvo (sempre de tentativas reais)."""

    key: str = Field(min_length=1, max_length=40)
    title: str = Field(min_length=1, max_length=80)
    description: str = Field(min_length=1, max_length=200)
    progress: int = Field(ge=0)
    target: int = Field(ge=1)
    unlocked: bool | None = None
    completed: bool | None = None


class LearningStreak(CamelModel):
    current: int = Field(ge=0)
    best: int = Field(ge=0)
    studied_today: bool


class LearningMatchProgress(CamelModel):
    """Decisões já estudadas de uma partida e o XP feito nelas."""

    match_id: str
    studied_decision_ids: list[uuid.UUID]
    xp: int = Field(ge=0)


class LearningGamification(CamelModel):
    """Gamificação do estudo: XP e nível, sequência diária (horário de Brasília), conquistas e
    3 missões da semana. Calculado das tentativas reais; não é nota nem estimativa de
    habilidade. XP por decisão (a melhor tentativa): estudar 20, revelar +10, revelar sem dica
    +10, refletir +15."""

    xp: int = Field(ge=0)
    level: int = Field(ge=1)
    level_xp: int = Field(ge=0, description="XP já feito dentro do nível atual.")
    level_target: int = Field(ge=1, description="XP que o nível atual pede para subir.")
    studied_decisions: int = Field(ge=0)
    streak: LearningStreak
    achievements: list[LearningGoal]
    missions: list[LearningGoal]
    week_start: str
    match: LearningMatchProgress | None = None
