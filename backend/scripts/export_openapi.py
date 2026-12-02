"""
Export AURA's FastAPI OpenAPI schema to backend/openapi.json.

Usage (from backend/ directory):
    python scripts/export_openapi.py
"""
from __future__ import annotations

import json
from pathlib import Path
import sys

# Ensure backend/ is on sys.path when invoked as `python scripts/export_openapi.py`
_BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(_BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(_BACKEND_DIR))

from app.main import app  # noqa: E402


def main() -> None:
    schema = app.openapi()
    output_path = _BACKEND_DIR / "openapi.json"
    output_path.write_text(json.dumps(schema, indent=2), encoding="utf-8")

    paths = schema.get("paths", {})
    endpoint_count = sum(len(methods) for methods in paths.values())
    print(
        f"Exported OpenAPI {schema.get('openapi')} spec to {output_path} "
        f"({len(paths)} paths, {endpoint_count} operations)."
    )


if __name__ == "__main__":
    main()
