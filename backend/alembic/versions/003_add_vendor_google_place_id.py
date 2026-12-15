"""Add google_place_id, user_id, and duplicate-prevention constraint on vendors

Revision ID: 003_add_vendor_google_place_id
Revises: 002_add_replan_previews
Create Date: 2026-12-15 13:20:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = '003_add_vendor_google_place_id'
down_revision: Union[str, None] = '002_add_replan_previews'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if not inspector.has_table('vendors'):
        return

    existing_cols = {col['name'] for col in inspector.get_columns('vendors')}
    existing_indexes = {idx['name'] for idx in inspector.get_indexes('vendors')}
    existing_uniques = {uq['name'] for uq in inspector.get_unique_constraints('vendors')}
    existing_fks = {fk['name'] for fk in inspector.get_foreign_keys('vendors') if fk.get('name')}

    with op.batch_alter_table('vendors') as batch_op:
        if 'user_id' not in existing_cols:
            batch_op.add_column(sa.Column('user_id', sa.String(), nullable=True))
        if 'google_place_id' not in existing_cols:
            batch_op.add_column(sa.Column('google_place_id', sa.String(length=255), nullable=True))

        if 'ix_vendors_event_id' not in existing_indexes:
            batch_op.create_index('ix_vendors_event_id', ['event_id'], unique=False)
        if 'ix_vendors_user_id' not in existing_indexes:
            batch_op.create_index('ix_vendors_user_id', ['user_id'], unique=False)
        if 'ix_vendors_google_place_id' not in existing_indexes:
            batch_op.create_index('ix_vendors_google_place_id', ['google_place_id'], unique=False)
        if 'fk_vendors_user_id_users' not in existing_fks:
            batch_op.create_foreign_key(
                'fk_vendors_user_id_users',
                'users',
                ['user_id'],
                ['id'],
                ondelete='CASCADE',
            )
        if 'uq_vendors_event_place_id' not in existing_uniques:
            batch_op.create_unique_constraint(
                'uq_vendors_event_place_id',
                ['event_id', 'google_place_id'],
            )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    if not inspector.has_table('vendors'):
        return

    existing_cols = {col['name'] for col in inspector.get_columns('vendors')}
    existing_indexes = {idx['name'] for idx in inspector.get_indexes('vendors')}
    existing_uniques = {uq['name'] for uq in inspector.get_unique_constraints('vendors')}

    with op.batch_alter_table('vendors') as batch_op:
        if 'uq_vendors_event_place_id' in existing_uniques:
            batch_op.drop_constraint('uq_vendors_event_place_id', type_='unique')
        if 'ix_vendors_google_place_id' in existing_indexes:
            batch_op.drop_index('ix_vendors_google_place_id')
        if 'ix_vendors_user_id' in existing_indexes:
            batch_op.drop_index('ix_vendors_user_id')
        if 'ix_vendors_event_id' in existing_indexes:
            batch_op.drop_index('ix_vendors_event_id')
        if 'google_place_id' in existing_cols:
            batch_op.drop_column('google_place_id')
        if 'user_id' in existing_cols:
            batch_op.drop_column('user_id')
