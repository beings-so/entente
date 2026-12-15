import { ENTENTE_VERSION } from '@entente/sdk';
import type { Parties } from './parties.js';
import type { Relations } from './relations.js';
import type { Message, Task } from './messages.js';

/**
 * The Entente envelope of a message (spec 04, 4.1), as it travels in A2A
 * metadata (spec 05, 5.3). A request carries the task's origin hops before
 * the sender's own `sent` hop; an answer goes back with `from` and `to`
 * swapped and an origin that starts with the answerer's `sent` hop (5.5).
 * The hub does not sign yet: every hop is `asserted`.
 */
export async function envelopeOf(parties: Parties, relations: Relations, task: Task, message: Message): Promise<Record<string, unknown>> {
  const answer = message.from_party !== task.from_party;
  const to = answer ? task.from_party : task.to_party;
  const hops = answer ? [] : (task.origin ?? []);
  const info = await parties.describe([message.from_party, to, ...(task.via ? [task.via] : []), ...hops.map((h) => h.party)]);
  const id = (key: string) => info.get(key)?.id ?? key;
  const relation = task.relation_id ? await relations.get(task.relation_id) : undefined;
  const sentAt = new Date(message.created_at).toISOString();
  return {
    v: ENTENTE_VERSION,
    msg: message.id,
    ...(relation ? { relation: { id: relation.id, version: relation.version } } : {}),
    from: id(message.from_party),
    to: id(to),
    mode: 'direct',
    purpose: message.purpose ?? task.purpose ?? 'ask',
    data_classes: message.data_classes?.length ? message.data_classes : ['text'],
    sent_at: sentAt,
    origin: [
      ...hops.map((h) => ({ party: id(h.party), act: h.act, at: h.at, assurance: 'asserted' })),
      {
        party: id(message.from_party),
        act: 'sent',
        at: sentAt,
        msg: message.id,
        ...(relation ? { relation: relation.id } : {}),
        ...(task.via && !answer ? { via: id(task.via) } : {}),
        assurance: 'asserted',
      },
    ],
  };
}
