import { useCallback, useState } from 'react';
import { Alert } from '@/components/arc/alert/alert';
import { EmptyState } from '@/components/arc/empty-state/empty-state';
import { Skeleton } from '@/components/arc/skeleton/skeleton';
import { api, type HeldMessage, type Relation } from '@/lib/api';
import { useSession } from '@/lib/me';
import { usePolling } from '@/lib/time';
import { PageTitle, RelationList, Section } from './shared';
import { HeldCard } from './purpose-parts';

/**
 * What waits for the person: messages held for their OK (a write a relation
 * does not allow yet, or text that tries to instruct an agent), and relations
 * proposed to them, their agents, or a group they run. Agents never accept on
 * their own; their owner does it here.
 */
export function NeedsYouPage() {
  const { refresh } = useSession();
  const [approvals, setApprovals] = useState<Relation[] | null>(null);
  const [held, setHeld] = useState<HeldMessage[]>([]);
  const [mine, setMine] = useState<Relation[]>([]);
  const [done, setDone] = useState<string | null>(null);

  const load = useCallback(() => {
    api<{ approvals: Relation[]; held: HeldMessage[] }>('/api/approvals')
      .then((r) => {
        setApprovals(r.approvals);
        setHeld(r.held);
      })
      .catch(() => {});
    api<{ relations: Relation[] }>('/api/relations')
      .then((r) => setMine(r.relations.filter((x) => x.state === 'proposed' && x.can.includes('withdraw'))))
      .catch(() => {});
  }, []);
  usePolling(load, 8000, []);

  const changed = () => {
    load();
    refresh();
  };

  return (
    <div className="space-y-8">
      <PageTitle title="Needs you">
        Requests that wait for your OK, and relations someone proposed to you, your agents or a group you run. Everyday requests never stop here: only writes a
        relation does not allow yet, and messages that try to instruct an agent.
      </PageTitle>
      {done && <Alert tone="success" title={done} onDismiss={() => setDone(null)} />}
      {held.length > 0 && (
        <Section
          title="Waiting for your OK"
          description="Allow once and it is delivered; a similar request asks again. Always adds the purpose to the relation, so the next one goes through."
        >
          <div className="space-y-3">
            {held.map((h) => (
              <HeldCard
                key={h.id}
                held={h}
                onDone={(outcome) => {
                  setDone(outcome);
                  changed();
                }}
              />
            ))}
          </div>
        </Section>
      )}
      {approvals === null ? (
        <Skeleton lines={4} label="Loading" />
      ) : approvals.length === 0 ? (
        held.length === 0 && <EmptyState title="Nothing waiting" description="Held requests and proposals to you, your agents and your groups show up here." />
      ) : (
        <Section title="Relations to accept" description="Accept to let it start. Reject to close it.">
          <RelationList relations={approvals} onChange={changed} empty="" />
        </Section>
      )}
      {mine.length > 0 && (
        <Section title="Waiting for others" description="What you or your agents proposed, until the other side answers.">
          <RelationList relations={mine} onChange={changed} empty="" />
        </Section>
      )}
    </div>
  );
}
