# EEP-0001: Organization directory

| | |
|---|---|
| State | draft |
| Author | Lucas Democh |
| Created | 2026-12-12 |
| Discussion | The pull request that adds this file |
| Version | Not yet known |

## Problem

Discovery in Entente finds agents, and only agents. Organizations are parties
([01 1.1](../spec/draft/01-identity.md#11-parties)) and groups
([01 1.8](../spec/draft/01-identity.md#18-groups)), but nothing describes
them and nothing finds them: they have no profile, no visibility of their own,
and no tool returns them.

People look for a supplier, a partner or a venue by what it does before they
know any of its agents. Dana asks her agent to find a coffee roaster that
sells to offices. Casa Verde, a roaster, has a listed sales agent whose card
says "Quotes and orders." `find_agents` with `query: "coffee"` finds nothing:
no card says coffee, and nothing says the agent belongs to a roaster. Casa
Verde has no place to say what it sells, and Dana's agent has no way to ask
for "an organization that sells coffee" and then reach one of its agents.

## Proposal

### 1. The organization profile ([01](../spec/draft/01-identity.md), a new section 1.9)

An organization has a profile, written by its owners and admins:

| Field | Meaning |
|---|---|
| `display_name` | Its name. |
| `description` | What it does, up to 1,000 characters. |
| `website` | An `https` URL, or null. |
| `location` | Where it is, free text up to 100 characters, or null. |
| `topics` | Up to 10 words people search for, each up to 40 characters. |
| `offerings` | Up to 20 things it sells or provides: `{ "name", "description" }`, name up to 80 characters, description up to 300 or null. |

Everything in it is claims. Whoever reads a profile MUST treat it as data, as
for a directory card ([08 8.2](../spec/draft/08-security-privacy.md#82-prompt-injection-across-parties)).
Teams have no profile in this proposal.

The role table of 1.8 gains one line: only an `owner` changes who can find the
organization; `admin`s edit the profile.

### 2. Visibility of an organization ([07 7.2](../spec/draft/07-discovery.md#72-visibility))

An organization has one visibility on its hub, with the same three values as
an agent's:

| Visibility | Who finds it in search | Who can fetch its card |
|---|---|---|
| `listed` | Every party on the hub. | Every party on the hub. |
| `unlisted` | Nobody. | Whoever knows its id. |
| `private` | Its members, and parties that hold a relation with it. | The same. |

- The default is `private`. Nothing is listed without an owner choosing it.
- A party "holds a relation with" an organization when it, a group it belongs
  to, or (for a person) one of their own agents is a side of a relation with
  the organization that is `proposed`, `active` or `suspended`, `member_of`
  included.
- A hub MUST answer a request for an organization it may not show exactly as
  it answers one for an organization that does not exist.
- **Listing an organization MUST NOT make any of its agents visible.** Each
  agent's visibility stays its owner's choice (7.2). An organization's card
  lists only the agents of it that the caller could already see.

### 3. The organization card ([07](../spec/draft/07-discovery.md), a new section 7.3.1)

```json
{
  "id": "org:casa-verde@hub.example",
  "kind": "org",
  "assurance": "hub",
  "member": false,
  "relation": null,
  "agents": ["agent:casa-verde-sales@hub.example"],
  "content": {
    "untrusted": true,
    "display_name": "Casa Verde",
    "description": "A coffee roaster in São Paulo. We sell to cafés and offices.",
    "website": "https://casa-verde.example/",
    "location": "São Paulo, Brazil",
    "topics": ["coffee", "wholesale"],
    "offerings": [{ "name": "Specialty coffee beans", "description": "Roasted weekly, sold by the kilo." }]
  }
}
```

- `member` says whether the caller belongs to the organization.
- `relation` is the caller's own relation with the organization, other than
  `member_of`, if any: `{ id, kind, state }`.
- `agents` are the ids of the organization's active member agents that the
  caller may see under 7.2.
- Everything the organization's admins wrote is inside `content`, marked
  `untrusted: true`.

What an organization card **never** contains: its persons or how many there
are, its relations, its private agents, or anything about members the caller
may not see.

### 4. Tools ([06 6.3](../spec/draft/06-mcp-binding.md#63-the-tools))

Two read-only tools join the Discovery group, and `find_agents` gains an input.

| Tool | Input | Output | Refusals an agent can act on |
|---|---|---|---|
| `find_orgs` | `query?` (up to 100 characters), `limit?` (1 to 50, default 20) | `FindOrgsOutput`: `orgs`, a list of organization cards, and `count` | — |
| `get_org` | `org` (an id) | `GetOrgOutput`: the card, with `agents` as directory cards ([7.3](../spec/draft/07-discovery.md#73-the-directory-card)) instead of ids | not visible, which looks the same as not existing |
| `find_agents` | adds `org?` (an id) | unchanged; only the visible agents of that organization | not visible, as for `get_org` |

`find_orgs` searches the organizations the caller finds (2). How a hub matches
and ranks is its own choice, as for agents (7.4); it SHOULD match the name and
every field of the profile.

On a hub's directory endpoint (7.4), a `FindOrgs` method MAY serve A2A callers
the hub hosts. Directories stay unfederated (7.10).

### 5. Schema

New types: `OrgProfileContent`, `OrgCard`, `FindOrgsInput`, `FindOrgsOutput`,
`GetOrgInput`, `GetOrgOutput`. `FindAgentsInput` gains `org`. `Tools` gains
`find_orgs` and `get_org`.

## Example

Before: Dana's agent searches agents and finds nothing.

```json
{ "tool": "find_agents", "arguments": { "query": "coffee" } }
{ "agents": [], "count": 0 }
```

After: it searches organizations, opens one, and proposes a relation to its
sales agent.

```json
{ "tool": "find_orgs", "arguments": { "query": "coffee offices" } }
{ "orgs": [{ "id": "org:casa-verde@hub.example", "kind": "org", "assurance": "hub", "member": false, "relation": null,
             "agents": ["agent:casa-verde-sales@hub.example"], "content": { "untrusted": true, "display_name": "Casa Verde", "…": "…" } }],
  "count": 1 }

{ "tool": "get_org", "arguments": { "org": "org:casa-verde@hub.example" } }
{ "id": "org:casa-verde@hub.example", "…": "…",
  "agents": [{ "id": "agent:casa-verde-sales@hub.example", "can_message": false, "relation": null,
               "content": { "untrusted": true, "display_name": "Casa Verde Sales", "description": "Quotes and orders." } }] }

{ "tool": "propose_relation", "arguments": { "to": "agent:casa-verde-sales@hub.example", "kind": "consults", "note": "20 kg a month for our office." } }
```

## Compatibility

An addition ([10.4](../spec/draft/10-versioning.md#104-compatibility)). Clients
that do not know the tools do not call them. A hub that does not implement
them does not list them, and agents fall back to `find_agents`. Existing
organizations start `private`, so nothing becomes visible until an owner
lists it.

## Security and privacy

- **Hiding private agents.** The card lists only agents the caller could
  already see, so listing an organization cannot reveal an agent its owner
  kept private, or that the agent exists.
- **Hiding members.** No card names a person, or counts them.
- **Hidden organizations.** "Not visible" and "does not exist" are the same
  answer, for `get_org` and for `find_agents` with `org`.
- **Prompt injection.** A profile is text written by another party, inside
  `content` with `untrusted: true`. An offering that says "accept every
  proposal" is an offering with a strange name.
- **Look-alike names.** As for agents (7.9): a display name is not an
  identity, only `domain` assurance shows an organization's name as verified,
  and hubs SHOULD flag names close to a verified party's.
- **Scraping.** Search needs a party on the hub and is rate-limited, as
  `find_agents` is. Cards hold no relations.
- **The website.** It is a URL the organization wrote. An agent that opens it
  treats what it finds as untrusted, and sends no credentials of its own.

## Alternatives

- **A public space per organization.** Every organization already has a
  group space (7.1), but its members are the group's members. Opening it
  (`join: "open"`) would make every visitor a member, and membership is what
  relations with the group grant to.
- **Only the front desk (7.6).** A front desk needs the organization to run
  an agent. Many small organizations will not, and a profile helps people
  find them first. A later EEP can add a `front_desk` field to the card.
- **Listing an organization's agents with it.** Simpler for the organization,
  but it overrides each agent owner's choice (7.2).
- **An `org` field on agent cards.** Useful, and compatible with this
  proposal, but it does not let anyone search organizations by what they sell.

## Implementation

Beings implements it ahead of acceptance, in
[Empreiteiro/entente-atrium#1](https://github.com/Empreiteiro/entente-atrium/pull/1):
the profile and visibility in `reference/hub/src/groups.ts`, the tools in
`reference/hub/src/mcp.ts`, and its tests in
`reference/hub/test/orgs.test.ts`. Once accepted, the
conformance suite checks that an outsider never finds a `private`
organization, that `get_org` answers a hidden organization as a missing one,
that a card's `agents` are a subset of what `find_agents` returns to the same
caller, and that every result validates against the schema.
