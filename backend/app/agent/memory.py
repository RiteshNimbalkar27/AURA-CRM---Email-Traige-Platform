"""
AURA Golden Memory Retrieval Helper
====================================
Performs pgvector cosine-similarity search over active `golden_examples`
so the ReAct agent and draft generator can leverage operator-verified
corrections as dynamic few-shot references.
"""
from __future__ import annotations

import logging
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.golden_memory import GoldenExample
from app.rag.embedder import get_embedding

logger = logging.getLogger(__name__)


async def retrieve_golden_examples(
    query: str,
    db: AsyncSession,
    category: str | None = None,
    max_results: int = 2,
    min_similarity: float = 0.30,
) -> list[dict[str, Any]]:
    """
    Embed *query* and return top active Golden Examples above *min_similarity*.
    Degrades gracefully to ``[]`` on empty tables or unexpected errors so triage
    is never blocked.
    """
    if not (query or "").strip():
        return []

    try:
        query_vector = get_embedding(query[:1500])
        distance_expr = GoldenExample.embedding.cosine_distance(query_vector).label("distance")

        stmt = (
            select(GoldenExample, distance_expr)
            .where(GoldenExample.is_active.is_(True))
            .order_by(distance_expr.asc())
            .limit(max_results)
        )
        if category:
            # Prefer matching category first, fallback handled naturally by similarity if few exist
            stmt = stmt.where(GoldenExample.category == category)

        result = await db.execute(stmt)
        rows = result.fetchall()

        # If category-filtered query yielded nothing, retry across all active categories
        if not rows and category:
            fallback_stmt = (
                select(GoldenExample, distance_expr)
                .where(GoldenExample.is_active.is_(True))
                .order_by(distance_expr.asc())
                .limit(max_results)
            )
            result = await db.execute(fallback_stmt)
            rows = result.fetchall()

        examples: list[dict[str, Any]] = []
        for ex, dist in rows:
            similarity = float(1.0 - dist)
            if similarity < min_similarity:
                continue
            examples.append(
                {
                    "id": str(ex.id),
                    "category": ex.category,
                    "subject": ex.subject,
                    "correction_tag": ex.correction_tag,
                    "original_draft": ex.original_draft,
                    "edited_draft": ex.edited_draft,
                    "semantic_diff": ex.semantic_diff,
                    "similarity": round(similarity, 4),
                }
            )
        return examples

    except Exception as exc:  # noqa: BLE001
        logger.warning("Golden memory retrieval skipped due to error: %s", exc)
        return []
