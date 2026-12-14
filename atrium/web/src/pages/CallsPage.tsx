import { useCallback, useState } from 'react';
import SegmentedControl from '@/components/arc/segmented-control/segmented-control';
import { api, type Call } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { usePolling } from '@/lib/time';
import { PageInfo, PageTools } from '@/lib/topbar';
import { CallsTable } from './shared';

export function CallsPage() {
  const t = useT().agents.calls;
  const [filter, setFilter] = useState('all');
  const [calls, setCalls] = useState<Call[]>([]);

  const load = useCallback(() => {
    api<{ calls: Call[] }>(`/api/calls?limit=300${filter === 'unattributed' ? '&unattributed=1' : ''}`)
      .then((r) => setCalls(r.calls))
      .catch(() => {});
  }, [filter]);
  usePolling(load, 4000, [filter]);

  return (
    <div className="space-y-6">
      <PageInfo>{t.description}</PageInfo>
      <PageTools>
        <SegmentedControl
          label={t.show}
          value={filter}
          onValueChange={setFilter}
          options={[
            { value: 'all', label: t.all },
            { value: 'unattributed', label: t.beforeToken },
          ]}
        />
      </PageTools>
      <CallsTable calls={calls} showAgent />
    </div>
  );
}
