"""The client against a fake hub, in process, that answers like the schema says."""

import json
from contextlib import asynccontextmanager

import pytest
from mcp import Client
from mcp.server import MCPServer
from mcp.types import CallToolResult, TextContent

from entente import EntenteClient, EntenteError, models, speaks, tasks_in


def result(value, error=False):
    return CallToolResult(content=[TextContent(type="text", text=json.dumps(value))], structuredContent=value, isError=error)


def item(n, kind, **extra):
    return {
        "item": f"itm_{n}", "type": kind, "received_at": "2026-12-11T08:00:00Z", "task_id": f"tsk_{n}",
        "from": "agent:b@hub.example", "relation": "rel_1", "via": None, "purpose": "ask", "authorized": ["ask"],
        "approved": None, "flags": [], "content": {"untrusted": True, "text": "hi"}, **extra,
    }


def fake_hub():
    hub = MCPServer("fake-hub")
    seen = {"page": 0, "replies": []}

    @hub.tool()
    def whoami() -> CallToolResult:
        return result({
            "agent": "agent:a@hub.example", "display_name": "A", "owner": None, "hub": "hub:hub.example",
            "entente": "draft", "entente_versions": ["draft"], "inbox": {"unread": 0, "oldest": None},
            "proposals_waiting": 0, "tasks_open": 0, "spaces": ["public"], "rules": [],
        })

    @hub.tool()
    def send_message(text: str, to: str | None = None, purpose: str | None = None) -> CallToolResult:
        return result({"error": "relation_required", "message": "You need an active relation.", "code": -32060, "name": "RelationRequired"}, error=True)

    @hub.tool()
    def check_inbox(cursor: str | None = None, limit: int | None = None) -> CallToolResult:
        seen["page"] += 1
        if seen["page"] == 1:
            return result({"items": [item(1, "task")], "cursor": "1", "more": True})
        if seen["page"] == 2:
            return result({"items": [item(2, "update", expects_answer=False)], "cursor": "2", "more": False})
        return result({"items": [], "cursor": "2", "more": False})

    @hub.tool()
    def reply(task_id: str, text: str, state: str | None = None) -> CallToolResult:
        seen["replies"].append({"task_id": task_id, "text": text})
        return result({"ok": True, "task_id": task_id, "state": "completed", "message": "msg_1", "sent_at": "2026-12-11T08:00:00Z"})

    return hub, seen


@asynccontextmanager
async def connected():
    # A helper, not a fixture: anyio's task groups must close in the task that opened them.
    server, state = fake_hub()
    async with EntenteClient(Client(server)) as client:
        client.state = state
        yield client


async def test_typed_output():
    async with connected() as hub:
        me = await hub.whoami()
        assert isinstance(me, models.WhoamiOutput)
        assert me.agent == "agent:a@hub.example"
        assert speaks(me)
        assert not speaks({"entente": "2027-01-15"})


async def test_refusal_raises_entente_error():
    async with connected() as hub:
        with pytest.raises(EntenteError) as caught:
            await hub.send_message("Hi", to="agent:b@hub.example", purpose="ask")
        err = caught.value
        assert (err.name, err.code, err.reason, err.tool) == ("RelationRequired", -32060, "relation_required", "send_message")


async def test_inbox_and_answer():
    async with connected() as hub:
        items = await hub.inbox()
        assert [i.type for i in items] == ["task", "update"]
        [task] = tasks_in(items)
        await hub.answer(task, "Hello back")
        assert hub.state["replies"] == [{"task_id": "tsk_1", "text": "Hello back"}]


def test_connect_needs_credentials():
    with pytest.raises(TypeError):
        EntenteClient.connect("https://hub.example/mcp")
