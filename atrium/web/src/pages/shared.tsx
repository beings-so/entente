import { useState, type ReactNode } from 'react';
import { Building2, Bot, User, Users } from 'lucide-react';
import { Badge } from '@/components/arc/badge/badge';
import { Button } from '@/components/arc/button/button';
import { Avatar } from '@/components/arc/avatar/avatar';
import { Alert } from '@/components/arc/alert/alert';
import { CopyButton } from '@/components/arc/copy-button/copy-button';
import { JsonViewer } from '@/components/arc/json-viewer/json-viewer';
import { SortableDataTable, type DataColumn } from '@/components/arc/sortable-data-table/sortable-data-table';
import { api, errorText, PLATFORM_LABELS, type Action, type Call, type PartyInfo, type Platform, type Relation, type RelationState, type TaskState } from '@/lib/api';
import { ago, clock } from '@/lib/time';
import { Link } from '@/lib/router';
import { AsksDialog, AsksSummary, DataDialog } from './purpose-parts';

/** A labelled value with a copy button, for URLs, tokens and codes. */
export function Secret({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="space-y-1.5">
      <div className="text-sm font-medium">{label}</div>
      <div className="flex items-center gap-2">
        <code className="mono panel min-w-0 flex-1 truncate px-3 py-2" style={{ borderRadius: 'var(--radius-control)' }}>
          {value}
        </code>
        <CopyButton value={value} label={`Copy ${label.toLowerCase()}`} iconOnly />
      </div>
      {note && <p className="muted text-xs">{note}</p>}
    </div>
  );
}

export function PlatformBadge({ platform }: { platform: Platform }) {
  return (
    <Badge size="sm" outline>
      {PLATFORM_LABELS[platform] ?? platform}
    </Badge>
  );
}

export function SeenBadge({ lastSeen, revoked, now }: { lastSeen: string | null; revoked: string | null; now: number }) {
  if (revoked) return <Badge size="sm" tone="danger">Revoked</Badge>;
  if (!lastSeen) return <Badge size="sm" tone="neutral">Never connected</Badge>;
  const recent = now - new Date(lastSeen).getTime() < 15 * 60 * 1000;
  return (
    <Badge size="sm" tone={recent ? 'success' : 'neutral'} dot={recent}>
      Seen {ago(lastSeen, now)}
    </Badge>
  );
}

function statusTone(status: number): 'success' | 'warning' | 'danger' | 'neutral' {
  if (status < 300) return 'success';
  if (status < 400) return 'neutral';
  if (status < 500) return 'warning';
  return 'danger';
}

type CallRow = Call & Record<string, unknown>;

/** The call log: one row per HTTP request, with the decoded detail one click away. */
export function CallsTable({ calls, showAgent }: { calls: Call[]; showAgent?: boolean }) {
  const [selected, setSelected] = useState<Call | null>(null);
  const columns: DataColumn<CallRow>[] = [
    { key: 'at', label: 'When', sortable: true, width: 150, render: (_v, r) => <span className="mono">{clock(r.at)}</span> },
    {
      key: 'path',
      label: 'Request',
      render: (_v, r) => (
        <span className="mono">
          {r.http_method} {r.path}
          {r.rpc_method ? ` · ${r.rpc_method}` : ''}
          {r.tool ? ` · ${r.tool}` : ''}
        </span>
      ),
    },
    {
      key: 'status',
      label: 'Status',
      sortable: true,
      width: 80,
      render: (_v, r) => (
        <Badge size="sm" tone={statusTone(r.status)}>
          {r.status}
        </Badge>
      ),
    },
    { key: 'auth', label: 'Auth', sortable: true, width: 80 },
    { key: 'protocol_version', label: 'Protocol', sortable: true, width: 110, render: (v) => <span className="mono">{(v as string) ?? '·'}</span> },
    {
      key: 'client_name',
      label: 'Client',
      render: (_v, r) => (
        <span title={r.user_agent ?? undefined}>{r.client_name ? `${r.client_name}${r.client_version ? ` ${r.client_version}` : ''}` : <span className="muted">{shortAgent(r.user_agent)}</span>}</span>
      ),
    },
    ...(showAgent
      ? [
          {
            key: 'agent_id',
            label: 'Agent',
            render: (v: unknown) =>
              v ? (
                <Link href={`/agents/${v as string}`} className="link mono">
                  {(v as string).slice(0, 10)}…
                </Link>
              ) : (
                <span className="muted">none yet</span>
              ),
          } satisfies DataColumn<CallRow>,
        ]
      : []),
    {
      key: 'id',
      label: '',
      width: 90,
      render: (_v, r) => (
        <Button size="sm" variant="ghost" onClick={() => setSelected(selected?.id === r.id ? null : r)}>
          {selected?.id === r.id ? 'Hide' : 'Details'}
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <SortableDataTable<CallRow>
        rows={calls as CallRow[]}
        columns={columns}
        rowKey="id"
        caption="Calls"
        emptyMessage="No calls yet. Connect the agent and run it once."
        defaultSort={{ key: 'at', direction: 'desc' }}
        itemName={{ one: 'call', other: 'calls' }}
      />
      {selected && (
        <div className="panel p-4">
          <JsonViewer
            data={{ ...selected, detail: selected.detail }}
            rootName={`call ${selected.id}`}
            defaultExpandDepth={3}
            copyable
            maxHeight={420}
            label="Call detail"
          />
        </div>
      )}
    </div>
  );
}

/** The product name from a user agent, such as "Claude-User" or "python-httpx/0.28". */
function shortAgent(ua: string | null): string {
  if (!ua) return '·';
  return ua.split(' ')[0]!.slice(0, 40);
}

// ---- page furniture ---------------------------------------------------------

export function PageTitle({ title, children, back }: { title: ReactNode; children?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="space-y-1">
      {back && (
        <Link href={back.href} className="link text-sm">
          ← {back.label}
        </Link>
      )}
      <h1 className="text-3xl font-semibold">{title}</h1>
      {children && <div className="muted max-w-2xl">{children}</div>}
    </div>
  );
}

export function Section({ title, description, action, children }: { title: string; description?: ReactNode; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="panel space-y-4 p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-xl font-semibold">{title}</h2>
          {description && <p className="muted text-sm">{description}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

// ---- parties -----------------------------------------------------------------

const KIND_ICONS = { person: User, agent: Bot, org: Building2, team: Users } as const;
export const KIND_LABELS = { person: 'Person', agent: 'Agent', org: 'Organization', team: 'Team', routine: 'Routine' } as const;

/** A party: picture or icon, name, and its Entente id. */
export function PartyChip({ party, compact, href }: { party: PartyInfo; compact?: boolean; href?: string }) {
  const Icon = KIND_ICONS[party.kind];
  const name = href ? (
    <Link href={href} className="link font-medium">
      {party.name}
    </Link>
  ) : (
    <span className="font-medium">{party.name}</span>
  );
  return (
    <span className="inline-flex min-w-0 items-center gap-2 align-middle">
      {party.kind === 'person' ? (
        <Avatar name={party.name} src={party.avatar_url ?? undefined} size="sm" />
      ) : (
        <span className="panel inline-flex h-7 w-7 shrink-0 items-center justify-center" style={{ borderRadius: 8 }} aria-hidden="true">
          <Icon size={14} strokeWidth={1.75} />
        </span>
      )}
      <span className="min-w-0">
        {name}
        {!compact && <span className="muted mono block truncate">{party.id}</span>}
      </span>
    </span>
  );
}

export function partyHref(party: PartyInfo, mine?: Set<string>): string | undefined {
  if (party.kind === 'org' || party.kind === 'team') return `/groups/${party.key.split(':')[1]}`;
  if (party.kind === 'agent' && mine?.has(party.key)) return `/agents/${party.key.split(':')[1]}`;
  return undefined;
}

// ---- relations -----------------------------------------------------------------

const STATE_TONES: Record<RelationState, 'success' | 'warning' | 'neutral' | 'danger' | 'info'> = {
  proposed: 'info',
  active: 'success',
  suspended: 'warning',
  rejected: 'neutral',
  withdrawn: 'neutral',
  revoked: 'danger',
  expired: 'neutral',
};

export function StateBadge({ state }: { state: RelationState }) {
  return (
    <Badge size="sm" tone={STATE_TONES[state]} dot={state === 'active'}>
      {state}
    </Badge>
  );
}

const TASK_TONES: Record<TaskState, 'success' | 'warning' | 'neutral' | 'danger' | 'info'> = {
  submitted: 'neutral',
  working: 'info',
  input_required: 'warning',
  completed: 'success',
  rejected: 'danger',
  failed: 'danger',
  canceled: 'neutral',
};
const TASK_LABELS: Record<TaskState, string> = {
  submitted: 'waiting for pickup',
  working: 'read',
  input_required: 'asks you something',
  completed: 'answered',
  rejected: 'refused',
  failed: 'failed',
  canceled: 'canceled',
};

export function TaskBadge({ state, awaiting }: { state: TaskState; awaiting?: 'owner' | null }) {
  if (awaiting === 'owner') {
    return (
      <Badge size="sm" tone="warning" dot>
        waiting for its owner
      </Badge>
    );
  }
  return (
    <Badge size="sm" tone={TASK_TONES[state]}>
      {TASK_LABELS[state]}
    </Badge>
  );
}

/** What a relation means, in a sentence. */
export function relationSentence(r: Relation): ReactNode {
  const a = <strong>{r.from.name}</strong>;
  const b = <strong>{r.to.name}</strong>;
  if (r.kind === 'consults') return <>{a} can ask {b}</>;
  if (r.kind === 'talks_to') return <>{a} and {b} can ask each other</>;
  if (r.kind === 'delegates') return <>{a} hands tasks to {b}, which acts on its behalf</>;
  if (r.kind === 'informs') return <>{a} keeps {b} posted</>;
  if (r.kind === 'reviews') return <>{a} hands in work for {b} to review</>;
  if (r.kind === 'authorizes') return <>{b} asks {a} before it acts, and {a} approves or denies</>;
  return <>{a} is {r.terms.role ? `${r.terms.role === 'admin' ? 'an' : 'a'} ${r.terms.role}` : 'a member'} of {b}</>;
}

const ACTION_LABELS: Record<Action, string> = {
  accept: 'Accept',
  reject: 'Reject',
  withdraw: 'Withdraw',
  suspend: 'Suspend',
  resume: 'Resume',
  revoke: 'Revoke',
};

/** Relations with the moves the person may make on each. */
export function RelationList({
  relations,
  onChange,
  empty,
  mine,
}: {
  relations: Relation[];
  onChange: () => void;
  empty: string;
  mine?: Set<string>;
}) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<Relation | null>(null);
  const [sharing, setSharing] = useState<Relation | null>(null);
  if (!relations.length) return <p className="muted text-sm">{empty}</p>;

  async function act(r: Relation, action: Action) {
    setBusy(`${r.id}:${action}`);
    setError(null);
    try {
      await api(`/api/relations/${r.id}/${action}`, { body: {} });
      onChange();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-3">
      {error && <Alert tone="danger" title={error} />}
      <ul className="divide-y" style={{ borderColor: 'var(--border)' }}>
        {relations.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-3 py-3" style={{ borderColor: 'var(--border)' }}>
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <PartyChip party={r.from} compact href={partyHref(r.from, mine)} />
                <span className="muted">{r.kind === 'talks_to' ? '⇄' : '→'}</span>
                <PartyChip party={r.to} compact href={partyHref(r.to, mine)} />
                <StateBadge state={r.state} />
                {r.kind !== 'member_of' && !r.signed && r.state === 'active' && (
                  <Badge size="sm" outline>
                    not signed yet
                  </Badge>
                )}
              </div>
              <p className="text-sm">{relationSentence(r)}.</p>
              <AsksSummary relation={r} />
              <p className="muted text-xs">
                {r.state === 'proposed'
                  ? `Proposed by ${r.proposed_by === 'from' ? r.from.name : r.to.name}`
                  : r.state === 'active'
                    ? `Valid until ${new Date(r.valid_until).toLocaleDateString()}`
                    : `Since ${new Date(r.decided_at ?? r.created_at).toLocaleDateString()}`}
                {r.note ? ` · “${r.note}”` : ''}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {(r.edit_asks?.from || r.edit_asks?.to) && (
                <Button size="sm" variant="ghost" onClick={() => setEditing(r)}>
                  What they may ask
                </Button>
              )}
              {r.kind !== 'member_of' && (r.edit_data?.from || r.edit_data?.to) && (
                <Button size="sm" variant="ghost" onClick={() => setSharing(r)}>
                  What may be shared
                </Button>
              )}
              {r.can.map((action) => (
                <Button
                  key={action}
                  size="sm"
                  variant={action === 'accept' ? 'primary' : action === 'revoke' || action === 'reject' ? 'danger' : 'secondary'}
                  loading={busy === `${r.id}:${action}`}
                  onClick={() => act(r, action)}
                >
                  {r.kind === 'member_of' && action === 'revoke' ? 'Remove' : ACTION_LABELS[action]}
                </Button>
              ))}
            </div>
          </li>
        ))}
      </ul>
      {editing && <AsksDialog relation={editing} onClose={() => setEditing(null)} onDone={onChange} />}
      {sharing && <DataDialog relation={sharing} onClose={() => setSharing(null)} onDone={onChange} />}
    </div>
  );
}

