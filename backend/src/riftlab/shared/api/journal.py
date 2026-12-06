"""Contrato do Diário de reflexões (06/12/2026, docs/contracts.md "Diário")."""

from __future__ import annotations

from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import Field

from riftlab.shared.api.common import CamelModel
from riftlab.shared.api.learning import LearningHintChampion

JOURNAL_TEXT_MAX = 1000
JournalGrade = Literal["BEST", "GOOD", "WEAK", "SKIPPED"]
JournalTheme = Literal[
    "MAGIC_DAMAGE",
    "PHYSICAL_DAMAGE",
    "HEALING",
    "TANKS",
    "HARD_CC",
    "ASSASSINS",
    "LOW_GOLD",
    "LATE_GAME",
]
JournalObjective = Literal["BALANCED", "SURVIVAL", "DAMAGE", "UTILITY"]


class JournalThemeTag(CamelModel):
    code: JournalTheme
    label: str


class JournalNote(CamelModel):
    """Nota posterior (NOTE) ou revisita (REVISIT: KEEP = mantenho, CHANGED = mudei de ideia)."""

    note_id: UUID
    kind: Literal["NOTE", "REVISIT"]
    stance: Literal["KEEP", "CHANGED"] | None = None
    text: str | None = None
    created_at: datetime


class JournalRevisit(CamelModel):
    done: int = Field(ge=0)
    total: int = Field(ge=1)
    due_at: datetime | None = None


class JournalEntry(CamelModel):
    """Uma entrada: retrato do momento, escolha e nota, o porquê de antes e a reflexão de
    depois (texto original, nunca editado), temas automáticos, notas e a próxima revisita."""

    attempt_id: UUID
    decision_id: UUID
    match_id: str
    participant_id: int
    created_at: datetime
    reflected_at: datetime | None = None
    timestamp_ms: int = Field(ge=0)
    objective: str
    champion: LearningHintChampion | None = None
    enemies: list[LearningHintChampion] = Field(default_factory=list)
    selected_item_id: int | None = None
    selected_name: str | None = None
    skipped: bool
    grade: JournalGrade | None = None
    best_item_id: int | None = None
    best_name: str | None = None
    rationale: str | None = None
    reflection: str | None = None
    themes: list[JournalThemeTag] = Field(default_factory=list)
    notes: list[JournalNote] = Field(default_factory=list)
    revisit: JournalRevisit


class JournalChampionFacet(CamelModel):
    champion_id: int
    name: str
    count: int


class JournalFacet(CamelModel):
    value: str
    label: str
    count: int


class JournalFacets(CamelModel):
    champions: list[JournalChampionFacet]
    objectives: list[JournalFacet]
    grades: list[JournalFacet]
    themes: list[JournalFacet]


class JournalPage(CamelModel):
    items: list[JournalEntry]
    total: int = Field(ge=0, description="Entradas que passam nos filtros.")
    entries: int = Field(ge=0, description="Entradas do diário inteiro.")
    facets: JournalFacets


class JournalRevisitQueue(CamelModel):
    items: list[JournalEntry]
    due: int = Field(ge=0)
    next_due_at: datetime | None = None


class JournalNoteRequest(CamelModel):
    text: str = Field(min_length=1, max_length=JOURNAL_TEXT_MAX)


class JournalRevisitRequest(CamelModel):
    stance: Literal["KEEP", "CHANGED"]
    text: str | None = Field(default=None, max_length=JOURNAL_TEXT_MAX)


class JournalErased(CamelModel):
    erased: int = Field(ge=0)


class JournalPatternGroup(CamelModel):
    dimension: Literal["OBJECTIVE", "THEME", "CHAMPION"]
    key: str
    label: str
    count: int
    best: int
    rate: float


class JournalInsight(CamelModel):
    kind: Literal["STRONGER", "WEAKER"]
    dimension: Literal["OBJECTIVE", "THEME", "CHAMPION"]
    key: str
    text: str


class JournalMonth(CamelModel):
    month: str
    count: int
    best: int


class JournalPatterns(CamelModel):
    """Contagens das próprias respostas com nota. INSUFFICIENT abaixo de `needed`."""

    status: Literal["INSUFFICIENT", "READY"]
    graded: int
    best: int
    needed: int
    min_group: int
    rate: float | None = None
    groups: list[JournalPatternGroup]
    insights: list[JournalInsight]
    months: list[JournalMonth]
