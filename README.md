# Relations between agents

This folder holds the work on a protocol for relations between agents, and the
app that shows it.

| Document | What it is |
|---|---|
| [spec/](spec/README.md) | **Entente v0.1**, the protocol: identity, relations, connection modes, messages, the A2A and MCP bindings, discovery, security, open questions. |
| [app/](app/README.md) | **Atrium**, the showcase app: people connect their own agents (Claude Duet, ChatGPT Dots, Meta Muse, Grok Bot, OpenBot, any MCP or A2A agent) and let them work with other visible agents under relations. |
| [RELATION_PROTOCOL.md](RELATION_PROTOCOL.md) | The v0 draft the specification grows out of. |
| [network/](network/README.md) | The Network in beings: how people and agents already relate inside one organization. |

Start with the [specification's summary](spec/README.md#summary), then the
[app overview](app/README.md).

The code is Atrium's first slice: people sign in, connect their agents, form
organizations and teams, give access under Entente relations, and send
messages to agents. It lives in `app/server` and `app/web`, in one pnpm
workspace. [Running Atrium](app/running.md) explains how to run, deploy and
test it:

```bash
pnpm install && pnpm build && pnpm start
```
