"""Entente for Python: the protocol's models, its rules, and a client for a
hub's MCP binding.

    from entente import EntenteClient, EntenteError, tasks_in
    from entente.rules import judge, expand
    from entente import models
"""

from . import models, rules
from .client import EntenteClient, InboxItem, speaks, tasks_in
from .errors import ERROR_CODES, ERROR_NAMES, EntenteError
from .rules import TermsError, data_allowed, data_problem, decision_problem, expand, judge, parse_ask_list, parse_data_list
from .version import ENTENTE_VERSION

__all__ = [
    "ENTENTE_VERSION",
    "ERROR_CODES",
    "ERROR_NAMES",
    "EntenteClient",
    "EntenteError",
    "InboxItem",
    "TermsError",
    "data_allowed",
    "data_problem",
    "decision_problem",
    "expand",
    "judge",
    "models",
    "parse_ask_list",
    "parse_data_list",
    "rules",
    "speaks",
    "tasks_in",
]
