import { useCallback, useEffect, useState } from 'react';
import { Alert } from '@/components/arc/alert/alert';
import { Button } from '@/components/arc/button/button';
import { HoldToConfirm } from '@/components/arc/hold-to-confirm/hold-to-confirm';
import { api, errorText } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { Link } from '@/lib/router';
import { Section } from './shared';

interface DemoOrg {
  key: string;
  handle: string;
  name: string;
}

interface DemoState {
  exists: boolean;
  org: DemoOrg | null;
  orgs: DemoOrg[];
  teams: number;
  people: number;
  agents: number;
  relations: number;
}

/**
 * Operators only: fictional organizations to show how Beings works. Their
 * people cannot sign in; the operator who creates them owns the organizations.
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
  return (
    <Section title={t.title} description={t.description}>
      {error && <Alert tone="danger" title={error} />}
      {state.exists ? (
        <div className="flex flex-wrap items-center gap-4">
          <p className="text-sm">
            {state.orgs.map((org, i) => (
              <span key={org.key}>
                {i > 0 && ', '}
                <Link href={`/groups/${org.key.split(':')[1]}`} className="link font-medium">
                  {org.name}
                </Link>
              </span>
            ))}{' '}
            <span className="muted">{t.counts(state.teams, state.people, state.agents, state.relations)}</span>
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
