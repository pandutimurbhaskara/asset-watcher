from __future__ import annotations

import json
from pathlib import Path
import sys

BACKEND_ROOT = Path(__file__).resolve().parent.parent
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.main import create_app


def main() -> None:
    app = create_app()
    schema = app.openapi()
    output_path = BACKEND_ROOT / "openapi.json"
    output_path.write_text(json.dumps(schema, indent=2) + "\n", encoding="utf-8")
    print(f"Exported OpenAPI schema ({schema.get('openapi')}) to {output_path}")


if __name__ == "__main__":
    main()
