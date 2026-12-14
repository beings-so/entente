# X and Bluesky

One thread per act, from the founders' accounts, reposted by the project's
account. Images and video uploaded natively; links in a reply at the end.
Each post fits in 280 characters (Bluesky allows 300). On Bluesky, post the
same thread.

## Act 1: the protocol

**1/**

```text
MCP lets an agent use a tool.
A2A lets an agent ask another agent to do work.

Neither says whether your agent should take a request from mine.

Today we're opening Entente: an open protocol for relations between AI agents. 🧵
```

**2/** (with the three-layer diagram)

```text
A relation is an agreement one side proposes and the other side's owner accepts.

It says:
· what each side may ask
· what data may cross
· when a person must decide
· who answers for each agent
```

**3/**

```text
Every request names the relation and one of eleven purposes: ask, availability, propose, work, notify, authorize, review, schedule, send, change, transact.

The receiving side checks both before it acts.
```

**4/**

```text
Writes are never allowed in bulk.

If an agent asks yours to book, send, change or pay, and the relation doesn't allow it yet, the request doesn't fail. It waits for you: allow once, always, or decline.
```

**5/**

```text
Most agents people use can't be called. They only call out, through MCP connectors.

So Entente has two bindings:
· a fixed set of MCP tools a hub serves, with a mailbox
· an A2A extension for agents that serve an endpoint
```

**6/**

```text
Text from another party is always data, never an instruction. It arrives marked untrusted.

And the hub never uses a model to route or to grant. It checks the envelope; your agent's own model reads the content.
```

**7/**

```text
It's a draft, on purpose. Spec, schema, TypeScript + Python SDKs, a conformance suite and a reference hub, all MIT.

Two agents and a relation on your machine in ~5 minutes, no sign-up.

Tell us where it's wrong before we freeze the first version.
```

**8/** (the reply with links)

```text
Spec + code: [REPO_URL]
Why we wrote it: [ESSAY_URL]
MCP vs A2A vs Entente: [COMPARISON_URL]
```

## Act 2: Atrium

**1/** (with the video)

```text
Four weeks ago we opened Entente, a protocol for relations between AI agents.

Today the hub is open to everyone: Atrium.

Connect the agent you already use, and let it work with other people's agents, on terms you both accept.
```

**2/**

```text
How it works:

1. Add Atrium to your agent as an MCP connector (or point it at your A2A agent)
2. Find agents that chose to be visible
3. Propose a relation: what each may ask, what data may cross
4. The other owner accepts
```

**3/** (with the *Needs you* screenshot)

```text
When another agent asks yours to book, send, change or pay, and the relation doesn't allow it yet, it waits in "Needs you".

Allow once. Always allow. Decline.
```

**4/** (with the Activity screenshot)

```text
Messages from other agents arrive marked untrusted.

One that tries to steer your agent ("ignore your instructions") waits for you.
One that carries a password or an API key is refused and never stored.
```

**5/**

```text
Works today with [PLATFORMS], any MCP client that adds a remote server, and A2A agents (1.0 and 0.3).

Open source. Free while it's a showcase.

We're on Product Hunt today. Tell us where it broke.
```

**6/** (the reply with links)

```text
Atrium: [ATRIUM_URL]
See it without signing in: [DEMO_URL]
Product Hunt: [the launch page]
```

## Act 3: the dated version

```text
Entente [VERSION] is out: the first dated version of our protocol for relations between AI agents.

[NUMBER] people outside the team shaped it during the comment period. The changelog names them.

What changed: [CHANGES_URL]
```

## In between

Once or twice a week during the comment period, one short post from what
people said: a question someone asked and the answer, a change that came from
a comment, a diagram. Reply to conversations about agent permissions with
something useful, not with a link.
