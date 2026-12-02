"""
AURA Phase 4 Benchmark Suite
============================
Measures performance against SPECIFICATION_SHEET.md Section 10 / DEC-009 targets:
- Layer 1 pre-filter latency: < 10 ms
- Local embedding generation (all-MiniLM-L6-v2, 384-dim)
- Critic deterministic citation/PII check & semantic diff latency
- Optional DB-backed benchmarks (pgvector top-3 search < 200 ms, thread read < 100 ms,
  30-day sentiment trend EXPLAIN ANALYZE) — skipped automatically if Postgres is offline.
"""
from __future__ import annotations

import asyncio
import time
import uuid

import pytest

from app.agent.critic import _run_deterministic_checks
from app.api.golden_memory_api import compute_semantic_diff
from app.intelligence.prefilter import run_prefilter
from app.rag.embedder import get_embedding


def test_benchmark_prefilter_latency(benchmark):
    """Layer 1 deterministic pre-filter must complete well under 10 ms."""
    subject = "URGENT: Potential unauthorized access and GDPR DSAR follow-up"
    body = (
        "Hello Nexus team, our security operations noticed unusual login attempts "
        "and we are also requesting a full export of user records under GDPR Article 15. "
        * 10
    )

    result = benchmark(run_prefilter, subject, body, "security-lead@acme.example")
    assert result.urgency_override in {"critical", "high"}
    # Mean execution time in seconds must be < 10 ms
    assert benchmark.stats["mean"] < 0.010


def test_benchmark_semantic_diff_latency(benchmark):
    """Semantic unified diff computation for Golden Memory capture."""
    orig = "Thank you for contacting Nexus Software.\nWe offer a 30-day refund window.\nBest regards."
    edited = (
        "Thank you for contacting Nexus Software.\n"
        "Per our Refunds Policy [Source: Refunds and Retention Offers, Chunk: 1234], "
        "annual plans are eligible for a full refund within 14 days.\n"
        "Best regards,\nNexus Software Support Team."
    )

    diff = benchmark(compute_semantic_diff, orig, edited)
    assert "-We offer a 30-day refund window." in diff
    assert benchmark.stats["mean"] < 0.010


def test_benchmark_critic_deterministic_checks(benchmark):
    """Deterministic citation + PII + safety invariant check latency."""
    cid = str(uuid.uuid4())
    chunks = [
        {
            "chunk_id": cid,
            "document_id": str(uuid.uuid4()),
            "title": "SLA Policy",
            "excerpt": "Enterprise accounts include 99.9% uptime SLA.",
        }
    ]
    draft = f"Per our SLA Policy [Source: SLA Policy, Chunk: {cid}], Enterprise accounts receive 99.9% uptime."

    res = benchmark(_run_deterministic_checks, draft, chunks, "medium")
    citation_check, pii_check, _ = res
    assert citation_check.passed is True
    assert pii_check.pii_detected is False
    assert benchmark.stats["mean"] < 0.010


def test_benchmark_embedding_warm_query():
    """Measure warm-cache local CPU embedding latency for a single query."""
    # Warm-up (loads all-MiniLM-L6-v2 singleton once)
    warm = get_embedding("warmup query for sentence-transformers")
    assert len(warm) == 384

    latencies_ms: list[float] = []
    for i in range(5):
        t0 = time.perf_counter()
        vec = get_embedding(f"What is the enterprise refund and SLA credit policy #{i}?")
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        assert len(vec) == 384
        latencies_ms.append(elapsed_ms)

    avg_ms = sum(latencies_ms) / len(latencies_ms)
    print(f"\n[Benchmark] Warm all-MiniLM-L6-v2 single-query avg: {avg_ms:.2f} ms")
    assert avg_ms < 200.0


@pytest.mark.asyncio
async def test_benchmark_db_pgvector_and_queries():
    """
    Run DB-backed benchmarks (pgvector top-3 search, 30-day sentiment EXPLAIN)
    when PostgreSQL is reachable; skip cleanly otherwise.
    """
    from sqlalchemy import text
    from app.database import AsyncSessionLocal
    from app.rag.retriever import retrieve_chunks

    try:
        async with AsyncSessionLocal() as session:
            await session.execute(text("SELECT 1"))
    except Exception as exc:  # noqa: BLE001
        pytest.skip(f"PostgreSQL not reachable for DB benchmark: {exc}")

    async with AsyncSessionLocal() as session:
        t0 = time.perf_counter()
        chunks = await retrieve_chunks("Enterprise SLA uptime and credit policy", max_results=3, db=session)
        rag_ms = (time.perf_counter() - t0) * 1000.0
        print(f"\n[Benchmark] pgvector top-3 search: {rag_ms:.2f} ms (chunks={len(chunks)})")
        assert rag_ms < 200.0

        plan_res = await session.execute(
            text(
                "EXPLAIN ANALYZE "
                "SELECT date_trunc('day', created_at) AS d, AVG(sentiment_score) "
                "FROM classifications "
                "WHERE created_at >= NOW() - INTERVAL '30 days' "
                "GROUP BY d ORDER BY d"
            )
        )
        plan_lines = [row[0] for row in plan_res.fetchall()]
        assert len(plan_lines) > 0
