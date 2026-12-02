"""
AURA Golden Memory API
======================
Endpoints for managing operator-verified correction examples (`golden_examples`)
that power the Active Learning Flywheel (Phase 3A - 3D).
"""
from __future__ import annotations

import difflib
import logging
import uuid
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import desc, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import get_current_user
from app.database import get_db
from app.models.agent import Draft
from app.models.audit import AuditLog
from app.models.email import Message
from app.models.golden_memory import GoldenExample
from app.models.intelligence import Classification
from app.rag.embedder import get_embedding

logger = logging.getLogger(__name__)

router = APIRouter()

_OPERATOR_ROLES = {"operator", "supervisor"}

CORRECTION_TAGS = (
    "Policy Fix",
    "Hallucination",
    "Tone Adjustment",
    "Missing Context",
)


def _require_operator_or_supervisor(current_user: Any) -> None:
    if current_user.role not in _OPERATOR_ROLES:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail={
                "error_code": "insufficient_role",
                "message": "Operator or Supervisor role required.",
                "details": {
                    "required_roles": list(_OPERATOR_ROLES),
                    "current_role": current_user.role,
                },
            },
        )


def compute_semantic_diff(original_draft: str, edited_draft: str) -> str:
    """Return a concise unified diff string comparing original and edited drafts."""
    diff_lines = list(
        difflib.unified_diff(
            (original_draft or "").splitlines(),
            (edited_draft or "").splitlines(),
            fromfile="original_draft",
            tofile="edited_draft",
            lineterm="",
            n=2,
        )
    )
    if not diff_lines:
        return "No textual changes detected."
    return "\n".join(diff_lines)


def _serialize_golden_example(
    ex: GoldenExample,
    similarity: float | None = None,
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "id": str(ex.id),
        "source_message_id": str(ex.source_message_id) if ex.source_message_id else None,
        "category": ex.category,
        "subject": ex.subject,
        "original_draft": ex.original_draft,
        "edited_draft": ex.edited_draft,
        "semantic_diff": ex.semantic_diff,
        "correction_tag": ex.correction_tag,
        "verified_by": str(ex.verified_by) if ex.verified_by else None,
        "verified_by_email": ex.verified_by_email,
        "is_active": ex.is_active,
        "created_at": ex.created_at.isoformat() if ex.created_at else None,
        "updated_at": ex.updated_at.isoformat() if ex.updated_at else None,
    }
    if similarity is not None:
        payload["similarity"] = round(similarity, 4)
    return payload


class GoldenExampleCreateRequest(BaseModel):
    source_message_id: str | None = None
    category: str = Field(..., min_length=1, max_length=100)
    subject: str | None = Field(default=None, max_length=500)
    original_draft: str = Field(..., min_length=1)
    edited_draft: str = Field(..., min_length=1)
    semantic_diff: str | None = None
    correction_tag: str = Field(..., min_length=1, max_length=100)
    is_active: bool = True


class CaptureDiffRequest(BaseModel):
    draft_id: str
    original_draft: str = Field(..., min_length=1)
    edited_draft: str = Field(..., min_length=1)
    correction_tag: Literal[
        "Policy Fix",
        "Hallucination",
        "Tone Adjustment",
        "Missing Context",
    ]
    category: str | None = None


class GoldenExamplePatchRequest(BaseModel):
    is_active: bool | None = None
    correction_tag: str | None = Field(default=None, min_length=1, max_length=100)


@router.get(
    "/golden-examples",
    summary="List Golden Memory examples",
    description="Returns operator-verified correction examples with optional filtering and search.",
)
async def list_golden_examples(
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[Any, Depends(get_current_user)],
    category: str | None = Query(default=None),
    correction_tag: str | None = Query(default=None),
    is_active: bool | None = Query(default=None),
    search: str | None = Query(default=None, max_length=200),
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
) -> dict[str, Any]:
    stmt = select(GoldenExample).order_by(desc(GoldenExample.created_at))

    if category:
        stmt = stmt.where(GoldenExample.category == category)
    if correction_tag:
        stmt = stmt.where(GoldenExample.correction_tag == correction_tag)
    if is_active is not None:
        stmt = stmt.where(GoldenExample.is_active == is_active)
    if search:
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                GoldenExample.subject.ilike(pattern),
                GoldenExample.original_draft.ilike(pattern),
                GoldenExample.edited_draft.ilike(pattern),
                GoldenExample.semantic_diff.ilike(pattern),
                GoldenExample.correction_tag.ilike(pattern),
            )
        )

    stmt = stmt.limit(limit).offset(offset)
    result = await db.execute(stmt)
    rows = result.scalars().all()

    return {
        "golden_examples": [_serialize_golden_example(ex) for ex in rows],
        "count": len(rows),
        "limit": limit,
        "offset": offset,
    }


@router.get(
    "/golden-examples/search",
    summary="Semantic search over active Golden Memory examples",
)
async def search_golden_examples(
    query: Annotated[str, Query(min_length=1, max_length=2000)],
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[Any, Depends(get_current_user)],
    category: str | None = Query(default=None),
    max_results: int = Query(default=3, ge=1, le=10),
) -> dict[str, Any]:
    query_vec = get_embedding(query)
    distance_expr = GoldenExample.embedding.cosine_distance(query_vec).label("distance")

    stmt = (
        select(GoldenExample, distance_expr)
        .where(GoldenExample.is_active.is_(True))
        .order_by(distance_expr.asc())
        .limit(max_results)
    )
    if category:
        stmt = stmt.where(GoldenExample.category == category)

    result = await db.execute(stmt)
    rows = result.fetchall()

    return {
        "golden_examples": [
            _serialize_golden_example(ex, similarity=float(1.0 - dist))
            for ex, dist in rows
        ]
    }


@router.post(
    "/golden-examples",
    status_code=status.HTTP_201_CREATED,
    summary="Create a Golden Memory example",
)
async def create_golden_example(
    body: GoldenExampleCreateRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[Any, Depends(get_current_user)],
) -> dict[str, Any]:
    _require_operator_or_supervisor(current_user)

    source_msg_uuid: uuid.UUID | None = None
    subject = body.subject
    if body.source_message_id:
        try:
            source_msg_uuid = uuid.UUID(body.source_message_id)
        except ValueError:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail={
                    "error_code": "invalid_message_id",
                    "message": "Invalid source_message_id UUID.",
                    "details": {},
                },
            )
        msg_res = await db.execute(select(Message).where(Message.id == source_msg_uuid))
        msg = msg_res.scalar_one_or_none()
        if msg is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail={
                    "error_code": "message_not_found",
                    "message": f"Message '{body.source_message_id}' not found.",
                    "details": {},
                },
            )
        if not subject:
            subject = msg.subject

    semantic_diff = body.semantic_diff or compute_semantic_diff(
        body.original_draft, body.edited_draft
    )
    embed_text = f"{body.category} | {subject or ''} | {body.correction_tag} | {body.edited_draft}"
    embedding = get_embedding(embed_text)

    example = GoldenExample(
        id=uuid.uuid4(),
        source_message_id=source_msg_uuid,
        category=body.category,
        subject=subject,
        original_draft=body.original_draft,
        edited_draft=body.edited_draft,
        semantic_diff=semantic_diff,
        correction_tag=body.correction_tag,
        embedding=embedding,
        verified_by=current_user.id,
        verified_by_email=current_user.email,
        is_active=body.is_active,
    )
    db.add(example)
    await db.flush()

    db.add(
        AuditLog(
            actor_id=current_user.id,
            actor_email=current_user.email,
            action="golden_example.created",
            entity_type="golden_example",
            entity_id=example.id,
            change_metadata={
                "category": example.category,
                "correction_tag": example.correction_tag,
                "source_message_id": str(source_msg_uuid) if source_msg_uuid else None,
            },
        )
    )
    await db.commit()
    await db.refresh(example)

    return _serialize_golden_example(example)


@router.post(
    "/golden-examples/capture-diff",
    status_code=status.HTTP_201_CREATED,
    summary="Capture an operator draft edit diff into Golden Memory",
)
async def capture_draft_diff(
    body: CaptureDiffRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[Any, Depends(get_current_user)],
) -> dict[str, Any]:
    _require_operator_or_supervisor(current_user)

    try:
        draft_uuid = uuid.UUID(body.draft_id)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "error_code": "draft_not_found",
                "message": f"Draft '{body.draft_id}' not found.",
                "details": {},
            },
        )

    draft_res = await db.execute(select(Draft).where(Draft.id == draft_uuid))
    draft = draft_res.scalar_one_or_none()
    if draft is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "error_code": "draft_not_found",
                "message": f"Draft '{body.draft_id}' not found.",
                "details": {},
            },
        )

    msg_res = await db.execute(select(Message).where(Message.id == draft.message_id))
    msg = msg_res.scalar_one_or_none()

    category = body.category
    if not category:
        cls_res = await db.execute(
            select(Classification)
            .where(Classification.message_id == draft.message_id)
            .order_by(desc(Classification.created_at))
            .limit(1)
        )
        cls = cls_res.scalar_one_or_none()
        category = cls.category if cls else "general_inquiry"

    subject = msg.subject if msg else None
    semantic_diff = compute_semantic_diff(body.original_draft, body.edited_draft)
    embed_text = f"{category} | {subject or ''} | {body.correction_tag} | {body.edited_draft}"
    embedding = get_embedding(embed_text)

    example = GoldenExample(
        id=uuid.uuid4(),
        source_message_id=draft.message_id,
        category=category,
        subject=subject,
        original_draft=body.original_draft,
        edited_draft=body.edited_draft,
        semantic_diff=semantic_diff,
        correction_tag=body.correction_tag,
        embedding=embedding,
        verified_by=current_user.id,
        verified_by_email=current_user.email,
        is_active=True,
    )
    db.add(example)
    await db.flush()

    db.add(
        AuditLog(
            actor_id=current_user.id,
            actor_email=current_user.email,
            action="golden_example.captured_from_draft",
            entity_type="golden_example",
            entity_id=example.id,
            change_metadata={
                "draft_id": str(draft.id),
                "category": category,
                "correction_tag": body.correction_tag,
            },
        )
    )
    await db.commit()
    await db.refresh(example)

    return _serialize_golden_example(example)


@router.patch(
    "/golden-examples/{example_id}",
    summary="Update or toggle active state of a Golden Example",
)
async def update_golden_example(
    example_id: str,
    body: GoldenExamplePatchRequest,
    db: Annotated[AsyncSession, Depends(get_db)],
    current_user: Annotated[Any, Depends(get_current_user)],
) -> dict[str, Any]:
    _require_operator_or_supervisor(current_user)

    try:
        ex_uuid = uuid.UUID(example_id)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "error_code": "golden_example_not_found",
                "message": f"GoldenExample '{example_id}' not found.",
                "details": {},
            },
        )

    res = await db.execute(select(GoldenExample).where(GoldenExample.id == ex_uuid))
    example = res.scalar_one_or_none()
    if example is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "error_code": "golden_example_not_found",
                "message": f"GoldenExample '{example_id}' not found.",
                "details": {},
            },
        )

    if body.is_active is not None:
        example.is_active = body.is_active
    if body.correction_tag is not None:
        example.correction_tag = body.correction_tag

    await db.flush()
    db.add(
        AuditLog(
            actor_id=current_user.id,
            actor_email=current_user.email,
            action="golden_example.updated",
            entity_type="golden_example",
            entity_id=example.id,
            change_metadata={
                "is_active": example.is_active,
                "correction_tag": example.correction_tag,
            },
        )
    )
    await db.commit()
    await db.refresh(example)

    return _serialize_golden_example(example)
