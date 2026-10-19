# Understand-Anything Knowledge Graph Guide for AURA

This guide explains how to use the **Understand-Anything** knowledge graph, launch the interactive web dashboard, and keep the graph updated as the codebase evolves with new features and code changes.

---

## 1. What Was Generated?

The codebase analysis generated the `.ua/` data directory at the project root containing:

- [`.ua/knowledge-graph.json`](file:///d:/Code/EDAI%20Email/.ua/knowledge-graph.json) — Complete graph containing **289 nodes** (files, functions, classes, services, docs, configs), **570 edges** (imports, calls, contains, documents, deploys, tested_by), **8 architectural layers**, and a **12-step guided tour**.
- [`.ua/fingerprints.json`](file:///d:/Code/EDAI%20Email/.ua/fingerprints.json) — AST structural fingerprints for all 105 files at commit `eb7dcec738ceda4a67edda323f47a52184870edb`. Used for fast deterministic incremental updates.
- [`.ua/meta.json`](file:///d:/Code/EDAI%20Email/.ua/meta.json) — Analysis metadata (commit hash, timestamps, analyzed file counts).
- [`.ua/config.json`](file:///d:/Code/EDAI%20Email/.ua/config.json) — Persistent project settings (`outputLanguage: "en"`, auto-update preferences).
- [`.ua/.understandignore`](file:///d:/Code/EDAI%20Email/.ua/.understandignore) — Project ignore rules for excluding files from analysis.

---

## 2. Opening the Interactive Dashboard

The dashboard visualizes the entire architecture with interactive node graphs, dependency flows, architectural layers, and an interactive step-by-step guided tour.

### Option A: From Antigravity Assistant Chat (Recommended)
Ask the assistant or run:
```text
/understand-dashboard
```

### Option B: From the Terminal (PowerShell)
You can launch the dashboard dev server manually at any time using:

```powershell
# Set the project directory and an access token
$env:GRAPH_DIR = "d:\Code\EDAI Email"
$env:UNDERSTAND_ACCESS_TOKEN = "aura-analysis-token"

# Launch the dashboard server
pnpm --dir "$HOME\.understand-anything-plugin\packages\dashboard" dev --host 127.0.0.1
```

Once running, open your web browser to:
```
http://127.0.0.1:5173/?token=aura-analysis-token
```

> [!IMPORTANT]
> **Access Token Required:** The `?token=...` query parameter in the URL is required for security. Without it, the dashboard token gate blocks access to prevent unauthorized local processes from reading your source code or graph data.

---

## 3. Updating the Graph After Making Code Changes

When you add new endpoints, models, agents, tools, or frontend views, you do not need to re-scan the entire project from scratch. Understand-Anything supports **fast incremental reconciliation**.

### Automatic Incremental Update
After making code changes and committing them in git:

```powershell
git commit -m "feat: added new email classifier tool"
```

In the assistant chat, simply say:
```text
Run /understand to update the knowledge graph with the new changes.
```

### How Incremental Updating Works
1. **Diff Reconciliation:** The system runs `git diff` against the last analyzed commit recorded in [`.ua/meta.json`](file:///d:/Code/EDAI%20Email/.ua/meta.json).
2. **Fingerprint Comparison:** Tree-sitter AST fingerprints are compared against [`.ua/fingerprints.json`](file:///d:/Code/EDAI%20Email/.ua/fingerprints.json).
   - **Cosmetic changes** (comments, formatting, whitespace) are updated in zero tokens without re-analysis.
   - **Structural changes** (new/renamed/deleted functions, classes, imports) are isolated and re-analyzed.
   - **Deleted files** are cleanly removed along with their dangling edges.
3. **Layer & Tour Preservation:** Surviving layer assignments and tour steps are preserved, automatically attaching new nodes based on connectivity and directory depth.
4. **Baseline Advancement:** A new commit hash and updated fingerprints are written to [`.ua/meta.json`](file:///d:/Code/EDAI%20Email/.ua/meta.json).

---

## 4. Useful `/understand` Commands & Options

| Command | Purpose |
|---|---|
| `/understand` | Runs incremental update if an existing graph exists; runs full analysis if none exists. |
| `/understand --full` | Forces a complete rebuild of the entire graph from scratch, ignoring previous caches. |
| `/understand --auto-update` | Enables automatic knowledge graph updates on every git commit. |
| `/understand --no-auto-update` | Disables automatic updates on git commit. |
| `/understand --exclude "tests/*,docs/*"` | Excludes specific glob patterns from analysis on top of `.understandignore`. |
| `/understand --review` | Runs the full LLM graph reviewer on the existing graph to check edge consistency. |
| `/understand-dashboard` | Starts the interactive web dashboard viewer. |

---

## 5. Customizing Exclusions (`.understandignore`)

To permanently exclude specific files or directories (such as benchmarks, temporary fixtures, or documentation):

1. Open [`.ua/.understandignore`](file:///d:/Code/EDAI%20Email/.ua/.understandignore).
2. Add glob patterns (uses standard `.gitignore` syntax), for example:
   ```text
   # Exclude specific scratch scripts
   backend/scripts/temp_*
   
   # Exclude benchmarks
   .benchmarks/
   ```
3. Run `/understand` to apply the updated exclusions. Any previously analyzed files matching the new rules will be removed from the graph automatically.
