import { once } from 'node:events';
import http from 'node:http';

/**
 * An outside A2A agent for tests: it serves an Agent Card and a JSON-RPC
 * endpoint, records every call, and answers each method the way a test says.
 * It takes NotifyRelationEvent, as an agent that speaks Entente does (spec
 * 04, 4.4), unless a test says otherwise.
 */

export interface RpcCall {
  /** Where the call came: `/a2a`, or `/relations` when the card names it as the relations endpoint. */
  path: string;
  method: string;
  params: any;
  headers: http.IncomingHttpHeaders;
}

export type Handler = (call: RpcCall) => { result?: unknown; error?: { code: number; message: string }; status?: number } | Promise<{ result?: unknown; error?: { code: number; message: string }; status?: number }>;

export async function fakeA2a(opts: { version?: '1.0' | '0.3'; push?: boolean; name?: string } = {}) {
  const calls: RpcCall[] = [];
  const handlers = new Map<string, Handler>([['NotifyRelationEvent', () => ({ result: {} })]]);
  let cardStatus = 200;
  let extra: Record<string, unknown> = {};
  /** The Entente extension's params, once the card declares it. */
  let entente: Record<string, unknown> | null = null;
  const server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (c) => (raw += c));
    req.on('end', async () => {
      if (req.method === 'GET' && req.url === '/.well-known/agent-card.json') {
        res.statusCode = cardStatus;
        res.setHeader('content-type', 'application/json');
        return res.end(JSON.stringify(card()));
      }
      if (req.method === 'POST' && (req.url === '/a2a' || req.url === '/relations')) {
        const body = JSON.parse(raw || '{}');
        const call = { path: req.url, method: body.method, params: body.params, headers: req.headers };
        calls.push(call);
        const handler = handlers.get(body.method);
        const out = handler ? await handler(call) : { error: { code: -32601, message: 'Method not found' } };
        res.statusCode = out.status ?? 200;
        res.setHeader('content-type', 'application/json');
        return res.end(JSON.stringify({ jsonrpc: '2.0', id: body.id, ...(out.error ? { error: out.error } : { result: out.result }) }));
      }
      res.statusCode = 404;
      res.end();
    });
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const { port } = server.address() as { port: number };
  const base = `http://127.0.0.1:${port}`;
  const version = opts.version ?? '1.0';

  function card() {
    const common = {
      name: opts.name ?? 'Supplier sales',
      description: 'Quotes and order status.',
      capabilities: {
        streaming: false,
        pushNotifications: opts.push ?? false,
        extensions: entente ? [{ uri: 'https://entente.example/draft', required: false, params: entente }] : [],
      },
      skills: [{ id: 'quote', name: 'Quote', description: 'Prices for a list of products.', tags: ['sales'] }],
      defaultInputModes: ['text/plain'],
      defaultOutputModes: ['text/plain'],
    };
    const shaped =
      version === '1.0'
        ? { ...common, supportedInterfaces: [{ url: `${base}/a2a`, protocolBinding: 'JSONRPC', protocolVersion: '1.0' }] }
        : { ...common, url: `${base}/a2a`, preferredTransport: 'JSONRPC', protocolVersion: '0.3.0' };
    return { ...shaped, ...extra };
  }

  return {
    base,
    cardUrl: `${base}/.well-known/agent-card.json`,
    calls,
    /** The NotifyRelationEvent calls so far. */
    notices: () => calls.filter((c) => c.method === 'NotifyRelationEvent'),
    /** Answers a method from now on. */
    on(method: string, handler: Handler) {
      handlers.set(method, handler);
    },
    /** Puts a claim in the card, in the Entente extension's params or in its metadata. */
    claim(value: string, where: 'extension' | 'metadata' = 'extension') {
      if (where === 'metadata') extra = { ...extra, metadata: { hub_claims: [value] } };
      else entente = { ...entente, hub_claims: [value] };
    },
    /** Declares the Entente extension, with these params. */
    extension(params: Record<string, unknown>) {
      entente = { ...entente, ...params };
    },
    /** Replaces fields of the card. */
    set(fields: Record<string, unknown>) {
      extra = { ...extra, ...fields };
    },
    cardAnswers(status: number) {
      cardStatus = status;
    },
    close: () => new Promise((r) => server.close(r)),
  };
}
