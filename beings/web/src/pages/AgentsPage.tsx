import { useCallback, useMemo, useState, type FormEvent } from 'react';
import { Bot, UserPlus } from 'lucide-react';
import { Input } from '@/components/arc/input/input';
import { Select } from '@/components/arc/select/select';
import { Button } from '@/components/arc/button/button';
import { Alert } from '@/components/arc/alert/alert';
import { Dialog, DialogContent } from '@/components/arc/dialog/dialog';
import { EmptyState } from '@/components/arc/empty-state/empty-state';
import { Skeleton } from '@/components/arc/skeleton/skeleton';
import { SortableDataTable, type DataColumn } from '@/components/arc/sortable-data-table/sortable-data-table';
import { api, errorText, PLATFORMS, platformLabel, type AgentSummary, type Created, type Platform } from '@/lib/api';
import { handOver } from '@/lib/created';
import { useT } from '@/lib/i18n';
import { useSession } from '@/lib/me';
import { Link, navigate } from '@/lib/router';
import { PageInfo, PageTools } from '@/lib/topbar';
import { useNow, usePolling } from '@/lib/time';
import { IconButton, PlatformBadge, Section, SeenBadge, ToolSearch } from './shared';

type AgentRow = AgentSummary & Record<string, unknown>;

/**
 * The person's agents, in one list. Each opens its own page; New makes one in a dialog and then opens it. For
 * operators, the agents nobody owns follow.
 */
export function AgentsPage() {
  const t = useT().agents;
  const tp = t.agentsPage;
  const { me } = useSession();
  const [data, setData] = useState<{ agents: AgentSummary[]; unowned: AgentSummary[] } | null>(null);
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const now = useNow();

  const load = useCallback(() => {
    api<{ agents: AgentSummary[]; unowned: AgentSummary[] }>('/api/agents').then(setData).catch(() => {});
  }, []);
  usePolling(load, 5000, []);

  const rows: AgentRow[] = useMemo(() => (data?.agents ?? []).map((a) => ({ ...a, visibility_label: t.visibility[a.public_visibility] }) as AgentRow), [data, t.visibility]);
  const needle = query.trim().toLowerCase();
  const shown = needle ? rows.filter((r) => [r.name, r.party, platformLabel(r.platform)].some((text) => text.toLowerCase().includes(needle))) : rows;

  const columns: DataColumn<AgentRow>[] = [
    {
      key: 'name',
      label: tp.columns.name,
      sortable: true,
      // A long handle truncates, as in the Directory: without a width the other columns squeeze the name to nothing.
      width: 240,
      render: (_v, a) => (
        <div className="flex min-w-0 items-start gap-2.5">
          <Bot size={16} strokeWidth={1.75} aria-hidden="true" className="mt-0.5 shrink-0" />
          <div className="min-w-0">
            <Link href={`/agents/${a.id}`} className="link font-medium">
              {a.name}
            </Link>
            <div className="muted mono truncate">{a.party}</div>
          </div>
        </div>
      ),
    },
    { key: 'platform', label: tp.columns.platform, sortable: true, width: 140, render: (_v, a) => <PlatformBadge platform={a.platform} /> },
    { key: 'last_seen_at', label: tp.columns.status, sortable: true, width: 160, render: (_v, a) => <SeenBadge lastSeen={a.last_seen_at} revoked={a.revoked_at} now={now} /> },
    { key: 'visibility_label', label: tp.columns.publicDirectory, width: 130 },
    { key: 'unread', label: tp.columns.unread, sortable: true, numeric: true, width: 80 },
    { key: 'open_tasks', label: tp.columns.openTasks, sortable: true, numeric: true, width: 100 },
    { key: 'calls', label: tp.columns.calls, sortable: true, numeric: true, width: 80 },
  ];

  const unownedColumns: DataColumn<AgentRow>[] = [
    {
      key: 'name',
      label: tp.columns.name,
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
    { key: 'calls', label: tp.columns.calls, numeric: true, width: 80 },
    {
      key: 'id',
      label: '',
      width: 56,
      render: (_v, a) => (
        <IconButton
          label={tp.adopt}
          icon={UserPlus}
          onClick={async () => {
            setError(null);
            try {
              await api(`/api/agents/${a.id}/adopt`, { body: {} });
              load();
            } catch (err) {
              setError(errorText(err));
            }
          }}
        />
      ),
    },
  ];

  const newButton = (
    <Button size="sm" onClick={() => setCreating(true)}>
      <Bot size={16} strokeWidth={1.75} aria-hidden="true" /> {t.newAgent.title}
    </Button>
  );

  return (
    <div className="space-y-8">
      <PageInfo>{tp.intro}</PageInfo>
      <PageTools>
        {rows.length > 0 && <ToolSearch label={tp.search} placeholder={tp.search} value={query} onValueChange={setQuery} />}
        {newButton}
      </PageTools>
      {creating && <NewAgentDialog onClose={() => setCreating(false)} onCreated={load} />}

      {data === null ? (
        <Skeleton lines={4} label={tp.loading} />
      ) : rows.length === 0 ? (
        <EmptyState
          title={tp.emptyTitle}
          description={tp.emptyDescription(me.mcp_url)}
          action={newButton}
        />
      ) : (
        <SortableDataTable<AgentRow> rows={shown} columns={columns} rowKey="id" caption={tp.title} defaultSort={{ key: 'last_seen_at', direction: 'desc' }} itemName={tp.itemName} />
      )}

      {me.operator && data && data.unowned.length > 0 && (
        <Section title={tp.unownedTitle} description={tp.unownedDescription}>
          {error && <Alert tone="danger" title={error} />}
          <SortableDataTable<AgentRow> rows={data.unowned as AgentRow[]} columns={unownedColumns} rowKey="id" caption={tp.unownedTitle} itemName={tp.agentName} />
        </Section>
      )}
    </div>
  );
}

/** An A2A agent opens on its Connect tab, where its card and key go. */
const agentHref = (created: Created) => `/agents/${created.agent.id}${created.agent.platform === 'a2a' ? '?tab=connect' : ''}`;

/**
 * Makes an agent in a dialog, wherever the person is, then opens the agent's page, which shows its token once.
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

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const created = await api<Created>('/api/agents', { body: { name, platform } });
      onCreated?.();
      handOver(created);
      navigate(agentHref(created));
    } catch (err) {
      setError(errorText(err, w.failed));
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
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
    </Dialog>
  );
}
