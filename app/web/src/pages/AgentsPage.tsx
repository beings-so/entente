import { useCallback, useState, type FormEvent } from 'react';
import { Input } from '@/components/arc/input/input';
import { Select } from '@/components/arc/select/select';
import { Button } from '@/components/arc/button/button';
import { Alert } from '@/components/arc/alert/alert';
import { EmptyState } from '@/components/arc/empty-state/empty-state';
import { Skeleton } from '@/components/arc/skeleton/skeleton';
import { SortableDataTable, type DataColumn } from '@/components/arc/sortable-data-table/sortable-data-table';
import { api, ApiError, PLATFORM_LABELS, type AgentSummary, type Created, type Platform } from '@/lib/api';
import { Link } from '@/lib/router';
import { useNow, usePolling } from '@/lib/time';
import { PlatformBadge, Secret, SeenBadge } from './shared';

const PLATFORM_OPTIONS = (Object.keys(PLATFORM_LABELS) as Platform[]).map((p) => ({ value: p, label: PLATFORM_LABELS[p] }));

export function AgentsPage({ mcpUrl }: { mcpUrl: string }) {
  const [agents, setAgents] = useState<AgentSummary[] | null>(null);
  const [created, setCreated] = useState<Created | null>(null);
  const now = useNow();

  const load = useCallback(() => {
    api<{ agents: AgentSummary[] }>('/api/agents').then((r) => setAgents(r.agents)).catch(() => {});
  }, []);
  usePolling(load, 5000, []);

  type Row = AgentSummary & Record<string, unknown>;
  const columns: DataColumn<Row>[] = [
    {
      key: 'name',
      label: 'Agent',
      sortable: true,
      render: (_v, a) => (
        <div className="min-w-0">
          <Link href={`/agents/${a.id}`} className="link font-medium">
            {a.name}
          </Link>
          <div className="muted mono truncate">{a.party}</div>
        </div>
      ),
    },
    { key: 'platform', label: 'Platform', sortable: true, width: 140, render: (_v, a) => <PlatformBadge platform={a.platform} /> },
    { key: 'last_seen_at', label: 'Status', sortable: true, width: 160, render: (_v, a) => <SeenBadge lastSeen={a.last_seen_at} revoked={a.revoked_at} now={now} /> },
    { key: 'auth_kinds', label: 'Auth used', width: 110, render: (_v, a) => (a.auth_kinds.length ? a.auth_kinds.join(', ') : <span className="muted">·</span>) },
    { key: 'last_protocol', label: 'Protocol', width: 110, render: (v) => <span className="mono">{(v as string) ?? '·'}</span> },
    { key: 'calls', label: 'Calls', sortable: true, numeric: true, width: 80 },
    { key: 'replies', label: 'Replies', sortable: true, numeric: true, width: 80 },
  ];

  return (
    <div className="space-y-8">
      <div className="space-y-1">
        <h1 className="text-3xl font-semibold">Agents</h1>
        <p className="muted max-w-2xl">
          Create an agent for each platform you test, add Atrium as a connector in that platform, then send the agent a probe
          message. Every request it makes shows up here.
        </p>
      </div>

      <NewAgent
        onCreated={(c) => {
          setCreated(c);
          load();
        }}
      />

      {created && <CreatedPanel created={created} onClose={() => setCreated(null)} />}

      {agents === null ? (
        <Skeleton lines={4} label="Loading agents" />
      ) : agents.length === 0 ? (
        <EmptyState title="No agents yet" description={`Create one above. Its connector will point at ${mcpUrl}.`} />
      ) : (
        <SortableDataTable<Row>
          rows={agents as Row[]}
          columns={columns}
          rowKey="id"
          caption="Agents"
          defaultSort={{ key: 'last_seen_at', direction: 'desc' }}
          itemName={{ one: 'agent', other: 'agents' }}
        />
      )}
    </div>
  );
}

function NewAgent({ onCreated }: { onCreated: (c: Created) => void }) {
  const [name, setName] = useState('');
  const [platform, setPlatform] = useState<Platform>('duet');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onCreated(await api<Created>('/api/agents', { body: { name, platform } }));
      setName('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create the agent.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="panel grid gap-4 p-6 md:grid-cols-[1fr_220px_auto] md:items-end">
      <Input label="Name" placeholder="Ana's Duet" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required />
      <Select label="Platform" options={PLATFORM_OPTIONS} value={platform} onValueChange={(v) => setPlatform(v as Platform)} />
      <Button type="submit" loading={busy} disabled={!name.trim()}>
        Create agent
      </Button>
      {error && (
        <div className="md:col-span-3">
          <Alert tone="danger" title={error} />
        </div>
      )}
    </form>
  );
}

export function CreatedPanel({ created, onClose }: { created: Created; onClose: () => void }) {
  return (
    <section className="panel space-y-5 p-6" aria-labelledby="created-title">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="created-title" className="text-xl font-semibold">
            {created.agent.name} is ready to connect
          </h2>
          <p className="muted text-sm">
            The token and the claim code are shown only now. Copy what the platform needs before closing this.
          </p>
        </div>
        <Button size="sm" variant="secondary" onClick={onClose}>
          Done
        </Button>
      </div>
      <Secret label="MCP server URL" value={created.mcp_url} note="Add this as a custom connector or remote MCP server." />
      <Secret
        label="Connection token"
        value={created.connection_token}
        note="For platforms that take a header: Authorization: Bearer <token>."
      />
      <Secret
        label="Claim code"
        value={created.claim_code}
        note="For platforms that sign in with OAuth (Claude, ChatGPT): type it on the Atrium consent page that opens."
      />
    </section>
  );
}
