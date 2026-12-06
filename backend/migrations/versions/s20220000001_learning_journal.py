"""Diário de reflexões (06/12/2026).

`learning_journal_notes` guarda as notas posteriores (NOTE) e as revisitas (REVISIT, com
"mantenho" ou "mudei de ideia") de cada entrada do diário; o texto original da reflexão nunca
muda. `learning_attempts.journal_erased_at` marca uma entrada cujo texto a pessoa apagou: o
porquê, a reflexão e as notas somem, e o XP já ganho fica. Só acrescenta; nada é apagado.
"""

import sqlalchemy as sa
from alembic import op

revision = "s20220000001"
down_revision = "s20210000002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "learning_attempts",
        sa.Column("journal_erased_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_table(
        "learning_journal_notes",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "attempt_id",
            sa.Uuid(),
            sa.ForeignKey(
                "learning_attempts.id",
                ondelete="CASCADE",
                name="fk_learning_journal_notes_attempt_id_learning_attempts",
            ),
            nullable=False,
        ),
        sa.Column(
            "user_id",
            sa.Uuid(),
            sa.ForeignKey(
                "users.id", ondelete="CASCADE", name="fk_learning_journal_notes_user_id_users"
            ),
            nullable=True,
        ),
        sa.Column("kind", sa.String(length=10), nullable=False),
        sa.Column("stance", sa.String(length=10), nullable=True),
        sa.Column("text", sa.String(length=1000), nullable=True),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False
        ),
        sa.CheckConstraint(
            "kind IN ('NOTE', 'REVISIT')", name="ck_learning_journal_notes_journal_note_kind"
        ),
        sa.CheckConstraint(
            "(kind = 'NOTE' AND stance IS NULL AND text IS NOT NULL)"
            " OR (kind = 'REVISIT' AND stance IN ('KEEP', 'CHANGED'))",
            name="ck_learning_journal_notes_journal_note_shape",
        ),
    )
    op.create_index(
        "ix_learning_journal_notes_attempt_id", "learning_journal_notes", ["attempt_id"]
    )
    op.create_index("ix_learning_journal_notes_user_id", "learning_journal_notes", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_learning_journal_notes_user_id", table_name="learning_journal_notes")
    op.drop_index("ix_learning_journal_notes_attempt_id", table_name="learning_journal_notes")
    op.drop_table("learning_journal_notes")
    op.drop_column("learning_attempts", "journal_erased_at")
