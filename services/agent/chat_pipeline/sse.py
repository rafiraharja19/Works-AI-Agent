"""Format frame SSE chat (Phase 266)."""

import json


def _sse(payload: dict) -> str:
    return f"data: {json.dumps(payload, ensure_ascii=False)}\n\n"
