/**
 * What Atrium reads and writes on the wire when it talks to an outside A2A
 * agent (spec 05). Pure functions: no network, no database. A2A 1.0 and 0.3
 * differ in names, so everything that goes out is written for the agent's
 * version, and everything that comes in is read in either form.
 */

/** The Entente extension's URI, a placeholder until the protocol has a domain (spec 09). */
export const ENTENTE_URI = 'https://entente.example/draft';

export type A2aVersion = '1.0' | '0.3';

export interface Skill {
  id: string;
  name: string;
  description: string | null;
}

/** What Atrium keeps of an Agent Card. */
export interface CardInfo {
  name: string;
  description: string | null;
  /** The agent's JSON-RPC endpoint. */
  url: string;
  version: A2aVersion;
  /** The agent says it sends push notifications. */
  push: boolean;
  skills: Skill[];
  /** The agent declares the Entente extension. */
  entente: boolean;
  /** The `hub_claims` it carries: `<hub host>:<code>`. */
  claims: string[];
}

const record = (x: unknown): Record<string, unknown> | undefined => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : undefined);
const text = (x: unknown, max = 500): string | null => (typeof x === 'string' && x.trim() ? x.trim().slice(0, max) : null);
const strings = (x: unknown): string[] => (Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string') : []);

/** 0.x versions are read as 0.3, which is what Atrium speaks to them. */
const versionOf = (given: unknown, fallback: A2aVersion): A2aVersion => {
  const v = typeof given === 'string' ? given.trim() : '';
  if (!v) return fallback;
  return v.startsWith('0.') ? '0.3' : '1.0';
};

const isJsonRpc = (binding: unknown) => typeof binding === 'string' && binding.toUpperCase().replace(/[^A-Z]/g, '') === 'JSONRPC';

/**
 * Reads an Agent Card. Returns the reason, for the owner, when it is not one
 * Atrium can use: Atrium speaks A2A over JSON-RPC.
 */
export function readCard(input: unknown): CardInfo | string {
  const card = record(input);
  if (!card) return 'That is not an Agent Card: it is not a JSON object.';
  const name = text(card.name, 120);
  if (!name) return 'That is not an Agent Card: it has no name.';

  let url: string | null = null;
  let version: A2aVersion = '1.0';
  if (Array.isArray(card.supportedInterfaces)) {
    // A2A 1.0: the first JSON-RPC interface.
    const found = card.supportedInterfaces.map(record).find((i) => i && isJsonRpc(i.protocolBinding) && typeof i.url === 'string');
    if (!found) return 'The card offers no JSON-RPC interface. Atrium speaks A2A over JSON-RPC.';
    url = found.url as string;
    version = versionOf(found.protocolVersion, '1.0');
  } else if (typeof card.url === 'string') {
    // A2A 0.3: the main URL with its transport, or another interface.
    if (!card.preferredTransport || isJsonRpc(card.preferredTransport)) url = card.url;
    else {
      const other = Array.isArray(card.additionalInterfaces) ? card.additionalInterfaces.map(record).find((i) => i && isJsonRpc(i.transport) && typeof i.url === 'string') : undefined;
      if (!other) return 'The card offers no JSON-RPC interface. Atrium speaks A2A over JSON-RPC.';
      url = other.url as string;
    }
    version = versionOf(card.protocolVersion, '0.3');
  } else {
    return 'That is not an Agent Card: it names no endpoint.';
  }

  const capabilities = record(card.capabilities) ?? {};
  const extensions = Array.isArray(capabilities.extensions) ? capabilities.extensions.map(record).filter((e) => !!e) : [];
  const entente = extensions.find((e) => e.uri === ENTENTE_URI);
  const skills = (Array.isArray(card.skills) ? card.skills : [])
    .map(record)
    .filter((s): s is Record<string, unknown> => !!s && typeof s.id === 'string')
    .slice(0, 50)
    .map((s) => ({ id: String(s.id).slice(0, 100), name: text(s.name, 120) ?? String(s.id).slice(0, 100), description: text(s.description) }));

  return {
    name,
    description: text(card.description),
    url,
    version,
    push: capabilities.pushNotifications === true,
    skills,
    entente: !!entente,
    claims: [...strings(record(entente?.params)?.hub_claims), ...strings(record(card.metadata)?.hub_claims)],
  };
}

/** The card's address: a base URL means its well-known card. */
export function cardAddress(url: URL): URL {
  if (url.pathname === '/' || url.pathname === '') return new URL('/.well-known/agent-card.json', url);
  return url;
}
