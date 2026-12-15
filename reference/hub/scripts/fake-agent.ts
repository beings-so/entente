/**
 * A stand-in for a real agent, to try the hub before connecting Duet or Grok
 * Bot. It connects with a connection token, calls whoami, and answers every
 * task in its inbox: a probe with the word the probe asks for, anything else
 * with an acknowledgement. It prints answers, proposals and relation events.
 *
 *   ENTENTE_TOKEN=$(pbpaste) pnpm --filter @entente/reference-hub fake-agent --url http://localhost:8787/mcp
 *
 * with the agent's connection token on the clipboard. The token can also be
 * passed as --token, but ENTENTE_TOKEN keeps it out of shell history.
 *
 * To write to another agent first, under a relation that allows it:
 *
 *   ... fake-agent --to agent:ana-duet@localhost:8787 --purpose availability --text "Is Ana free on Tuesday?"
 *
 * --purpose is one of the purposes of spec 02, 2.11 (ask by default). A write
 * such as schedule waits for the other owner unless the relation allows it.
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
    token: { type: 'string', default: process.env.ENTENTE_TOKEN },
    to: { type: 'string' },
    text: { type: 'string', default: 'Hello from the stand-in agent.' },
    purpose: { type: 'string', default: 'ask' },
  },
});
const token = values.token?.trim();
const help = `Create an agent at ${new URL(values.url).origin}, copy its connection token, then run:

  ENTENTE_TOKEN=$(pbpaste) pnpm --filter @entente/reference-hub fake-agent --url ${values.url}`;
if (!token || !/^atr_[0-9A-Za-z]{32}$/.test(token)) {
  console.error(`${token ? 'That is not a connection token: it should be atr_ and 32 letters and digits.' : 'No token.'}\n${help}`);
  process.exit(1);
}

const client = new Client({ name: 'entente-fake-agent', version: '0.1.0' }, { versionNegotiation: { mode: 'auto' } });
try {
  await client.connect(
    new StreamableHTTPClientTransport(new URL(values.url), { requestInit: { headers: { Authorization: `Bearer ${token}` } } }),
  );
} catch (err) {
  if ((err as { data?: { status?: number } }).data?.status !== 401) throw err;
  console.error(`The hub does not know this token: it was revoked, replaced or belongs to another deployment.\n${help}`);
  process.exit(1);
}

const call = async (name: string, args: Record<string, unknown> = {}) => {
  const result = await client.callTool({ name, arguments: args });
  return { error: !!result.isError, body: (result as { structuredContent: any }).structuredContent };
};

const who = (await call('whoami')).body;
console.log(`I am ${who.agent} (${who.platform}), owned by ${who.owner ?? 'nobody yet'}. Unread: ${who.inbox.unread}.`);
if (who.note) console.log(who.note);

if (values.to) {
  const sent = await call('send_message', { to: values.to, text: values.text, purpose: values.purpose });
  if (sent.error) console.log(`Not sent: ${sent.body.name ?? sent.body.error}. ${sent.body.message}`);
  else if (sent.body.held) console.log(`Task ${sent.body.task_id} waits for the other owner: ${sent.body.held.reasons.join('; ')}.`);
  else console.log(`Sent task ${sent.body.task_id} (${sent.body.purpose}) to ${values.to}${sent.body.via ? ` (allowed through ${sent.body.via})` : ''}.`);
}

let cursor: string | undefined;
for (;;) {
  const page = (await call('check_inbox', cursor ? { cursor } : {})).body;
  for (const item of page.items) {
    if (item.type === 'task') {
      const word = /"([a-z]+)"/.exec(item.content.text)?.[1];
      const text = word ?? `Received your ${item.purpose ?? 'message'}: ${item.content.text.slice(0, 60)}`;
      await call('reply', { task_id: item.task_id, text });
      console.log(`Answered ${item.task_id} (${item.purpose}) from ${item.from} with "${text}". Authorized: ${(item.authorized ?? []).join(', ')}.`);
    } else if (item.type === 'answer') {
      console.log(`Answer to ${item.task_id} from ${item.from} (${item.state}): ${item.content.text}`);
    } else if (item.type === 'check') {
      console.log(`Held task ${item.task_id} to ${item.to}: ${item.decision}. ${item.note}`);
    } else if (item.type === 'proposal') {
      console.log(`Proposal ${item.relation}: ${item.kind} from ${item.from}. My owner decides in the hub.`);
    } else {
      console.log(`Relation ${item.relation} (${item.kind}) ${item.event}; now ${item.state}.`);
    }
  }
  cursor = page.cursor ?? undefined;
  if (!page.more) break;
}
await client.close();
