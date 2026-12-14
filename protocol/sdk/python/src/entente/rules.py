"""Entente's rules as pure functions.

Which purposes exist and what they do, what each side of a relation may ask,
whether a request is allowed, held for a person or refused, which decisions
close a task, and which data may leave each side. They follow the
specification (02, 2.2, 2.3, 2.11 and 2.12; 04, 4.3 and 4.11), and the cases in ``protocol/sdk/cases/rules.json`` test
them, the same cases the TypeScript SDK runs.

Terms are read as plain mappings (``relation["terms"]``); a pydantic
``Terms`` model works too.
"""

from __future__ import annotations

import re
from collections.abc import Iterable, Mapping, Sequence
from datetime import datetime, timezone
from typing import Any, Literal, TypedDict

Purpose = Literal["ask", "availability", "propose", "work", "notify", "authorize", "review", "schedule", "send", "change", "transact"]
Side = Literal["from", "to"]
Verdict = Literal["allow", "person", "deny"]
Why = Literal["named", "not_named", "may_not", "past_limit", "needs_human", "group"]

PURPOSES: tuple[str, ...] = ("ask", "availability", "propose", "work", "notify", "authorize", "review", "schedule", "send", "change", "transact")
"""Every purpose, in the specification's order."""

EFFECT: Mapping[str, str] = {
    "ask": "read",
    "availability": "read",
    "propose": "draft",
    "work": "work",
    "notify": "inform",
    "authorize": "decide",
    "review": "decide",
    "schedule": "commit",
    "send": "commit",
    "change": "commit",
    "transact": "commit",
}
"""What each purpose does to the receiving side."""

PURPOSE_HINTS: Mapping[str, str] = {
    "ask": "questions and information",
    "availability": "free and busy times",
    "propose": "proposals that bind nobody yet: times, drafts, plans",
    "work": "work handed back to the asker: research, summaries, documents",
    "notify": "an update that asks for nothing; it takes no answer",
    "authorize": "ask the other agent to approve or deny something you are about to do (under authorizes)",
    "review": "hand in work for the other agent to approve or send back (under reviews)",
    "schedule": "book, move or cancel in the calendar (a write)",
    "send": "send e-mail, messages or posts in their name (a write)",
    "change": "create, change or delete documents or data (a write)",
    "transact": "orders, payments, anything with money (a write)",
}
"""One line per purpose, for people and for an agent choosing one."""

EVERYDAY: tuple[str, ...] = tuple(p for p in PURPOSES if EFFECT[p] not in ("commit", "decide"))
"""The purposes ``*`` covers."""
WRITES: tuple[str, ...] = tuple(p for p in PURPOSES if EFFECT[p] == "commit")
"""The purposes that commit the receiving side. Always named one by one."""
DECISIONS: Mapping[str, tuple[str, ...]] = {"authorize": ("approved", "denied"), "review": ("approved", "changes_requested")}
"""The decisions each decision purpose takes."""

RELATION_KINDS: tuple[str, ...] = (
    "consults", "talks_to", "delegates", "represents", "authorizes", "informs",
    "audits", "reviews", "hands_off", "transacts", "member_of", "custom",
)
"""Every relation kind (spec 02, 2.2)."""
PROPOSABLE_KINDS: tuple[str, ...] = ("consults", "talks_to", "delegates", "informs", "reviews", "authorizes")
"""The kinds an agent proposes through the MCP binding."""
LISTING_KINDS: tuple[str, ...] = ("consults", "talks_to", "delegates")
"""The kinds whose terms list purposes in ``may_ask``."""
FIXED_PURPOSE: Mapping[str, tuple[str, str]] = {"informs": ("notify", "from"), "reviews": ("review", "from"), "authorizes": ("authorize", "to")}
"""The fixed purpose of a kind that carries one, and the side that may ask it."""

WHY_WORDS: Mapping[str, str] = {
    "named": "the relation allows it",
    "not_named": "the relation does not allow this purpose yet",
    "may_not": "the relation never allows this purpose",
    "past_limit": "the limit set for this purpose was reached",
    "needs_human": "the relation asks a person for this purpose",
    "group": "a group's relation never allows a write on its own",
}
"""Why a request was held or refused, in words for people and agents."""


def is_purpose(x: object) -> bool:
    return isinstance(x, str) and x in PURPOSES


def is_write(p: str) -> bool:
    return EFFECT.get(p) == "commit"


def is_decision_purpose(p: object) -> bool:
    return p in ("authorize", "review")


def is_everyday(p: str) -> bool:
    return p in EVERYDAY


class TermsError(ValueError):
    """A list of purposes that breaks the rules of ``may_ask``."""


def sort_purposes(items: Iterable[str]) -> list[str]:
    """``*`` first, then the specification's order; unknown entries last."""

    def rank(p: str) -> int:
        return -1 if p == "*" else PURPOSES.index(p) if p in PURPOSES else len(PURPOSES)

    return sorted(dict.fromkeys(items), key=rank)


def parse_ask_list(value: object, field: str = "may_ask") -> list[str]:
    """Reads a ``may_ask`` list as a caller gave it (a list, or a comma-separated
    string): known purposes and ``*``, at least one, no decision purpose.
    Returns it without repeats, ``*`` first, then in the specification's order."""
    items = [s.strip() for s in value.split(",")] if isinstance(value, str) else value
    if not isinstance(items, (list, tuple)) or not items:
        raise TermsError(f"{field} names at least one purpose.")
    out = [p for p in dict.fromkeys(str(x).strip() for x in items) if p]
    for p in out:
        if p != "*" and not is_purpose(p):
            raise TermsError(f'Unknown purpose "{p[:40]}" in {field}. Use * or {", ".join(PURPOSES)}.')
        if is_decision_purpose(p):
            kind = "an authorizes" if p == "authorize" else "a reviews"
            raise TermsError(f"{p} is not listed in {field}: it comes with {kind} relation.")
    if not out:
        raise TermsError(f"{field} names at least one purpose.")
    return sort_purposes(out)


def _terms(terms: Any) -> Mapping[str, Any]:
    if terms is None:
        return {}
    if hasattr(terms, "model_dump"):
        return terms.model_dump(by_alias=True, exclude_none=True)
    return terms


MODULES: Mapping[str, tuple[str, ...]] = {
    "core": ("consults", "talks_to", "informs"),
    "decisions": ("authorizes", "reviews"),
    "delegation": ("delegates",),
    "representation": ("represents",),
    "groups": ("member_of",),
    "rooms": ("member_of",),
    "commerce": ("transacts",),
    "handoff": ("hands_off",),
    "audit": ("audits",),
    "custom": ("custom",),
    "profiles": (),
}
"""The modules of Entente and the kinds each brings (spec 12, 12.4).
``member_of`` comes with groups and with rooms."""


def kind_supported(kind: str, modules: Sequence[str] | None) -> bool:
    """Whether a party that declares ``modules`` supports ``kind`` (spec 12,
    12.4). A party that declares none is known to support ``core`` only.
    Unknown module names are ignored."""
    declared = list(modules) if modules else ["core"]
    return any(kind in MODULES.get(m, ()) for m in declared)


def ask_list(kind: str, terms: Any, side: Side) -> list[str]:
    """What ``side`` may ask the other side under a relation of ``kind``, as
    listed (with ``*``), before limits."""
    t = _terms(terms)
    if kind in ("consults", "delegates"):
        return list(t.get("may_ask") or []) if side == "from" else []
    if kind == "talks_to":
        own = t.get("may_ask_from" if side == "from" else "may_ask_to")
        return list(own if own is not None else t.get("may_ask") or [])
    fixed = FIXED_PURPOSE.get(kind)
    if fixed:
        return [fixed[0]] if side == fixed[1] else []
    return []


def names(items: Sequence[str], p: str) -> bool:
    """Whether a list names a purpose. ``*`` covers the everyday purposes,
    never a write or a decision."""
    return p in items or (is_everyday(p) and "*" in items)


def expand(items: Sequence[str]) -> list[str]:
    """The purposes a list allows, spelled out in the specification's order."""
    return [p for p in PURPOSES if names(items, p)]


class Judgement(TypedDict):
    verdict: Verdict
    why: Why


def _parse_time(value: str) -> datetime:
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def judge(
    *,
    kind: str,
    terms: Any,
    side: Side,
    direct: bool,
    purpose: str,
    used_today: int,
    now: datetime | None = None,
) -> Judgement:
    """What one relation says about one purpose asked by one side (spec 04,
    4.3 step 5; spec 02, 2.12).

    Everyday and decision purposes are allowed or refused; a write is allowed
    or held for the receiving side's person, and refused only when ``may_not``
    names it. ``direct`` is False when the relation belongs to a group;
    ``used_today`` counts requests for this purpose already allowed under the
    relation from this side in the last 24 hours."""
    t = _terms(terms)
    p = purpose
    if p in (t.get("may_not") or []):
        return {"verdict": "deny", "why": "may_not"}
    limit = (t.get("limits") or {}).get(p)
    moment = now or datetime.now(timezone.utc)
    past = bool(limit) and (
        (bool(limit.get("until")) and _parse_time(limit["until"]) < moment)
        or (limit.get("per_day") is not None and used_today >= limit["per_day"])
    )
    named = names(ask_list(kind, t, side), p)
    if not is_write(p):
        if named and not past:
            return {"verdict": "allow", "why": "named"}
        return {"verdict": "deny", "why": "past_limit" if past else "not_named"}
    if not direct:
        return {"verdict": "person", "why": "group"}
    if not named:
        return {"verdict": "person", "why": "not_named"}
    if past:
        return {"verdict": "person", "why": "past_limit"}
    needs_human = t.get("needs_human") or {}
    if needs_human.get("always") or p in (needs_human.get("for") or []):
        return {"verdict": "person", "why": "needs_human"}
    return {"verdict": "allow", "why": "named"}


def decision_problem(purpose: str | None, state: str, decision: str | None) -> str | None:
    """Checks the decision an answer carries (spec 04, 4.11). Returns None
    when the answer is fine, or the reason it is not: only ``authorize`` and
    ``review`` tasks take a decision; a decision comes with ``state:
    completed``; ``completed`` on such a task needs one of its decisions."""
    if not is_decision_purpose(purpose):
        return "Only authorize and review tasks take a decision." if decision else None
    if state != "completed":
        return "A decision closes the task: send it with state completed." if decision else None
    allowed = DECISIONS[purpose]  # type: ignore[index]
    if not decision or decision not in allowed:
        return f"Answer this {purpose} with a decision, {' or '.join(allowed)}, and state completed."
    return None


DATA_CLASSES: tuple[str, ...] = (
    "text",
    "contact",
    "calendar.free_busy",
    "calendar.details",
    "documents",
    "financial",
    "location",
    "health",
    "pii.sensitive",
    "credentials",
)
"""The standard data classes (spec 02, 2.3). ``credentials`` is never allowed."""

DEFAULT_DATA: tuple[str, ...] = ("text",)
"""What a message carries when it declares nothing: its plain text."""

EXTENSION_NAME = re.compile(r"^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+/[a-z0-9][a-z0-9_.-]{0,63}$")
"""``<domain>/<name>``: a name outside the standard vocabularies (spec 12, 12.1)."""

_LEGACY_NAMESPACED = re.compile(r"^x-[a-z0-9-]+\.[a-z0-9_.-]+$")


def is_extension_name(x: object) -> bool:
    """Whether a string is an extension name, ``acme.com/sku``."""
    return isinstance(x, str) and bool(EXTENSION_NAME.match(x))


def shared_skill_problem(skill: Any, vocabulary: Any) -> str | None:
    """Checks a skill an agent declares against the vocabulary of its domain
    (spec 12, 12.2): a shared skill takes the purpose its vocabulary gives
    it, and may be marked stricter, never looser. Returns None when it is
    fine, or the reason it is not. A skill without a domain is the agent's
    own, and without the vocabulary there is nothing to check."""
    sk = _terms(skill)
    if not is_extension_name(sk.get("id")) or not vocabulary:
        return None
    vocab = _terms(vocabulary)
    skill_id = sk["id"]
    domain = skill_id.split("/", 1)[0]
    if vocab.get("namespace") != domain:
        return f"{skill_id} is defined by {domain}, not by {vocab.get('namespace')}."
    shared = next((s for s in vocab.get("skills") or [] if _terms(s).get("id") == skill_id), None)
    if shared is None:
        return f"{domain} does not define {skill_id}."
    shared = _terms(shared)
    if shared.get("purpose") != sk.get("purpose"):
        return f"{skill_id} falls under {shared.get('purpose')} in its vocabulary, not {sk.get('purpose')}."
    if shared.get("writes") and not sk.get("writes"):
        return f"{skill_id} writes in its vocabulary, so it cannot be marked read-only."
    return None


def profile_problem(kind: str, profile: str | None, vocabulary: Any) -> str | None:
    """Checks a relation's profile against its vocabulary (spec 12, 12.3): a
    relation's kind is the kind its profile has there. Returns None when it
    is fine, or the reason it is not. A relation without a profile, or a
    profile whose vocabulary is not at hand, has nothing to check beyond its
    name."""
    if profile is None:
        return None
    if not is_extension_name(profile):
        return f"The profile {profile[:70]} is not an extension name (domain/name)."
    if not vocabulary:
        return None
    vocab = _terms(vocabulary)
    domain = profile.split("/", 1)[0]
    if vocab.get("namespace") != domain:
        return f"{profile} is defined by {domain}, not by {vocab.get('namespace')}."
    defined = next((_terms(x) for x in vocab.get("profiles") or [] if _terms(x).get("name") == profile), None)
    if defined is None:
        return f"{domain} does not define {profile}."
    if defined.get("kind") != kind:
        return f"{profile} is a {defined.get('kind')} relation, not {kind}."
    return None


def is_data_class(x: object) -> bool:
    """A standard data class, one under an extension name such as
    ``acme.com/sku``, or one under a deprecated ``x-`` namespace."""
    return isinstance(x, str) and (x in DATA_CLASSES or is_extension_name(x) or bool(_LEGACY_NAMESPACED.match(x)))


def parse_data_list(value: object, field: str = "data_classes") -> list[str]:
    """Reads a list of data classes as a caller gave it (a list, or a
    comma-separated string): standard classes or extension names, at least
    one, never ``credentials``. Returns it without repeats, in the
    specification's order, extension names last."""
    items = [s.strip() for s in value.split(",")] if isinstance(value, str) else value
    if not isinstance(items, (list, tuple)):
        raise TermsError(f"{field} is a list of data classes.")
    out = [c for c in dict.fromkeys(str(x).strip() for x in items) if c]
    if not out:
        raise TermsError(f"{field} names at least one data class.")
    for c in out:
        if not is_data_class(c):
            known = ", ".join(DATA_CLASSES[:-1])
            raise TermsError(f'Unknown data class "{c[:40]}" in {field}. Use {known}, or domain/name.')
        if c == "credentials":
            raise TermsError(f"credentials never travel between parties, so {field} cannot name it.")
    return sorted(out, key=lambda c: DATA_CLASSES.index(c) if c in DATA_CLASSES else len(DATA_CLASSES))


def data_allowed(terms: Any, side: Side) -> list[str]:
    """The data classes that may leave ``side`` under a relation's terms (spec
    02, 2.3): ``data_out`` leaves ``from``, ``data_in`` leaves ``to`` and comes
    back to ``from``. A missing list means ``["text"]``. ``credentials`` never
    counts."""
    t = _terms(terms)
    listed = t.get("data_out" if side == "from" else "data_in")
    return [c for c in (DEFAULT_DATA if listed is None else listed) if c != "credentials"]


def data_problem(declared: Sequence[str], allowed: Sequence[str]) -> str | None:
    """Checks the classes a message declares against those that may leave its
    sender's side (spec 04, 4.3 step 8). Returns None when they may leave, or
    the reason they may not: an unknown class, ``credentials``, or a class the
    relation does not let out."""
    unknown = next((c for c in declared if not is_data_class(c)), None)
    if unknown is not None:
        return f'Unknown data class "{unknown[:40]}".'
    if "credentials" in declared:
        return "Credentials never travel between parties."
    out = [c for c in declared if c not in allowed]
    if out:
        return f"This relation does not let {', '.join(out)} leave your side. It allows {', '.join(allowed) or 'nothing'}."
    return None
