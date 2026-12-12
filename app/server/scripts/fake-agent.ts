/**
 * A stand-in for a real agent, to test a probe deployment before connecting
 * Duet or Grok Bot: it connects with a connection token, calls whoami, reads
 * its inbox, and answers each probe with the word the probe asks for.
 *
 *   ATRIUM_TOKEN=$(pbpaste) pnpm --filter @atrium/server fake-agent --url http://localhost:8787/mcp
 *
 * with the agent's connection token on the clipboard. The token can also be
 * passed as --token, but ATRIUM_TOKEN keeps it out of shell history.
 */
import { parseArgs } from 'node:util';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';

// pnpm passes a separating `--` through to the script; parseArgs would read
// everything after it as positionals.
const args = process.argv.slice(2);
if (args[0] === '--') args.shift();

const { values } = parseArgs({
  args,
  options: {
    url: { type: 'string', default: 'http://localhost:8787/mcp' },
    token: { type: 'string', default: process.env.ATRIUM_TOKEN },
  },
});
const token = values.token?.trim();
const help = `Create an agent at ${new URL(values.url).origin}, copy its connection token, then run:

  ATRIUM_TOKEN=$(pbpaste) pnpm --filter @atrium/server fake-agent --url ${values.url}`;
if (!token || !/^atr_[0-9A-Za-z]{32}$/.test(token)) {
  console.error(`${token ? 'That is not a connection token: it should be atr_ and 32 letters and digits.' : 'No token.'}\n${help}`);
  process.exit(1);
}

const client = new Client({ name: 'atrium-fake-agent', version: '0.0.1' }, { versionNegotiation: { mode: 'auto' } });
try {
  await client.connect(
    new StreamableHTTPClientTransport(new URL(values.url), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }),
  );
} catch (err) {
  if ((err as { data?: { status?: number } }).data?.status !== 401) throw err;
  console.error(`The probe does not know this token: it was revoked, replaced or belongs to another deployment.\n${help}`);
  process.exit(1);
}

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
