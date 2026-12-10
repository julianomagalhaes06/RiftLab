"""Hora da resposta da tentativa (10/12/2026).

`learning_attempts.answered_at` marca quando a tentativa foi respondida (ou revelada sem
resposta). A gamificação ordena as tentativas de uma decisão por essa hora: só a primeira
respondida ganha os bônus de melhor escolha e de revelar sem dica, e o veredito diz quando a
tentativa repete uma decisão já estudada. Tentativas antigas já respondidas recebem a hora de
criação (a melhor aproximação disponível). Só acrescenta; nada é apagado.
"""

import sqlalchemy as sa
from alembic import op

revision = "s20230000001"
down_revision = "s20220000001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "learning_attempts",
        sa.Column("answered_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.execute(
        "UPDATE learning_attempts SET answered_at = created_at "
        "WHERE status <> 'OPEN' AND answered_at IS NULL"
    )


def downgrade() -> None:
    op.drop_column("learning_attempts", "answered_at")
