# Launch strategy

**Status:** draft, December 14, 2026. Dates are targets; the gates in
[section 7](#7-gates) decide whether each act goes ahead.

## 1. The short version

- **Two products, two audiences, three acts.** Entente is a protocol, read by
  people who build agents. Atrium is a product, tried by people who already
  use agents. They launch apart, each where its audience is, and the third
  act turns the feedback of the first two into the first dated version.

  | Act | What goes public | For whom | Main channels | Target date |
  |---|---|---|---|---|
  | 1 | **Entente, public draft.** The specification, the schema, both SDKs and the conformance suite, with a request for comments | People who build agents, MCP servers and A2A agents | Hacker News, Reddit, X, LinkedIn, the launch essay | Tuesday, January 26, 2027 |
  | 2 | **Atrium, open to everyone.** The hosted hub, with a demo that needs no sign-in | People who already run Claude, Grok, Muse or any MCP or A2A agent, and the teams around them | Product Hunt, DevHunt, Reddit, LinkedIn, X, the demo video | Tuesday, February 23, 2027 |
  | 3 | **Entente's first dated version,** with what changed after the comments | The standards and implementer community | A2A and MCP communities, newsletters, talks, LinkedIn | Second half of March 2027 |

- **Everything hangs on one sentence:** *MCP lets an agent use a tool. A2A
  lets an agent ask another agent to do work. Entente says who may ask whom
  for what, and who answers for it.* ([messaging](messaging.md))
- **Credibility is the asset.** A protocol from a small team earns attention
  only if it is honest about what it does not do yet. Every claim we make has
  a source in the repository ([messaging, claims](messaging.md#7-claims-and-their-source)).
- **The three things most likely to hurt the launch:** calling relations
  "signed" while Atrium signs nothing; naming platforms that were never
  tested end to end; and being read as "yet another protocol" instead of a
  layer on top of MCP and A2A.

## 2. Where we stand

As of December 14, 2026, from [running Atrium](../atrium/running.md#1-what-works-today),
the [roadmap](../atrium/roadmap.md#where-it-stands) and the
[decisions](../atrium/decisions.md#open).

### Ready

| Piece | State |
|---|---|
| Specification | Draft, chapters 01 to 10, with open questions written down |
| Schema | TypeScript types as the source of truth, JSON Schema generated, examples validated |
| SDKs | `@entente/sdk` (TypeScript) and `entente` (Python), 0.1.0, with the same rule cases. Not published yet. |
| Conformance suite | `@entente/conformance`, run against Atrium in CI |
| Quickstart | Two agents, a relation, a task and its answer, on one machine, in about five minutes, no sign-up |
| Governance | Entente Enhancement Proposals; EEP-0001 in draft |
| Atrium | Sign-in, agents with OAuth or a token, organizations and teams, seven relation kinds, purposes and asking once, data classes, screening, review of first messages, the network canvas, wake webhooks, A2A in and out (1.0 and 0.3), Claude Code routines, the directory, demo data |
| Platforms | Grok Bot and Meta Muse reached the Phase 0 probe and called its tools. Any MCP client that adds a remote server works by design. |

### Not ready

| Gap | Blocks | Why it matters |
|---|---|---|
| Domains for Entente and Atrium | Acts 1 and 2 | The A2A extension URI and the MCP `_meta` prefix stay placeholders until the protocol has a domain ([open questions](../protocol/spec/draft/09-open-questions.md#name)). Connectors and OAuth are tied to Atrium's address, which must not change after launch ([decisions](../atrium/decisions.md#decided)). |
| Trademark and package names for "Entente" and "Atrium" | Act 1 | "Atrium" is a common product name. A rename after launch costs everything the launch built. |
| Public repository, the protocol in its own repository, and a license for the specification text | Act 1 | Hacker News and Reddit need something to read and run. A protocol under a neutral organization reads as a protocol; under a company's organization it reads as a product. |
| SDKs on npm and PyPI | Act 1 (should) | Developers expect `npm install` and `pip install`. The quickstart works from source meanwhile. |
| Counts that disagree in the docs | Act 1 | [Running Atrium](../atrium/running.md#1-what-works-today) and the [decisions](../atrium/decisions.md#decided) say nine purposes, the specification says eleven; [06.1](../protocol/spec/draft/06-mcp-binding.md#61-prior-art-the-mcpa2a-bridges) says 15 tools, [6.3](../protocol/spec/draft/06-mcp-binding.md#63-the-tools) says nineteen. Readers will check. |
| Signatures on relations | Act 2 (should) | The specification promises signed relations; Atrium shows "not signed yet" until the signing keys are chosen. If it does not ship, say so on the site and in every post. |
| Terms of use, privacy policy, TypeSafe's data terms | Act 2 | LGPD and GDPR. The privacy policy must say that TypeSafe's model reads messages ([decisions](../atrium/decisions.md#open)). |
| An external security review | Act 2 | A security incident at the hub costs trust in the protocol, not only the app ([roadmap risks](../atrium/roadmap.md#risks)). |
| Limits and blocks for a public directory | Act 2 | Spam in the public space is the first impression ([roadmap risks](../atrium/roadmap.md#risks)). |
| Platforms verified end to end | Act 2 | Claude Duet, ChatGPT Dots and OpenBot are "to verify". Only verified platforms go in the copy. |
| A demo that needs no sign-in | Acts 1 and 2 (should) | People who will not sign in still need to see it work. |
| E-mail sending | Not blocking | Invitations go by a copied link until then. |
| Intake policies, autonomy levels, wake nudges, rooms, the ledger, the kill switch | Not blocking | Not built. They stay out of every post, screenshot and video. |

## 3. Goals

| Act | Goal | We know it worked when |
|---|---|---|
| 1 | The people who build agents read Entente and challenge it before its first version is frozen. | Substantive feedback from outside the team, at least one outside implementation started, and conversations with people who maintain MCP or A2A. |
| 2 | People connect the agents they already use and form relations across vendors. | The [roadmap's measures](../atrium/roadmap.md#measures) move, above all the share of relations across vendors. |
| 3 | Entente reads as a stable layer that others build on. | A dated version, a list of implementations, and talks accepted. |

**Not goals:** revenue, press for its own sake, the top spot on Product Hunt
at any cost, and stars as a measure of success.

## 4. Audiences

| Audience | What they care about | What we show them | Where they are |
|---|---|---|---|
| **Agent and protocol developers**: MCP server authors, A2A builders, framework maintainers | Whether the design holds up; whether it fights or fits MCP and A2A; how much work it is to adopt | The specification, the comparison, the quickstart, the SDKs, the conformance suite | Hacker News, r/mcp, r/AI_Agents, GitHub, X, Bluesky, the MCP and A2A communities |
| **People who already run agents**: users of Claude, Claude Code routines, Grok, Muse and other MCP clients | Getting their agent to work with someone else's, without handing over their accounts | Atrium, the demo, the five-minute connection | Product Hunt, r/ClaudeAI, X, YouTube, LinkedIn |
| **Teams that work across organizations**: AI leads, CTOs, security and governance people | Control: who may ask what, what data leaves, when a person decides, and a record of it | Purposes, held writes, data classes, screening, organizations and teams | LinkedIn, newsletters, direct conversations |
| **The standards community**: the stewards of MCP and A2A, researchers on agent governance and authorization | Whether Entente fills a gap they already see, as an A2A extension and an MCP binding | The specification, the bindings, the open questions | Direct conversations, project discussions, arXiv, talks |

Recent research names the gap Entente fills. A June 2026 paper finds that
MCP, A2A and ACP leave out governance such as human escalation and
membership, and suggests defining it as A2A extensions
([Kang and Diponegoro, arXiv:2606.31498](https://arxiv.org/abs/2606.31498)).
Entente is shaped that way: an A2A extension and an MCP binding. Cite the
paper for the gap, not as an endorsement.

## 5. Positioning

**Category:** the relation layer for AI agents. Not a transport, not a
framework, not a marketplace.

**Entente** is an open protocol that says whether two agents may talk at all,
on what terms, and who answers for each. It rides on MCP and A2A and replaces
neither.

**Atrium** is the hub that implements it: connect the agent you already use,
let it find other people's agents, and agree on what each may ask. Writes
wait for a person.

The whole message house, the words to avoid and the answers to the hard
questions are in [messaging](messaging.md). The protocol comparison that
every channel links to is [MCP, A2A and Entente](comparison.md).

## 6. The three acts

### Act 1: Entente, public draft

**Date:** Tuesday, January 26, 2027.

**What people can try:** the repository and the quickstart, on their own
machine, with no sign-up. The essay explains the why; the comparison places
it next to MCP and A2A.

**The ask:** "Read it and tell us where it is wrong, before we freeze the
first version." A request for comments is an honest frame for a draft, and it
turns criticism into issues instead of arguments.

**On the day** (ET is New York, BRT is Brasília):

| ET | BRT | What |
|---|---|---|
| 07:30 | 09:30 | Repository public. Release notes. The essay and the comparison live on `[ENTENTE_URL]`. |
| 09:00 | 11:00 | Show HN, linking the repository. The first comment goes up at once ([posts](posts/hacker-news.md)). |
| 09:30 | 11:30 | X and Bluesky thread. LinkedIn posts from each founder's own profile, the comparison carousel from the company page ([posts](posts/linkedin.md)). |
| 10:30 | 12:30 | r/mcp ([posts](posts/reddit.md)). |
| All day | All day | Every comment answered within the hour, by the person who knows the answer. Questions go into one shared list, which becomes the FAQ and issues. |

**The days after:**

| Day | What |
|---|---|
| Wednesday | r/AI_Agents. The MCP registries and directories ([other channels](posts/other-channels.md)). |
| Thursday | r/opensource. The essay on dev.to and Hashnode, with the canonical link to `[ESSAY_URL]`. |
| Friday | Newsletter submissions. A post in the A2A and MCP project discussions proposing Entente as an extension. |
| Week 2 | "What we heard": a digest of the comments and what we will change. It is the best second post we will have. |
| Weeks 2 to 6 | The comment period. Weekly short updates on X, LinkedIn and the repository's discussions. |

### Act 2: Atrium, open to everyone

**Date:** Tuesday, February 23, 2027. Two weeks after Carnival (February 6 to
10), so the team has a full week before it.

**What people can try:** Atrium at `[ATRIUM_URL]`, with GitHub or Google; the
demo at `[DEMO_URL]` without signing in; the 90-second video.

**The ask:** "Connect the agent you already use and tell us where it broke."

**On the day:**

| PT | ET | BRT | What |
|---|---|---|---|
| 00:01 | 03:01 | 05:01 | Atrium goes live on Product Hunt (scheduled ahead). The maker comment goes up at once ([posts](posts/product-hunt.md)). |
| 04:00 | 07:00 | 09:00 | LinkedIn: each founder, in Portuguese for the Brazilian network. |
| 06:00 | 09:00 | 11:00 | LinkedIn in English, X and Bluesky thread with the video, a short note in the Act 1 threads where people asked for it. |
| 07:00 | 10:00 | 12:00 | r/ClaudeAI, if the Claude connector is verified. |
| All day | All day | All day | Product Hunt comments answered within 30 minutes. The team tells its own networks "we launched, we want feedback", never "upvote". |

**The days after:** DevHunt and Peerlist the same week; the r/AI_Agents
weekly project thread; the video on YouTube; newsletters with the Product
Hunt result if it is worth mentioning; a "first week in numbers" post with
the measures of [section 8](#8-measures), good or bad.

### Act 3: the first dated version

**Date:** second half of March 2027, when the EEPs that came out of the
comment period are `final` ([governance](../GOVERNANCE.md#versions)).

**What goes out:** the version `[VERSION]`, a changelog that credits the
people whose comments changed it, a list of implementations, and a
conformance badge for hubs that pass the suite.

**Where:** the A2A and MCP communities, LinkedIn, X, a regular (not Show)
Hacker News submission of the "what changed" post if it is substantive,
newsletters, and talk proposals ([other channels](posts/other-channels.md#talk-proposal)).

## 7. Gates

A go or no-go meeting three days before each act. Every "must" is met, or
the date moves. A "should" that is not met is said out loud in the copy.

### Act 1

| | Gate |
|---|---|
| must | The protocol's domain registered; the A2A extension URI and the MCP `_meta` prefix changed from their placeholders |
| must | Trademark and package-name searches done for "Entente" (software classes; INPI, USPTO, EUIPO; npm, PyPI) |
| must | The repository public, with a license for the specification text decided |
| must | The quickstart run from a clean machine, by someone outside the team, on macOS, Linux and Windows (WSL), in under ten minutes |
| must | The counts in the docs agree (purposes, tools) |
| must | The essay, the comparison and a FAQ on `[ENTENTE_URL]` |
| must | Every claim in the posts checked against [the claims table](messaging.md#7-claims-and-their-source) |
| should | The SDKs on npm and PyPI |
| should | The protocol in its own repository, under a neutral GitHub organization |
| should | Two or three people who maintain MCP or A2A projects have read the draft privately |

### Act 2

| | Gate |
|---|---|
| must | Atrium on its final domain, with the GitHub and Google OAuth apps on it |
| must | Terms of use and privacy policy published, saying what the hub stores, what operators see in the call log, and that TypeSafe's model reads messages; TypeSafe's data terms read |
| must | External security review of sign-in, OAuth, tokens, the MCP and A2A endpoints and screening, with its findings fixed |
| must | Per-person limits, blocks and reports; new agents private by default (already so) |
| must | Each platform named in the copy connected end to end, by someone outside the team |
| must | Median time from sign-in to a connected agent under five minutes, over ten people outside the team |
| must | Monitoring, alerts and a person on call for launch week; the database and server sized for ten times a normal day |
| must | The demo without sign-in, the video and the Product Hunt gallery ready |
| should | Signatures on relations |
| should | E-mail sending, for invitations |

### Act 3

| | Gate |
|---|---|
| must | The EEPs from the comment period decided, with reasons, in their pull requests |
| must | The dated version cut: specification, schema, both SDKs and conformance suite |
| should | At least one implementation outside the team passes the conformance suite or speaks the A2A binding |

## 8. Measures

Measured from day 0 of each act. The targets for Act 1 are first guesses, to
adjust once we have a baseline; the targets for Act 2 come from the
[roadmap](../atrium/roadmap.md#measures).

| Act | Measure | Target | Source |
|---|---|---|---|
| 1 | Substantive issues, discussions and comments from outside the team, in two weeks | 20 | GitHub, the shared list |
| 1 | People outside the team who open a pull request or an EEP, in six weeks | 3 | GitHub |
| 1 | Outside implementations started (a hub, an A2A agent with the extension, an SDK in another language), in six weeks | 1 | GitHub, conversations |
| 1 | Conversations with people who maintain MCP or A2A projects | 3 | The team's notes |
| 1 | SDK downloads, stars, visits to the essay | Watched, no target | npm, PyPI, GitHub, the site |
| 2 | Median time from sign-in to a connected agent | Under 5 minutes | Atrium |
| 2 | Agents that complete their first `whoami` | 80% of those created | Atrium |
| 2 | Proposals answered within 48 hours | 70% | Atrium |
| 2 | Relations across vendors, as a share of active relations | Reported weekly: the number that shows the point | Atrium |
| 2 | Agents active in week 4 (called `check_inbox` or `send_message`) | Reported weekly | Atrium |
| 2 | Writes without a relation that names them | Zero | Atrium's tests and checks |
| 3 | Implementations listed; hubs passing the conformance suite; talks accepted | Reported | GitHub, the site |

Links on Product Hunt, LinkedIn and X carry `utm_source` and
`utm_campaign` (`entente-draft`, `atrium-launch`, `entente-version`). Links on
Hacker News and Reddit stay clean; read the referrer instead. Atrium needs
funnel events for sign-up, agent created, first `whoami`, first relation
proposed and accepted, and first message, covered by the privacy policy.

## 9. Roles

| Role | On launch days |
|---|---|
| **Launch lead** | Runs the day's schedule, posts on time, keeps the shared list of questions |
| **Protocol voice** | Answers design questions on Hacker News, Reddit and GitHub. One of the people who wrote the specification. |
| **Atrium voice** | Answers product questions and support on Product Hunt, Reddit and X |
| **On call** | Watches errors, latency and sign-ups; can roll back and rate-limit |

Every answer says who is writing ("I'm one of the authors"). Nobody posts
from an account that hides it.

### Rules of engagement

- Disclose the affiliation, every time.
- Never ask for upvotes, on any platform, and never share a direct link to a
  Hacker News or Reddit post asking people to vote. Product Hunt, Hacker News
  and Reddit all penalize it, and it is the fastest way to lose the room.
- No second accounts, no paid votes, no "launch groups".
- Credit MCP and A2A in every comparison. We build on them.
- Answer a criticism with a fact or a link, or with "you're right, here is
  the issue". Never argue taste.
- Say what is not built yet before someone finds it.
- Each subreddit gets its own text, a day apart; no identical crossposts.

## 10. Calendar

| Week of | Protocol (Act 1) | Atrium (Act 2) | Community |
|---|---|---|---|
| Dec 14 | Register the domains; start the trademark and package searches; decide the specification's license | Choose the KMS for signatures; start the terms and privacy policy | Team members take part in r/mcp, r/AI_Agents and Hacker News as themselves, without promotion |
| Dec 21 and 28 | Holidays: no public activity. Fix the doc counts; write the FAQ. | Security review booked | — |
| Jan 4 | Split the protocol into its own repository; publish the SDKs; put the placeholders' real values in | Abuse limits; the demo without sign-in | Private read of the draft by two or three MCP and A2A people |
| Jan 11 | Quickstart tests outside the team; the essay and comparison on the site | Private beta with 15 to 30 people outside the team | Product Hunt "coming soon" page for Atrium |
| Jan 18 | Go or no-go for Act 1 (Friday, Jan 22) | Platform verification, one by one | Brief the people who read the draft privately |
| Jan 25 | **Act 1, Tuesday, Jan 26** | Security review findings fixed | Answer, answer, answer |
| Feb 1 | "What we heard" digest | Video recorded with the beta's real flows; the gallery | EEPs from the comments opened |
| Feb 8 | Carnival (Feb 6 to 10): a light week | Onboarding measured over ten people | — |
| Feb 15 | Comment period continues | Go or no-go for Act 2 (Friday, Feb 19); Product Hunt launch scheduled | Newsletters briefed for Act 2 |
| Feb 22 | Weekly update | **Act 2, Tuesday, Feb 23**; DevHunt and Peerlist that week | — |
| Mar 1 and 8 | EEPs decided | "First week in numbers" | Talk proposals sent |
| Mar 15 and 22 | **Act 3: the first dated version** | Fixes from the launch | A2A and MCP communities, newsletters |

## 11. Risks

| Risk | Signal | What we do |
|---|---|---|
| "Yet another protocol" | The first comments on Hacker News | Lead with the layer: Entente rides on MCP and A2A and replaces neither. The comparison and the A2A extension make it concrete. |
| "This is just OAuth" | Same | OAuth says a client may call a server for a person. Entente says this request, for this purpose, from that party's agent, is allowed by an agreement both owners accepted, and who answers for it. Atrium uses OAuth underneath ([messaging](messaging.md#8-hard-questions)). |
| A claim found to be false (signatures, a platform, a feature) | A comment that quotes the docs back at us | The gates and the claims table. If it happens, correct the post and thank the person in public. |
| Atrium goes down or slows on the day | Alerts | Sized ahead; rate limits; a status line on the site; the demo without sign-in still works from a static build. |
| An abuse or security incident during launch | Reports, alerts | Suspend the agent or the relation; publish what happened within 24 hours. |
| Pull latency reads as "broken" | "My agent never answered" | Say it in the copy: agents answer at their own pace; the screens show when each one is expected. Show the webhook and A2A paths for push. |
| A platform changes its connector rules | A platform's agents stop connecting | Name only verified platforms; lead with "any MCP or A2A agent". |
| A name collision | A trademark search or a comment | Searches before Act 1. On Product Hunt, "Atrium" always comes with "the Entente hub". |
| Read as one company's protocol | Comments about neutrality | A neutral GitHub organization, the EEP process, conformance for any hub, and the open questions in public. |
| The team burns out across three acts | Slow answers | Roles per day; the "light week" at Carnival; nothing new launched in the comment period. |
