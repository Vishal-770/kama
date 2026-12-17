"""merge ask kama and sandbox v3

Revision ID: 30b69da271cd
Revises: a3c9e1d4b208, d3f9a1c4b2e8
Create Date: 2026-12-17 19:40:12.006731

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '30b69da271cd'
down_revision: Union[str, Sequence[str], None] = ('a3c9e1d4b208', 'd3f9a1c4b2e8')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    pass


def downgrade() -> None:
    """Downgrade schema."""
    pass
