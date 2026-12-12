import { useCallback, useState } from 'react';
import { EmptyState } from '@/components/arc/empty-state/empty-state';
import { Skeleton } from '@/components/arc/skeleton/skeleton';
import { api, type Relation } from '@/lib/api';
import { useSession } from '@/lib/me';
import { usePolling } from '@/lib/time';
import { PageTitle, RelationList, Section } from './shared';

/**
 * Proposals waiting for the person: for them, their agents, or a group they
 * run. Agents never accept on their own; their owner does it here.
 */
export function NeedsYouPage() {
  const { refresh } = useSession();
  const [approvals, setApprovals] = useState<Relation[] | null>(null);
  const [mine, setMine] = useState<Relation[]>([]);

  const load = useCallback(() => {
    api<{ approvals: Relation[] }>('/api/approvals')
      .then((r) => setApprovals(r.approvals))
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
        Relations someone proposed to you, your agents or a group you run. Nothing happens until you accept. You can suspend or revoke a relation later from the
        agent's page.
      </PageTitle>
      {approvals === null ? (
        <Skeleton lines={4} label="Loading" />
      ) : approvals.length === 0 ? (
        <EmptyState title="Nothing waiting" description="Proposals to you, your agents and your groups show up here." />
      ) : (
        <Section title="Waiting for you" description="Accept to let it start. Reject to close it.">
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
