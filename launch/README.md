# Launch

How Entente and Atrium go public: the plan, what we say, where we say it, and
the posts themselves.

**Status:** draft, December 14, 2026. Nothing here is published yet.

| Document | What is in it |
|---|---|
| [Strategy](strategy.md) | The three acts, the gates each one must pass, the calendar, the measures, the roles and the risks |
| [Messaging](messaging.md) | The one line, what each product is in 25, 50 and 100 words, the pillars and their proof, the words to avoid, and answers to the hard questions |
| [Channels](channels.md) | Every channel we considered, scored, with a verdict, and the rules of each one we use |
| [MCP, A2A and Entente](comparison.md) | How the three protocols compare and fit together. Written to be published as it is. |
| [Posts](posts/README.md) | Ready-to-edit copy for each channel: Hacker News, Reddit, LinkedIn, Product Hunt, X and Bluesky, the launch essay, the demo video, and the smaller channels |
| [Technical report](arxiv/README.md) | A draft for arXiv on the design, the implementation and its evaluation, with what is still missing before submission |

## Before the repository goes public

This folder is a working plan. It holds no secrets, but the
[inventory](strategy.md#2-where-we-stand) lists what is not built yet, and the
posts carry placeholders. Before the repository (or the protocol's own
repository) goes public, either move this folder somewhere private or read it
again as if a stranger were reading it.

## Placeholders

The posts use these placeholders until the values exist. Replace every one
before posting; `grep -rn "\[[A-Z_]*\]" launch/` finds them.

| Placeholder | What goes there |
|---|---|
| `[ENTENTE_URL]` | The protocol's site, once its domain is registered |
| `[ATRIUM_URL]` | Atrium's production address |
| `[REPO_URL]` | The public repository (the protocol's own, once split) |
| `[DEMO_URL]` | The read-only demo that needs no sign-in |
| `[VIDEO_URL]` | The demo video |
| `[ESSAY_URL]` | The launch essay on the protocol's site |
| `[COMPARISON_URL]` | The comparison page on the protocol's site |
| `[PLATFORMS]` | Only the platforms verified end to end at the time of posting |
| `[VERSION]` | The first dated version of the specification, such as `2027-03-16` |
| `[CHANGES_URL]` | The "what changed" post that comes with the dated version |
| `[ONE_THING_WE_CHANGED]` | One concrete change that came from the comments, in a sentence |
| `[NUMBER]` | How many people outside the team opened an issue or a proposal |
| `[WHAT_IS_NEXT]` | The next step after the dated version, in a sentence |
| `[MAKER_NAME]`, `[EDITOR_NAME]`, `[SIGNATURE]` | The person posting, the newsletter editor, the sender's signature |
