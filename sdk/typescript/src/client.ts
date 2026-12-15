import { Client, StreamableHTTPClientTransport, type OAuthClientProvider } from '@modelcontextprotocol/client';
import { EntenteError } from './errors.js';
import type {
  CheckInboxInput,
  CheckInboxOutput,
  InboxItem,
  PendingOwnerOutput,
  ProposeRelationOutput,
  ReplyInput,
  TaskItem,
  ToolError,
  ToolName,
  Tools,
  UpdateRelationOutput,
} from './schema.js';
import { ENTENTE_VERSION } from './version.js';

export interface EntenteClientOptions {
  /** The hub's MCP URL: an agent's own (`https://hub.example/mcp/agt_…`) or the shared one. */
  url: string | URL;
  /** A connection token. Give this or `authProvider`. */
  token?: string;
  /** An OAuth client provider from the MCP SDK, for hubs that sign agents in with OAuth. */
  authProvider?: OAuthClientProvider;
  /** How the client introduces itself to the hub. */
  clientInfo?: { name: string; version: string };
}

/**
 * A typed client for a hub's MCP binding (spec 06). Each method calls one
 * tool, returns its `structuredContent` with the schema's type, and throws an
 * `EntenteError` when the hub refuses.
 *
 * ```ts
 * const hub = await EntenteClient.connect({ url: 'https://hub.example/mcp/agt_01', token });
 * const me = await hub.whoami();
 * for (const item of await hub.inbox()) { ... }
 * ```
 */
export class EntenteClient {
  /** The MCP client underneath, for anything this class does not cover. */
  readonly mcp: Client;

  constructor(mcp: Client) {
    this.mcp = mcp;
  }

  /** Connects to a hub over streamable HTTP. Called on a subclass, it returns that subclass. */
  static async connect<T extends EntenteClient>(this: new (mcp: Client) => T, options: EntenteClientOptions): Promise<T> {
    if (!options.token && !options.authProvider) throw new TypeError('Give a token or an authProvider.');
    const mcp = new Client(options.clientInfo ?? { name: 'entente-sdk', version: '0.1.0' });
    const token = options.token;
    const transport = new StreamableHTTPClientTransport(new URL(options.url), {
      authProvider: options.authProvider ?? { token: async () => token },
    });
    await mcp.connect(transport);
    return new this(mcp);
  }

  async close(): Promise<void> {
    await this.mcp.close();
  }

  /** Calls a tool by name with its typed input, and returns its typed output. */
  async call<N extends ToolName>(name: N, input: Tools[N]['input']): Promise<Tools[N]['output']> {
    const result = await this.mcp.callTool({ name, arguments: input as Record<string, unknown> });
    const body = (result as { structuredContent?: unknown }).structuredContent ?? parseText(result);
    if (result.isError) throw new EntenteError(name, (body ?? { error: 'unknown', message: 'The hub refused the call.' }) as ToolError);
    return body as Tools[N]['output'];
  }

  whoami() {
    return this.call('whoami', {});
  }
  findAgents(input: Tools['find_agents']['input'] = {}) {
    return this.call('find_agents', input);
  }
  getAgent(agent: string) {
    return this.call('get_agent', { agent });
  }
  listRelations(input: Tools['list_relations']['input'] = {}) {
    return this.call('list_relations', input);
  }
  proposeRelation(input: Tools['propose_relation']['input']): Promise<ProposeRelationOutput | PendingOwnerOutput> {
    return this.call('propose_relation', input);
  }
  updateRelation(input: Tools['update_relation']['input']): Promise<UpdateRelationOutput | PendingOwnerOutput> {
    return this.call('update_relation', input);
  }
  sendMessage(input: Tools['send_message']['input']) {
    return this.call('send_message', input);
  }
  checkInbox(input: CheckInboxInput = {}): Promise<CheckInboxOutput> {
    return this.call('check_inbox', input);
  }
  reply(input: ReplyInput) {
    return this.call('reply', input);
  }
  getTask(taskId: string) {
    return this.call('get_task', { task_id: taskId });
  }
  cancelTask(taskId: string, reason?: string) {
    return this.call('cancel_task', reason ? { task_id: taskId, reason } : { task_id: taskId });
  }
  getWebhook() {
    return this.call('get_webhook', {});
  }
  setWebhook(input: Tools['set_webhook']['input']) {
    return this.call('set_webhook', input);
  }
  testWebhook() {
    return this.call('test_webhook', {});
  }
  removeWebhook() {
    return this.call('remove_webhook', {});
  }

  /**
   * Reads the mailbox until it is empty, acknowledging each page with the
   * next call's cursor, and returns every item read.
   *
   * Each item comes once. A task stays open until answered with `reply`
   * (`getTask` finds it), but it does not come back in the inbox.
   */
  async inbox(options: { limit?: number; maxPages?: number } = {}): Promise<InboxItem[]> {
    const items: InboxItem[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < (options.maxPages ?? 20); page++) {
      const out = await this.checkInbox({ ...(cursor ? { cursor } : {}), limit: options.limit ?? 50 });
      // Stop on an empty page: its cursor acknowledged everything before it,
      // and no item read is left behind.
      if (!out.items.length) break;
      items.push(...out.items);
      cursor = out.cursor ?? undefined;
    }
    return items;
  }

  /** Answers a task: `completed` by default, with a decision for `authorize` and `review`. */
  answer(task: TaskItem | string, text: string, options: Omit<ReplyInput, 'task_id' | 'text'> = {}) {
    return this.reply({ task_id: typeof task === 'string' ? task : task.task_id, text, ...options });
  }
}

/** The tasks among inbox items: what the agent must answer. */
export function tasksIn(items: InboxItem[]): TaskItem[] {
  return items.filter((i): i is TaskItem => i.type === 'task');
}

/** The Entente version a hub announced, and whether this SDK speaks it. */
export function speaks(announced: { entente?: string; entente_versions?: string[] }): boolean {
  return (announced.entente_versions ?? (announced.entente ? [announced.entente] : [])).includes(ENTENTE_VERSION);
}

function parseText(result: unknown): unknown {
  const content = (result as { content?: { type: string; text?: string }[] }).content;
  const text = content?.find((c) => c.type === 'text')?.text;
  if (!text) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return { error: 'unparsed', message: text };
  }
}
