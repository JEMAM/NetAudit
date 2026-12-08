from __future__ import annotations

import re
from typing import Any

SECRET_KEY_PARTS = (
    "password",
    "passwd",
    "secret",
    "community",
    "passphrase",
    "token",
    "api_key",
    "pre-shared-key",
)

_INLINE_SECRET_RE = re.compile(
    r'(?i)(password|passwd|secret|community|passphrase|pre-shared-key|token|api[_-]?key)\s*(=|:)\s*("[^"]*"|\'[^\']*\'|[^\s,;]+)'
)


def mask_text(text: str) -> str:
    return _INLINE_SECRET_RE.sub(r"\1\2***MASKED***", text)


def mask_data(value: Any) -> Any:
    if isinstance(value, dict):
        masked: dict[str, Any] = {}
        for k, v in value.items():
            kl = str(k).lower()
            is_secret_key = any(part in kl for part in SECRET_KEY_PARTS) or kl == "key"
            if is_secret_key and isinstance(v, str):
                masked[k] = "***MASKED***" if v != "" else ""
            else:
                masked[k] = mask_data(v)
        return masked
    if isinstance(value, list):
        return [mask_data(item) for item in value]
    if isinstance(value, str):
        return mask_text(value)
    return value
