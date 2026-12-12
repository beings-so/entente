"""A client for a hub's MCP binding (spec 06), typed with the schema's models."""

from __future__ import annotations

import json
from collections.abc import Mapping
from contextlib import AsyncExitStack
from typing import Any, TypeVar

from mcp import Client
from mcp.client.streamable_http import create_mcp_http_client, streamable_http_client
from mcp.types import Implementation
from pydantic import BaseModel

from . import models as m
from .errors import EntenteError
from .version import ENTENTE_VERSION

T = TypeVar("T", bound=BaseModel)

InboxItem = m.TaskItem | m.UpdateItem | m.AnswerItem | m.CheckItem | m.ProposalItem | m.RelationEventItem | m.OtherItem


class EntenteClient:
    """A typed client for a hub's MCP binding.

    Each method calls one tool and returns its output as the schema's
    pydantic model, or raises :class:`EntenteError` when the hub refuses.
    Use it as an async context manager::

        async with EntenteClient.connect("https://hub.example/mcp/agt_01", token=token) as hub:
            me = await hub.whoami()
            for task in tasks_in(await hub.inbox()):
                await hub.answer(task, "Done.")

    ``call(name, arguments)`` calls any tool and returns its raw output.
    """

    def __init__(self, mcp: Client, *, _http: Any = None):
        self.mcp = mcp
        self._http = _http
        self._stack: AsyncExitStack | None = None

    @classmethod
    def connect(
        cls,
        url: str,
        *,
        token: str | None = None,
        auth: Any = None,
        client_name: str = "entente-sdk",
        client_version: str = "0.1.0",
    ) -> EntenteClient:
        """A client for a hub over streamable HTTP, with a connection token or
        an ``httpx`` auth such as ``mcp.client.auth.OAuthClientProvider``.
        Nothing is sent until the client is entered with ``async with``."""
        if not token and auth is None:
            raise TypeError("Give a token or an auth.")
        http = create_mcp_http_client(headers={"Authorization": f"Bearer {token}"} if token else None, auth=auth)
        transport = streamable_http_client(url, http_client=http)
        mcp = Client(transport, client_info=Implementation(name=client_name, version=client_version))
        return cls(mcp, _http=http)

    async def __aenter__(self) -> EntenteClient:
        stack = AsyncExitStack()
        if self._http is not None:
            stack.push_async_callback(self._http.aclose)
        await stack.enter_async_context(self.mcp)
        self._stack = stack
        return self

    async def __aexit__(self, *exc: object) -> None:
        if self._stack is not None:
            stack, self._stack = self._stack, None
            await stack.aclose()

    async def call(self, name: str, arguments: Mapping[str, Any] | None = None) -> dict[str, Any]:
        """Calls a tool by name and returns its structured output as a dict."""
        args = {k: v for k, v in (arguments or {}).items() if v is not None}
        result = await self.mcp.call_tool(name, args)
        body = getattr(result, "structured_content", None)
        if body is None:
            body = _parse_text(result)
        if getattr(result, "is_error", False):
            raise EntenteError(name, body if isinstance(body, Mapping) else {"error": "unknown", "message": "The hub refused the call."})
        return dict(body or {})

    async def _typed(self, model: type[T], name: str, arguments: Mapping[str, Any] | None = None) -> T:
        return model.model_validate(await self.call(name, arguments))

    # Identity and discovery

    async def whoami(self) -> m.WhoamiOutput:
        return await self._typed(m.WhoamiOutput, "whoami")

    async def find_agents(self, query: str | None = None, *, limit: int | None = None, cursor: str | None = None) -> m.FindAgentsOutput:
        return await self._typed(m.FindAgentsOutput, "find_agents", {"query": query, "limit": limit, "cursor": cursor})

    async def get_agent(self, agent: str) -> m.DirectoryCard:
        return m.DirectoryCard.model_validate(await self.call("get_agent", {"agent": agent}))

    # Relations

    async def list_relations(self, **filters: Any) -> m.ListRelationsOutput:
        return await self._typed(m.ListRelationsOutput, "list_relations", filters)

    async def propose_relation(self, to: str, kind: str, **fields: Any) -> m.ProposeRelationOutput | m.PendingOwnerOutput:
        out = await self.call("propose_relation", {"to": to, "kind": kind, **fields})
        return m.PendingOwnerOutput.model_validate(out) if out.get("state") == "pending_owner" else m.ProposeRelationOutput.model_validate(out)

    async def update_relation(self, relation: str, action: str, **fields: Any) -> m.UpdateRelationOutput | m.PendingOwnerOutput:
        out = await self.call("update_relation", {"relation": relation, "action": action, **fields})
        return m.PendingOwnerOutput.model_validate(out) if out.get("state") == "pending_owner" else m.UpdateRelationOutput.model_validate(out)

    # Messages and tasks

    async def send_message(
        self,
        text: str,
        *,
        to: str | None = None,
        task_id: str | None = None,
        purpose: str | None = None,
        data_classes: list[str] | None = None,
        **fields: Any,
    ) -> m.SendMessageOutput:
        args = {"to": to, "task_id": task_id, "text": text, "purpose": purpose, "data_classes": data_classes, **fields}
        return await self._typed(m.SendMessageOutput, "send_message", args)

    async def check_inbox(self, *, cursor: str | None = None, limit: int | None = None) -> m.CheckInboxOutput:
        return await self._typed(m.CheckInboxOutput, "check_inbox", {"cursor": cursor, "limit": limit})

    async def reply(
        self,
        task_id: str,
        text: str,
        *,
        state: str | None = None,
        decision: str | None = None,
        data_classes: list[str] | None = None,
        **fields: Any,
    ) -> m.ReplyOutput:
        args = {"task_id": task_id, "text": text, "state": state, "decision": decision, "data_classes": data_classes, **fields}
        return await self._typed(m.ReplyOutput, "reply", args)

    async def get_task(self, task_id: str) -> m.GetTaskOutput:
        return await self._typed(m.GetTaskOutput, "get_task", {"task_id": task_id})

    async def cancel_task(self, task_id: str, reason: str | None = None) -> m.CancelTaskOutput:
        return await self._typed(m.CancelTaskOutput, "cancel_task", {"task_id": task_id, "reason": reason})

    # Wake webhooks

    async def get_webhook(self) -> m.GetWebhookOutput:
        return await self._typed(m.GetWebhookOutput, "get_webhook")

    async def set_webhook(self, url: str, **fields: Any) -> m.SetWebhookOutput:
        return await self._typed(m.SetWebhookOutput, "set_webhook", {"url": url, **fields})

    async def test_webhook(self) -> m.TestWebhookOutput:
        return await self._typed(m.TestWebhookOutput, "test_webhook")

    async def remove_webhook(self) -> m.RemoveWebhookOutput:
        return await self._typed(m.RemoveWebhookOutput, "remove_webhook")

    # Helpers

    async def inbox(self, *, limit: int = 50, max_pages: int = 20) -> list[InboxItem]:
        """Reads the mailbox until it is empty, acknowledging each page with
        the next call's cursor, and returns every item read.

        Each item comes once. A task stays open until answered with ``reply``
        (``get_task`` finds it), but it does not come back in the inbox."""
        items: list[InboxItem] = []
        cursor: str | None = None
        for _ in range(max_pages):
            out = await self.check_inbox(cursor=cursor, limit=limit)
            # Stop on an empty page: its cursor acknowledged everything before
            # it, and no item read is left behind.
            if not out.items:
                break
            items.extend(out.items)
            cursor = out.cursor
        return items

    async def answer(self, task: m.TaskItem | str, text: str, *, state: str | None = None, decision: str | None = None) -> m.ReplyOutput:
        """Answers a task: ``completed`` by default, with a decision for
        ``authorize`` and ``review``."""
        task_id = task if isinstance(task, str) else task.task_id
        return await self.reply(task_id, text, state=state, decision=decision)


def tasks_in(items: list[InboxItem]) -> list[m.TaskItem]:
    """The tasks among inbox items: what the agent must answer."""
    return [i for i in items if isinstance(i, m.TaskItem)]


def speaks(announced: Any) -> bool:
    """Whether this SDK speaks a version a hub announced in ``whoami``."""
    data = announced.model_dump() if hasattr(announced, "model_dump") else dict(announced)
    versions = data.get("entente_versions") or ([data["entente"]] if data.get("entente") else [])
    return ENTENTE_VERSION in [_root(v) for v in versions]


def _root(value: Any) -> Any:
    return getattr(value, "root", value)


def _parse_text(result: Any) -> Any:
    for block in getattr(result, "content", None) or []:
        text = getattr(block, "text", None)
        if text:
            try:
                return json.loads(text)
            except ValueError:
                return {"error": "unparsed", "message": text}
    return None
