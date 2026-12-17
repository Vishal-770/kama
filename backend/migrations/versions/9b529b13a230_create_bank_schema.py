"""create bank schema

Revision ID: 9b529b13a230
Revises:
Create Date: 2026-12-17 05:21:26.801380

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '9b529b13a230'
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.create_table('users',
        sa.Column('username', sa.String(length=255), nullable=False),
        sa.Column('email', sa.String(length=255), nullable=False),
        sa.Column('password_hash', sa.String(length=255), nullable=False),
        sa.Column('password_changed_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('CURRENT_TIMESTAMP'), nullable=True),
        sa.PrimaryKeyConstraint('username'),
        sa.UniqueConstraint('email')
    )
    op.create_index('idx_users_username', 'users', ['username'], unique=False)
    op.create_table('accounts',
        sa.Column('id', sa.BigInteger(), nullable=False),
        sa.Column('owner', sa.String(length=255), nullable=False),
        sa.Column('balance', sa.BigInteger(), server_default=sa.text('0'), nullable=False),
        sa.Column('currency', sa.String(length=3), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['owner'], ['users.username'], ),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('owner', 'currency', name='OWNER_CURRENCY_KEY')
    )
    op.create_index(op.f('ix_accounts_owner'), 'accounts', ['owner'], unique=False)
    op.create_table('entries',
        sa.Column('id', sa.BigInteger(), nullable=False),
        sa.Column('account_id', sa.BigInteger(), nullable=False),
        sa.Column('amount', sa.BigInteger(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['account_id'], ['accounts.id'], initially='IMMEDIATE', deferrable=True),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_entries_account_id'), 'entries', ['account_id'], unique=False)
    op.create_table('transfers',
        sa.Column('id', sa.BigInteger(), nullable=False),
        sa.Column('from_account_id', sa.BigInteger(), nullable=False),
        sa.Column('to_account_id', sa.BigInteger(), nullable=False),
        sa.Column('amount', sa.BigInteger(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.text('now()'), nullable=False),
        sa.ForeignKeyConstraint(['from_account_id'], ['accounts.id'], initially='IMMEDIATE', deferrable=True),
        sa.ForeignKeyConstraint(['to_account_id'], ['accounts.id'], initially='IMMEDIATE', deferrable=True),
        sa.PrimaryKeyConstraint('id')
    )
    op.create_index(op.f('ix_transfers_from_account_id'), 'transfers', ['from_account_id'], unique=False)
    op.create_index('ix_transfers_from_to', 'transfers', ['from_account_id', 'to_account_id'], unique=False)
    op.create_index(op.f('ix_transfers_to_account_id'), 'transfers', ['to_account_id'], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(op.f('ix_transfers_to_account_id'), table_name='transfers')
    op.drop_index('ix_transfers_from_to', table_name='transfers')
    op.drop_index(op.f('ix_transfers_from_account_id'), table_name='transfers')
    op.drop_table('transfers')
    op.drop_index(op.f('ix_entries_account_id'), table_name='entries')
    op.drop_table('entries')
    op.drop_index(op.f('ix_accounts_owner'), table_name='accounts')
    op.drop_table('accounts')
    op.drop_index('idx_users_username', table_name='users')
    op.drop_table('users')
