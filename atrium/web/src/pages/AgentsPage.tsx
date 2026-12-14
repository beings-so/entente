import { useCallback, useState, type FormEvent } from 'react';
import { Input } from '@/components/arc/input/input';
import { Select } from '@/components/arc/select/select';
import { Button } from '@/components/arc/button/button';
import { Alert } from '@/components/arc/alert/alert';
import { Dialog, DialogContent } from '@/components/arc/dialog/dialog';
import { EmptyState } from '@/components/arc/empty-state/empty-state';
import { Skeleton } from '@/components/arc/skeleton/skeleton';
import { SortableDataTable, type DataColumn } from '@/components/arc/sortable-data-table/sortable-data-table';
import { api, errorText, PLATFORMS, platformLabel, type AgentSummary, type Created, type Platform } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { useSession } from '@/lib/me';
import { Link, navigate } from '@/lib/router';
import { useNow, usePolling } from '@/lib/time';
import { PageTitle, PlatformBadge, Secret, Section, SeenBadge } from './shared';

type Row = AgentSummary & Record<string, unknown>;

export function AgentsPage() {
  const t = useT().agents;
  const tp = t.agentsPage;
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
      label: tp.columns.agent,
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
    { key: 'platform', label: tp.columns.platform, sortable: true, width: 140, render: (_v, a) => <PlatformBadge platform={a.platform} /> },
    { key: 'last_seen_at', label: tp.columns.status, sortable: true, width: 160, render: (_v, a) => <SeenBadge lastSeen={a.last_seen_at} revoked={a.revoked_at} now={now} /> },
    { key: 'public_visibility', label: tp.columns.publicDirectory, width: 130, render: (_v, a) => t.visibility[a.public_visibility] },
    { key: 'unread', label: tp.columns.unread, sortable: true, numeric: true, width: 80 },
    { key: 'open_tasks', label: tp.columns.openTasks, sortable: true, numeric: true, width: 100 },
    { key: 'calls', label: tp.columns.calls, sortable: true, numeric: true, width: 80 },
  ];

  const unownedColumns: DataColumn<Row>[] = [
    columns[0]!,
    columns[1]!,
    columns[2]!,
    { key: 'calls', label: tp.columns.calls, numeric: true, width: 80 },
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
          {tp.adopt}
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-8">
      <PageTitle title={tp.title}>{tp.intro}</PageTitle>

      <NewAgent
        onCreated={(c) => {
          setCreated(c);
          load();
        }}
      />

      {created && <CreatedPanel created={created} onClose={() => setCreated(null)} />}

      {data === null ? (
        <Skeleton lines={4} label={tp.loading} />
      ) : data.agents.length === 0 ? (
        <EmptyState title={tp.emptyTitle} description={tp.emptyDescription(me.mcp_url)} />
      ) : (
        <SortableDataTable<Row>
          rows={data.agents as Row[]}
          columns={columns}
          rowKey="id"
          caption={tp.title}
          defaultSort={{ key: 'last_seen_at', direction: 'desc' }}
          itemName={tp.itemName}
        />
      )}

      {me.operator && data && data.unowned.length > 0 && (
        <Section title={tp.unownedTitle} description={tp.unownedDescription}>
          {error && <Alert tone="danger" title={error} />}
          <SortableDataTable<Row> rows={data.unowned as Row[]} columns={unownedColumns} rowKey="id" caption={tp.unownedTitle} itemName={tp.itemName} />
        </Section>
      )}
    </div>
  );
}

function NewAgent({ onCreated }: { onCreated: (c: Created) => void }) {
  const t = useT().agents.newAgent;
  const platformOptions = PLATFORMS.map((p) => ({ value: p, label: platformLabel(p) }));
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
      setError(errorText(err, t.failed));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="panel grid gap-4 p-6 md:grid-cols-[1fr_220px_auto] md:items-end">
      <Input label={t.name} placeholder={t.namePlaceholder} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required />
      <Select label={t.platform} options={platformOptions} value={platform} onValueChange={(v) => setPlatform(v as Platform)} />
      <Button type="submit" loading={busy} disabled={!name.trim()}>
        {t.create}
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
  const t = useT().agents;
  return (
    <section className="panel space-y-5 p-6" aria-labelledby="created-title">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 id="created-title" className="text-xl font-semibold">
            {t.created.ready(created.agent.name)}
          </h2>
          <p className="muted text-sm">{t.created.tokenOnce}</p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="secondary" onClick={() => navigate(agentHref(created))}>
            {t.created.open}
          </Button>
          <Button size="sm" variant="ghost" onClick={onClose}>
            {t.created.done}
          </Button>
        </div>
      </div>
      <CreatedAgent created={created} />
    </section>
  );
}

/** An A2A agent opens on its Connect tab, where its card and key go. */
const agentHref = (created: Created) => `/agents/${created.agent.id}${created.agent.platform === 'a2a' ? '?tab=connect' : ''}`;

/** What a new agent needs to connect, shown once: the MCP server URL and its connection token. */
function CreatedAgent({ created }: { created: Created }) {
  const t = useT().agents;
  return (
    <>
      {created.agent.platform === 'a2a' && <Alert tone="info" title={t.created.a2aNext} />}
      <Secret label={t.mcpServerUrl} value={created.mcp_url} note={created.agent.platform === 'a2a' ? t.created.a2aMcpNote : t.created.mcpUrlNote} />
      <Secret label={t.created.connectionToken} value={created.connection_token} note={t.created.tokenNote} />
    </>
  );
}

/**
 * Makes an agent in a dialog, wherever the person is, and then shows its token there, once. While the token shows,
 * a click outside does not close the dialog: only Done or Open does, so the token is not lost by accident.
 */
export function NewAgentDialog({ onClose, onCreated }: { onClose: () => void; onCreated?: () => void }) {
  const tr = useT();
  const t = tr.agents;
  const w = t.newAgent;
  const platformOptions = PLATFORMS.map((p) => ({ value: p, label: platformLabel(p) }));
  const [name, setName] = useState('');
  const [platform, setPlatform] = useState<Platform>('duet');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Created | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      setCreated(await api<Created>('/api/agents', { body: { name, platform } }));
      onCreated?.();
    } catch (err) {
      setError(errorText(err, w.failed));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      {created ? (
        <DialogContent title={w.ready(created.agent.name)} description={t.created.tokenOnce} onPointerDownOutside={(e) => e.preventDefault()}>
          <div className="space-y-4">
            <CreatedAgent created={created} />
            <div className="flex gap-2">
              <Button onClick={() => navigate(agentHref(created))}>{t.created.open}</Button>
              <Button variant="ghost" onClick={onClose}>
                {t.created.done}
              </Button>
            </div>
          </div>
        </DialogContent>
      ) : (
        <DialogContent title={w.title} description={w.description}>
          <form onSubmit={submit} className="space-y-4">
            <Input label={w.name} placeholder={w.namePlaceholder} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required autoFocus />
            <Select label={w.platform} options={platformOptions} value={platform} onValueChange={(v) => setPlatform(v as Platform)} />
            {error && <Alert tone="danger" title={error} />}
            <div className="flex gap-2">
              <Button type="submit" loading={busy} disabled={!name.trim()}>
                {w.create}
              </Button>
              <Button type="button" variant="ghost" onClick={onClose}>
                {tr.common.actions.cancel}
              </Button>
            </div>
          </form>
        </DialogContent>
      )}
    </Dialog>
  );
}
