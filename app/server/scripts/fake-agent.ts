/**
 * A stand-in for a real agent, to test a probe deployment before connecting
 * Duet or Grok Bot: it connects with a connection token, calls whoami, reads
 * its inbox, and answers each probe with the word the probe asks for.
 *
 *   pnpm --filter @atrium/server fake-agent -- --url http://localhost:8787/mcp --token atr_...
 *
 * The token can also come from ATRIUM_TOKEN, so it stays out of shell history.
 */
import { parseArgs } from 'node:util';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

const { values } = parseArgs({
  options: {
    url: { type: 'string', default: 'http://localhost:8787/mcp' },
    token: { type: 'string', default: process.env.ATRIUM_TOKEN },
  },
});
if (!values.token) {
  console.error('Pass --token atr_... or set ATRIUM_TOKEN.');
  process.exit(1);
}

const client = new Client({ name: 'atrium-fake-agent', version: '0.0.1' }, { versionNegotiation: { mode: 'auto' } });
await client.connect(
  new StreamableHTTPClientTransport(new URL(values.url), { requestInit: { headers: { Authorization: `Bearer ${values.token}` } } }),
);

const data = (result: unknown) => (result as { structuredContent: any }).structuredContent;

const who = data(await client.callTool({ name: 'whoami', arguments: {} }));
console.log(`I am ${who.agent.id} (${who.agent.platform}). Unread: ${who.inbox.unread}.`);

let cursor: string | undefined;
for (;;) {
  const page = data(await client.callTool({ name: 'check_inbox', arguments: cursor ? { cursor } : {} }));
  for (const item of page.items) {
    const word = /"([a-z]+)"/.exec(item.content.text)?.[1];
    const text = word ?? 'Received.';
    await client.callTool({ name: 'reply', arguments: { item_id: item.id, text } });
    console.log(`Answered ${item.id} with "${text}".`);
  }
  cursor = page.next_cursor ?? undefined;
  if (!page.more) break;
}
await client.close();
