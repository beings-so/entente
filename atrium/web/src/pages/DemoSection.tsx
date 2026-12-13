import { useCallback, useEffect, useState } from 'react';
import { Alert } from '@/components/arc/alert/alert';
import { Button } from '@/components/arc/button/button';
import { HoldToConfirm } from '@/components/arc/hold-to-confirm/hold-to-confirm';
import { api, errorText } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { Link } from '@/lib/router';
import { Section } from './shared';

interface DemoState {
  exists: boolean;
  org: { key: string; handle: string; name: string } | null;
  people: number;
  agents: number;
  relations: number;
}

/**
 * Operators only: a fictional company to show how Atrium works. Its people
 * cannot sign in; the operator who creates it owns the organization.
 */
export function DemoSection({ onChange }: { onChange: () => void }) {
  const t = useT().groups.demo;
  const [state, setState] = useState<DemoState | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api<DemoState>('/api/demo')
      .then(setState)
      .catch(() => {});
  }, []);
  useEffect(load, [load]);

  async function run(method: 'POST' | 'DELETE') {
    setBusy(true);
    setError(null);
    try {
      setState(await api<DemoState>('/api/demo', { method, body: method === 'POST' ? {} : undefined }));
      onChange();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  if (!state) return null;
  const orgId = state.org?.key.split(':')[1];
  return (
    <Section title={t.title} description={t.description}>
      {error && <Alert tone="danger" title={error} />}
      {state.exists ? (
        <div className="flex flex-wrap items-center gap-4">
          <p className="text-sm">
            <Link href={`/groups/${orgId}`} className="link font-medium">
              {state.org!.name}
            </Link>{' '}
            <span className="muted">{t.counts(state.people, state.agents, state.relations)}</span>
          </p>
          <div className="ml-auto">
            <HoldToConfirm label={t.remove} confirmedLabel={t.removed} tone="danger" disabled={busy} onConfirm={() => void run('DELETE')} />
          </div>
        </div>
      ) : (
        <Button loading={busy} onClick={() => void run('POST')}>
          {t.create}
        </Button>
      )}
    </Section>
  );
}
