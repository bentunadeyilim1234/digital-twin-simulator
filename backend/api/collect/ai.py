"""Thin gateway to any OpenAI-compatible /chat/completions API (e.g. NVIDIA integrate.api.nvidia.com/v1).

Configured only through AI_BASE_URL, AI_API_KEY and AI_MODEL. When any is missing, AI features are
off and the rest of the application works unchanged.
"""

from __future__ import annotations

import json
import os
import re
import urllib.request
from typing import Any

TIMEOUT = 45


class AIError(RuntimeError):
    pass


def configured() -> bool:
    return all(os.environ.get(k) for k in ("AI_BASE_URL", "AI_API_KEY", "AI_MODEL"))


def chat(system: str, user: str, max_tokens: int = 700) -> str:
    if not configured():
        raise AIError("AI is not configured")
    body = {"model": os.environ["AI_MODEL"], "temperature": 0, "max_tokens": max_tokens,
            "messages": [{"role": "system", "content": system}, {"role": "user", "content": user}]}
    req = urllib.request.Request(os.environ["AI_BASE_URL"].rstrip("/") + "/chat/completions", data=json.dumps(body).encode(),
                                 headers={"Content-Type": "application/json", "Authorization": f"Bearer {os.environ['AI_API_KEY']}"})
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT) as r:  # noqa: S310 (operator-configured URL)
            data = json.loads(r.read(2_000_000))
        return str(data["choices"][0]["message"]["content"] or "")
    except Exception as e:  # network, HTTP, malformed body
        raise AIError(f"AI request failed ({type(e).__name__})") from e


def parse_json(text: str) -> Any:
    """First JSON object in a reply (models often wrap it in ``` fences or prose)."""
    text = re.sub(r"<think>.*?</think>", "", text, flags=re.S)
    m = re.search(r"\{.*\}", text, flags=re.S)
    if not m:
        raise AIError("AI reply contained no JSON object")
    try:
        return json.loads(m.group(0))
    except json.JSONDecodeError as e:
        raise AIError("AI reply was not valid JSON") from e
