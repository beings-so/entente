/**
 * Sets up a running hub from a description of who is on it: people, their
 * agents, and the relations between the agents. It goes through the hub's own
 * HTTP API, as the web interface would, so what it makes is what a person
 * could have made by hand.
 *
 * It signs people in as test persons, which the hub offers outside
 * production only: this is for development, tests and demos.
 *
 * The description (see network.example.json):
 *
 *   {
 *     "people": ["Ana", "Bruno"],
 *     "agents": {
 *       "ana": { "owner": "Ana", "name": "Ana's assistant" },
 *       "bruno": { "owner": "Bruno", "visibility": "private" }
 *     },
 *     "relations": [
 *       { "from": "ana", "to": "bruno", "kind": "talks_to", "may_ask": ["*"] }
 *     ]
 *   }
 *
 * Each relation is proposed by the owner of `from` and accepted by the owner
 * of `to`. The result names every agent's Entente id, its own MCP URL and a
 * connection token, every relation's id, and each person's session cookie:
 * with it, a person answers what waits for them (GET /api/approvals,
 * POST /api/held/{id}) without the web interface.
 */

export interface NetworkAgent {
  /** One of `people`. */
  owner: string;
  /** The agent's display name; the key by default. */
  name?: string;
  /** What it does, for the directory. */
  description?: string;
  /** Whether other agents can find it (spec 07, 7.2). `listed` by default. */
  visibility?: 'listed' | 'unlisted' | 'private';
}

export interface NetworkRelation {
  /** Agent keys. */
  from: string;
  to: string;
  /** A kind of relation (spec 02, 2.2), such as talks_to, consults, delegates, informs, reviews or authorizes. */
  kind: string;
  /** The purposes `from` may ask (spec 02, 2.11); the kind's default when left out. */
  may_ask?: string[];
  /** Why the relation exists, shown to the side that accepts it. */
  note?: string;
  /** How long it lasts. */
  valid_days?: number;
}

export interface Network {
  people: string[];
  agents: Record<string, NetworkAgent>;
  relations?: NetworkRelation[];
}

export interface SetUpAgent {
  /** The agent's Entente id, such as agent:ana@localhost:8787. */
  id: string;
  /** The agent's own MCP URL. */
  mcp_url: string;
  /** A connection token for it: a bearer token for the MCP URL. */
  token: string;
}

export interface SetUp {
  hub: string;
  /** Each person's session, a Cookie header for the hub's HTTP API. */
  people: Record<string, { session: string }>;
  agents: Record<string, SetUpAgent>;
  /** Relation ids, by "from kind to", such as "ana talks_to bruno". */
  relations: Record<string, string>;
}

/** The problems with a description, empty when it can be set up. */
export function check(network: Network): string[] {
  const problems: string[] = [];
  const people = new Set(network.people ?? []);
  if (!Array.isArray(network.people) || network.people.length === 0) problems.push('people: name at least one person.');
  if (people.size !== (network.people ?? []).length) problems.push('people: each name once.');
  const agents = network.agents ?? {};
  if (Object.keys(agents).length === 0) problems.push('agents: describe at least one agent.');
  for (const [key, agent] of Object.entries(agents)) {
    if (!people.has(agent.owner)) problems.push(`agents.${key}: owner "${agent.owner}" is not one of people.`);
    if (agent.visibility && !['listed', 'unlisted', 'private'].includes(agent.visibility)) problems.push(`agents.${key}: visibility is listed, unlisted or private.`);
  }
  (network.relations ?? []).forEach((r, i) => {
    if (!agents[r.from]) problems.push(`relations[${i}]: from "${r.from}" is not one of agents.`);
    if (!agents[r.to]) problems.push(`relations[${i}]: to "${r.to}" is not one of agents.`);
    if (r.from === r.to) problems.push(`relations[${i}]: an agent cannot relate to itself.`);
    if (typeof r.kind !== 'string') problems.push(`relations[${i}]: give a kind.`);
  });
  return problems;
}

export async function setUp(base: string, network: Network): Promise<SetUp> {
  const problems = check(network);
  if (problems.length) throw new Error(`The network cannot be set up:\n- ${problems.join('\n- ')}`);

  async function call(cookie: string, path: string, body?: unknown, method?: string) {
    const res = await fetch(`${base}${path}`, {
      method: method ?? (body === undefined ? 'GET' : 'POST'),
      headers: { 'content-type': 'application/json', cookie },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    const json = (await res.json().catch(() => ({}))) as any;
    if (!res.ok) throw new Error(`${method ?? 'POST'} ${path}: ${res.status} ${json.message ?? JSON.stringify(json)}`);
    return json;
  }

  async function signIn(name: string) {
    const res = await fetch(`${base}/api/auth/dev-login`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ name, email: `${name.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@example.test` }),
    });
    if (!res.ok) throw new Error(`Signing in ${name} failed (${res.status}). Test persons need a hub outside production.`);
    return res.headers.get('set-cookie')!.split(';')[0]!;
  }

  const cookies = new Map<string, string>();
  for (const name of network.people) cookies.set(name, await signIn(name));

  const agents: Record<string, SetUpAgent> = {};
  for (const [key, spec] of Object.entries(network.agents)) {
    const cookie = cookies.get(spec.owner)!;
    const created = await call(cookie, '/api/agents', { name: spec.name ?? key, platform: 'other', ...(spec.description ? { description: spec.description } : {}) });
    await call(cookie, `/api/agents/${created.agent.id}`, { public_visibility: spec.visibility ?? 'listed' }, 'PATCH');
    agents[key] = { id: created.agent.party, mcp_url: created.mcp_url, token: created.connection_token };
  }

  const relations: Record<string, string> = {};
  for (const r of network.relations ?? []) {
    const proposer = cookies.get(network.agents[r.from]!.owner)!;
    const accepter = cookies.get(network.agents[r.to]!.owner)!;
    const { relation } = await call(proposer, '/api/relations', {
      from: agents[r.from]!.id,
      to: agents[r.to]!.id,
      kind: r.kind,
      ...(r.may_ask ? { may_ask: r.may_ask } : {}),
      ...(r.note ? { note: r.note } : {}),
      ...(r.valid_days ? { valid_days: r.valid_days } : {}),
    });
    if (relation.state !== 'active') await call(accepter, `/api/relations/${relation.id}/accept`, {});
    relations[`${r.from} ${r.kind} ${r.to}`] = relation.id;
  }

  const people = Object.fromEntries([...cookies].map(([name, session]) => [name, { session }]));
  return { hub: base, people, agents, relations };
}
