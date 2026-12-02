# AURA — Agentic CRM Intelligence Platform

> Supervised, RAG-grounded email triage with a Dual-Agent Critic & Golden Memory Active Learning Flywheel for B2B support inboxes.
> **Synthetic demo data only. No real customer or PII data.**

![Phase](https://img.shields.io/badge/phases-0--4%20complete-green)
[![OpenAPI](https://img.shields.io/badge/OpenAPI-3.1.0-blue)](backend/openapi.json)

## Overview

AURA is a locally-deployed AI email operations platform built for **Nexus Software Inc.** (fictional B2B SaaS) that:
- Ingests and threads synthetic B2B support emails with idempotent deduplication and 3-tier thread linking
- Filters spam and enforces urgency overrides via a deterministic Layer 1 pre-filter (`< 10 ms`)
- Classifies risk, urgency, intent, and sentiment via DeepSeek V4 Flash 0731 (OpenRouter) with strict precedence rules
- Retrieves relevant internal policies via RAG with pgvector cosine search (`all-MiniLM-L6-v2`, 384-dim)
- Runs a supervised ReAct agent loop (max 4 tool calls) with dynamic **Golden Memory** few-shot injection
- Audits every generated draft via an **Adversarial Critic / Judge** (`grounding_score` 0–100%, hallucination risk, citation & PII/tone checks)
- Enforces human-in-the-loop governance: soft-lock on low-grounding/high-risk drafts, visual diff capture into **Golden Memory**, and an absolute hard block preventing any draft or outbound send on `critical` incidents

**Every outbound action requires Operator approval. Critical items never produce a reply.**

## Architecture

```mermaid
flowchart LR
    Ingest["POST /api/ingest\n(Sanitize, Dedup, Thread)"] --> ARQ["Redis + ARQ Worker"]
    ARQ --> L1["Layer 1 Pre-filter\n(Deterministic Rules)"]
    L1 --> L2["Layer 2 LLM Classifier\n(Structured JSON)"]
    L2 --> ReAct["ReAct Agent Loop\n(Max 4 Tool Calls)"]
    GM[("Golden Memory\npgvector 384-dim")] -.->|"Top-2 Few-Shot\nCorrections"| ReAct
    KB[("Policy KB\n6 Docs / pgvector")] <-->|"Top-3 Chunks"| ReAct
    ReAct --> Draft["Draft Reply\n(Pending Approval)"]
    Draft --> Critic["Adversarial Critic\n(Grounding, Citations, PII)"]
    Critic --> UI["Thread Workspace UI\n(Audit Card + Soft-Lock)"]
    UI -->|"Operator Edit\n+ 1-Click Tag"| Diff["Visual Diff Modal"]
    Diff -->|"Capture"| GM
    UI -->|"Approve / Override"| Out["Simulated Outbound Send\n(Blocked on Critical)"]
```

## How to Run

### Prerequisites

- **Docker Desktop** (for PostgreSQL 16 + `pgvector` and Redis 7, or full-stack mode)
- **Python 3.12+** and **Node.js 20+** (for local dev mode)
- **OpenRouter API Key** ([openrouter.ai/keys](https://openrouter.ai/keys))

---

### Option A: Local Dev Mode (Docker DB/Redis + Python venv + Vite)

Recommended for development and debugging. See [dev.md](dev.md) for the complete step-by-step guide and Windows notes.

```powershell
# 1. Configure environment (from repo root)
copy .env.example .env
# Edit .env and set OPENROUTER_API_KEY and SECRET_KEY
# Generate a SECRET_KEY with: python -c "import secrets; print(secrets.token_hex(32))"

# 2. Start PostgreSQL (pgvector) + Redis
docker compose -f docker-compose.dev.yml up -d

# 3. Setup backend (from repo root)
cd backend
python -m venv .venv
.venv\Scripts\Activate.ps1       # Linux/macOS: source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head
python scripts/seed.py
python scripts/seed_kb.py

# 4. Start API server (Terminal 1, inside backend/ with venv active)
uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload

# 5. Start ARQ background worker (Terminal 2, inside backend/ with venv active)
arq app.worker.main.WorkerSettings

# 6. Start frontend (Terminal 3, from repo root)
cd frontend
npm install
npm run dev
```

---

### Option B: Full-Stack Docker Compose (All Services in Containers)

Runs PostgreSQL (`pgvector`), Redis, FastAPI backend, ARQ worker, and Nginx-served React frontend together.

```powershell
# 1. Configure environment (from repo root)
copy .env.example .env
# Edit .env and set OPENROUTER_API_KEY and SECRET_KEY

# 2. Build and start all 5 services
docker compose up --build -d

# 3. Apply DB migrations and seed demo data
docker compose exec backend alembic upgrade head
docker compose exec backend python scripts/seed.py
docker compose exec backend python scripts/seed_kb.py
```

### URLs & Ports

| Service | Local Dev Mode | Full-Stack Docker |
|---|---|---|
| **Frontend Dashboard** | `http://localhost:3000` (Vite) | `http://localhost:3000` (Nginx) |
| **Backend API** | `http://localhost:8000` | `http://localhost:8000` |
| **Swagger / OpenAPI Docs** | `http://localhost:8000/docs` | `http://localhost:8000/docs` |
| **PostgreSQL (pgvector)** | `localhost:5432` | `localhost:5432` |
| **Redis** | `localhost:6379` | `localhost:6379` |

- Exported OpenAPI 3.1.0 Spec: [backend/openapi.json](backend/openapi.json) (regenerate via `python backend/scripts/export_openapi.py`)

### Running Tests & Benchmarks

```powershell
cd backend
.venv\Scripts\Activate.ps1
pytest tests/ -v                     # full test suite (unit, critic/memory, scenarios, benchmarks)
pytest tests/test_critic_and_memory.py -v  # offline unit tests (no DB required)
pytest tests/test_benchmarks.py -v -s      # latency & pgvector benchmarks
```

### Stopping Services

```powershell
# Stop dev DB + Redis
docker compose -f docker-compose.dev.yml down

# Stop full-stack Docker Compose
docker compose down
```

## Demo Walkthrough

1. **Sign In**: Open `http://localhost:3000/login` and sign in as `operator@nexus.example` (`operator_password_2024`) or `supervisor@nexus.example` (`supervisor_password_2024`).
2. **Mission Control Inbox (`/inbox`)**:
   - Inspect triage queues (`security`, `legal_compliance`, `reputation_retention`, `support_operations`), urgency filters, and unclassified/review metrics.
   - Click **+ Compose Email** to submit a custom email (with optional immediate inline classification via `classify_now`) or **Scenario Replay** to inject built-in demo scenarios.
3. **Thread Workspace (`/threads/:threadId`)**:
   - Select any message to view its classification, sentiment score, and rationale.
   - Click **Dry run** to inspect the proposed ReAct trace without DB writes, or **Run agent** for live execution.
   - Inspect the **Compliance & Grounding Audit** card (`grounding_score`, `hallucination_risk`, citation checklist, PII/tone guard).
   - If Grounding Score `< 70%` or Hallucination Risk is `High`, the **approval soft-lock** requires either editing the draft or checking the explicit override confirmation.
   - Click **Edit**, revise the reply, and click **Save & Review Diff** to open the **Visual Text Diff Modal**. Select a 1-click failure taxonomy tag (`Policy Fix`, `Hallucination`, `Tone Adjustment`, `Missing Context`) to persist the correction to **Golden Memory**.
4. **Operations Queues (`/queues`)**: Review and resolve open **Escalations**, **Legal Flags** (supervisor-only), and **Tickets**, and inspect the full entity **Audit Log** timeline.
5. **Golden Memory (`/golden-memory`)**: Search, filter by category or failure tag, inspect original vs. operator-verified diffs, and toggle **Active / Retire** to control which corrections are injected into future ReAct agent runs.
6. **Analytics (`/analytics`)**: Filter across `7D / 14D / 30D / 90D`, cross-filter by category/queue/sender, inspect Critic/Golden Memory quality metrics, resolve at-risk accounts (`>= 3` consecutive classifications with `sentiment_score < -0.35`), and export CSV/JSON reports.

## Stack

| Layer | Technology |
|---|---|
| Backend | Python 3.12+, FastAPI, SQLAlchemy 2.0 async (`asyncpg`) |
| LLM | DeepSeek V4 Flash 0731 via OpenRouter (OpenAI-compatible) |
| Embeddings | `all-MiniLM-L6-v2` (local, CPU, 384-dim) |
| Database | PostgreSQL 16 + `pgvector` (`ivfflat` & `hnsw` cosine indexes) |
| Async Jobs | ARQ + Redis 7 |
| Frontend | React 18, TypeScript, Vite, TailwindCSS, Recharts, TanStack Query |

## Required Environment Variables

Copy `.env.example` to `.env` and configure:

| Variable | Required | Description |
|---|---|---|
| `DATABASE_URL` | Yes | PostgreSQL async connection string (`postgresql+asyncpg://...`) |
| `REDIS_URL` | Yes | Redis connection string (`redis://localhost:6379/0`) |
| `SECRET_KEY` | Yes | JWT signing key |
| `OPENROUTER_API_KEY` | Yes | OpenRouter API key |
| `LLM_MODEL` | Yes | Model ID (`deepseek/deepseek-v4-flash-0731`) |
| `SYNTHETIC_DATA_ONLY` | Yes | Must be `true` — guards against real PII |

## Seeded Demo Accounts

| Role | Email | Password | Capabilities |
|---|---|---|---|
| **Operator** | `operator@nexus.example` | `operator_password_2024` | Triage, dry-run/run agent, edit drafts, capture Golden Memory diffs, approve simulated sends |
| **Supervisor** | `supervisor@nexus.example` | `supervisor_password_2024` | All Operator actions + resolve High/Critical escalations, legal flags, and at-risk account status |

> Change default credentials and `SECRET_KEY` before any non-local deployment.

## Security Notes & Data Handling

- `SYNTHETIC_DATA_ONLY=true` is enforced before every external LLM API call.
- Real customer data and PII must never be ingested into this system.
- All secrets are outside source control (`.env` is gitignored).
- Role-based access (`operator` / `supervisor`) is enforced server-side on all protected endpoints.
- `.gitignore` excludes `.env`, `data/`, and any files matching `*_real_*`, `*_live_*`, or `*_production_*`.

## Project Documentation

- [PROJECT_FLOW_AND_ARCHITECTURE.md](PROJECT_FLOW_AND_ARCHITECTURE.md) — end-to-end architecture, ER diagram, & triage flow
- [AURA_Pipeline_Pseudocode.md](AURA_Pipeline_Pseudocode.md) — algorithm pseudocode mapped to backend modules
- [BENCHMARKS.md](BENCHMARKS.md) — Phase 4 performance benchmark targets & measured results
- [backend/openapi.json](backend/openapi.json) — exported OpenAPI 3.1.0 specification
- [decisions.md](decisions.md) — architectural decision log (`DEC-001` to `DEC-012`)
- [progress.md](progress.md) — session-by-session progress log
- [agent_context.md](agent_context.md) — quick reference for developers & AI agents
- [dev.md](dev.md) — detailed venv development setup guide
- [SPECIFICATION_SHEET.md](SPECIFICATION_SHEET.md) — full product specification

## Delivery Phases

| Phase | Status | Description |
|---|---|---|
| 0 — Foundation | ✅ Complete | Compose, DB, Auth, Fixtures, LLM adapter, seed scripts |
| 1 — Ingestion + Intelligence + RAG | ✅ Complete | Ingestion, pre-filter, classification, pgvector RAG, ARQ worker, inbox APIs |
| 2 — Agent + Tools + Scenarios | ✅ Complete | 6 tools, ReAct loop, dry-run, approval gate, 5 scenario acceptance tests |
| 3 — Web Enrichment & Production Dashboard | ✅ Complete | Web enrichment (6h cache, robots.txt), CRM/Analytics APIs, React UI |
| 3A — Backend Critic & Golden Memory | ✅ Complete | `golden_examples` schema + migration 002, `critic.py`, `golden_memory_api.py` |
| 3B — ReAct Memory & Audit Integration | ✅ Complete | pgvector few-shot retrieval in `react_loop.py` & `draft_reply.py`, `drafts.audit_report` |
| 3C — Workspace Audit Card & Diff Modal | ✅ Complete | Compliance & Grounding Audit card, soft-lock approval gate, visual diff modal |
| 3D — Golden Memory Dashboard (`/golden-memory`) | ✅ Complete | Searchable diff table, category/tag filters, active/retire toggles |
| 4 — Architecture Docs + Benchmarks | ✅ Complete | OpenAPI 3.1.0 export, `pytest-benchmark` suite, docs & Docker validation |
