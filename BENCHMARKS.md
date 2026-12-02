# AURA — Performance Benchmarks & Evidence (Phase 4)

Measured using `pytest-benchmark` (4.0.0) and `time.perf_counter()` against `backend/tests/test_benchmarks.py` on Windows (Python 3.13.7, CPU-only `all-MiniLM-L6-v2`).

## Summary of Measured Results

| Benchmark | Target (`DEC-009` / Spec Sec 10) | Measured Result | Status |
|---|---|---|---|
| **Layer 1 Pre-filter (`run_prefilter`)** | `< 10 ms` | **8.34 µs** mean (`0.0083 ms`, median `8.30 µs`, 12,971 rounds, 119.8 Kops/s) | ✅ Pass |
| **Critic Deterministic Checks (`_run_deterministic_checks`)** | `< 10 ms` | **14.91 µs** mean (`0.0149 ms`, median `14.70 µs`, 15,798 rounds, 67.1 Kops/s) | ✅ Pass |
| **Golden Memory Semantic Diff (`compute_semantic_diff`)** | `< 10 ms` | **18.73 µs** mean (`0.0187 ms`, median `18.40 µs`, 12,392 rounds, 53.4 Kops/s) | ✅ Pass |
| **Warm Embedding Inference (`all-MiniLM-L6-v2`, 384-dim CPU)** | `< 200 ms` total RAG budget | **10.46 ms** average (5 sequential queries after singleton load) | ✅ Pass |
| **DB-Backed pgvector Top-3 & 30-Day Sentiment `EXPLAIN ANALYZE`** | `< 200 ms` / indexed scan | Skipped in offline run (PostgreSQL container not running) | ⏭️ Run when DB is up |

## How to Re-Run Full Benchmarks (Including PostgreSQL / pgvector)

```powershell
# 1. Start PostgreSQL + Redis
docker compose -f docker-compose.dev.yml up -d

# 2. Apply migrations and seed KB
cd backend
.\.venv\Scripts\Activate.ps1
alembic upgrade head
python scripts/seed.py
python scripts/seed_kb.py

# 3. Execute benchmark suite
pytest tests/test_benchmarks.py -v -s
```

## OpenAPI Specification Evidence

Generated via `backend/scripts/export_openapi.py` into [backend/openapi.json](backend/openapi.json):
- **OpenAPI Version:** `3.1.0`
- **Paths:** `30`
- **Operations:** `31`
