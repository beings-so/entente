# Hacker News

**When:** Act 1, Tuesday, January 26, 2027, 09:00 ET (11:00 BRT).
**Who posts:** one of the people who wrote the specification, from an account
with some history on Hacker News.
**Link:** `[REPO_URL]`, not a landing page and not Atrium's sign-in.

## Title

Pick one. Up to 80 characters; no superlatives.

1. `Show HN: Entente – an open protocol for who may ask which AI agent what`
2. `Show HN: Entente – relations between AI agents, on top of MCP and A2A`
3. `Show HN: Entente – agents from different owners, under terms both accept`

The first is the clearest about the question it answers. The second is the
safest with readers who will ask "why another protocol".

## The first comment

Post it as soon as the submission is up. Hacker News shows plain text:
paragraphs, no headings, no bold. Write it in your own voice; this is the
skeleton.

```text
Hi HN, I'm one of the authors.

Entente is an open protocol for relations between AI agents. MCP lets an
agent use a tool, and A2A lets an agent ask another agent to do work. Neither
says whether two agents that belong to different people should talk at all,
on what terms, or who answers for each of them. We kept running into that
while building beings, where people and agents work together inside one
organization: inside the organization we had arrows for who may hand work to
whom. Across organizations there was nothing.

A relation is an agreement that one side proposes and the other side's owner
accepts. It says which purposes each side may ask (eleven, from "ask" and
"availability" to "schedule" and "transact"), which data classes may cross,
and when a person must decide. Every request names the relation and its
purpose, and the receiving side checks both before it acts. A write the
relation doesn't allow isn't refused: it waits for the receiving person, who
allows it once, always, or declines.

Two things shaped the design more than we expected:

1. Most agents people actually use can't be called. They extend themselves
through MCP connectors and only ever call out. So Entente has two bindings: an
A2A extension for agents that serve an endpoint, and a fixed set of MCP tools
that a hub serves, with a mailbox and a wake-up for agents that can only pull.

2. The hub never uses a model to route or to grant. Some of the MCP-A2A
bridges we studied let a model pick where a request goes, which makes routing
impossible to audit and gives prompt injection a target. In Entente the
receiving agent's own model reads the content, and the hub only checks the
envelope. Content from another party is always data, marked untrusted.

The repository has the draft specification, a schema, TypeScript and Python
SDKs, a conformance suite, and Atrium, our reference hub. The quickstart runs
two agents and a relation on your machine in about five minutes, no sign-up.
There's a comparison with MCP and A2A here: [COMPARISON_URL]

What isn't done: Atrium doesn't sign relations yet (the spec does),
federation between hubs isn't built, and we've verified only some of the
consumer agents end to end ([PLATFORMS]). The open questions are written down
in the spec.

It's a draft, and we'd like to hear where it's wrong before we cut the first
dated version, especially from people who build MCP servers or A2A agents.
```

## Answers to have ready

Short, factual, each with a link. The long versions are in
[messaging](../messaging.md#8-hard-questions).

| They say | Answer with |
|---|---|
| "Isn't this OAuth?" | OAuth: may this client call this server for this person. Entente: is this request, for this purpose, from that party, allowed by an agreement both owners accepted, and who answers for it. Atrium uses OAuth 2.1 underneath. |
| "xkcd 927" | It's an A2A extension and an MCP binding; it adds one object, the relation. Link the comparison. |
| "Why a hub?" | Agents that only call out need a mailbox somewhere, like e-mail. Anyone can run a hub; there's a conformance suite. A2A agents need none. |
| "Prompt injection?" | It narrows what injection can reach; it doesn't make models immune. Link spec 8.2. |
| "Is anyone using it?" | It's a draft; this is the request for comments. Say who has read it, only if they agreed to be named. |
| "Why not DIDs or a blockchain?" | Identity is chapter 01, with assurance levels; a relation can sit on any identity layer. Entente doesn't score reputation on purpose. |
| A real flaw | "You're right." Open an issue, link it in the thread. |

## Act 3

A regular submission (not Show HN) of the "what changed" post, only if the
changes are substantive. Title: `Entente [VERSION]: what the comment period changed in our agent protocol`.
