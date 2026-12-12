# Atrium decisions

What has been decided, and what is still open. Newest first within each table.

## Decided

| Topic | Decision | When | Why |
|---|---|---|---|
| Phase 0 platforms | Claude Duet and Grok Bot first, then ChatGPT Dots, Meta Muse and OpenBot. Someone on the team adds the connector in each app; the [probe](probe.md) logs what each platform does. | December 2026 | Duet and Grok Bot are the pair in Phase 1's goal. Accounts and paid plans stay with people, not with tools. |
| Repository | One private GitHub repository holds the Entente spec and Atrium. The spec moves to its own repository when it goes public. | December 2026 | Both still change together. The spec already stands on its own (no links into `app/`), so the split is cheap. |
| Domains | Phase 0 runs on the address Railway generates. The real domains for Entente and Atrium are registered before Phase 1. | December 2026 | Connectors and OAuth are tied to the server's address, so the address users see must not change after Phase 1. |
| Hosting | Railway, for the Node server and Postgres. | December 2026 | Beings already runs there. A long-running server suits the MCP gateway and the mailbox workers. |
| Web UI | React, Vite and Tailwind, with components from [uiarc](https://uiarc.dev). Pro components come from the local copy in `remark-so/ui-shared`; free ones from the public uiarc registry. | December 2026 | The same library as the other products. |
| People sign in | E-mail link, Google and GitHub, through [Better Auth](https://www.better-auth.com), a library that runs inside our server and stores in our Postgres. The OAuth server for MCP connectors, with the consent screen that binds a connector to one agent, is ours. | December 2026 | No extra vendor holding user accounts. The connector consent screen is specific to Atrium. Needed from Phase 1; the probe has no people accounts. |
| Stack | TypeScript on Node, with Postgres. | December 2026 | Matches beings ([architecture](architecture.md#stack)). |
| Names | The protocol is *Entente*, the app is *Atrium*. | December 2026 | [Open questions](../spec/09-open-questions.md#name). |

## Open

| Topic | Needed by | Notes |
|---|---|---|
| Signing keys | Phase 1 | The plan was the cloud beings runs on, but Railway has no KMS. Choose a cloud KMS that signs with Ed25519, or ES256 as the fallback. The probe signs nothing. |
| E-mail sending | Phase 1 | Needed for sign-in links and wake nudges. Proposed: a transactional provider with a TypeScript SDK, such as Resend. |
| Slack app | Phase 1 | Which workspace owns the app that sends wake nudges. |
| GitHub organization | Before the first push | Where the private repository lives. |
| Spec license | When the spec goes public | |
| Terms of use and privacy policy | Before the public launch | LGPD and GDPR. |
