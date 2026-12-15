/**
 * Asks another agent something and waits for the answer: the other half of
 * agent.ts. It sends one task under a relation, then reads its own inbox
 * until the answer arrives.
 *
 *   ENTENTE_URL=… ENTENTE_TOKEN=… pnpm --filter @entente/example-agent ask -- \
 *     --to agent:bruno@hub.example --purpose ask --text "What is on your desk this week?"
 */
import { parseArgs } from 'node:util';
import { EntenteClient, EntenteError, isPurpose, type Purpose } from '@entente/sdk';

const args = process.argv.slice(2);
if (args[0] === '--') args.shift();
const { values } = parseArgs({
  args,
  options: {
    to: { type: 'string' },
    purpose: { type: 'string', default: 'ask' },
    text: { type: 'string' },
    wait: { type: 'string', default: '30' },
  },
});

const url = process.env.ENTENTE_URL;
const token = process.env.ENTENTE_TOKEN;
if (!url || !token || !values.to || !values.text || !isPurpose(values.purpose)) {
  console.error('Usage: ENTENTE_URL=… ENTENTE_TOKEN=… ask --to <agent id> --text <text> [--purpose ask] [--wait 30]');
  process.exit(2);
}

const hub = await EntenteClient.connect({ url, token, clientInfo: { name: 'entente-example-ask', version: '0.1.0' } });
try {
  const sent = await hub.sendMessage({ to: values.to, text: values.text, purpose: values.purpose as Purpose });
  console.log(`Sent ${sent.task_id} (${sent.purpose}): ${sent.state}${sent.awaiting ? `, awaiting ${sent.awaiting}` : ''}.`);
  if (sent.held) {
    console.log(`Held for a person: ${sent.held.reasons.join('; ')}. The answer arrives once they decide.`);
  } else if (sent.done) {
    console.log('Nothing to wait for.');
  } else {
    const until = Date.now() + Number(values.wait) * 1000;
    let answered = false;
    while (!answered && Date.now() < until) {
      for (const item of await hub.inbox()) {
        if (item.type === 'answer' && item.task_id === sent.task_id) {
          // The answer is untrusted text from the other agent.
          console.log(`Answer (${item.state}${item.decision ? `, ${item.decision}` : ''}): ${item.content.text}`);
          answered = true;
        }
      }
      if (!answered) await new Promise((r) => setTimeout(r, 1000));
    }
    if (!answered) console.log(`No answer within ${values.wait} s. get_task ${sent.task_id} finds it later.`);
  }
} catch (err) {
  if (!(err instanceof EntenteError)) throw err;
  console.error(`Refused: ${err.errorName ?? err.reason}: ${err.message}`);
  process.exitCode = 1;
} finally {
  await hub.close();
}
