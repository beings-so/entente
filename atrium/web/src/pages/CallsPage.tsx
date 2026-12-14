import { useCallback, useState } from 'react';
import { api, type Call } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { usePolling } from '@/lib/time';
import { PageInfo } from '@/lib/topbar';
import { CallsTable } from './shared';

export function CallsPage() {
  const t = useT().agents.calls;
  const [calls, setCalls] = useState<Call[]>([]);

  const load = useCallback(() => {
    api<{ calls: Call[] }>('/api/calls?limit=300')
      .then((r) => setCalls(r.calls))
      .catch(() => {});
  }, []);
  usePolling(load, 4000, []);

  return (
    <div className="space-y-6">
      <PageInfo>{t.description}</PageInfo>
      <CallsTable calls={calls} showAgent />
    </div>
  );
}
