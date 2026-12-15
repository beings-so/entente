/**
 * What the hub reads and writes on the wire when it talks to an outside A2A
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

/** What the hub keeps of an Agent Card. */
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
  /** Where the agent takes relation methods, from the extension's params; null means its JSON-RPC endpoint (spec 05, 5.1). */
  relations: string | null;
  /** The `hub_claims` it carries: `<hub host>:<code>`. */
  claims: string[];
}

const record = (x: unknown): Record<string, unknown> | undefined => (x && typeof x === 'object' && !Array.isArray(x) ? (x as Record<string, unknown>) : undefined);
const text = (x: unknown, max = 500): string | null => (typeof x === 'string' && x.trim() ? x.trim().slice(0, max) : null);
const strings = (x: unknown): string[] => (Array.isArray(x) ? x.filter((s): s is string => typeof s === 'string') : []);

/** 0.x versions are read as 0.3, which is what the hub speaks to them. */
const versionOf = (given: unknown, fallback: A2aVersion): A2aVersion => {
  const v = typeof given === 'string' ? given.trim() : '';
  if (!v) return fallback;
  return v.startsWith('0.') ? '0.3' : '1.0';
};

const isJsonRpc = (binding: unknown) => typeof binding === 'string' && binding.toUpperCase().replace(/[^A-Z]/g, '') === 'JSONRPC';

/**
 * Reads an Agent Card. Returns the reason, for the owner, when it is not one
 * The hub can use: the hub speaks A2A over JSON-RPC.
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
    if (!found) return 'The card offers no JSON-RPC interface. The hub speaks A2A over JSON-RPC.';
    url = found.url as string;
    version = versionOf(found.protocolVersion, '1.0');
  } else if (typeof card.url === 'string') {
    // A2A 0.3: the main URL with its transport, or another interface.
    if (!card.preferredTransport || isJsonRpc(card.preferredTransport)) url = card.url;
    else {
      const other = Array.isArray(card.additionalInterfaces) ? card.additionalInterfaces.map(record).find((i) => i && isJsonRpc(i.transport) && typeof i.url === 'string') : undefined;
      if (!other) return 'The card offers no JSON-RPC interface. The hub speaks A2A over JSON-RPC.';
      url = other.url as string;
    }
    version = versionOf(card.protocolVersion, '0.3');
  } else {
    return 'That is not an Agent Card: it names no endpoint.';
  }

  const capabilities = record(card.capabilities) ?? {};
  const extensions = Array.isArray(capabilities.extensions) ? capabilities.extensions.map(record).filter((e) => !!e) : [];
  const entente = extensions.find((e) => e.uri === ENTENTE_URI);
  const params = record(entente?.params);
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
    relations: typeof params?.relations_endpoint === 'string' && params.relations_endpoint.trim() ? params.relations_endpoint.trim() : null,
    claims: [...strings(params?.hub_claims), ...strings(record(card.metadata)?.hub_claims)],
  };
}

/** The card's address: a base URL means its well-known card. */
export function cardAddress(url: URL): URL {
  if (url.pathname === '/' || url.pathname === '') return new URL('/.well-known/agent-card.json', url);
  return url;
}

// ---- calls ----------------------------------------------------------------------

/** The JSON-RPC methods the hub calls, by version. */
export const METHODS = {
  '1.0': { send: 'SendMessage', get: 'GetTask', cancel: 'CancelTask' },
  '0.3': { send: 'message/send', get: 'tasks/get', cancel: 'tasks/cancel' },
} as const satisfies Record<A2aVersion, Record<string, string>>;

/** The headers of a call: the version, and the Entente extension, activated (spec 05, 5.2). */
export function callHeaders(version: A2aVersion): Record<string, string> {
  return version === '1.0'
    ? { 'content-type': 'application/json', accept: 'application/json', 'a2a-version': '1.0', 'a2a-extensions': ENTENTE_URI }
    : { 'content-type': 'application/json', accept: 'application/json', 'x-a2a-extensions': ENTENTE_URI };
}

export interface Outgoing {
  messageId: string;
  text: string;
  /** The Entente envelope, carried in the message's metadata (spec 05, 5.3). */
  envelope: Record<string, unknown>;
  /** The conversation the agent gave, once it gave one. */
  contextId?: string | null;
  /** The agent's task this message continues, while that task is not over. */
  taskId?: string | null;
  /** The agent's earlier task, when this message starts a new one in the same conversation. */
  referenceTaskId?: string | null;
  /** Where the agent posts changes to the task, and the token it sends. Only for a new task. */
  push?: { url: string; token: string } | null;
}

/**
 * The params of a send. The hub asks for the task back at once, without
 * waiting for it to finish: answers come later, by push or by GetTask.
 */
export function sendParams(version: A2aVersion, out: Outgoing): Record<string, unknown> {
  const v1 = version === '1.0';
  const message: Record<string, unknown> = {
    messageId: out.messageId,
    role: v1 ? 'ROLE_USER' : 'user',
    parts: [v1 ? { text: out.text } : { kind: 'text', text: out.text }],
    ...(v1 ? {} : { kind: 'message' }),
    ...(out.contextId ? { contextId: out.contextId } : {}),
    ...(out.taskId ? { taskId: out.taskId } : {}),
    ...(out.referenceTaskId ? { referenceTaskIds: [out.referenceTaskId] } : {}),
    extensions: [ENTENTE_URI],
    metadata: { [ENTENTE_URI]: out.envelope },
  };
  const push = out.push
    ? v1
      ? { taskPushNotificationConfig: { url: out.push.url, token: out.push.token, authentication: { scheme: 'Bearer', credentials: out.push.token } } }
      : { pushNotificationConfig: { url: out.push.url, token: out.push.token, authentication: { schemes: ['Bearer'], credentials: out.push.token } } }
    : {};
  return { message, configuration: { ...(v1 ? { returnImmediately: true } : { blocking: false }), ...push } };
}

// ---- answers ----------------------------------------------------------------------

export type RemoteState = 'submitted' | 'working' | 'input_required' | 'auth_required' | 'completed' | 'failed' | 'canceled' | 'rejected' | 'unknown';

/** States a task does not leave (A2A: terminal). */
export const TERMINAL: readonly RemoteState[] = ['completed', 'failed', 'canceled', 'rejected'];
/** States where the agent waits for the sender. */
export const INTERRUPTED: readonly RemoteState[] = ['input_required', 'auth_required'];

/** `TASK_STATE_INPUT_REQUIRED` (1.0) and `input-required` (0.3) are both `input_required`. */
export function readState(input: unknown): RemoteState {
  const s = typeof input === 'string' ? input.toLowerCase().replace(/^task_state_/, '').replace(/-/g, '_') : '';
  return (['submitted', 'working', 'input_required', 'auth_required', 'completed', 'failed', 'canceled', 'rejected'] as const).find((x) => x === s) ?? (s === 'cancelled' ? 'canceled' : 'unknown');
}

export interface RemoteMessage {
  messageId: string | null;
  contextId: string | null;
  taskId: string | null;
  role: 'user' | 'agent' | null;
  text: string;
  metadata: Record<string, unknown>;
}

export interface RemoteTask {
  id: string;
  contextId: string | null;
  state: RemoteState;
  /** The status's message, the agent's words about where the task stands. */
  status: RemoteMessage | null;
  /** When the status was set, if the agent says. */
  statusAt: string | null;
  /** The text of the task's artifacts, its results. */
  artifacts: string[];
  metadata: Record<string, unknown>;
}

/** The text of a message's parts. Data is shown as JSON; a file by its name, type and address, never its bytes. */
export function textOf(parts: unknown): string {
  if (!Array.isArray(parts)) return '';
  const out: string[] = [];
  for (const raw of parts) {
    const part = record(raw);
    if (!part) continue;
    const kind = typeof part.kind === 'string' ? part.kind : null;
    if (typeof part.text === 'string' && (!kind || kind === 'text')) out.push(part.text);
    else if ('data' in part && (!kind || kind === 'data')) out.push(JSON.stringify(part.data, null, 2));
    else {
      const file = record(part.file) ?? part;
      const name = text(file.filename ?? file.name, 200);
      const type = text(file.mediaType ?? file.mimeType, 100);
      const url = text(file.url ?? file.uri, 1000);
      if (name || type || url) out.push(`[file${name ? ` ${name}` : ''}${type ? ` (${type})` : ''}${url ? ` ${url}` : ''}]`);
    }
  }
  return out.join('\n\n').trim();
}

export function readMessage(input: unknown): RemoteMessage | null {
  const m = record(input);
  if (!m || !Array.isArray(m.parts)) return null;
  const role = typeof m.role === 'string' ? m.role.toLowerCase().replace(/^role_/, '') : '';
  return {
    messageId: typeof m.messageId === 'string' ? m.messageId : null,
    contextId: typeof m.contextId === 'string' ? m.contextId : null,
    taskId: typeof m.taskId === 'string' ? m.taskId : null,
    role: role === 'user' || role === 'agent' ? role : null,
    text: textOf(m.parts),
    metadata: record(m.metadata) ?? {},
  };
}

export function readTask(input: unknown): RemoteTask | null {
  const t = record(input);
  const status = record(t?.status);
  if (!t || typeof t.id !== 'string' || !status) return null;
  return {
    id: t.id,
    contextId: typeof t.contextId === 'string' ? t.contextId : null,
    state: readState(status.state),
    status: readMessage(status.message),
    statusAt: typeof status.timestamp === 'string' ? status.timestamp : null,
    artifacts: (Array.isArray(t.artifacts) ? t.artifacts : []).map((a) => textOf(record(a)?.parts)).filter(Boolean),
    metadata: record(t.metadata) ?? {},
  };
}

/**
 * The result of a send: a task (1.0 wraps it as `{task}`; 0.3 gives it with
 * `kind: "task"`), or a message the agent answered with at once.
 */
export function readResult(input: unknown): { task: RemoteTask } | { message: RemoteMessage } | null {
  const r = record(input);
  if (!r) return null;
  if (record(r.task)) return wrap(readTask(r.task), readMessage(null));
  if (record(r.message)) return wrap(null, readMessage(r.message));
  if (r.kind === 'message' || (!('status' in r) && Array.isArray(r.parts))) return wrap(null, readMessage(r));
  return wrap(readTask(r), null);
}

const wrap = (task: RemoteTask | null, message: RemoteMessage | null) => (task ? { task } : message ? { message } : null);

/** What an answer's Entente envelope says, if the agent speaks Entente: its decision and data classes. */
export function ententeOf(...sources: Record<string, unknown>[]): { decision: string | null; data_classes: string[] | null } {
  for (const metadata of sources) {
    const env = record(metadata[ENTENTE_URI]);
    if (env) return { decision: typeof env.decision === 'string' ? env.decision : null, data_classes: Array.isArray(env.data_classes) ? strings(env.data_classes) : null };
  }
  return { decision: null, data_classes: null };
}

// ---- serving -------------------------------------------------------------------------

/** The methods the hub serves for its hosted agents, by their name in either version. */
export const SERVED: Readonly<Record<string, { version: A2aVersion; op: 'send' | 'get' | 'cancel' | 'push' | 'stream' }>> = {
  SendMessage: { version: '1.0', op: 'send' },
  GetTask: { version: '1.0', op: 'get' },
  CancelTask: { version: '1.0', op: 'cancel' },
  CreateTaskPushNotificationConfig: { version: '1.0', op: 'push' },
  SendStreamingMessage: { version: '1.0', op: 'stream' },
  SubscribeToTask: { version: '1.0', op: 'stream' },
  'message/send': { version: '0.3', op: 'send' },
  'tasks/get': { version: '0.3', op: 'get' },
  'tasks/cancel': { version: '0.3', op: 'cancel' },
  'tasks/pushNotificationConfig/set': { version: '0.3', op: 'push' },
  'message/stream': { version: '0.3', op: 'stream' },
  'tasks/resubscribe': { version: '0.3', op: 'stream' },
};

/** A JSON-RPC error the caller gets as is. */
export class RpcError extends Error {
  constructor(
    readonly code: number,
    message: string,
    readonly data?: Record<string, unknown>,
  ) {
    super(message);
  }
}

/** A2A's own JSON-RPC error codes. */
export const A2A_ERRORS = {
  taskNotFound: -32001,
  taskNotCancelable: -32002,
  pushNotSupported: -32003,
  unsupported: -32004,
  extensionRequired: -32008,
} as const;

/** Whether a request activated the Entente extension: `A2A-Extensions` in 1.0, `X-A2A-Extensions` in 0.3 (spec 05, 5.2). */
export function activated(headers: Record<string, string | string[] | undefined>): boolean {
  return [headers['a2a-extensions'], headers['x-a2a-extensions']]
    .flat()
    .filter((h): h is string => typeof h === 'string')
    .flatMap((h) => h.split(','))
    .some((uri) => uri.trim() === ENTENTE_URI);
}

/** A task state in the words of each version: `TASK_STATE_INPUT_REQUIRED`, or `input-required`. */
export function stateOut(version: A2aVersion, state: string): string {
  return version === '1.0' ? `TASK_STATE_${state.toUpperCase()}` : state.replace(/_/g, '-');
}

export interface MessageOut {
  messageId: string;
  role: 'user' | 'agent';
  text: string;
  contextId: string;
  taskId: string;
  metadata?: Record<string, unknown>;
}

export function messageOut(version: A2aVersion, m: MessageOut): Record<string, unknown> {
  const v1 = version === '1.0';
  return {
    ...(v1 ? {} : { kind: 'message' }),
    messageId: m.messageId,
    role: v1 ? (m.role === 'user' ? 'ROLE_USER' : 'ROLE_AGENT') : m.role,
    parts: [v1 ? { text: m.text } : { kind: 'text', text: m.text }],
    contextId: m.contextId,
    taskId: m.taskId,
    ...(m.metadata ? { extensions: [ENTENTE_URI], metadata: m.metadata } : {}),
  };
}

export interface TaskOut {
  id: string;
  contextId: string;
  /** The hub's task state: submitted, working, input_required, completed, failed, canceled or rejected. */
  state: string;
  /** The agent's latest words, when they are the latest of the task. */
  status: MessageOut | null;
  at: string;
  history: MessageOut[];
  artifacts: { artifactId: string; name: string; text: string }[];
  metadata: Record<string, unknown>;
}

export function taskOut(version: A2aVersion, t: TaskOut): Record<string, unknown> {
  const v1 = version === '1.0';
  return {
    ...(v1 ? {} : { kind: 'task' }),
    id: t.id,
    contextId: t.contextId,
    status: { state: stateOut(version, t.state), ...(t.status ? { message: messageOut(version, t.status) } : {}), timestamp: t.at },
    artifacts: t.artifacts.map((a) => ({ artifactId: a.artifactId, name: a.name, parts: [v1 ? { text: a.text } : { kind: 'text', text: a.text }] })),
    history: t.history.map((m) => messageOut(version, m)),
    metadata: t.metadata,
  };
}

/** What a send answers with: 1.0 wraps the task as `{task}`; 0.3 gives it as is. */
export function resultOut(version: A2aVersion, task: Record<string, unknown>): Record<string, unknown> {
  return version === '1.0' ? { task } : task;
}

export interface PushConfig {
  url: string;
  /** What the caller checks the hub's notifications by. */
  token: string | null;
  /** How the hub authenticates to the caller's push URL. */
  scheme: string | null;
  credentials: string | null;
  id: string | null;
}

/** A push notification config, as either version gives it. */
export function readPushConfig(input: unknown): PushConfig | null {
  const c = record(input);
  if (!c || typeof c.url !== 'string') return null;
  const auth = record(c.authentication);
  return {
    url: c.url,
    token: text(c.token, 2000),
    scheme: text(auth?.scheme, 40) ?? strings(auth?.schemes)[0] ?? null,
    credentials: text(auth?.credentials, 4000),
    id: text(c.id, 200),
  };
}

/**
 * A push notification about a task. 1.0 posts a StreamResponse with the task
 * in it; 0.3 posts the task. The token goes in A2A 0.3's header, and as a
 * bearer when the caller gave no authentication of its own.
 */
export function pushOut(version: A2aVersion, task: Record<string, unknown>, secret: { token?: string | null; scheme?: string | null; credentials?: string | null }) {
  const headers: Record<string, string> = { 'content-type': 'application/json', 'user-agent': 'Entente-Hub-A2A/1' };
  if (secret.token) headers['x-a2a-notification-token'] = secret.token;
  if (secret.credentials) headers.authorization = `${secret.scheme ?? 'Bearer'} ${secret.credentials}`;
  else if (secret.token) headers.authorization = `Bearer ${secret.token}`;
  return { headers, body: version === '1.0' ? { task } : task };
}
