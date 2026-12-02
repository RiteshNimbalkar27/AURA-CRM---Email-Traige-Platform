"""Phase 3A: golden_examples table and drafts.audit_report column

Revision ID: 002
Revises: 001
Create Date: 2026-12-02
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB, UUID

revision: str = "002"
down_revision: Union[str, None] = "001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    # --- Add audit_report JSONB to drafts ---
    op.add_column("drafts", sa.Column("audit_report", JSONB, nullable=True))

    # --- Create golden_examples table ---
    op.create_table(
        "golden_examples",
        sa.Column(
            "id",
            UUID(as_uuid=True),
            primary_key=True,
            server_default=sa.text("uuid_generate_v4()"),
        ),
        sa.Column(
            "source_message_id",
            UUID(as_uuid=True),
            sa.ForeignKey("messages.id"),
            nullable=True,
        ),
        sa.Column("category", sa.String(100), nullable=False),
        sa.Column("subject", sa.String(500), nullable=True),
        sa.Column("original_draft", sa.Text, nullable=False),
        sa.Column("edited_draft", sa.Text, nullable=False),
        sa.Column("semantic_diff", sa.Text, nullable=True),
        sa.Column("correction_tag", sa.String(100), nullable=False),
        sa.Column("embedding", sa.Text, nullable=False),
        sa.Column(
            "verified_by",
            UUID(as_uuid=True),
            sa.ForeignKey("users.id"),
            nullable=True,
        ),
        sa.Column("verified_by_email", sa.String(255), nullable=True),
        sa.Column("is_active", sa.Boolean, nullable=False, server_default="true"),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
    )

    op.execute(
        "ALTER TABLE golden_examples ALTER COLUMN embedding TYPE vector(384) "
        "USING embedding::vector(384)"
    )
    op.create_index(
        "ix_golden_examples_source_message_id",
        "golden_examples",
        ["source_message_id"],
    )
    op.create_index("ix_golden_examples_category", "golden_examples", ["category"])
    op.create_index(
        "ix_golden_examples_correction_tag", "golden_examples", ["correction_tag"]
    )
    op.create_index("ix_golden_examples_is_active", "golden_examples", ["is_active"])
    op.execute(
        "CREATE INDEX ix_golden_examples_embedding_cosine "
        "ON golden_examples USING hnsw (embedding vector_cosine_ops)"
    )


def downgrade() -> None:
    op.drop_index("ix_golden_examples_embedding_cosine", table_name="golden_examples")
    op.drop_index("ix_golden_examples_is_active", table_name="golden_examples")
    op.drop_index("ix_golden_examples_correction_tag", table_name="golden_examples")
    op.drop_index("ix_golden_examples_category", table_name="golden_examples")
    op.drop_index("ix_golden_examples_source_message_id", table_name="golden_examples")
    op.drop_table("golden_examples")
    op.drop_column("drafts", "audit_report")
