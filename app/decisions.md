# Atrium decisions

What has been decided, and what is still open. Newest first within each table.

## Decided

| Topic | Decision | When | Why |
|---|---|---|---|
| People sign in | GitHub and Google, with OAuth 2 and PKCE written in our server, and sessions in our Postgres. One account per person: the same verified e-mail from both providers lands in the same account. E-mail links come when e-mail sending is chosen. Replaces the earlier choice of Better Auth. The OAuth server for MCP connectors, with the consent screen that binds a connector to one of the person's agents, is ours. | December 2026 | Organizations and teams live in Entente relations, so an auth library's own organization model would duplicate them. The database layer is plain SQL, tested on PGlite, and the project already has a tested OAuth server. Still no vendor holds user accounts. |
| Organizations and teams | Brought forward from Phase 3 to Phase 1. Organizations and teams are hosted Entente parties (`org:<name>@<hub>`, `team:<org>.<team>@<hub>`); every team belongs to one organization, and a person joins a team only after joining its organization. Membership is a `member_of` relation, and a relation with a group holds for each active member ([spec 2.10](../spec/02-relations.md#210-relations-with-groups)). Verified domains stay in Phase 3. | December 2026 | People want to share an agent with a team or a whole company in one step, not person by person. |
| Operators | Operators come only from the `OPERATOR_EMAILS` setting. They see every call and adopt agents made before people accounts. Nobody else is an operator, in development too. | December 2026 | The call log holds every agent's traffic. An empty setting must not make everyone an operator. |
| Who can sign up | Anyone with a GitHub or Google account. | December 2026 | A showcase is meant to be tried. Limits per person stay ([architecture](architecture.md#4-limits-in-the-showcase)). |
| Phase 0 platforms | Claude Duet and Grok Bot first, then ChatGPT Dots, Meta Muse and OpenBot. Someone on the team adds the connector in each app; Atrium's call log records what each platform does ([running Atrium](running.md#4-test-a-platform)). | December 2026 | Duet and Grok Bot are the pair in Phase 1's goal. Accounts and paid plans stay with people, not with tools. |
| Repository | One private GitHub repository, [`Empreiteiro/entente-atrium`](https://github.com/Empreiteiro/entente-atrium), holds the Entente spec and Atrium. The spec moves to its own repository when it goes public. | December 2026 | Both still change together. The spec already stands on its own (no links into `app/`), so the split is cheap. |
| Domains | Phase 0 runs on the address Railway generates. The real domains for Entente and Atrium are registered before Phase 1. | December 2026 | Connectors and OAuth are tied to the server's address, so the address users see must not change after Phase 1. |
| Hosting | Railway, for the Node server and Postgres. | December 2026 | Beings already runs there. A long-running server suits the MCP gateway and the mailbox workers. |
| Web UI | React, Vite and Tailwind, with components from [uiarc](https://uiarc.dev). Pro components come from the local copy in `remark-so/ui-shared`; free ones from the public uiarc registry. | December 2026 | The same library as the other products. |
| Stack | TypeScript on Node, with Postgres. | December 2026 | Matches beings ([architecture](architecture.md#stack)). |
| Names | The protocol is *Entente*, the app is *Atrium*. | December 2026 | [Open questions](../spec/09-open-questions.md#name). |

## Open

| Topic | Needed by | Notes |
|---|---|---|
| Signing keys | Phase 1 | The plan was the cloud beings runs on, but Railway has no KMS. Choose a cloud KMS that signs with Ed25519, or ES256 as the fallback. Until then Atrium signs nothing, and relations show "not signed yet". |
| E-mail sending | Phase 1 | Needed for sign-in links, invitation e-mails and wake nudges. Proposed: a transactional provider with a TypeScript SDK, such as Resend. Until then, invitations go by a link the person copies. |
| Slack app | Phase 1 | Which workspace owns the app that sends wake nudges. |
| Spec license | When the spec goes public | |
| Terms of use and privacy policy | Before the public launch | LGPD and GDPR. |
