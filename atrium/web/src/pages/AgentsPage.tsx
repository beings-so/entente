import { useCallback, useMemo, useRef, useState, type FormEvent } from 'react';
import { Bot, UserPlus, Workflow } from 'lucide-react';
import { Input } from '@/components/arc/input/input';
import { Select } from '@/components/arc/select/select';
import { Button } from '@/components/arc/button/button';
import { Alert } from '@/components/arc/alert/alert';
import { Badge } from '@/components/arc/badge/badge';
import { Dialog, DialogContent } from '@/components/arc/dialog/dialog';
import { DropdownMenu } from '@/components/arc/dropdown-menu/dropdown-menu';
import { EmptyState } from '@/components/arc/empty-state/empty-state';
import { Skeleton } from '@/components/arc/skeleton/skeleton';
import { SortableDataTable, type DataColumn } from '@/components/arc/sortable-data-table/sortable-data-table';
import { api, errorText, PLATFORMS, platformLabel, type AgentSummary, type Created, type Platform, type Routine, type SharedRoutine } from '@/lib/api';
import { handOver } from '@/lib/created';
import { useT } from '@/lib/i18n';
import { useSession } from '@/lib/me';
import { Link, navigate } from '@/lib/router';
import { useNow, usePolling } from '@/lib/time';
import { NewRoutineDialog, RoutineStatus, SharedRoutineRow } from './RoutinePage';
import { IconButton, PageHeader, PlatformBadge, Section, SeenBadge, ToolSearch } from './shared';

type AgentRow = AgentSummary & Record<string, unknown>;

/** One row of the list: an agent or a routine, with what both show and what only agents have left empty. */
type Row = {
  id: string;
  kind: 'agent' | 'routine';
  name: string;
  detail: string;
  href: string;
  platform: string;
  /** When an agent was last seen, or a routine last started. */
  activity: string | null;
  public_visibility: string | null;
  unread: number | null;
  open_tasks: number | null;
  calls: number | null;
  agent?: AgentSummary;
  routine?: Routine;
} & Record<string, unknown>;

const KIND_COLORS = { agent: undefined, routine: 'teal' } as const;
const KIND_ICONS = { agent: Bot, routine: Workflow } as const;

/**
 * The person's agents and the Claude Code routines they connected, in one list. Each opens its own page; the New
 * menu makes either in a dialog and then opens it. Routines others let them start, and for operators the agents
 * nobody owns, follow.
 */
export function AgentsPage() {
  const tr = useT();
  const t = tr.agents;
  const tp = t.agentsPage;
  const { me } = useSession();
  const [data, setData] = useState<{ agents: AgentSummary[]; unowned: AgentSummary[] } | null>(null);
  const [routines, setRoutines] = useState<{ routines: Routine[]; shared: SharedRoutine[]; secrets: boolean } | null>(null);
  const [creating, setCreating] = useState<'agent' | 'routine' | null>(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const now = useNow();

  const load = useCallback(() => {
    api<{ agents: AgentSummary[]; unowned: AgentSummary[] }>('/api/agents').then(setData).catch(() => {});
    api<{ routines: Routine[]; shared: SharedRoutine[]; secrets: boolean }>('/api/routines').then(setRoutines).catch(() => {});
  }, []);
  usePolling(load, 5000, []);

  // A choice in the New menu opens its dialog once the menu has closed and handed the focus back to its button: the
  // dialog's first field then takes the focus, and closing the dialog returns it to the button.
  const chosen = useRef<'agent' | 'routine' | null>(null);
  const choose = (kind: 'agent' | 'routine') => () => {
    chosen.current = kind;
  };
  const openChosen = () => {
    const kind = chosen.current;
    chosen.current = null;
    if (kind) window.setTimeout(() => setCreating(kind));
  };

  const rows: Row[] = useMemo(() => {
    const agents = (data?.agents ?? []).map(
      (a): Row => ({
        id: a.id,
        kind: 'agent',
        name: a.name,
        detail: a.party,
        href: `/agents/${a.id}`,
        platform: platformLabel(a.platform),
        activity: a.last_seen_at,
        public_visibility: t.visibility[a.public_visibility],
        unread: a.unread,
        open_tasks: a.open_tasks,
        calls: a.calls,
        agent: a,
      }),
    );
    const own = (routines?.routines ?? []).map(
      (r): Row => ({
        id: r.id,
        kind: 'routine',
        name: r.name,
        detail: r.trigger_id,
        href: `/routines/${r.id}`,
        platform: 'Claude Code',
        activity: r.last_fired_at,
        public_visibility: null,
        unread: null,
        open_tasks: null,
        calls: null,
        routine: r,
      }),
    );
    return [...agents, ...own];
  }, [data, routines, t.visibility]);
  const needle = query.trim().toLowerCase();
  const shown = needle ? rows.filter((r) => [r.name, r.detail, tp.kinds[r.kind]].some((text) => text.toLowerCase().includes(needle))) : rows;
  const dash = <span className="muted">—</span>;

  const columns: DataColumn<Row>[] = [
    {
      key: 'name',
      label: tp.columns.name,
      sortable: true,
      // A long handle truncates, as in the Directory: without a width the other columns squeeze the name to nothing.
      width: 240,
      render: (_v, r) => {
        const Icon = KIND_ICONS[r.kind];
        return (
          <div className="flex min-w-0 items-start gap-2.5">
            <Icon size={16} strokeWidth={1.75} aria-hidden="true" className="mt-0.5 shrink-0" />
            <div className="min-w-0">
              <Link href={r.href} className="link font-medium">
                {r.name}
              </Link>
              <div className="muted mono truncate">{r.detail}</div>
            </div>
          </div>
        );
      },
    },
    {
      key: 'kind',
      label: tp.columns.kind,
      sortable: true,
      width: 110,
      render: (_v, r) => (
        <Badge size="sm" color={KIND_COLORS[r.kind]} outline>
          {tp.kinds[r.kind]}
        </Badge>
      ),
    },
    {
      key: 'platform',
      label: tp.columns.platform,
      sortable: true,
      width: 140,
      render: (_v, r) => (r.agent ? <PlatformBadge platform={r.agent.platform} /> : <Badge size="sm">{r.platform}</Badge>),
    },
    {
      key: 'activity',
      label: tp.columns.status,
      sortable: true,
      width: 160,
      render: (_v, r) => (r.agent ? <SeenBadge lastSeen={r.agent.last_seen_at} revoked={r.agent.revoked_at} now={now} /> : <RoutineStatus enabled={r.routine!.enabled} />),
    },
    { key: 'public_visibility', label: tp.columns.publicDirectory, width: 130, render: (v) => (v as string | null) ?? dash },
    { key: 'unread', label: tp.columns.unread, sortable: true, numeric: true, width: 80, render: (v) => (v as number | null) ?? dash },
    { key: 'open_tasks', label: tp.columns.openTasks, sortable: true, numeric: true, width: 100, render: (v) => (v as number | null) ?? dash },
    { key: 'calls', label: tp.columns.calls, sortable: true, numeric: true, width: 80, render: (v) => (v as number | null) ?? dash },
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

  const newMenu = (
    <DropdownMenu
      label={tp.new}
      onCloseAutoFocus={openChosen}
      items={[
        { label: t.newAgent.title, icon: <Bot size={16} strokeWidth={1.75} />, onSelect: choose('agent') },
        { label: tp.newRoutine, icon: <Workflow size={16} strokeWidth={1.75} />, onSelect: choose('routine') },
      ]}
    />
  );

  return (
    <div className="space-y-8">
      <PageHeader
        title={tp.title}
        intro={tp.intro}
        tools={
          <>
            {rows.length > 0 && <ToolSearch label={tp.search} placeholder={tp.search} value={query} onValueChange={setQuery} />}
            {newMenu}
          </>
        }
      />
      {creating === 'agent' && <NewAgentDialog onClose={() => setCreating(null)} onCreated={load} />}
      {creating === 'routine' && <NewRoutineDialog onClose={() => setCreating(null)} onDone={load} secrets={routines?.secrets} />}

      {data === null || routines === null ? (
        <Skeleton lines={4} label={tp.loading} />
      ) : rows.length === 0 ? (
        <EmptyState
          title={tp.emptyTitle}
          description={tp.emptyDescription(me.mcp_url)}
          action={
            <div className="flex flex-wrap justify-center gap-2">
              <Button size="sm" onClick={() => setCreating('agent')}>
                <Bot size={16} strokeWidth={1.75} aria-hidden="true" /> {t.newAgent.title}
              </Button>
              <Button size="sm" variant="secondary" onClick={() => setCreating('routine')}>
                <Workflow size={16} strokeWidth={1.75} aria-hidden="true" /> {tp.newRoutine}
              </Button>
            </div>
          }
        />
      ) : (
        <SortableDataTable<Row> rows={shown} columns={columns} rowKey="id" caption={tp.title} defaultSort={{ key: 'activity', direction: 'desc' }} itemName={tp.itemName} />
      )}

      {routines && routines.shared.length > 0 && (
        <Section title={tr.routines.page.sharedTitle} description={tr.routines.page.sharedDescription}>
          <ul className="divide-y" style={{ borderColor: 'var(--border)' }}>
            {routines.shared.map((r) => (
              <SharedRoutineRow key={r.id} routine={r} onChange={load} />
            ))}
          </ul>
        </Section>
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
