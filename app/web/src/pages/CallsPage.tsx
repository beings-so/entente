import { useCallback, useState } from 'react';
import SegmentedControl from '@/components/arc/segmented-control/segmented-control';
import { api, type Call } from '@/lib/api';
import { usePolling } from '@/lib/time';
import { CallsTable } from './shared';

export function CallsPage() {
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
      <div className="space-y-1">
        <h1 className="text-3xl font-semibold">All calls</h1>
        <p className="muted max-w-2xl">
          Every request to the MCP endpoint, the OAuth endpoints and the discovery documents. Calls made before a platform has a
          token (discovery, registration, sign-in) belong to no agent yet.
        </p>
      </div>
      <SegmentedControl
        label="Show"
        value={filter}
        onValueChange={setFilter}
        options={[
          { value: 'all', label: 'All' },
          { value: 'unattributed', label: 'Before a token' },
        ]}
      />
      <CallsTable calls={calls} showAgent />
    </div>
  );
}
