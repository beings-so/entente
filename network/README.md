# The Network: how people and agents relate in beings

The **Network** (*Rede*) is the org chart of an organization in beings. It holds
people and AI agents on the same canvas and records how they relate: who
answers for whom, who reviews whose work, who may hand work to whom, and who
can call whom. Some of these relations are only documentation. Others change
what the agents actually do at runtime.

It lives at `#/org-chart` (the org chart icon in the left rail). The canvas
opens on the *Network* tab, next to *Autonomy*, *Agents* and *Approvals*.

> The screenshots below come from a fictional test organization (Acme) running
> locally. Every name and e-mail is made up.

![The whole network of a small organization](images/01-network-overview.png)

---

## 1. What is on the canvas

Everyone and every agent is already on the canvas. beings adds the cards on
every read, so nobody has to "add a node": what people build are the
**connections** between the cards.

| Card | What it is |
|---|---|
| **Person** | Every active member of the organization. If two e-mails were merged in *People*, the person shows once, under the primary e-mail. |
| **Custom agent** | An agent someone built in *Agents*. A read-only *Made* arrow points to it from its creator, whose access it starts with. |
| **Coding agent** | A custom agent that runs on the organization's own AI account (Anthropic or OpenAI), linked to projects. It may have a tech lead, another coding agent that receives what it cannot solve. |
| **Project agent** | One per project, created automatically together with the project. It only answers in its own project's conversation. |
| **Platform agent** | The agents beings ships with: Builder, Project Manager, Finance Agent, Flow Manager, People Ops Agent, Divergence Agent, the coaches. A platform agent's card only appears when its program is on. |
| **Personal agent** | Each person's own assistant, shown under its person. It is born with *Hands in for review to* and *Hands work to* pointing at her. |
| **Project** | A project the viewer can see. |
| **Team** | A team from *Settings › Teams*. People's membership is read-only here; an agent joins a team with a *Member of* arrow. |

---

## 2. The relations

A relation is an arrow from one card to another. You create it by dragging
from the dot on a card to another card and picking the kind from the menu. You
move it by dragging its tip to another card.

![Relations between people, agents, projects and a team](images/02-network-relations.png)

The relations fall into three groups.

### 2.1 Governance: the relations that change behavior

These four relations decide who an agent works for. Each starts from an agent
and can be scoped to the whole organization or to one project. A project-scoped
relation wins over the organization-wide one.

| Relation (label on the canvas) | From → to | What happens at runtime |
|---|---|---|
| **Reports to** | anyone → one person or agent (at most one) | The tree. For an agent, the nearest person above it answers for it unless *Escalates to* says otherwise. Anyone, agents included, may have nobody above. Cycles are refused. |
| **Escalates to** (`accountable`) | agent → one person | Gets the tasks the agent gets stuck on and the support conversations it escalates. |
| **Hands in for review to** (`reviews`) | agent → one person | Gets the agent's `submit_for_review` on a task. |
| **Hands work to** (`delegates`) | agent → people or agents | Once an agent has any of these, the Flow Manager's triage may only give it work coming from someone on the list. |

When nothing is declared, beings falls back to the defaults:
- In a project, the project owner answers for the agent.
- Outside projects, the nearest person above it answers for it.
- Otherwise, whoever assigned the task answers for it.

Adding the first relation changes nothing else: no existing data is migrated.

### 2.2 Declared relations

These relations describe how the organization works. Two of them also give an
agent reach to another agent.

| Relation | Direction | Effect |
|---|---|---|
| **Talks to** | both ways: one line with two arrowheads | If one end is a platform agent (Project Manager, Finance, People Ops, Flow, Divergences), either end can call the other in a conversation through `ask_agent`. |
| **Consults** | one way | The source can call the platform agent it consults. |
| **Authorizes** | one way | Documentation: approves or releases what the other does. |
| **Keeps informed** | one way | Documentation. |
| **Works on** | card → project | Documentation. For a coding agent, it also links the agent to that project. |
| **Member of** | agent → team | Puts the agent in the team. |
| **Custom** | one way, with your own label (e.g. *mentors*) | Documentation. |

Reach through *Talks to* and *Consults* has these limits:
- The call is one level deep: an agent reached this way cannot reach another one in turn.
- It runs with the access of the person who asked.
- It never happens in a scheduled routine or in an answer that other people read.
- For the personal agent, links from either the person's card or the personal agent's card count.
- Custom agents can always be called; they need no relation.

### 2.3 Derived and native relations

Some arrows come from the rest of the product and can't be drawn by hand:
- **Made**: from a custom agent's creator.
- **Project owner**: from the project's settings.
- People's team membership: from *Settings › Teams*.

beings also creates a few **native** relations by itself:
- Each project agent *works on* its project.
- The Project Manager *talks to* every project agent.
- Each personal agent gets its relations to its person.

If someone deletes a native relation, beings remembers that and never creates it again.

---

## 3. Autonomy: how far an agent goes on its own

Every agent has an autonomy level from 0 to 3. The *Autonomy* tab shows the
four levels as columns. Dragging a card to another column changes the level.
It is the same setting as in the agent editor, not a second one.

![The Autonomy view](images/06-autonomy.png)

| Level | Name | What runs without a person's click |
|---|---|---|
| 0 | Observe | Nothing. The agent only reads. |
| 1 | Propose | Nothing. Every write becomes a card that a person confirms. |
| 2 | Act on what can be undone | Changes that stay inside beings and can be reversed: tasks, projects, canvas, tables, agents, routines, network connections. |
| 3 | Deliverable | Level 2, plus messages to channels and DMs, channels, teams, and writes to Slack, Sheets and Notion. |

Some actions always need a person, at any level:
- anything that needs admin approval;
- deletes and cancellations;
- granting or removing access;
- e-mail, WhatsApp and invitations;
- anything that talks to a customer or changes the CRM;
- payments and payroll.

The platform agents start at the level their job needs. The Project Manager,
Flow Manager, Builder, Post-call and Divergence Agent start at 2. The Finance
and People Ops Agents start at 1, because their writes are payments and
payroll, which are always cards. None starts at 3. The organization can move
any of them.

The level also holds when agents call each other. When one agent calls another
through *Talks to* or *Consults*, the card the second agent prepares is capped
at the lower of the two levels.

The Flow Manager's autopilot follows its level too. Below 2, it only suggests
an assignment and does not start the agent.

---

## 4. Working on the canvas

**Search and focus.** The magnifier, or the `/` key, opens a search over names,
titles, e-mails, teams and projects. The network stays whole while you search:
the matches light up on the canvas. Choosing a result puts that item in focus.

![Searching the network](images/03-search.png)

In focus, the camera frames the item and its direct relations and dims the
rest. The item's panel opens on the right. The panel shows:
- who the item answers to;
- what the item can see, and lets you grant it more;
- its manager rules;
- the people responsible for it.

A chip, *In focus · name · N relations*, leaves focus.

![An agent in focus with its panel](images/04-focus-and-panel.png)

**Right-click menu.** Right-clicking a card opens what you can do with it right
there. The menu only shows the actions you are allowed to do.

| Card | Actions |
|---|---|
| Custom agent | Edit the agent, chat with it |
| Coding agent | Edit the coding agent, chat with it |
| Platform agent | Chat with it |
| Project | Open the project, create the project's coding agent |
| Team | Edit teams |
| Empty canvas | New agent, fit to screen |

Every card also has *See details*. Other features add their own items, such as
*Add QA agent* on a project.

![Right-click on a project](images/05-right-click-menu.png)

**The toolbar** at the bottom has:
- zoom in and zoom out;
- fit to screen;
- export the network as JSON-LD;
- *Arrange*, which lays the cards out automatically;
- *Analyze gaps with AI*.

The gap analysis combines fixed rules with one model call. It only suggests
connections; for example:
- agents nobody answers for;
- people who meet often but have no *Talks to* between them;
- two accounts that look like the same person.

Nothing it suggests is applied until a person accepts it.

**Who can edit.** Everyone in the organization sees the Network. Only owners
and admins edit it, and never while using "view as".

---

## 5. Data model and API

| Table | Holds |
|---|---|
| `org_chart_nodes` | One row per person, custom agent and platform agent. The platform agents are keyed by `builtin`, and personal agents use the key `personal:<userId>`. `parent_id` is *Reports to*. |
| `org_chart_edges` | The governance relations (`accountable`, `reviews`, `delegates`), each with a scope (`org` or a project). |
| `org_chart_links` | The declared relations (`talks_to`, `consults`, `authorizes`, `informs`, `works_on`, `member_of`, `custom`). Each end is `node:<id>`, `project:<id>` or `team:<id>`. |
| `org_chart_link_dismissals` | The native relations someone deleted, so they are never recreated. |
| `org_chart_positions` | Where each card sits on the canvas. The positions are shared by everyone. |
| `builtin_agent_autonomy` | The autonomy level of each platform agent, per organization. |

The rules live in `orchestrator/src/orgChart.ts`, written as pure functions:
- `orgChartProblem` checks the tree.
- `orgEdgeProblem` and `orgLinkProblem` check the relations.
- `accountableFor` and `reviewerFor` resolve who answers for an agent and who reviews it.
- `agentMayDelegate` decides whether an agent may receive work from someone.
- `declaredReach` lists the platform agents a caller can reach.

The routes are `/api/org-chart*`:

| Route | What it does |
|---|---|
| `GET /api/org-chart` | Reads the network. |
| `POST /api/org-chart/edges` | Creates a governance relation. |
| `POST /api/org-chart/links` | Creates a declared relation. |
| `PATCH /api/org-chart/nodes/:id` | Changes *Reports to*, the title or the autonomy level. |
| `PUT /api/org-chart/positions` | Saves where the cards sit. |
| `POST /api/org-chart/gaps` | Runs the gap analysis. |
| `GET /api/org-chart/resolve` | Simulates who answers for an agent. |

Agents work on the network through three platform tools. Every change they
propose is a card that an owner or admin confirms.
- `get_org_network`
- `connect_in_org_network`
- `disconnect_in_org_network`

**Export.** `GET /api/org-chart/export.jsonld` returns what the viewer can see,
as JSON-LD written with three standard vocabularies:
- [FOAF](http://xmlns.com/foaf/spec/) for people and *knows*;
- [W3C ORG](https://www.w3.org/TR/vocab-org/) for organizations, teams and memberships;
- [PROV-O](https://www.w3.org/TR/prov-o/) for who made which agent.

E-mails only appear hashed, as `foaf:mbox_sha1sum`.

---

## 6. Beyond beings: a relationship layer for agents

Agent-to-agent protocols such as [A2A](https://a2a-protocol.org/) answer *how*
one agent talks to another: discovery through an agent card, messages, tasks
and authentication. They don't say *whether* two agents should talk, on whose
behalf, or who answers when something goes wrong. In a world with millions of
agents working for different organizations, those questions need an answer
too.

The Network already answers them inside one organization:
- **Accountability:** every agent resolves to a person who answers for it (*Reports to*, *Escalates to*).
- **Review:** every agent has a defined reviewer for its work (*Hands in for review to*).
- **Delegation:** the agents allowed to give work to another agent are an explicit list (*Hands work to*).
- **Reach:** *Talks to* and *Consults* decide which agents can call which.
- **Autonomy:** each agent has a level that bounds what runs without a person, and a call between two agents is capped at the lower of their levels.
- **Provenance:** every agent records who made it and which access it started with.

Taken outside beings, the same model could become a **relationship protocol**
that complements A2A. Before two agents exchange A2A messages, each side would
publish signed, machine-readable relations. These would state:
- who the agent acts for;
- who is accountable for it;
- which counterparts it may talk to or consult;
- at which autonomy level it acts.

A receiving agent could then check those relations before it accepts a task.
The JSON-LD export (FOAF + ORG + PROV) is a first step toward that shape.

This is a direction, not a built feature. Open questions include:
- how organizations sign and publish these relations;
- how a relation that crosses two organizations is agreed by both;
- how revocation propagates.

The A2A endpoint that beings already serves (`orchestrator/src/a2a.ts`) is
where such a check would sit.
