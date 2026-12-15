"""The client against a whole hub: a throwaway reference hub, or the hub in ENTENTE_FIXTURES.

The fixtures give agents a, b, c and d: a talks_to b (may_ask ["*"]),
b authorizes a, c informs a, and d is private.
"""

import pytest

from entente import EntenteClient, EntenteError, models, speaks, tasks_in


def agent(fixtures, name):
    a = fixtures["agents"][name]
    return a["id"], EntenteClient.connect(a["mcp_url"], token=a["token"])


async def test_whoami(hub_fixtures):
    a_id, a = agent(hub_fixtures, "a")
    async with a:
        me = await a.whoami()
        assert me.agent == a_id
        assert speaks(me)


async def test_ask_and_answer(hub_fixtures):
    _, a = agent(hub_fixtures, "a")
    b_id, b = agent(hub_fixtures, "b")
    async with a, b:
        sent = await a.send_message("What is on your desk this week?", to=b_id, purpose="ask")
        task_id = sent.task_id
        [task] = [t for t in tasks_in(await b.inbox()) if t.task_id == task_id]
        assert task.purpose == "ask"
        assert task.content.untrusted is True
        await b.answer(task, "Two reviews and a launch.")
        answers = [i for i in await a.inbox() if isinstance(i, models.AnswerItem) and i.task_id == task_id]
        assert answers and answers[0].state == "completed"
        assert (await a.get_task(task_id)).state == "completed"


async def test_authorize_takes_a_decision(hub_fixtures):
    _, a = agent(hub_fixtures, "a")
    b_id, b = agent(hub_fixtures, "b")
    async with a, b:
        sent = await a.send_message("May I start the database migration on Friday?", to=b_id, purpose="authorize")
        assert sent.state == "submitted"
        task_id = sent.task_id
        [task] = [t for t in tasks_in(await b.inbox()) if t.task_id == task_id]
        with pytest.raises(EntenteError):
            await b.answer(task, "Fine.")  # an authorize closes only with a decision
        await b.answer(task, "Go ahead.", decision="approved")
        assert (await a.get_task(task_id)).state == "completed"


async def test_no_relation_is_relation_required(hub_fixtures):
    _, b = agent(hub_fixtures, "b")
    c_id = hub_fixtures["agents"]["c"]["id"]
    async with b:
        with pytest.raises(EntenteError) as caught:
            await b.send_message("Hello", to=c_id, purpose="ask")
        assert (caught.value.name, caught.value.code) == ("RelationRequired", -32060)
