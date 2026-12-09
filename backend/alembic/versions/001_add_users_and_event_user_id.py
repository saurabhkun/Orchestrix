"""Add users table and event user_id ownership

Revision ID: 001_users_and_ownership
Revises: 
Create Date: 2026-10-21 22:50:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '001_users_and_ownership'
down_revision: Union[str, None] = '000_initial_schema'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    # 1. Create users table if not already present
    if not inspector.has_table('users'):
        op.create_table(
            'users',
            sa.Column('id', sa.String(), nullable=False),
            sa.Column('email', sa.String(length=255), nullable=False),
            sa.Column('name', sa.String(length=255), nullable=False),
            sa.Column('hashed_password', sa.String(length=255), nullable=False),
            sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=True),
            sa.Column('updated_at', sa.DateTime(timezone=True), nullable=True),
            sa.PrimaryKeyConstraint('id'),
        )
        op.create_index(op.f('ix_users_email'), 'users', ['email'], unique=True)
    else:
        existing_user_indexes = {idx['name'] for idx in inspector.get_indexes('users')}
        if 'ix_users_email' not in existing_user_indexes:
            op.create_index(op.f('ix_users_email'), 'users', ['email'], unique=True)

    # 2. Add user_id column to events table if not already present
    event_columns = {col['name'] for col in inspector.get_columns('events')}
    event_indexes = {idx['name'] for idx in inspector.get_indexes('events')}
    event_fks = {fk['name'] for fk in inspector.get_foreign_keys('events') if fk.get('name')}
    dialect = bind.dialect.name

    if 'user_id' not in event_columns:
        if dialect == "sqlite":
            with op.batch_alter_table('events') as batch_op:
                batch_op.add_column(sa.Column('user_id', sa.String(), nullable=True))
                batch_op.create_index('ix_events_user_id', ['user_id'], unique=False)
                batch_op.create_foreign_key(
                    'fk_events_user_id_users',
                    'users',
                    ['user_id'], ['id'],
                    ondelete='CASCADE'
                )
        else:
            op.add_column('events', sa.Column('user_id', sa.String(), nullable=True))
            op.create_index('ix_events_user_id', 'events', ['user_id'], unique=False)
            op.create_foreign_key(
                'fk_events_user_id_users',
                'events',
                'users',
                ['user_id'], ['id'],
                ondelete='CASCADE'
            )
    else:
        if 'ix_events_user_id' not in event_indexes:
            op.create_index('ix_events_user_id', 'events', ['user_id'], unique=False)
        if 'fk_events_user_id_users' not in event_fks and dialect != "sqlite":
            op.create_foreign_key(
                'fk_events_user_id_users',
                'events',
                'users',
                ['user_id'], ['id'],
                ondelete='CASCADE'
            )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    dialect = bind.dialect.name

    if inspector.has_table('events'):
        event_columns = {col['name'] for col in inspector.get_columns('events')}
        event_indexes = {idx['name'] for idx in inspector.get_indexes('events')}
        event_fks = {fk['name'] for fk in inspector.get_foreign_keys('events') if fk.get('name')}

        if 'user_id' in event_columns:
            if dialect == "sqlite":
                with op.batch_alter_table('events') as batch_op:
                    if 'fk_events_user_id_users' in event_fks:
                        batch_op.drop_constraint('fk_events_user_id_users', type_='foreignkey')
                    if 'ix_events_user_id' in event_indexes:
                        batch_op.drop_index('ix_events_user_id')
                    batch_op.drop_column('user_id')
            else:
                if 'fk_events_user_id_users' in event_fks:
                    op.drop_constraint('fk_events_user_id_users', 'events', type_='foreignkey')
                if 'ix_events_user_id' in event_indexes:
                    op.drop_index('ix_events_user_id', table_name='events')
                op.drop_column('events', 'user_id')

    if inspector.has_table('users'):
        existing_user_indexes = {idx['name'] for idx in inspector.get_indexes('users')}
        if 'ix_users_email' in existing_user_indexes:
            op.drop_index(op.f('ix_users_email'), table_name='users')
        op.drop_table('users')
