# AURA — End-to-End Pipeline Pseudocode

> **Project**: AURA (Agentic CRM Intelligence Platform)  
> **Scope**: Supervised, RAG-grounded email triage, classification, ReAct agent execution, and human-in-the-loop governance.  
> **Note**: Every algorithm below maps directly to the implemented Python modules in `backend/app/`.

---

## Master Orchestration Flow

```text
PROGRAM AURA_Email_Triage_Pipeline(incoming_email, current_user)
    // Stage 1: Synchronous API Ingestion & Queue Dispatch
    ingest_result <- INGEST_EMAIL(incoming_email, current_user)
    IF ingest_result.duplicate == TRUE THEN
        RETURN ingest_result  // Idempotent exit; no duplicate job enqueued
    END IF

    // Stage 2: Asynchronous Background Worker (Redis + ARQ)
    classification <- WORKER_CLASSIFY_MESSAGE(
        message_id = ingest_result.message_id,
        subject    = incoming_email.subject,
        body       = ingest_result.body_sanitized
    )
    IF classification.blocked == TRUE THEN
        RETURN { status: "failed", reason: "blocked_by_prefilter" }
    END IF

    // Stage 3: Supervised ReAct Agent Triage (Operator/Supervisor Triggered)
    agent_run <- RUN_REACT_AGENT(
        message_id        = ingest_result.message_id,
        classification_id = classification.id,
        urgency           = classification.urgency,
        category          = classification.category,
        mode              = "live"  // or "dry_run"
    )

    // Stage 4: Human-in-the-Loop Governance & Operator Review
    IF agent_run created Draft THEN
        OPERATOR_REVIEW_AND_APPROVE(draft_id, classification.urgency, current_user)
    END IF
END PROGRAM
```

---

## Stage 1: Email Ingestion, Sanitization & Thread Linking

**Source File**: `backend/app/api/ingest.py` (`ingest_message`, `_find_or_create_thread`)  
**Database Models**: `Message`, `Thread` (`backend/app/models/email.py`)

```text
FUNCTION INGEST_EMAIL(payload, current_user)
    // 1. Validate JWT Authentication (backend/app/core/security.py)
    REQUIRE valid JWT for current_user

    // 2. HTML Stripping & Length Guard
    body_sanitized <- STRIP_HTML_TAGS(payload.body)
    IF TRIM(body_sanitized) IS EMPTY THEN
        RAISE HTTP_422("BLANK_BODY")
    END IF
    IF LENGTH(body_sanitized) > 10000 THEN
        body_sanitized <- body_sanitized[0:8000] + "\n...[truncated]...\n" + body_sanitized[-2000:]
    END IF

    // 3. Idempotent Deduplication
    existing_msg <- DB.QUERY(Message WHERE external_message_id == payload.external_message_id)
    IF existing_msg EXISTS THEN
        RETURN {
            message_id: existing_msg.id,
            thread_id:  existing_msg.thread_id,
            job_id:     existing_msg.job_id,
            duplicate:  TRUE,
            status:     "duplicate"
        }
    END IF

    // 4. Three-Tier Thread Linking
    thread <- FIND_OR_CREATE_THREAD(
        external_thread_id   = payload.external_thread_id,
        reply_to_external_id = payload.reply_to_external_id,
        sender_email         = LOWER(TRIM(payload.sender_email)),
        subject              = payload.subject
    )

    // 5. Persist Message & Enqueue ARQ Worker Job
    new_message <- CREATE Message(
        external_message_id = payload.external_message_id,
        thread_id           = thread.id,
        sender_email        = LOWER(TRIM(payload.sender_email)),
        subject             = payload.subject,
        body_sanitized      = body_sanitized,
        received_at         = ENSURE_UTC(payload.received_at),
        job_status          = "queued"
    )
    thread.last_message_at <- new_message.received_at
    DB.SAVE(new_message, thread)

    REDIS_ARQ.ENQUEUE(
        task   = "classify_message_task",
        args   = (new_message.id, payload.subject, body_sanitized),
        job_id = "classify:" + new_message.id
    )

    RETURN HTTP_202_ACCEPTED({ message_id: new_message.id, thread_id: thread.id, status: "queued" })
END FUNCTION


FUNCTION FIND_OR_CREATE_THREAD(external_thread_id, reply_to_external_id, sender_email, subject)
    // Tier 1: Exact external_thread_id match
    IF external_thread_id IS NOT NULL THEN
        t <- DB.QUERY(Thread WHERE external_thread_id == external_thread_id)
        IF t EXISTS THEN RETURN t END IF
    END IF

    // Tier 2: Reply-To parent message lookup
    IF reply_to_external_id IS NOT NULL THEN
        parent <- DB.QUERY(Message WHERE external_message_id == reply_to_external_id)
        IF parent EXISTS AND parent.thread_id IS NOT NULL THEN
            RETURN DB.QUERY(Thread WHERE id == parent.thread_id)
        END IF
    END IF

    // Tier 3: Normalized Subject + Sender match on open threads
    norm_subject <- LOWER(STRIP_ALL_PREFIXES(subject, ["Re:", "Fw:", "Fwd:"]))
    candidates <- DB.QUERY(Thread JOIN Message WHERE sender_email == sender_email AND status == "open" LIMIT 10)
    FOR EACH t IN candidates DO
        IF NORMALIZE_SUBJECT(t.subject) == norm_subject THEN
            RETURN t
        END IF
    END FOR

    // Fallback: Create new Thread in default queue
    new_thread <- CREATE Thread(subject = subject, queue = "support_operations", status = "open")
    DB.ADD(new_thread)
    RETURN new_thread
END FUNCTION
```

---

## Stage 2: Background Worker & Two-Layer Intelligence Pipeline

**Source Files**:
- `backend/app/worker/main.py` (`WorkerSettings`: `max_jobs=10`, `job_timeout=300s`, `max_tries=3`)
- `backend/app/worker/tasks.py` (`classify_message_task`, `_category_to_queue`)
- `backend/app/intelligence/prefilter.py` (`run_prefilter`)
- `backend/app/intelligence/classifier.py` (`classify_message`)
- `backend/app/services/llm_adapter.py` (`LLMAdapter.classify_email`, `_check_synthetic_guard`)

```text
FUNCTION WORKER_CLASSIFY_MESSAGE(ctx, message_id, subject, body)
    message <- DB.QUERY(Message WHERE id == message_id)
    IF message IS NULL THEN RETURN { ok: FALSE, error: "not_found" } END IF

    message.job_status <- "processing"

    // Fetch up to 5 prior messages in chronological order for thread context
    prior_msgs <- DB.QUERY(Message WHERE thread_id == message.thread_id AND id != message_id ORDER BY received_at DESC LIMIT 5)
    thread_context <- [CURRENT_SENDER_ENTRY(message)] + REVERSE(prior_msgs)

    TRY
        result <- CLASSIFY_MESSAGE(subject, body, thread_context)
    CATCH ValueError AS blocked_error
        // Spam / scam blocked by Layer 1 prefilter — never reaches LLM
        message.job_status <- "failed"
        DB.COMMIT()
        RETURN { ok: FALSE, blocked: TRUE, error: blocked_error }
    END TRY

    // Persist append-only Classification record
    classification <- CREATE Classification(
        message_id            = message.id,
        thread_id             = message.thread_id,
        contact_id            = message.contact_id,
        category              = result.category,
        urgency               = result.urgency,
        sentiment_score       = result.sentiment_score,
        confidence            = result.confidence,
        human_review_required = result.human_review_required,
        entities              = result.entities,
        rationale             = result.rationale,
        proposed_action       = result.proposed_action,
        model_name            = result.model_name
    )
    DB.ADD(classification)

    // Route Thread to specialized queue
    queue <- MAP_CATEGORY_TO_QUEUE(result.category)
    // security -> "security"
    // legal_compliance -> "legal_compliance"
    // reputation -> "reputation_retention"
    // billing_refund | product_support | sales_pricing | general_inquiry -> "support_operations"
    thread.queue       <- queue
    message.job_status <- "completed"
    DB.COMMIT()

    RETURN { ok: TRUE, category: result.category, urgency: result.urgency, queue: queue }
END FUNCTION


FUNCTION LAYER_1_PREFILTER(subject, body, sender_email)
    text <- LOWER(subject + " " + body)
    sender <- LOWER(TRIM(sender_email))

    // Rule 1: Spam/Scam Blocklist
    IF CONTAINS_ANY(text, ["crypto giveaway", "guaranteed profit", "wire transfer", "work from home", "click here to claim", "you've been selected"]) THEN
        RETURN { action: BLOCK, urgency_override: NULL }
    END IF

    // Rule 2: Internal Domain Check
    IF ENDS_WITH(sender, "@demo-company.example") THEN
        RETURN { action: INTERNAL, urgency_override: NULL }
    END IF

    // Rule 3: Critical Security Override
    IF CONTAINS_ANY(text, ["ransomware", "data breach", "leaked credentials", "unauthorized access", "extortion", "dark web"]) THEN
        RETURN { action: ALLOW, urgency_override: "critical" }
    END IF

    // Rule 4: High Legal/Reputation Override
    IF CONTAINS_ANY(text, ["dsar", "gdpr", "cease-and-desist", "lawsuit", "legal action", "public review threat", "press inquiry", "investor inquiry"]) THEN
        RETURN { action: ALLOW, urgency_override: "high" }
    END IF

    // Rule 5: Medium Operational Override
    IF CONTAINS_ANY(text, ["refund", "billing dispute", "service outage", "misinformation", "cancellation request"]) THEN
        RETURN { action: ALLOW, urgency_override: "medium" }
    END IF

    RETURN { action: ALLOW, urgency_override: NULL }
END FUNCTION


FUNCTION CLASSIFY_MESSAGE(subject, body, thread_context)
    sender_email <- thread_context[0].sender_email OR ""
    prefilter <- LAYER_1_PREFILTER(subject, body, sender_email)

    IF prefilter.action == BLOCK THEN
        RAISE ValueError("Message blocked by pre-filter")  // Hard gate before LLM
    END IF

    // Augment context with SYSTEM_HINT if urgency_override or INTERNAL flag is set
    augmented_context <- PREPEND_HINTS(thread_context, prefilter)

    // Layer 2: LLM Call (OpenRouter -> DeepSeek V4 Flash, retries x3 via tenacity)
    CHECK_SYNTHETIC_DATA_GUARD(subject + " " + body)  // Blocks SSN / Credit Card regex if SYNTHETIC_DATA_ONLY=True
    raw_json <- LLM.CHAT_COMPLETION(CLASSIFICATION_SYSTEM_PROMPT, subject, body, augmented_context)
    result <- VALIDATE_PYDANTIC(ClassificationResult, raw_json)

    // Post-validation Safety Invariants
    IF result.confidence < 0.70 THEN
        result.human_review_required <- TRUE
    END IF
    IF prefilter.urgency_override == "critical" THEN
        result.urgency <- "critical"  // Cannot be downgraded by LLM
    END IF

    RETURN result
END FUNCTION
```

---

## Stage 3: Local Policy RAG Engine

**Source Files**:
- `backend/scripts/seed_kb.py` (offline indexing of 6 markdown policy documents)
- `backend/app/rag/embedder.py` (`get_embedding`, `get_embeddings_batch` using `all-MiniLM-L6-v2`)
- `backend/app/rag/retriever.py` (`retrieve_chunks`, `retrieve_and_record`)
- `backend/app/api/rag_api.py` (`GET /api/rag/search`)

```text
// Offline Knowledge Base Indexing (backend/scripts/seed_kb.py)
FUNCTION INDEX_KNOWLEDGE_BASE()
    LOAD_MODEL("all-MiniLM-L6-v2")  // 384-dim dense vectors on CPU
    FOR EACH doc IN 6_POLICY_MARKDOWN_FILES DO
        tokens <- TOKENIZE(doc.content)
        chunks <- SLIDING_WINDOW_CHUNK(tokens, size = 400, overlap = 50)
        embeddings <- EMBED_BATCH(chunks)
        UPSERT KBDocument AND KBChunk(content, embedding) INTO PostgreSQL(pgvector)
    END FOR
END FUNCTION


// Online Semantic Retrieval (backend/app/rag/retriever.py)
FUNCTION RETRIEVE_AND_RECORD(query, agent_run_id, message_id, db, max_results = 3)
    query_vector <- GET_EMBEDDING(query)  // 384-dim vector via all-MiniLM-L6-v2

    // Cosine distance query via pgvector <=> operator
    rows <- DB.QUERY(
        SELECT kb_chunks.id, kb_chunks.document_id, kb_documents.title, kb_chunks.content,
               (kb_chunks.embedding <=> query_vector) AS distance
        FROM kb_chunks JOIN kb_documents ON kb_chunks.document_id == kb_documents.id
        ORDER BY distance ASC
        LIMIT max_results
    )

    chunks <- []
    FOR rank, row IN ENUMERATE(rows, start = 1) DO
        score <- 1.0 - row.distance
        APPEND(chunks, { chunk_id: row.id, document_id: row.document_id, title: row.title, excerpt: row.content, score: score })
        DB.ADD(RAGRetrieval(agent_run_id = agent_run_id, chunk_id = row.id, rank = rank, score = score))
    END FOR

    DB.FLUSH()
    RETURN chunks
END FUNCTION
```

---

## Stage 4: Custom ReAct Agent Loop & Tool Execution

**Source Files**:
- `backend/app/api/agent_api.py` (`POST /api/messages/{message_id}/agent-runs`)
- `backend/app/agent/react_loop.py` (`run_agent`, `_execute_tool`, `MAX_TOOL_CALLS = 4`)
- `backend/app/agent/tools/` (`search_kb.py`, `thread_history.py`, `draft_reply.py`, `escalate.py`, `ticket.py`, `legal_flag.py`, `contract_stubs.py`)

```text
FUNCTION RUN_REACT_AGENT(message_id, classification_id, urgency, category, subject, body, sender_email, db, mode = "live")
    REQUIRE user.role IN ["operator", "supervisor"]  // Enforced in agent_api.py

    agent_run <- CREATE AgentRun(message_id, classification_id, mode, tool_calls_count = 0, trace = [])
    DB.FLUSH()

    // Bind db, agent_run.id, message_id, dry_run, and DB-backed urgency into tool closures
    registry <- BUILD_TOOL_REGISTRY(db, agent_run.id, message_id, dry_run = (mode == "dry_run"), urgency = urgency)
    trace <- []
    outcome <- "completed"

    FOR step = 1 TO (MAX_TOOL_CALLS + 1) DO   // MAX_TOOL_CALLS = 4
        prompt <- BUILD_REACT_MESSAGES(urgency, category, subject, body[0:3000], sender_email, message_id, trace)
        raw_response <- LLM.CHAT_COMPLETION(prompt, temperature = 0.1, max_tokens = 2048)
        decision <- PARSE_STRICT_JSON(raw_response)  // { action, args, rationale }

        IF decision.action == "done" THEN
            APPEND(trace, { step: step, rationale: decision.rationale, action: "done", observation: NULL })
            BREAK
        END IF

        IF agent_run.tool_calls_count >= 4 THEN
            APPEND(trace, { step: step, rationale: "Tool call limit reached", action: "limit_reached", observation: NULL })
            BREAK
        END IF

        observation <- EXECUTE_TOOL(decision.action, decision.args, registry, mode, urgency)
        APPEND(trace, { step: step, rationale: decision.rationale, action: decision.action, observation: observation })

        agent_run.tool_calls_count += 1
        agent_run.trace <- COPY(trace)  // Public trace only; no private chain-of-thought
        DB.FLUSH()
    END FOR

    IF mode == "dry_run" THEN
        outcome <- "dry_run"
    END IF
    agent_run.outcome <- outcome
    DB.COMMIT()
    RETURN agent_run
END FUNCTION


FUNCTION EXECUTE_TOOL(tool_name, args, registry, mode, urgency)
    WRITE_TOOLS <- { "draft_reply", "escalate_to_human", "create_internal_ticket", "flag_for_legal" }

    // Hard Safety Invariant #1: Critical emails NEVER generate drafts
    IF urgency == "critical" AND tool_name == "draft_reply" THEN
        RETURN { ok: FALSE, error: "draft_reply is forbidden for urgency=critical. Escalate to security." }
    END IF

    // Contract-only stubs always fail safely
    IF tool_name IN { "get_contact_profile", "check_account_status" } THEN
        RETURN { ok: FALSE, error: "tool_not_enabled" }
    END IF

    // Dry-run mode intercepts all write-side tools (zero DB mutations)
    IF mode == "dry_run" AND tool_name IN WRITE_TOOLS THEN
        RETURN { ok: TRUE, dry_run: TRUE, data: "[DRY RUN] Simulated " + tool_name }
    END IF

    // Dispatch to concrete tool implementation:
    // - search_knowledge_base  -> retrieve_and_record() (1..3 chunks)
    // - get_thread_history     -> query past messages grouped by thread (1..50 msgs)
    // - draft_reply            -> resolve policy chunks -> LLM.generate_draft() with mandatory citations -> Draft(status="pending_approval")
    // - escalate_to_human      -> validate queue & priority -> Escalation(status="open")
    // - create_internal_ticket -> Ticket(status="open")
    // - flag_for_legal         -> validate issue_type -> LegalFlag(legal_status="open")
    RETURN AWAIT registry[tool_name](args)
END FUNCTION
```

---

## Stage 5: Human-in-the-Loop Governance & Analytics

**Source Files**:
- `backend/app/api/agent_api.py` (`PATCH /api/drafts/{id}`, `POST /api/drafts/{id}/approve`)
- `backend/app/api/inbox.py` (`GET /api/dashboard/stats`, `GET /api/threads`, `GET /api/threads/{id}`)
- `backend/app/api/crm_api.py` (`GET /api/analytics/*`, `PATCH /api/contacts/{email}/status`, `GET /api/market-intelligence`)
- `backend/app/services/web_enrichment.py` (`get_or_fetch_market_intel`)

```text
FUNCTION OPERATOR_REVIEW_AND_APPROVE(draft_id, current_user)
    REQUIRE user.role IN ["operator", "supervisor"]
    draft <- DB.QUERY(Draft WHERE id == draft_id)

    // Optional Operator Edit before approval (allowed only while pending_approval)
    IF operator edits draft THEN
        IF draft.status != "pending_approval" THEN RAISE HTTP_422("draft_not_editable") END IF
        draft.body <- updated_body
    END IF

    // Approval Safety Gate: Double-check message urgency in DB
    latest_cls <- DB.QUERY(Classification WHERE message_id == draft.message_id ORDER BY created_at DESC LIMIT 1)
    IF latest_cls IS NOT NULL AND latest_cls.urgency == "critical" THEN
        RAISE HTTP_403("critical_draft_blocked")
    END IF

    draft.status      <- "approved"
    draft.approved_by <- current_user.id
    draft.approved_at <- NOW_UTC()
    DB.COMMIT()
    RETURN { status: "approved", message: "Draft approved. Simulated send queued." }
END FUNCTION


FUNCTION MARKET_INTELLIGENCE_ENRICHMENT(url_alias, db)
    url <- RESOLVE_CONFIG_URL(url_alias)  // Only allowlisted ENRICHMENT_REVIEW_URL / ENRICHMENT_COMPETITOR_URL
    cached <- DB.QUERY(MarketIntelCache WHERE target_url == url ORDER BY fetched_at DESC LIMIT 1)

    IF cached IS NOT NULL AND cached.expires_at > NOW_UTC() THEN  // 6-hour TTL
        RETURN { data: cached.response_data, stale: FALSE }
    END IF

    IF NOT ROBOTS_TXT_ALLOWS(url) THEN
        RETURN STALE_OR_ERROR(cached, status = "robots_denied")
    END IF

    TRY
        response <- HTTP_GET(url, timeout = 15s)
        SAVE MarketIntelCache(url, response[0:20000], expires_at = NOW_UTC() + 6h, status = "success")
        RETURN { data: response, stale: FALSE }
    CATCH FetchError
        IF cached IS NOT NULL THEN
            RETURN { data: cached.response_data, stale: TRUE }  // Graceful stale fallback
        END IF
    END TRY
END FUNCTION
```

---

## Stage 6: Dual-Agent Critic & Golden Memory Active Learning Flywheel (Phases 3A–3D)

**Source Files**:
- `backend/app/agent/critic.py` (`audit_draft`, `_run_deterministic_checks`)
- `backend/app/agent/memory.py` (`retrieve_golden_examples`)
- `backend/app/api/golden_memory_api.py` (`/api/golden-examples`, `/api/golden-examples/capture-diff`)
- `backend/app/models/golden_memory.py` (`GoldenExample`)

```text
FUNCTION CRITIC_AUDIT_DRAFT(message_context, draft_body, policy_chunks)
    // 1. Deterministic Verification
    citation_check <- VERIFY_INLINE_CITATIONS(draft_body, policy_chunks)
    pii_tone_check <- SCAN_SSN_AND_PAYMENT_CARDS(draft_body)
    IF message_context.urgency == "critical" THEN
        RETURN AuditReport(grounding_score=0, hallucination_risk="High", requires_override=TRUE, verdict="fail")
    END IF

    // 2. Adversarial LLM Judge Pass (with deterministic fallback)
    llm_eval <- LLM_CRITIC_EVALUATE(message_context, policy_chunks, draft_body)
    grounding_score <- APPLY_SAFETY_CAPS(llm_eval.grounding_score, citation_check, pii_tone_check)
    requires_override <- (grounding_score < 70) OR (hallucination_risk == "High") OR pii_tone_check.pii_detected

    RETURN AuditReport(grounding_score, hallucination_risk, citation_check, pii_tone_check, requires_override)
END FUNCTION


FUNCTION ACTIVE_LEARNING_CAPTURE_DIFF(draft_id, original_draft, edited_draft, correction_tag, user)
    semantic_diff <- UNIFIED_DIFF(original_draft, edited_draft)
    embedding <- EMBED_ALL_MINILM_L6_V2(category + subject + correction_tag + edited_draft)
    golden_row <- PERSIST GoldenExample(
        original_draft, edited_draft, semantic_diff,
        correction_tag, embedding, verified_by=user.id, is_active=TRUE
    )
    RECORD AuditLog(action="golden_example.captured_from_draft", entity_id=golden_row.id)
    RETURN golden_row
END FUNCTION
```
