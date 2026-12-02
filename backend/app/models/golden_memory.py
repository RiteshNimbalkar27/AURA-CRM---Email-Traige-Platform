import uuid
from datetime import datetime

from pgvector.sqlalchemy import Vector
from sqlalchemy import Boolean, DateTime, ForeignKey, String, Text, func
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class GoldenExample(Base):
    """
    Operator-verified correction memory for the Active Learning Flywheel.
    Stores original vs. edited drafts alongside failure taxonomy tags and a
    384-dim pgvector embedding for semantic few-shot retrieval.
    """
    __tablename__ = "golden_examples"

    id: Mapped[uuid.UUID] = mapped_column(UUID(as_uuid=True), primary_key=True, default=uuid.uuid4)
    source_message_id: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("messages.id"), nullable=True, index=True
    )
    category: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    subject: Mapped[str | None] = mapped_column(String(500), nullable=True)
    original_draft: Mapped[str] = mapped_column(Text, nullable=False)
    edited_draft: Mapped[str] = mapped_column(Text, nullable=False)
    semantic_diff: Mapped[str | None] = mapped_column(Text, nullable=True)
    correction_tag: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    embedding: Mapped[list[float]] = mapped_column(Vector(384), nullable=False)
    verified_by: Mapped[uuid.UUID | None] = mapped_column(
        UUID(as_uuid=True), ForeignKey("users.id"), nullable=True
    )
    verified_by_email: Mapped[str | None] = mapped_column(String(255), nullable=True)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False, index=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    source_message: Mapped["Message | None"] = relationship("Message")
    verifier: Mapped["User | None"] = relationship("User")
