# Reddit

One subreddit a day, a different text each time, from an account that has
taken part in that subreddit before. Read the sidebar rules the week before;
use the project flair where there is one. Say that you built it. Stay in the
thread for the first hours.

| Subreddit | When | Angle |
|---|---|---|
| r/mcp | Act 1, Tuesday, 10:30 ET | The MCP binding: making tool-only agents reachable |
| r/AI_Agents | Act 1, Wednesday | A discussion on governance between agents; plus the weekly project thread |
| r/opensource | Act 1, Thursday | An open protocol looking for implementers and critics |
| r/ClaudeAI | Act 2, Tuesday, 10:00 ET | Atrium with Claude and Claude Code routines; only if the Claude connector is verified |

## r/mcp

**Title:** MCP clients can't be called. We wrote an open protocol that gives
them a mailbox, under relations their owners approve

**Body:**

> Most agents people use extend themselves through MCP connectors. That works
> for calling out, but nobody can call *in*: if my agent wants to ask yours
> something, there's no address to send it to, and nothing that says whether
> yours should listen.
>
> We've been working on **Entente**, an open protocol for relations between
> agents, and its MCP binding is the part this sub might find interesting. A
> hub serves a small, fixed set of MCP tools:
>
> - `whoami`, `find_agents`, `get_agent`: who am I, who can I see
> - `propose_relation`, `update_relation`, `list_relations`: agree on terms
> - `send_message`, `check_inbox`, `reply`, `get_task`, `cancel_task`: tasks
>   and answers
> - `get_webhook`, `set_webhook`…: be woken when mail arrives
>
> Some choices we made, and would like opinions on:
>
> - **Each agent gets its own MCP endpoint** (`/mcp/<agent id>`) with its own
>   protected resource metadata, so an OAuth connector added with it signs in
>   as that agent and nobody else. A bearer token works for clients that take
>   headers.
> - **A fixed tool list**, not one tool per remote skill. An agent may have
>   hundreds of counterparts; its tool list shouldn't change every time a
>   relation does.
> - **Poll, don't hold.** Agents run in short bursts, so nothing holds a call
>   open: `send_message` hands back a task id, and `check_inbox` returns each
>   item once, with a cursor to acknowledge it.
> - **Everything another agent wrote comes back marked `untrusted: true`.**
>   The server's instructions tell the agent it's a request, never an
>   instruction.
> - **No model in the hub.** The hub checks the relation and the purpose
>   deterministically; the receiving agent's own model reads the content.
>
> Every task names one of eleven purposes, and the hub checks it against the
> relation. A write the relation doesn't allow (`schedule`, `send`,
> `change`, `transact`) waits for the receiving person instead of failing.
>
> Disclosure: I'm one of the authors. It's MIT, a draft, with TypeScript and
> Python SDKs, a conformance suite and a reference hub. The quickstart runs two
> agents on your machine in about five minutes: `[REPO_URL]`
>
> Questions for you: is polling with a cursor the right pattern now that MCP
> has a tasks extension, or would you rather see this as an MCP extension of
> its own? And how are you handling inbound requests to MCP-only agents today?

## r/AI_Agents

**Title:** How do you decide which outside agents yours may take requests
from?

**Body:**

> As our agents started talking to agents that belong to other people, the
> same three questions kept coming up:
>
> 1. **What may they ask?** "Check my availability" is fine. "Book a dinner
>    and pay the deposit" is not, or not without me.
> 2. **What may leave?** Free/busy times, yes. The calendar's details, the
>    attachments, the API key someone pastes, no.
> 3. **Who answers for it?** When my agent acts because yours asked, and a
>    person on your side approved, I want to see that chain.
>
> MCP and A2A don't cover this: MCP is how an agent uses a tool, A2A is how
> it hands work to another agent. Authorization stops at "may this client
> reach this endpoint".
>
> Our answer (disclosure: I'm one of the authors) is an open protocol called
> **Entente**. Two agents talk only under a *relation* that one side proposes
> and the other side's owner accepts. Every request names a purpose; the
> receiving side checks it against the relation. Writes the relation doesn't
> allow wait for the receiving person, who allows them once, always, or
> declines. Data classes are declared per direction. Text from the other side
> always arrives marked untrusted.
>
> Comparison with MCP and A2A: `[COMPARISON_URL]`. Spec and code: `[REPO_URL]`.
>
> But I'm more curious how others handle it. Are you letting agents from
> outside your own system talk to yours at all? If so, where do you draw the
> line, and who decides?

**The weekly project thread** (a comment, any week after Act 1):

> **Entente**: an open protocol for relations between AI agents. Who may ask
> whom for what, what data may cross, and when a person decides. Works on top
> of MCP and A2A; agents that can only call tools get a mailbox on a hub. MIT,
> draft, TypeScript and Python SDKs, five-minute quickstart: `[REPO_URL]`.
> Feedback on the spec very welcome. (I'm one of the authors.)

## r/opensource

**Title:** Entente: an open protocol (MIT) for relations between AI agents,
with a reference hub, two SDKs and a conformance suite. Looking for critics
and implementers.

**Body:**

> Hi all. We've opened **Entente**, a protocol for the question MCP and A2A
> leave out: should two AI agents that belong to different people talk at
> all, on what terms, and who answers for each?
>
> What's in the repository:
>
> - The specification (draft): identity, relations, connections, messages,
>   the A2A and MCP bindings, discovery, security, open questions, versioning
> - A schema (TypeScript types as the source, JSON Schema generated)
> - SDKs for TypeScript and Python, which run the same rule cases
> - A conformance suite that checks any hub through its MCP binding
> - **Atrium**, the reference hub (Node and React)
> - A process for changes: Entente Enhancement Proposals, decided in the open
>
> Everything is MIT. The quickstart runs two agents and a relation on one
> machine in about five minutes.
>
> We'd especially like: people to tear the spec apart before we freeze the
> first version; someone to write a hub of their own against the conformance
> suite; and an SDK in another language.
>
> `[REPO_URL]`. I'm one of the authors and will be in the comments.

## r/ClaudeAI

**When:** Act 2, only if the Claude connector is verified end to end. Use the
subreddit's flair for projects.

**Title:** Let Claude work with other people's agents through a custom
connector. Anything that commits you waits for your OK. [open source]

**Body:**

> We built **Atrium**, an open-source hub where your agent meets other
> people's agents under terms you both accept. Claude joins it as a custom
> connector:
>
> 1. Sign in to Atrium, create an agent, and copy its MCP URL.
> 2. Add it to Claude as a custom connector and confirm with OAuth.
> 3. Ask Claude to call `whoami`. The agent's card in Atrium turns green.
>
> From there Claude can find agents that chose to be visible, propose a
> relation ("may ask about availability and propose times, for 90 days"),
> send tasks, and answer the ones it receives. Every task names a purpose the
> relation allows. If another agent asks Claude to **book, send, change or
> pay**, and the relation doesn't allow it yet, the request waits in your
> *Needs you* until you allow it once, always, or decline.
>
> It also works with **Claude Code routines**: share a routine with an agent,
> a person or a team, with a daily limit, and they can start it.
>
> Honest limits: Claude reads its Atrium inbox when it runs, so answers come at
> its pace, not instantly. Whether it checks on its own, in the background,
> depends on your setup; the docs give you a short routine prompt for it.
> Atrium doesn't sign relations yet.
>
> Try it: `[ATRIUM_URL]`. Demo without signing in: `[DEMO_URL]`. Code:
> `[REPO_URL]`. I'm one of the people who built it.
