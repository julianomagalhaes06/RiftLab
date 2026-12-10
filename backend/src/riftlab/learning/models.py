"""CC-304/505: learning attempts (OPEN → ANSWERED → REVEALED, monotonic) and reflection.

Diário (06/12/2026): notas posteriores e revisitas de cada entrada (`learning_journal_notes`) e
o apagamento do texto de uma entrada (`journal_erased_at`), que preserva o XP já ganho."""

from __future__ import annotations

import uuid
from datetime import datetime
from typing import Any

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, String
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

import riftlab.analyses.models  # noqa: F401  (alvo da FK analyses)
import riftlab.auth.models  # noqa: F401  (registra a tabela users para a FK do dono)
from riftlab.shared.db import Base, CreatedAtMixin, UuidPkMixin


class LearningAttemptModel(UuidPkMixin, CreatedAtMixin, Base):
    __tablename__ = "learning_attempts"
    __table_args__ = (
        CheckConstraint("status IN ('OPEN', 'ANSWERED', 'REVEALED')", name="status_known"),
        CheckConstraint("hint_level BETWEEN 0 AND 2", name="hint_level_range"),
        CheckConstraint("mode IN ('STUDY', 'TRANSFER')", name="mode_known"),
    )

    decision_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("decision_points.id"), nullable=False)
    idempotency_key: Mapped[str] = mapped_column(String(200), nullable=False, unique=True)
    request_sha256: Mapped[str] = mapped_column(String(64), nullable=False)
    objective: Mapped[dict[str, Any]] = mapped_column(JSONB, nullable=False)
    options: Mapped[list[dict[str, Any]]] = mapped_column(JSONB, nullable=False)
    reason_codes: Mapped[list[str]] = mapped_column(JSONB, nullable=False)
    status: Mapped[str] = mapped_column(String, nullable=False, default="OPEN")
    selected_item_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    skipped: Mapped[bool] = mapped_column(nullable=False, default=False)
    rationale: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    hint_level: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    analysis_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("analyses.id"), nullable=True)
    revealed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # Quando foi respondida (ou revelada sem resposta): ordena as tentativas da mesma decisão.
    answered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    exercise_version: Mapped[str] = mapped_column(String, nullable=False)
    # CC-505: reflexão depois da revelação (uma vez) e modo de transferência sem pistas.
    reflection: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    reflected_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    mode: Mapped[str] = mapped_column(String(20), nullable=False, server_default="STUDY")
    # Sprint 2 (#11): dono da tentativa; None = criada sem sessão (instalação de uma pessoa).
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True
    )
    # Diário: quando o texto (porquê, reflexão e notas) foi apagado a pedido da pessoa.
    journal_erased_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class JournalNoteModel(UuidPkMixin, CreatedAtMixin, Base):
    """Nota posterior (NOTE) ou revisita (REVISIT, com "mantenho"/"mudei de ideia") de uma
    entrada do diário. O texto original da reflexão nunca muda; isto só acrescenta."""

    __tablename__ = "learning_journal_notes"
    __table_args__ = (
        CheckConstraint("kind IN ('NOTE', 'REVISIT')", name="journal_note_kind"),
        CheckConstraint(
            "(kind = 'NOTE' AND stance IS NULL AND text IS NOT NULL)"
            " OR (kind = 'REVISIT' AND stance IN ('KEEP', 'CHANGED'))",
            name="journal_note_shape",
        ),
    )

    attempt_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("learning_attempts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    user_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=True, index=True
    )
    kind: Mapped[str] = mapped_column(String(10), nullable=False)
    stance: Mapped[str | None] = mapped_column(String(10), nullable=True)
    text: Mapped[str | None] = mapped_column(String(1000), nullable=True)
