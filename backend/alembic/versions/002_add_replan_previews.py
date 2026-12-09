"""Add replan_previews table for serverless-safe preview persistence

Revision ID: 002_add_replan_previews
Revises: 001_users_and_ownership
Create Date: 2026-12-09 12:45:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '002_add_replan_previews'
down_revision: Union[str, None] = '001_users_and_ownership'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if not inspector.has_table('replan_previews'):
        op.create_table(
            'replan_previews',
            sa.Column('token', sa.String(length=64), nullable=False),
            sa.Column('event_id', sa.String(), nullable=False),
            sa.Column('preview_data', sa.Text(), nullable=False),
            sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=True),
            sa.ForeignKeyConstraint(['event_id'], ['events.id'], ondelete='CASCADE'),
            sa.PrimaryKeyConstraint('token'),
        )
        op.create_index('ix_replan_previews_event_id', 'replan_previews', ['event_id'], unique=False)


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    if inspector.has_table('replan_previews'):
        op.drop_index('ix_replan_previews_event_id', table_name='replan_previews')
        op.drop_table('replan_previews')
