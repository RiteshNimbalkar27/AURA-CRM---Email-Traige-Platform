"""
AURA Adversarial Critic / Judge Agent
=====================================
Audits generated customer reply drafts for policy grounding, hallucination risk,
citation accuracy, PII leakage, and tone compliance before operator approval.
"""
from __future__ import annotations

import json
import logging
import re
from datetime import datetime, timezone
from typing import Any, Literal

from pydantic import BaseModel, Field

from app.services.llm_adapter import LLMError, SyntheticDataViolation, get_llm_adapter

logger = logging.getLogger(__name__)

# Matches `[Source: ..., Chunk: <uuid-or-id>]`
_CITATION_PATTERN = re.compile(
    r"\[Source:\s*([^,\]]+),\s*Chunk:\s*([0-9a-fA-F-]+)\]",
    re.IGNORECASE,
)
_SSN_PATTERN = re.compile(r"\b\d{3}-\d{2}-\d{4}\b")
_CC_PATTERN = re.compile(r"\b(?:4[0-9]{12}(?:[0-9]{3})?|5[1-5][0-9]{14})\b")


class CitationCheckResult(BaseModel):
    """Structured result of deterministic + semantic citation checks."""
    passed: bool
    cited_chunk_ids: list[str] = Field(default_factory=list)
    expected_chunk_ids: list[str] = Field(default_factory=list)
    missing_citations: list[str] = Field(default_factory=list)
    invalid_citations: list[str] = Field(default_factory=list)
    details: str = ""


class PIIToneCheckResult(BaseModel):
    """Structured result of PII leakage and tone appropriateness checks."""
    pii_detected: bool = False
    tone_appropriate: bool = True
    issues: list[str] = Field(default_factory=list)


class AuditReport(BaseModel):
    """Structured compliance & grounding audit report persisted in drafts.audit_report."""
    grounding_score: int = Field(ge=0, le=100)
    hallucination_risk: Literal["Low", "Medium", "High"]
    citation_check: CitationCheckResult
    pii_tone_check: PIIToneCheckResult
    verdict: Literal["pass", "warning", "fail"]
    requires_override: bool
    summary: str
    recommendations: list[str] = Field(default_factory=list)
    audited_at: str


_CRITIC_SYSTEM_PROMPT = """\
You are an adversarial Compliance & Grounding Critic for Nexus Software Inc.
Your job is to audit a proposed customer support email draft against the retrieved
internal policy chunks and the customer's incoming email.

Be strict and skeptical:
1. Check every factual claim, SLA timeline, price, discount, refund rule, or legal promise
   in the draft. If a claim is NOT explicitly supported by the provided policy chunks,
   penalize grounding_score and raise hallucination_risk.
2. Verify whether the tone is professional, empathetic, and appropriate for the urgency/category.
3. Check that the draft does not leak internal-only notes or fabricated policy details.

Respond with ONLY valid JSON matching this schema exactly (no markdown fences):
{
  "grounding_score": <integer 0 to 100>,
  "hallucination_risk": "<Low|Medium|High>",
  "tone_appropriate": <true|false>,
  "tone_issues": ["<string>", ...],
  "unsupported_claims": ["<string>", ...],
  "summary": "<1-3 sentence audit verdict>",
  "recommendations": ["<actionable improvement>", ...]
}"""


def _run_deterministic_checks(
    draft_body: str,
    policy_chunks: list[dict[str, Any]],
    urgency: str | None = None,
) -> tuple[CitationCheckResult, PIIToneCheckResult, list[str]]:
    """Run deterministic citation, PII, and safety-invariant checks on a draft."""
    expected_ids = [str(c["chunk_id"]) for c in policy_chunks if c.get("chunk_id")]
    expected_set = set(expected_ids)

    matches = _CITATION_PATTERN.findall(draft_body or "")
    cited_ids = [chunk_id.strip() for _, chunk_id in matches]
    cited_set = set(cited_ids)

    invalid_citations = [cid for cid in cited_ids if expected_set and cid not in expected_set]
    missing_citations = []
    if expected_ids and not cited_ids:
        missing_citations = expected_ids[:]

    citation_passed = bool(cited_ids) and not invalid_citations
    if not expected_ids:
        citation_passed = False
        details = "No policy chunks were provided to ground this draft."
    elif not cited_ids:
        details = "Draft does not contain inline [Source: ..., Chunk: ...] citations."
    elif invalid_citations:
        details = f"Draft cites unknown chunk ID(s): {', '.join(invalid_citations)}."
    else:
        details = f"Verified {len(cited_ids)} inline policy citation(s)."

    citation_check = CitationCheckResult(
        passed=citation_passed,
        cited_chunk_ids=cited_ids,
        expected_chunk_ids=expected_ids,
        missing_citations=missing_citations,
        invalid_citations=invalid_citations,
        details=details,
    )

    issues: list[str] = []
    pii_detected = bool(_SSN_PATTERN.search(draft_body or "") or _CC_PATTERN.search(draft_body or ""))
    if pii_detected:
        issues.append("Potential sensitive PII pattern (SSN or payment card) detected in draft.")

    if urgency == "critical":
        issues.append("Critical urgency incident must NEVER have an outbound customer draft.")

    if not (draft_body or "").strip():
        issues.append("Draft body is empty.")

    pii_tone_check = PIIToneCheckResult(
        pii_detected=pii_detected,
        tone_appropriate=True,
        issues=issues,
    )
    return citation_check, pii_tone_check, issues


def _parse_critic_json(raw: str) -> dict[str, Any]:
    """Parse JSON returned by the Critic LLM, stripping optional markdown fences."""
    cleaned = raw.strip()
    if cleaned.startswith("```"):
        cleaned = re.sub(r"^```(?:json)?\s*", "", cleaned)
        cleaned = re.sub(r"\s*```$", "", cleaned.strip())
    return json.loads(cleaned)


async def audit_draft(
    message_context: dict[str, Any],
    draft_body: str,
    policy_chunks: list[dict[str, Any]],
    citations: list[dict[str, Any]] | None = None,
) -> AuditReport:
    """
    Audit a generated draft reply using deterministic checks plus an adversarial
    LLM critic pass. Never raises on LLM failure — falls back to deterministic scoring.
    """
    urgency = str(message_context.get("urgency") or "medium").lower()
    category = str(message_context.get("category") or "general_inquiry")

    # Merge explicit citations metadata if policy_chunks lacks any IDs
    effective_chunks = list(policy_chunks or [])
    if not effective_chunks and citations:
        effective_chunks = [
            {
                "chunk_id": c.get("chunk_id", ""),
                "document_id": c.get("document_id", ""),
                "title": c.get("title", "Policy Document"),
                "excerpt": c.get("excerpt", ""),
            }
            for c in citations
        ]

    citation_check, pii_tone_check, det_issues = _run_deterministic_checks(
        draft_body=draft_body,
        policy_chunks=effective_chunks,
        urgency=urgency,
    )

    # Hard block for critical urgency or empty draft
    if urgency == "critical":
        return AuditReport(
            grounding_score=0,
            hallucination_risk="High",
            citation_check=citation_check,
            pii_tone_check=pii_tone_check,
            verdict="fail",
            requires_override=True,
            summary="Draft blocked by safety invariant: critical urgency messages must be escalated without customer replies.",
            recommendations=["Escalate immediately to security queue; do not approve or send a draft."],
            audited_at=datetime.now(timezone.utc).isoformat(),
        )

    # Base deterministic baseline
    grounding_score = 80 if citation_check.passed else 45
    hallucination_risk: Literal["Low", "Medium", "High"] = (
        "Low" if citation_check.passed else "High"
    )
    summary = citation_check.details
    recommendations: list[str] = []
    if not citation_check.passed:
        recommendations.append(
            "Add valid inline policy citations in the format [Source: Document Title, Chunk: chunk_id]."
        )

    # LLM Critic pass
    policy_context = "\n\n".join(
        f"[POLICY: {c.get('title', 'Unknown')} | CHUNK ID: {c.get('chunk_id', 'unknown')}]\n"
        f"{c.get('excerpt', '')}"
        for c in effective_chunks
    ) or "(No policy chunks provided)"

    user_prompt = (
        f"INCOMING EMAIL CONTEXT\n"
        f"Category: {category} | Urgency: {urgency}\n"
        f"Subject: {message_context.get('subject', '')}\n"
        f"Customer Body:\n{str(message_context.get('body', ''))[:2000]}\n\n"
        f"RETRIEVED POLICY CHUNKS\n"
        f"{policy_context}\n\n"
        f"PROPOSED DRAFT REPLY\n"
        f"{draft_body}\n\n"
        f"DETERMINISTIC PRE-CHECK\n"
        f"Citation check passed: {citation_check.passed} ({citation_check.details})\n"
        f"PII detected: {pii_tone_check.pii_detected}\n"
        f"Audit this draft strictly and return JSON only."
    )

    try:
        adapter = get_llm_adapter()
        adapter._check_synthetic_guard(draft_body)
        raw = await adapter._chat_completion(
            messages=[
                {"role": "system", "content": _CRITIC_SYSTEM_PROMPT},
                {"role": "user", "content": user_prompt},
            ],
            temperature=0.0,
            max_tokens=700,
        )
        parsed = _parse_critic_json(raw)

        llm_score = int(max(0, min(100, int(parsed.get("grounding_score", grounding_score)))))
        llm_risk = str(parsed.get("hallucination_risk", hallucination_risk)).capitalize()
        if llm_risk not in {"Low", "Medium", "High"}:
            llm_risk = "Medium"

        grounding_score = llm_score
        hallucination_risk = llm_risk  # type: ignore[assignment]

        tone_ok = bool(parsed.get("tone_appropriate", True))
        pii_tone_check.tone_appropriate = tone_ok
        for issue in parsed.get("tone_issues") or []:
            if issue and issue not in pii_tone_check.issues:
                pii_tone_check.issues.append(str(issue))

        unsupported = [str(u) for u in (parsed.get("unsupported_claims") or []) if u]
        if unsupported:
            recommendations.extend([f"Verify or remove unsupported claim: {u}" for u in unsupported])

        for rec in parsed.get("recommendations") or []:
            if rec and str(rec) not in recommendations:
                recommendations.append(str(rec))

        if parsed.get("summary"):
            summary = str(parsed["summary"])

    except (LLMError, SyntheticDataViolation, ValueError, TypeError) as exc:
        logger.warning("Critic LLM pass unavailable, using deterministic audit fallback: %s", exc)
        if det_issues:
            recommendations.extend(det_issues)

    # Enforce deterministic safety caps over LLM scores
    if pii_tone_check.pii_detected:
        grounding_score = min(grounding_score, 30)
        hallucination_risk = "High"
    if not citation_check.passed:
        grounding_score = min(grounding_score, 65)
        if hallucination_risk == "Low":
            hallucination_risk = "Medium"
    if citation_check.invalid_citations:
        grounding_score = min(grounding_score, 45)
        hallucination_risk = "High"

    requires_override = (
        grounding_score < 70
        or hallucination_risk == "High"
        or pii_tone_check.pii_detected
    )

    if requires_override:
        verdict: Literal["pass", "warning", "fail"] = "fail" if grounding_score < 50 or pii_tone_check.pii_detected else "warning"
    elif hallucination_risk == "Medium" or not pii_tone_check.tone_appropriate:
        verdict = "warning"
    else:
        verdict = "pass"

    return AuditReport(
        grounding_score=grounding_score,
        hallucination_risk=hallucination_risk,
        citation_check=citation_check,
        pii_tone_check=pii_tone_check,
        verdict=verdict,
        requires_override=requires_override,
        summary=summary,
        recommendations=recommendations,
        audited_at=datetime.now(timezone.utc).isoformat(),
    )
