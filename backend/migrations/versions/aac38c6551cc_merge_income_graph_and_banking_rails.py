"""merge income graph and banking rails

Revision ID: aac38c6551cc
Revises: 8b41f7e2d901, c2e4a8f1b3d7
Create Date: 2026-12-17 16:41:52.883607

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'aac38c6551cc'
down_revision: Union[str, Sequence[str], None] = ('8b41f7e2d901', 'c2e4a8f1b3d7')
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    pass


def downgrade() -> None:
    """Downgrade schema."""
    pass
