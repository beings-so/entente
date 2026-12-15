"""Entente's errors (spec 04, 4.10) and the exception a refused tool call raises."""

from __future__ import annotations

from collections.abc import Mapping
from typing import Any

ERROR_CODES: Mapping[str, int] = {
    "RelationRequired": -32060,
    "RelationNotFound": -32061,
    "RelationNotActive": -32062,
    "ActionNotAllowed": -32063,
    "DataClassNotAllowed": -32064,
    "OutsideHours": -32065,
    "RateLimited": -32066,
    "OriginInvalid": -32067,
    "SignatureInvalid": -32068,
    "HopLimitExceeded": -32069,
    "AssuranceTooLow": -32070,
    "VersionConflict": -32071,
    "IntroductionInvalid": -32072,
    "ModeNotAllowed": -32073,
    "ProposalRefused": -32074,
    "Undeliverable": -32075,
    "VersionUnsupported": -32076,
    "KindUnsupported": -32077,
}
"""Entente's error codes by name."""

ERROR_NAMES: Mapping[int, str] = {code: name for name, code in ERROR_CODES.items()}
"""Entente's error names by code."""


class EntenteError(Exception):
    """A hub refused a tool call.

    ``name`` and ``code`` are set when the refusal is one of Entente's
    errors: act on ``name``. ``reason`` is the hub's short machine-readable
    reason; ``message`` is in plain words, for people. ``body`` is the whole
    refusal, with any fields the hub added.
    """

    def __init__(self, tool: str, body: Mapping[str, Any]):
        self.tool = tool
        self.body = dict(body)
        self.reason: str = str(body.get("error", "unknown"))
        self.message: str = str(body.get("message") or self.reason or "The hub refused the call.")
        code = body.get("code")
        name = body.get("name")
        self.code: int | None = code if isinstance(code, int) else ERROR_CODES.get(name) if isinstance(name, str) else None
        self.name: str | None = name if isinstance(name, str) else ERROR_NAMES.get(code) if isinstance(code, int) else None
        super().__init__(self.message)

    def __repr__(self) -> str:
        return f"EntenteError(tool={self.tool!r}, name={self.name!r}, reason={self.reason!r})"
