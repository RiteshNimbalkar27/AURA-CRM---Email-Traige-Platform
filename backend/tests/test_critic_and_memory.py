"""
Unit tests for Phase 3A & 3B:
- Adversarial Critic / Judge (deterministic checks, LLM integration, safety caps)
- Golden Memory semantic diff & ReAct prompt injection
"""
import json
import uuid
from unittest.mock import AsyncMock, patch

import pytest

from app.agent.critic import audit_draft
from app.agent.react_loop import _build_react_messages
from app.api.golden_memory_api import compute_semantic_diff


@pytest.mark.asyncio
async def test_critic_passes_well_cited_draft():
    chunk_id = str(uuid.uuid4())
    doc_id = str(uuid.uuid4())
    chunks = [
        {
            "chunk_id": chunk_id,
            "document_id": doc_id,
            "title": "SLA Policy",
            "excerpt": "Enterprise customers receive a 99.9% uptime SLA and 15-minute P1 response.",
        }
    ]
    draft = (
        f"Hello, per our SLA Policy [Source: SLA Policy, Chunk: {chunk_id}], "
        "Enterprise accounts include a 99.9% uptime SLA."
    )

    mock_llm_json = json.dumps({
        "grounding_score": 95,
        "hallucination_risk": "Low",
        "tone_appropriate": True,
        "tone_issues": [],
        "unsupported_claims": [],
        "summary": "All claims are strictly grounded in the cited SLA Policy chunk.",
        "recommendations": [],
    })

    with patch("app.agent.critic.get_llm_adapter") as mock_get_adapter:
        adapter = mock_get_adapter.return_value
        adapter._check_synthetic_guard.return_value = None
        adapter._chat_completion = AsyncMock(return_value=mock_llm_json)

        report = await audit_draft(
            message_context={
                "subject": "SLA question",
                "body": "What is our uptime SLA?",
                "urgency": "medium",
                "category": "product_support",
            },
            draft_body=draft,
            policy_chunks=chunks,
        )

    assert report.grounding_score == 95
    assert report.hallucination_risk == "Low"
    assert report.citation_check.passed is True
    assert report.requires_override is False
    assert report.verdict == "pass"


@pytest.mark.asyncio
async def test_critic_flags_missing_citations_and_requires_override():
    chunk_id = str(uuid.uuid4())
    chunks = [
        {
            "chunk_id": chunk_id,
            "document_id": str(uuid.uuid4()),
            "title": "Refund Policy",
            "excerpt": "Annual plans can be refunded within 14 days.",
        }
    ]
    draft = "We will gladly give you a full refund within 90 days."

    mock_llm_json = json.dumps({
        "grounding_score": 40,
        "hallucination_risk": "High",
        "tone_appropriate": True,
        "tone_issues": [],
        "unsupported_claims": ["90-day refund window contradicts 14-day policy"],
        "summary": "Draft hallucinates a 90-day refund window and omits citations.",
        "recommendations": ["Cite Refund Policy and state the 14-day window."],
    })

    with patch("app.agent.critic.get_llm_adapter") as mock_get_adapter:
        adapter = mock_get_adapter.return_value
        adapter._check_synthetic_guard.return_value = None
        adapter._chat_completion = AsyncMock(return_value=mock_llm_json)

        report = await audit_draft(
            message_context={"subject": "Refund", "body": "Refund please", "urgency": "medium"},
            draft_body=draft,
            policy_chunks=chunks,
        )

    assert report.grounding_score < 70
    assert report.hallucination_risk == "High"
    assert report.citation_check.passed is False
    assert report.requires_override is True
    assert report.verdict == "fail"


@pytest.mark.asyncio
async def test_critic_blocks_critical_urgency():
    report = await audit_draft(
        message_context={"subject": "Ransomware", "body": "Encrypted", "urgency": "critical"},
        draft_body="We are checking this.",
        policy_chunks=[],
    )
    assert report.grounding_score == 0
    assert report.hallucination_risk == "High"
    assert report.requires_override is True
    assert report.verdict == "fail"


def test_semantic_diff_and_react_memory_injection():
    diff = compute_semantic_diff("We offer 30-day refunds.", "We offer 14-day refunds per policy.")
    assert "-We offer 30-day refunds." in diff
    assert "+We offer 14-day refunds per policy." in diff

    msgs = _build_react_messages(
        urgency="medium",
        category="billing_refund",
        subject="Refund request",
        body="Can I get a refund?",
        sender_email="user@acme.example",
        message_id=uuid.uuid4(),
        trace=[],
        golden_examples=[
            {
                "correction_tag": "Policy Fix",
                "similarity": 0.91,
                "subject": "Annual refund",
                "edited_draft": "Always cite Refund Policy [Source: Refunds, Chunk: abc].",
            }
        ],
    )
    assert "GOLDEN MEMORY (OPERATOR-VERIFIED REFERENCES)" in msgs[1]["content"]
    assert "Policy Fix" in msgs[1]["content"]
