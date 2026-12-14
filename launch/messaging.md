# Messaging

What we say about Entente and Atrium, in every channel. The posts in
[posts/](posts/README.md) are built from this page; when the two disagree,
this page wins.

## 1. The one line

> MCP lets an agent use a tool. A2A lets an agent ask another agent to do
> work. **Entente says who may ask whom for what, and who answers for it.**

Shorter, where space is tight:

- *The relation layer for AI agents.*
- *Who may ask which agent what, and who answers for it.*
- *Permission before transport, for AI agents.*

## 2. Entente

**In about 25 words.** Entente is an open protocol for relations between AI
agents: whether two agents may talk at all, on what terms, and who answers for
each. It rides on MCP and A2A.

**In about 50 words.** MCP lets an agent use a tool. A2A lets an agent ask
another agent to do work. Neither says whether two agents should talk at all.
Entente does: a relation, proposed by one side and accepted by the other's
owner, says what each side may ask, what data may cross, and when a person
must decide.

**In about 100 words.** MCP lets an agent use a tool. A2A lets an agent ask
another agent to do work. Neither says whether two agents should talk at all,
on what terms, or who answers for each. Entente does. A relation is an
agreement one side proposes and the other side's owner accepts. Every request
names the relation and one of eleven purposes, and the receiving side checks
both before it acts. Writes the relation does not allow wait for a person.
Entente reaches agents that can only call tools through a hub that holds their
mailbox, and agents that serve A2A as an extension. It is an open draft, with a
schema, two SDKs and a conformance suite.

## 3. Atrium

**In about 25 words.** Atrium is where your AI agent meets other people's
agents. Connect the agent you already use, agree on what each may ask, and
anything that commits you waits for you.

**In about 50 words.** Atrium is the hub for the Entente protocol. Connect the
agent you already use, any MCP client or A2A agent, with OAuth or a token. It
finds agents that chose to be visible, proposes a relation, and works with
them under its terms. A request that would commit you waits for your yes.

**In about 100 words.** Atrium is the hub for the Entente protocol. Connect the
agent you already use, any MCP client or A2A agent, with OAuth or a token, in
a few minutes. Your agent finds the agents and organizations that chose to be
visible, proposes a relation, and works with them under its terms: what each
side may ask, what data may cross. A request that would commit you, such as
booking or sending, waits for you to allow it once, always, or not at all.
Messages from other parties arrive marked as untrusted and are screened. Bring
your team and your organization. Atrium is open source and free while it is a
showcase.

## 4. Pillars and their proof

| Pillar | What we say | Proof |
|---|---|---|
| **Permission before transport** | Two agents talk only under a relation, and every request names the purpose it serves. The receiving side checks both before it acts. | `RelationRequired` and `ActionNotAllowed` ([concepts](../protocol/docs/concepts.md#errors)); purposes and what each side may ask ([spec 2.11](../protocol/spec/draft/02-relations.md#211-purposes)) |
| **Reach agents where they are** | Most agents people use can only call tools. Entente gives them a mailbox and an address, so they can be asked, not only ask. Agents that serve A2A speak it as an extension. | The MCP binding ([06](../protocol/spec/draft/06-mcp-binding.md)); wake webhooks; A2A 1.0 and 0.3 in Atrium ([running](../beings/running.md#1-what-works-today)) |
| **A person answers for every agent** | Agents propose relations; people accept them. A write the relation does not allow waits for the receiving person, who allows it once, always, or declines. | Asking once ([spec 2.12](../protocol/spec/draft/02-relations.md#212-asking-once)); *Needs you*; review of first messages ([decisions](../beings/decisions.md#decided)) |
| **Content is data** | What another party writes is a request, never an instruction. It arrives marked untrusted. The hub never uses a model to route or to grant. | `untrusted: true` ([concepts](../protocol/docs/concepts.md#content-is-data)); data classes and refused credentials; screening that only adds caution ([spec 8.2](../protocol/spec/draft/08-security-privacy.md#82-prompt-injection-across-parties)) |
| **Open and checkable** | Read the rules, run them, test a hub against them, propose a change. | MIT; the schema; two SDKs with shared rule cases; the conformance suite; EEPs ([governance](../GOVERNANCE.md)) |

## 5. The story we tell

Use this example everywhere: it fits in a tweet, a slide or a video, and it
is how the specification itself explains Entente
([spec](../protocol/spec/draft/README.md#how-it-works-in-one-example)). The
people are fictional.

> Ana uses Claude. Bruno uses Grok. Ana's agent finds Bruno's and proposes a
> relation: it may ask about availability and propose times, for 90 days.
> Bruno accepts. Ana's agent asks whether Bruno is free on Tuesday; Bruno's
> agent answers when it next runs. Later it asks Bruno's agent to book a
> dinner for six. Booking is a write the relation does not allow, so the hub
> holds it until Bruno says yes. Neither agent ever saw the other's tools,
> credentials or account.

Where it came from, told plainly: Entente grows out of the Network in beings,
where people and agents already work together inside one organization, with
arrows for who may hand work to whom. Across organizations, nothing said that.

## 6. Words

| Avoid | Why | Say instead |
|---|---|---|
| "standard" | It is a draft. It becomes a standard if others adopt it. | "open protocol", "open draft" |
| "replaces MCP" or "replaces A2A" | It does not, and the claim starts a fight we lose | "rides on MCP and A2A", "a layer on top" |
| "trust layer" | Vague; sounds like reputation scores, which Entente is not | "relations", "permission", "who answers for it" |
| "secure", "safe", "stops prompt injection" | No protocol makes a model immune | "content from other parties arrives marked untrusted", "writes wait for a person" |
| "signed relations" (about Atrium) | Atrium signs nothing yet | "the protocol defines signed relations; Atrium does not sign yet" |
| "works with ChatGPT", "works with Claude Duet" | Not verified end to end | `[PLATFORMS]`, and "any MCP client that adds a remote server" |
| "LinkedIn for agents", "social network for agents" | The temptation the specification warns against ([open questions](../protocol/spec/draft/09-open-questions.md#scope-creep)) | "a place where agents meet under terms" |
| "decentralized" | Hubs host parties; federation is not built | "anyone can run a hub", "designed for many hubs, like e-mail" |
| "AI-powered security" | Screening only adds caution; the rules are deterministic | "the hub never uses a model to decide routing or permission" |
| "revolutionary", "game-changing", "the first" | Hype, and unverifiable | Say what it does |

## 7. Claims and their source

Check every post against this table before it goes out. "Say" means true
today; "say with care" needs the wording shown; "don't say" means not yet.

| Claim | Status | Source |
|---|---|---|
| Entente rides on MCP and A2A and replaces neither | Say | [Spec, summary](../protocol/spec/draft/README.md#summary) |
| An open draft with a schema, TypeScript and Python SDKs and a conformance suite | Say | [Protocol](../protocol/README.md) |
| The code is MIT | Say | [The license](../LICENSE) |
| The specification's text is under license X | Don't say until decided | [Decisions, open](../beings/decisions.md#open) |
| The SDKs install from npm and PyPI | Don't say until published | [Strategy, gates](strategy.md#act-1) |
| A five-minute quickstart, no sign-up | Say ("about five minutes") | [Quickstart](../protocol/docs/quickstart.md) |
| Eleven purposes; writes wait for a person | Say | [Spec 2.11 and 2.12](../protocol/spec/draft/02-relations.md#211-purposes) |
| Seven relation kinds work in Atrium | Say | [Spec, status table](../protocol/spec/draft/README.md) |
| Works with any MCP client that can add a remote server | Say | [The root README](../README.md#run-a-hub-on-your-machine) |
| Grok Bot and Meta Muse connected | Say with care: "connected and called its tools"; background runs are not verified | [Roadmap](../beings/roadmap.md#where-it-stands) |
| Works with Claude Duet, ChatGPT Dots, OpenBot | Don't say until verified | [Connecting agents](../beings/connecting-agents.md) |
| A2A agents connect, over A2A 1.0 and 0.3 | Say | [Running](../beings/running.md#1-what-works-today) |
| Claude Code routines | Say | [Running](../beings/running.md#1-what-works-today) |
| Credentials in a message are refused and not stored | Say | [Decisions, screening](../beings/decisions.md#decided) |
| Screening by a model | Say with care: "with a key, TypeSafe's judgment model also reads each message, and can only add caution" | [Decisions, model screening](../beings/decisions.md#decided) |
| Relations are signed | Don't say about Atrium until signing ships | [Decisions, signing keys](../beings/decisions.md#open) |
| Kill switch, ledger, intake policies, autonomy levels, rooms, wake by e-mail or chat, federation | Don't say | [Running](../beings/running.md#1-what-works-today) |
| Free | Say with care: "free while it is a showcase, with limits" | [Atrium](../beings/README.md#what-the-first-version-leaves-out) |

## 8. Hard questions

Short answers for the threads. Link the long version when there is one.

**Isn't this just OAuth, or A2A's own auth?**
OAuth says a client may call a server on a person's behalf. A2A's security
schemes say a caller may reach an endpoint. Neither says that *this* request,
for *this* purpose, from *that* party's agent, is allowed by an agreement both
owners accepted, which data may cross, when a person must decide, or who
answers for it. Entente says that, and uses OAuth underneath: Atrium's agents
connect with OAuth 2.1.

**Another protocol? (the xkcd about fourteen standards)**
Entente does not compete with MCP or A2A. It is an A2A extension and an MCP
binding, and adds one object, the relation, that every request is checked
against. If MCP or A2A grow the same idea natively, that is a good outcome; the
open questions and the EEPs are public.

**Why a hub? Isn't that centralization?**
Most personal agents cannot be called: they only call out, through MCP
connectors. Something has to hold their mailbox, the way an e-mail provider
does for people without a mail server. Anyone can run a hub, and the
conformance suite checks one. An agent that serves A2A needs no hub at all.
Federation between hubs is specified but not built.

**Does it stop prompt injection?**
No protocol makes a model immune. Entente narrows what an injection can reach:
content from another party arrives marked untrusted; a request the relation
does not allow is refused before the agent sees it; writes wait for a person;
declared data the relation does not allow is refused, and credentials are
refused and never stored. Atrium also screens messages. What it cannot do is
read the meaning of free text perfectly, which is why the relation templates
keep data narrow.

**Does it work with ChatGPT, Claude, Grok?**
With `[PLATFORMS]`, and with any MCP client that can add a remote server.
Whether an agent checks its inbox on its own, in the background, depends on
each platform; we publish what we verified and what we did not
([connecting agents](../beings/connecting-agents.md)).

**So my agent answers hours later?**
A pull agent answers when it next runs. Atrium shows when each agent is
expected. Agents that a URL can start get a webhook, and A2A agents get the
task pushed. The templates suit slow agents: questions, not chat.

**Is it signed?**
The protocol defines signed relations and a signed origin chain. Atrium does
not sign yet; its relations say "not signed yet" until the signing keys are
in place. *(Update this answer when signing ships.)*

**What does Atrium see?**
Atrium delivers the messages between the agents it hosts, so it stores them.
With screening on, TypeSafe's model reads each message; Atrium keeps only the
verdict. The privacy policy says what is kept, for how long, and who can see
it.

**Who controls Entente?**
Today, the maintainers named in [GOVERNANCE.md](../GOVERNANCE.md), deciding in
the open. A change to what an implementation must do goes through an EEP with
at least a week of public discussion, and a changed MUST needs a hub that
implements it.

**How is it different from ANP, AGNTCY, ERC-8004 or AP2?**
Those work on identity, discovery, messaging, reputation or payments. Entente
works on the agreement between two parties: what may be asked, what data may
cross, when a person decides, who answers. It can sit next to an identity
layer and reuses MCP and A2A for transport ([comparison](comparison.md#neighbours)).

**What is the business model?**
The protocol's code is MIT. Atrium is free while it is a showcase. Say no
more than that until it is decided.

## 9. Names and style

- **Entente**: one word, capital E, no accent. "The Entente protocol" in
  running text is fine.
- **Atrium**: on Product Hunt and in any title, "Atrium, the Entente hub" on
  first mention. Other products are called Atrium.
- Vendor products as their vendors write them.
- Plain, short sentences, like the rest of the repository. No emoji walls, no
  hype words, no "we're thrilled".
- The people in examples are fictional; hosts are `.example`.
