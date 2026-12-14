# Channels

Every channel we considered, scored for this launch, with a verdict. The
platforms' rules change; the notes below are what we found in December 2026,
and each one should be read again on the platform itself the week before
posting.

## 1. The scores

**Fit**: how many of the people we want are there. **Reach**: how far one
good post travels. **Effort**: what it costs us. **Risk**: what a bad post
costs us. Each from 1 (low) to 3 (high).

| Channel | Act | Fit | Reach | Effort | Risk | Verdict |
|---|---|---|---|---|---|---|
| Hacker News (Show HN) | 1 | 3 | 3 | 2 | 3 | **Primary** |
| Reddit (r/mcp, r/AI_Agents) | 1 | 3 | 2 | 2 | 2 | **Primary** |
| Reddit (r/ClaudeAI) | 2 | 3 | 2 | 1 | 2 | **Primary**, if the Claude connector is verified |
| Reddit (r/opensource) | 1 | 2 | 2 | 1 | 1 | Secondary |
| Reddit (r/LocalLLaMA, r/selfhosted) | later | 2 | 3 | 2 | 3 | **Later**: when self-hosting Atrium has its own guide |
| Reddit (r/programming) | later | 1 | 3 | 1 | 3 | Later: a design essay only, never the product |
| Reddit (r/SideProject, r/coolgithubprojects) | 2 | 1 | 1 | 1 | 1 | Optional |
| LinkedIn (founders' profiles) | 1, 2, 3 | 2 | 2 | 1 | 1 | **Primary** |
| LinkedIn (company page, carousel) | 1 | 2 | 1 | 2 | 1 | Secondary |
| Product Hunt | 2 | 2 | 3 | 3 | 2 | **Primary**, for Atrium only |
| X | 1, 2, 3 | 3 | 2 | 1 | 1 | **Primary** |
| Bluesky | 1, 2, 3 | 2 | 1 | 1 | 1 | Secondary: the X thread, adapted |
| GitHub (the repository itself, topics, Discussions, releases) | 1 | 3 | 2 | 1 | 1 | **Primary**: it is where every other channel lands |
| MCP registries and directories | 1 | 3 | 2 | 1 | 1 | **Primary**: Atrium is a remote MCP server |
| Awesome lists (MCP, A2A, agents) | 1 | 2 | 1 | 1 | 1 | Secondary |
| A2A and MCP project discussions | 1, 3 | 3 | 1 | 2 | 2 | **Primary** for Act 3; a careful start in Act 1 |
| The launch essay (our site, then dev.to and Hashnode) | 1 | 3 | 2 | 2 | 1 | **Primary**: every other post links to it |
| DevHunt | 2 | 3 | 1 | 1 | 1 | Secondary |
| Peerlist Launchpad | 2 | 2 | 1 | 1 | 1 | Secondary |
| Newsletters (AI engineering, developer tools) | 1, 2, 3 | 3 | 2 | 1 | 1 | Secondary: pitch, don't pay |
| YouTube (the demo, a walkthrough) | 2 | 2 | 2 | 2 | 1 | Secondary: the video is needed anyway |
| Discord and Slack communities | 1, 2 | 2 | 1 | 2 | 2 | Secondary: take part, don't drop links |
| Talks (AI engineering conferences, MCP and A2A events, TDC in Brazil) | 3 | 3 | 2 | 3 | 1 | **Later**: proposals go out in March |
| Podcasts | 3 | 2 | 2 | 2 | 1 | Later: after there are implementations to talk about |
| arXiv technical report | 3 | 2 | 1 | 3 | 1 | Later: credibility with the researchers already writing about the gap |
| TabNews (Brazil) | 1 | 2 | 1 | 1 | 1 | Secondary: a technical post in Portuguese |
| Hipsters Ponto Tech and other Brazilian podcasts | 3 | 2 | 1 | 2 | 1 | Later |
| Lobsters | later | 2 | 2 | 1 | 2 | Opportunistic: invite-only; only if a member submits the essay |
| Indie Hackers | — | 1 | 1 | 1 | 1 | **Skip**: not an indie revenue story |
| Uneed, Fazier, Microlaunch, BetaList, AI tool directories | — | 1 | 1 | 1 | 1 | **Skip** at launch: mostly backlinks; Uneed's free queue is weeks long |
| Press (tech news sites) | — | 1 | 3 | 3 | 2 | **Skip** now; revisit after Act 3 with numbers. InfoQ and The New Stack cover protocols and are the first to try. |
| Paid ads | — | 1 | 2 | 2 | 1 | **Skip**: a protocol is not bought from an ad |

## 2. Primary channels

### Hacker News

**Why:** the single place where the people who will judge a protocol read
it, and argue about it, on the same day.

**Rules that matter** ([Show HN](https://news.ycombinator.com/showhn.html),
[guidelines](https://news.ycombinator.com/newsguidelines.html)):

- Show HN is for something people can try. The repository and the
  quickstart qualify; a landing page or a waitlist does not. No sign-up wall:
  link the repository, not Atrium's sign-in page.
- Titles up to 80 characters, plain, without superlatives.
- Don't ask for upvotes, and don't share the link to the post for votes.
  Votes from a ring are detected and the post is buried.
- The maker's first comment explains what it is, why, and what is not done.

**Our play:** Show HN on the morning of Act 1 (09:00 ET), linking the
repository, with the first comment ready ([post](posts/hacker-news.md)). The
protocol voice stays in the thread all day. Act 3 is a regular submission of
the "what changed" post, only if it says something new.

**If it does not take:** a Show HN that gets no attention can be posted
again later; don't repost the same week.

### Reddit

**Why:** the subreddits about MCP and agents are where builders compare
tools in the open, and they reward posts that teach something.

**Rules that matter:** each subreddit has its own rules on self-promotion;
read the sidebar the week before. Many still expect most of an account's
activity to be something other than its own links. New accounts and low
karma are filtered. Disclose that you built it. Use the project flair where
there is one. r/AI_Agents has a weekly thread for projects.

**Our play:**

| Subreddit | Act | Angle |
|---|---|---|
| r/mcp | 1 | The MCP binding: how an agent that can only call tools gets a mailbox and can be asked. A design question at the end. |
| r/AI_Agents | 1 | The governance question: how do you decide which outside agents yours may take requests from? A discussion first, the project second. Also the weekly project thread. |
| r/opensource | 1 | An open protocol with a reference implementation, MIT, looking for implementers and critics. |
| r/ClaudeAI | 2 | Atrium with Claude and Claude Code routines: your Claude works with other people's agents, and writes wait for you. |
| r/LocalLLaMA, r/selfhosted | later | Running your own hub, with local agents. Only once self-hosting has a guide and a compose file. |

The posts are in [posts/reddit.md](posts/reddit.md). One subreddit a day, a
different text each time.

### LinkedIn

**Why:** the founders' networks, and the audience that cares about control
and accountability: AI leads, CTOs, governance and security people. It is
also the Brazilian network.

**What works** (common practice, not documented by LinkedIn): posts from a
person's own profile travel further than a company page's; a link in the
post body seems to cut reach, so the link goes in the first comment; document
posts (a PDF carousel) do well for explanations; weekday mornings in the
audience's time zone.

**Our play:** each founder posts in their own words, in English and in
Portuguese for the Brazilian network, on the day of each act; the company page
posts the comparison as a carousel in Act 1 ([posts](posts/linkedin.md)).

### Product Hunt

**Why:** the largest one-day audience for a product people can sign up for.
It fits Atrium, not the protocol alone.

**Rules that matter** (from Product Hunt's launch guide and its featuring
rules, as reported in December 2026; read the current
[launch guide](https://www.producthunt.com/launch) before scheduling):

- Free. Launches can be scheduled ahead and go live at 12:01 a.m. Pacific.
- Being featured on the home page is an editorial choice; it cannot be bought
  or applied for. It weighs whether the product is useful, new, well made or
  creative.
- Asking for upvotes, or rewarding them, breaks the rules and can push a
  launch down or off the home page.
- A waitlist only counts if it gives access at once. Atrium does.

**Our play:** Act 2, Tuesday. "Atrium, the Entente hub" as the name. A
gallery that shows the flow, the 90-second video, the maker comment at
12:01, the team in the comments all day ([post](posts/product-hunt.md)).
A "coming soon" page from mid-January. Ranking is not the goal: the
measures in the [strategy](strategy.md#8-measures) are.

Launching on a weekend would be easier to rank and get less traffic. We want
the traffic.

### X and Bluesky

**Why:** where the people who build with MCP and A2A talk to each other in
public, and where a 30-second clip travels.

**Our play:** a thread on each act, with the video or the diagram natively
uploaded, the link in a reply. Reply to people already discussing agent
permissions, with something useful, not a link. The same thread on Bluesky
([posts](posts/x-and-bluesky.md)).

### GitHub, registries and lists

**Why:** every other channel ends here. A visitor decides in one screen
whether to read on.

**Our play:**

- The README answers what, why and how to try in the first screen, links the
  comparison and the quickstart, and says what is not built.
- Topics (`mcp`, `a2a`, `ai-agents`, `agent-protocol`, `model-context-protocol`),
  a social preview image, Discussions on, a few `good first issue`s, release
  notes for the draft.
- Atrium listed in the official MCP Registry and the main MCP directories as
  a remote server, and Entente in the awesome lists for MCP, A2A and agents
  ([posts](posts/other-channels.md)).

### The A2A and MCP communities

**Why:** Entente is shaped as an A2A extension and an MCP binding. The people
who steer those projects are the ones whose opinion lasts.

**Our play:** before Act 1, a private read by two or three people who
maintain MCP or A2A projects. On Act 1, a post in the projects' public
discussions asking for feedback on Entente as an extension, written as a
proposal, not an announcement. In Act 3, the dated version
([posts](posts/other-channels.md#a2a-and-mcp-discussions)).

## 3. Secondary and later channels

- **The launch essay** on the protocol's site, then on dev.to and Hashnode
  with the canonical link back. Every post links to it or to the comparison
  ([essay](posts/essay.md)).
- **DevHunt** (weekly launches for developer tools, voted by developers who
  sign in with GitHub) and **Peerlist Launchpad**, in Act 2's week.
- **Newsletters.** AI engineering and developer-tool newsletters take
  submissions; some also pick up what is discussed on Reddit, Hacker News and
  Discord. A short, specific pitch after Act 1 and after Act 2
  ([pitch](posts/other-channels.md#newsletter-pitch)).
- **YouTube.** The demo video, and a ten-minute walkthrough of the quickstart
  for people who learn by watching.
- **Discord and Slack.** The MCP, A2A and agent-framework communities. Answer
  questions about agent permissions where they come up; post the project only
  in the channels meant for it.
- **Talks.** Proposals in March for the AI engineering conferences, MCP and
  A2A community events, and TDC in Brazil ([abstract](posts/other-channels.md#talk-proposal)).
- **Podcasts,** once there are implementations to talk about.
- **An arXiv technical report** on the design, written for the researchers
  already describing the gap in MCP and A2A.

## 4. Brazil

The founders are in Brazil, and Atrium screens Portuguese as well as English.
That is an edge worth using, after the English launch, not instead of it.

- LinkedIn in Portuguese on each act's day.
- TabNews: a technical post in Portuguese on why agents need relations, not
  an announcement.
- TDC and Python Brasil for talks; Hipsters Ponto Tech for a podcast, in Act 3.
- Carnival (February 6 to 10, 2027) is a light week: nothing launches in it.
