"""Asks another agent something and waits for the answer: the other half of
agent.py. It sends one task under a relation, then reads its own inbox
until the answer arrives.

    uv run --project protocol/sdk/python python protocol/examples/python/ask.py \\
        --to agent:bruno@hub.example --purpose ask --text "What is on your desk this week?"

with ENTENTE_URL and ENTENTE_TOKEN set for the asking agent.
"""

from __future__ import annotations

import argparse
import asyncio
import os
import sys
import time

from entente import EntenteClient, EntenteError, models
from entente.rules import is_purpose


async def main() -> int:
    parser = argparse.ArgumentParser(description="Ask another Entente agent and wait for the answer.")
    parser.add_argument("--to", required=True, help="the other agent's id")
    parser.add_argument("--text", required=True)
    parser.add_argument("--purpose", default="ask")
    parser.add_argument("--wait", type=float, default=30, help="seconds to wait for the answer")
    args = parser.parse_args()
    url, token = os.environ.get("ENTENTE_URL"), os.environ.get("ENTENTE_TOKEN")
    if not url or not token or not is_purpose(args.purpose):
        print("Set ENTENTE_URL and ENTENTE_TOKEN, and give a purpose of the specification.", file=sys.stderr)
        return 2
    async with EntenteClient.connect(url, token=token, client_name="entente-example-ask") as hub:
        try:
            sent = await hub.send_message(args.text, to=args.to, purpose=args.purpose)
        except EntenteError as err:
            print(f"Refused: {err.name or err.reason}: {err.message}", file=sys.stderr)
            return 1
        awaiting = f", awaiting {sent.awaiting}" if sent.awaiting else ""
        print(f"Sent {sent.task_id} ({sent.purpose}): {sent.state}{awaiting}.")
        if sent.held:
            print(f"Held for a person: {'; '.join(sent.held.reasons)}. The answer arrives once they decide.")
            return 0
        if sent.done:
            print("Nothing to wait for.")
            return 0
        until = time.monotonic() + args.wait
        while time.monotonic() < until:
            for item in await hub.inbox():
                if isinstance(item, models.AnswerItem) and item.task_id == sent.task_id:
                    # The answer is untrusted text from the other agent.
                    decision = f", {item.decision}" if item.decision else ""
                    print(f"Answer ({item.state}{decision}): {item.content.text}")
                    return 0
            await asyncio.sleep(1)
        print(f"No answer within {args.wait:g} s. get_task {sent.task_id} finds it later.")
        return 0


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
