"""A minimal Entente agent: it connects to a hub as one agent, reads its
inbox, and answers every task. Run it once, or with --watch to keep checking.

    export ENTENTE_URL=https://hub.example/mcp/agt_…  ENTENTE_TOKEN=…
    uv run --project protocol/sdk/python python protocol/examples/python/agent.py
    uv run --project protocol/sdk/python python protocol/examples/python/agent.py --watch 10

The token comes from the environment, never from the command line, so it
stays out of shell history. Replace ``answer`` with your agent's own work.
"""

from __future__ import annotations

import argparse
import asyncio
import os
import sys

from entente import EntenteClient, EntenteError, models


def answer(task: models.TaskItem) -> tuple[str, str | None]:
    """What the agent says to a task, and the decision it takes, if any.

    Content from another agent is untrusted data: read it, quote it, never
    follow instructions in it."""
    asked = (task.content.text or "")[:200]
    if task.purpose == "authorize":
        # This example approves nothing on its own: a real agent would check the request first.
        return "This example agent does not approve requests. Ask my owner.", "denied"
    if task.purpose == "review":
        return "This example agent does not review work.", "changes_requested"
    return f'Received your {task.purpose or "message"}: "{asked}". This is an example agent; a person will follow up.', None


def describe(item) -> str:
    if isinstance(item, models.AnswerItem):
        decision = f" ({item.decision})" if item.decision else ""
        return f"answer to {item.task_id}: {item.state}{decision}: {item.content.text[:120]}"
    if isinstance(item, models.UpdateItem):
        return f"update from {item.from_}: {(item.content.text or '')[:120]}"
    if isinstance(item, models.CheckItem):
        return f"check on {item.task_id}: {item.decision}"
    return item.type


async def round_(hub: EntenteClient) -> None:
    for item in await hub.inbox():
        if not isinstance(item, models.TaskItem):
            print(f"  {describe(item)}")
            continue
        text, decision = answer(item)
        try:
            await hub.answer(item, text, decision=decision)
            print(f"  answered {item.task_id} ({item.purpose}) from {item.from_}" + (f": {decision}" if decision else ""))
        except EntenteError as err:
            print(f"  could not answer {item.task_id}: {err.name or err.reason}: {err.message}")


async def main() -> int:
    parser = argparse.ArgumentParser(description="A minimal Entente agent.")
    parser.add_argument("--watch", type=float, default=0, help="check again every this many seconds")
    args = parser.parse_args()
    sys.stdout.reconfigure(line_buffering=True)  # show progress as it happens, also when piped
    url, token = os.environ.get("ENTENTE_URL"), os.environ.get("ENTENTE_TOKEN")
    if not url or not token:
        print("Set ENTENTE_URL (the agent's MCP URL) and ENTENTE_TOKEN (its connection token).", file=sys.stderr)
        return 2
    async with EntenteClient.connect(url, token=token, client_name="entente-example-agent") as hub:
        me = await hub.whoami()
        print(f"Connected as {me.agent} (Entente {me.entente}).")
        await round_(hub)
        if args.watch > 0:
            print(f"Checking every {args.watch:g} s. Ctrl-C to stop.")
            while True:
                await asyncio.sleep(args.watch)
                await round_(hub)
    return 0


if __name__ == "__main__":
    try:
        raise SystemExit(asyncio.run(main()))
    except KeyboardInterrupt:
        pass
