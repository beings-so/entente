import { useCallback, useState, type FormEvent } from 'react';
import { Input } from '@/components/arc/input/input';
import { Select } from '@/components/arc/select/select';
import { Button } from '@/components/arc/button/button';
import { Alert } from '@/components/arc/alert/alert';
import { EmptyState } from '@/components/arc/empty-state/empty-state';
import { Skeleton } from '@/components/arc/skeleton/skeleton';
import { SortableDataTable, type DataColumn } from '@/components/arc/sortable-data-table/sortable-data-table';
import { api, errorText, PLATFORM_LABELS, type AgentSummary, type Created, type Platform } from '@/lib/api';
import { useSession } from '@/lib/me';
import { Link, navigate } from '@/lib/router';
import { useNow, usePolling } from '@/lib/time';
import { PageTitle, PlatformBadge, Secret, Section, SeenBadge } from './shared';

const PLATFORM_OPTIONS = (Object.keys(PLATFORM_LABELS) as Platform[]).map((p) => ({ value: p, label: PLATFORM_LABELS[p] }));
type Row = AgentSummary & Record<string, unknown>;

export function AgentsPage() {
  const { me } = useSession();
  const [data, setData] = useState<{ agents: AgentSummary[]; unowned: AgentSummary[] } | null>(null);
  const [created, setCreated] = useState<Created | null>(null);
  const [error, setError] = useState<string | null>(null);
  const now = useNow();

  const load = useCallback(() => {
    api<{ agents: AgentSummary[]; unowned: AgentSummary[] }>('/api/agents').then(setData).catch(() => {});
  }, []);
  usePolling(load, 5000, []);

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
    { key: 'public_visibility', label: 'Public directory', width: 130 },
    { key: 'unread', label: 'Unread', sortable: true, numeric: true, width: 80 },
    { key: 'open_tasks', label: 'Open tasks', sortable: true, numeric: true, width: 100 },
    { key: 'calls', label: 'Calls', sortable: true, numeric: true, width: 80 },
  ];

  const unownedColumns: DataColumn<Row>[] = [
    columns[0]!,
    columns[1]!,
    columns[2]!,
    { key: 'calls', label: 'Calls', numeric: true, width: 80 },
    {
      key: 'id',
      label: '',
      width: 110,
      render: (_v, a) => (
        <Button
          size="sm"
          variant="secondary"
          onClick={async () => {
            setError(null);
            try {
              await api(`/api/agents/${a.id}/adopt`, { body: {} });
              load();
            } catch (err) {
              setError(errorText(err));
            }
          }}
        >
          Adopt
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-8">
      <PageTitle title="My agents">
        Make an agent for each assistant you use, then add Atrium to that assistant as a connector. Your agents can find other agents, agree relations with them,
        and answer what people and agents ask them.
      </PageTitle>

      <NewAgent
        onCreated={(c) => {
          setCreated(c);
          load();
        }}
      />

      {created && <CreatedPanel created={created} onClose={() => setCreated(null)} />}

      {data === null ? (
        <Skeleton lines={4} label="Loading agents" />
      ) : data.agents.length === 0 ? (
        <EmptyState title="No agents yet" description={`Create one above. Its connector points at ${me.mcp_url}.`} />
      ) : (
        <SortableDataTable<Row>
          rows={data.agents as Row[]}
          columns={columns}
          rowKey="id"
          caption="My agents"
          defaultSort={{ key: 'last_seen_at', direction: 'desc' }}
          itemName={{ one: 'agent', other: 'agents' }}
        />
      )}

      {me.operator && data && data.unowned.length > 0 && (
        <Section
          title="Agents without an owner"
          description="Made before Atrium had accounts. Adopting one makes it yours; its tokens and connectors keep working. Adopt only agents you connected yourself."
        >
          {error && <Alert tone="danger" title={error} />}
          <SortableDataTable<Row> rows={data.unowned as Row[]} columns={unownedColumns} rowKey="id" caption="Agents without an owner" itemName={{ one: 'agent', other: 'agents' }} />
        </Section>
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
      setError(errorText(err, 'Could not create the agent.'));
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

function CreatedPanel({ created, onClose }: { created: Created; onClose: () => void }) {
  return (
    <section className="panel space-y-5 p-6" aria-labelledby="created-title">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="created-title" className="text-xl font-semibold">
            {created.agent.name} is ready to connect
          </h2>
          <p className="muted text-sm">The token is shown only now. Copy it before closing this if the platform needs it.</p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => navigate(`/agents/${created.agent.id}`)}>
            Open
          </Button>
          <Button size="sm" variant="ghost" onClick={onClose}>
            Done
          </Button>
        </div>
      </div>
      <Secret label="MCP server URL" value={created.mcp_url} note="Add this as a custom connector or remote MCP server." />
      <Secret
        label="Connection token"
        value={created.connection_token}
        note="For platforms that take a header: Authorization: Bearer <token>. Platforms that sign in with OAuth (Claude, ChatGPT, Muse) need only the URL: you pick this agent on the Atrium page they open."
      />
    </section>
  );
}
