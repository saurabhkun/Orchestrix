"""Initial core schema for Orchestrix AI events, budgets, tasks, vendors, and plans

Revision ID: 000_initial_schema
Revises:
Create Date: 2026-10-20 00:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql


# revision identifiers, used by Alembic.
revision: str = '000_initial_schema'
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _enum_type(bind, values: tuple[str, ...], name: str):
    """Create enum type safely for PostgreSQL (checkfirst) or return sa.Enum for SQLite."""
    if bind.dialect.name == 'postgresql':
        pg_enum = postgresql.ENUM(*values, name=name)
        pg_enum.create(bind, checkfirst=True)
        return postgresql.ENUM(*values, name=name, create_type=False)
    return sa.Enum(*values, name=name)


def upgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    eventtype_enum = _enum_type(
        bind,
        ('wedding', 'birthday', 'college_fest', 'community', 'corporate', 'other'),
        'eventtype',
    )
    planningmode_enum = _enum_type(bind, ('manual', 'ai'), 'planningmode')
    eventstatus_enum = _enum_type(
        bind, ('draft', 'active', 'completed', 'cancelled'), 'eventstatus'
    )
    taskstatus_enum = _enum_type(
        bind, ('pending', 'in_progress', 'completed', 'blocked', 'overdue'), 'taskstatus'
    )
    taskpriority_enum = _enum_type(
        bind, ('low', 'medium', 'high', 'critical'), 'taskpriority'
    )
    bookingstatus_enum = _enum_type(
        bind,
        ('not_contacted', 'contacted', 'negotiating', 'booked', 'confirmed', 'cancelled'),
        'bookingstatus',
    )

    if not inspector.has_table('events'):
        op.create_table(
            'events',
            sa.Column('id', sa.String(), nullable=False),
            sa.Column('name', sa.String(length=255), nullable=False),
            sa.Column('event_type', eventtype_enum, nullable=False),
            sa.Column('planning_mode', planningmode_enum, server_default='ai', nullable=False),
            sa.Column('event_date', sa.String(length=20), nullable=False),
            sa.Column('location', sa.String(length=500), nullable=False),
            sa.Column('guest_count', sa.Integer(), nullable=False),
            sa.Column('total_budget', sa.Float(), nullable=False),
            sa.Column('description', sa.Text(), nullable=True),
            sa.Column('preferences', sa.Text(), nullable=True),
            sa.Column('mandatory_expenses', sa.Text(), nullable=True),
            sa.Column('status', eventstatus_enum, nullable=False),
            sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=True),
            sa.Column('updated_at', sa.DateTime(timezone=True), nullable=True),
            sa.PrimaryKeyConstraint('id'),
        )

    if not inspector.has_table('budget_categories'):
        op.create_table(
            'budget_categories',
            sa.Column('id', sa.String(), nullable=False),
            sa.Column('event_id', sa.String(), nullable=False),
            sa.Column('name', sa.String(length=255), nullable=False),
            sa.Column('allocated_amount', sa.Float(), nullable=False),
            sa.Column('is_mandatory', sa.Boolean(), nullable=True),
            sa.Column('is_fixed', sa.Boolean(), nullable=True),
            sa.Column('min_amount', sa.Float(), nullable=True),
            sa.Column('max_amount', sa.Float(), nullable=True),
            sa.Column('notes', sa.Text(), nullable=True),
            sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=True),
            sa.Column('updated_at', sa.DateTime(timezone=True), nullable=True),
            sa.ForeignKeyConstraint(['event_id'], ['events.id'], ondelete='CASCADE'),
            sa.PrimaryKeyConstraint('id'),
        )

    if not inspector.has_table('expenses'):
        op.create_table(
            'expenses',
            sa.Column('id', sa.String(), nullable=False),
            sa.Column('event_id', sa.String(), nullable=False),
            sa.Column('category_id', sa.String(), nullable=True),
            sa.Column('name', sa.String(length=255), nullable=False),
            sa.Column('estimated_cost', sa.Float(), nullable=False),
            sa.Column('actual_cost', sa.Float(), nullable=True),
            sa.Column('is_paid', sa.Boolean(), nullable=True),
            sa.Column('vendor_name', sa.String(length=255), nullable=True),
            sa.Column('notes', sa.Text(), nullable=True),
            sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=True),
            sa.Column('updated_at', sa.DateTime(timezone=True), nullable=True),
            sa.ForeignKeyConstraint(['category_id'], ['budget_categories.id'], ondelete='CASCADE'),
            sa.ForeignKeyConstraint(['event_id'], ['events.id'], ondelete='CASCADE'),
            sa.PrimaryKeyConstraint('id'),
        )

    if not inspector.has_table('tasks'):
        op.create_table(
            'tasks',
            sa.Column('id', sa.String(), nullable=False),
            sa.Column('event_id', sa.String(), nullable=False),
            sa.Column('name', sa.String(length=500), nullable=False),
            sa.Column('description', sa.Text(), nullable=True),
            sa.Column('status', taskstatus_enum, nullable=False),
            sa.Column('priority', taskpriority_enum, nullable=False),
            sa.Column('due_date', sa.String(length=20), nullable=True),
            sa.Column('duration_days', sa.Integer(), nullable=True),
            sa.Column('is_milestone', sa.Boolean(), nullable=True),
            sa.Column('assigned_to', sa.String(length=255), nullable=True),
            sa.Column('notes', sa.Text(), nullable=True),
            sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=True),
            sa.Column('updated_at', sa.DateTime(timezone=True), nullable=True),
            sa.ForeignKeyConstraint(['event_id'], ['events.id'], ondelete='CASCADE'),
            sa.PrimaryKeyConstraint('id'),
        )

    if not inspector.has_table('task_dependencies'):
        op.create_table(
            'task_dependencies',
            sa.Column('id', sa.String(), nullable=False),
            sa.Column('task_id', sa.String(), nullable=False),
            sa.Column('depends_on_id', sa.String(), nullable=False),
            sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=True),
            sa.ForeignKeyConstraint(['depends_on_id'], ['tasks.id'], ondelete='CASCADE'),
            sa.ForeignKeyConstraint(['task_id'], ['tasks.id'], ondelete='CASCADE'),
            sa.PrimaryKeyConstraint('id'),
        )

    if not inspector.has_table('vendors'):
        op.create_table(
            'vendors',
            sa.Column('id', sa.String(), nullable=False),
            sa.Column('event_id', sa.String(), nullable=False),
            sa.Column('category', sa.String(length=255), nullable=False),
            sa.Column('vendor_name', sa.String(length=255), nullable=True),
            sa.Column('contact_name', sa.String(length=255), nullable=True),
            sa.Column('contact_phone', sa.String(length=50), nullable=True),
            sa.Column('contact_email', sa.String(length=255), nullable=True),
            sa.Column('estimated_cost', sa.Float(), nullable=True),
            sa.Column('actual_cost', sa.Float(), nullable=True),
            sa.Column('booking_status', bookingstatus_enum, nullable=True),
            sa.Column('notes', sa.Text(), nullable=True),
            sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=True),
            sa.Column('updated_at', sa.DateTime(timezone=True), nullable=True),
            sa.ForeignKeyConstraint(['event_id'], ['events.id'], ondelete='CASCADE'),
            sa.PrimaryKeyConstraint('id'),
        )

    if not inspector.has_table('plan_versions'):
        op.create_table(
            'plan_versions',
            sa.Column('id', sa.String(), nullable=False),
            sa.Column('event_id', sa.String(), nullable=False),
            sa.Column('version_number', sa.Integer(), nullable=False),
            sa.Column('is_active', sa.Boolean(), nullable=True),
            sa.Column('plan_data', sa.Text(), nullable=False),
            sa.Column('feasibility_status', sa.String(length=50), nullable=True),
            sa.Column('feasibility_details', sa.Text(), nullable=True),
            sa.Column('change_summary', sa.Text(), nullable=True),
            sa.Column('created_by', sa.String(length=100), nullable=True),
            sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=True),
            sa.ForeignKeyConstraint(['event_id'], ['events.id'], ondelete='CASCADE'),
            sa.PrimaryKeyConstraint('id'),
        )

    if not inspector.has_table('activity_records'):
        op.create_table(
            'activity_records',
            sa.Column('id', sa.String(), nullable=False),
            sa.Column('event_id', sa.String(), nullable=False),
            sa.Column('action', sa.String(length=255), nullable=False),
            sa.Column('entity_type', sa.String(length=100), nullable=True),
            sa.Column('entity_id', sa.String(), nullable=True),
            sa.Column('details', sa.Text(), nullable=True),
            sa.Column('created_at', sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=True),
            sa.ForeignKeyConstraint(['event_id'], ['events.id'], ondelete='CASCADE'),
            sa.PrimaryKeyConstraint('id'),
        )


def downgrade() -> None:
    bind = op.get_bind()
    inspector = sa.inspect(bind)

    for table_name in (
        'activity_records',
        'plan_versions',
        'vendors',
        'task_dependencies',
        'tasks',
        'expenses',
        'budget_categories',
        'events',
    ):
        if inspector.has_table(table_name):
            op.drop_table(table_name)

    if bind.dialect.name == 'postgresql':
        for enum_name in (
            'bookingstatus',
            'taskpriority',
            'taskstatus',
            'eventstatus',
            'planningmode',
            'eventtype',
        ):
            postgresql.ENUM(name=enum_name).drop(bind, checkfirst=True)
