"""add_loan_applications

Revision ID: c9ff2a60d728
Revises: 5ead76470167
Create Date: 2026-12-17 22:57:36.600018

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'c9ff2a60d728'
down_revision: Union[str, Sequence[str], None] = '5ead76470167'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table(
        'loan_applications',
        sa.Column('id', sa.String(length=64), nullable=False),
        sa.Column('person_id', sa.String(length=64), nullable=False),
        sa.Column('username', sa.String(length=64), nullable=False),
        sa.Column('disbursal_account_id', sa.BigInteger(), nullable=False),
        sa.Column('loan_type', sa.String(length=32), nullable=False),
        sa.Column('requested_amount_paise', sa.BigInteger(), nullable=False),
        sa.Column('tenure_months', sa.Integer(), nullable=False),
        sa.Column('purpose', sa.String(length=255), nullable=True),
        sa.Column('status', sa.String(length=16), server_default='pending', nullable=False),
        sa.Column('sanctioned_amount_paise', sa.BigInteger(), nullable=True),
        sa.Column('loan_id', sa.String(length=64), nullable=True),
        sa.Column('manager_notes', sa.String(length=500), nullable=True),
        sa.Column('reviewed_by', sa.String(length=120), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.Column('reviewed_at', sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(['disbursal_account_id'], ['accounts.id'], ondelete='CASCADE'),
        sa.ForeignKeyConstraint(['person_id'], ['persons.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index('ix_loan_applications_person_id', 'loan_applications', ['person_id'], unique=False)
    op.create_index('ix_loan_applications_status', 'loan_applications', ['status'], unique=False)
    op.create_index('ix_loan_applications_username', 'loan_applications', ['username'], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index('ix_loan_applications_username', table_name='loan_applications')
    op.drop_index('ix_loan_applications_status', table_name='loan_applications')
    op.drop_index('ix_loan_applications_person_id', table_name='loan_applications')
    op.drop_table('loan_applications')
