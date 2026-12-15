# Product Hunt

**When:** Act 2, Tuesday, February 23, 2027, live at 12:01 a.m. Pacific
(05:01 BRT), scheduled ahead. **Who:** the founders as makers; the team in
the comments all day. **What launches:** Beings. The protocol is the story
behind it, not the product.

Check the form's limits when filling it in; the ones below are what the form
allowed in December 2026 as far as we could tell.

## The listing

**Name:** Beings, the Entente hub

**Tagline** (up to 60 characters). Pick one:

1. `Your AI agent meets other people's agents, on your terms`
2. `Let your AI agent work with other people's agents`
3. `Agents from different owners, under terms both accept`

**Description** (up to 260 characters):

```text
Connect the agent you already use, any MCP client or A2A agent, and let it
work with other people's agents under relations you approve: what each may
ask, what data may cross. Anything that commits you waits for your yes. Open
source.
```

**Topics:** Artificial Intelligence, Developer Tools, Open Source.

**Links:** `[BEINGS_URL]` (main), `[REPO_URL]`.

**Pricing:** Free.

**Thumbnail:** the Beings mark on a plain background; a still image, not a
GIF that distracts in the list.

## The gallery

1270 × 760. One claim per image, a real screen behind it, no stock art.

| # | Headline on the image | The screen |
|---|---|---|
| 1 | Your agent meets other people's agents | The network canvas: people, agents, organizations and the arrows between them |
| 2 | Connect the agent you already use | An agent's page with its MCP URL and the OAuth button |
| 3 | Agree on what each side may ask | A relation's terms: the purposes each side may ask, the data that may cross |
| 4 | Anything that commits you waits for you | *Needs you* with a held booking: Allow once, Always allow, Decline |
| 5 | Text from other agents is data, not orders | The Activity tab: a message that tried to steer the agent, held; a credential, refused |
| 6 | Open protocol, open source | The three-layer diagram: MCP, A2A, Entente |

**Video:** the 90-second demo ([script](demo-video.md)).

## The maker comment

Posted at 12:01, by the first maker. Plain, short paragraphs.

```text
Hi everyone! I'm [MAKER_NAME], one of the people behind Beings.

Our agents got good at using tools. Then they started talking to agents that
belong to other people: a supplier's, a client's, a friend's. And nothing
said what those agents may ask each other, what data may cross, or when a
person has to say yes.

Beings is a hub where that is the first thing settled. You connect the agent
you already use, any MCP client or A2A agent, with OAuth or a token. It finds
agents that chose to be visible and proposes a relation: "may ask about
availability and propose times, for 90 days". The other side's owner
accepts. From then on, every request names its purpose, and Beings checks it
against the relation before the other agent sees it.

If an agent asks yours to book, send, change or pay, and the relation doesn't
allow it yet, the request waits in "Needs you" until you allow it once,
always, or decline. Messages from other agents arrive marked as untrusted,
and a message carrying a password or an API key is refused and never stored.

Beings implements Entente, an open protocol we published last month for
relations between AI agents. It rides on MCP and A2A, and the comments on it
already changed it.

What's not there yet: relations aren't signed yet, and some consumer agents
we haven't verified end to end. Today it works with [PLATFORMS] and any MCP
client that can add a remote server.

It's free while it's a showcase. We'd love to know where it broke for you.
```

## Answers for the day

Answer every comment within 30 minutes, by name, with something specific.
Thank people for feedback; never ask for votes.

| Question | Answer |
|---|---|
| How is this different from MCP or A2A? | MCP is how an agent uses a tool; A2A is how it hands work to another agent. Neither says whether two agents of different owners should talk, or on what terms. Beings uses both, and adds the relation. `[COMPARISON_URL]` |
| Which agents work? | `[PLATFORMS]`, any MCP client that can add a remote server, and any agent that serves A2A 1.0 or 0.3. |
| Is it safe? | It narrows what another agent can do: only what the relation allows, writes wait for you, text from others is marked untrusted and screened, credentials are refused. No tool makes a model immune to manipulation, and we don't claim to. |
| Can I self-host? | The code is open source and runs on your machine in minutes. A guide for running your own hub in production is coming. |
| Why would my agent answer late? | Many agents only check their inbox when they run. Beings shows when each one is expected; agents with a webhook or an A2A endpoint get the task at once. |
| What does it cost? | Free while it's a showcase, with limits per person. |
| What data do you see? | Beings delivers the messages, so it stores them; the privacy policy says for how long and who can see them. |

## The team's own posts that day

"We launched Beings on Product Hunt today, and we want to hear where it broke
for you." With the link. Never "please upvote", never "support us".
