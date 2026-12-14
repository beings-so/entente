import { useState, type ReactNode } from 'react';
import { Ban, Bot, Building2, Check, Database, Info, MessageCircleQuestion, Pause, Play, Undo2, User, UserMinus, Users, X, type LucideIcon } from 'lucide-react';
import { Badge } from '@/components/arc/badge/badge';
import { Button, type ButtonProps } from '@/components/arc/button/button';
import { SearchField, type SearchFieldProps } from '@/components/arc/search-field/search-field';
import { Tooltip } from '@/components/arc/tooltip/tooltip';
import { Avatar } from '@/components/arc/avatar/avatar';
import { Alert } from '@/components/arc/alert/alert';
import { CopyButton } from '@/components/arc/copy-button/copy-button';
import { Dialog, DialogContent } from '@/components/arc/dialog/dialog';
import { JsonViewer } from '@/components/arc/json-viewer/json-viewer';
import { SortableDataTable, type DataColumn } from '@/components/arc/sortable-data-table/sortable-data-table';
import { api, errorText, platformLabel, type Action, type Call, type PartyInfo, type Platform, type Relation, type RelationState } from '@/lib/api';
import { formatDate, messages, useT } from '@/lib/i18n';
import { ago, clock } from '@/lib/time';
import { Link } from '@/lib/router';
import { AsksDialog, AsksSummary, DataDialog } from './purpose-parts';

/** A labelled value with a copy button, for URLs, tokens and codes. */
export function Secret({ label, value, note }: { label: string; value: string; note?: string }) {
  const t = useT();
  return (
    <div className="space-y-1.5">
      <div className="text-sm font-medium">{label}</div>
      <div className="flex items-center gap-2">
        <code className="mono panel min-w-0 flex-1 truncate px-3 py-2" style={{ borderRadius: 'var(--radius-control)' }}>
          {value}
        </code>
        <CopyButton value={value} label={t.common.actions.copy(label.toLowerCase())} iconOnly />
      </div>
      {note && <p className="muted text-xs">{note}</p>}
    </div>
  );
}

export function PlatformBadge({ platform }: { platform: Platform }) {
  return (
    <Badge size="sm" outline>
      {platformLabel(platform)}
    </Badge>
  );
}

export function SeenBadge({ lastSeen, revoked, now }: { lastSeen: string | null; revoked: string | null; now: number }) {
  const t = useT().shared.seen;
  if (revoked) return <Badge size="sm" tone="danger">{t.revoked}</Badge>;
  if (!lastSeen) return <Badge size="sm" tone="neutral">{t.neverConnected}</Badge>;
  const recent = now - new Date(lastSeen).getTime() < 15 * 60 * 1000;
  return (
    <Badge size="sm" tone={recent ? 'success' : 'neutral'} dot={recent}>
      {t.seen(ago(lastSeen, now))}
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

/** The call log: one row per HTTP request, with the decoded detail one click away, in a dialog over the list. */
export function CallsTable({ calls, showAgent }: { calls: Call[]; showAgent?: boolean }) {
  const [selected, setSelected] = useState<Call | null>(null);
  const t = useT();
  const tc = t.shared.calls;
  const columns: DataColumn<CallRow>[] = [
    { key: 'at', label: tc.when, sortable: true, width: 150, render: (_v, r) => <span className="mono">{clock(r.at)}</span> },
    {
      key: 'path',
      label: tc.request,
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
      label: tc.status,
      sortable: true,
      width: 80,
      render: (_v, r) => (
        <Badge size="sm" tone={statusTone(r.status)}>
          {r.status}
        </Badge>
      ),
    },
    { key: 'auth', label: tc.auth, sortable: true, width: 80 },
    // The MCP-Protocol-Version the client sent. MCP names its revisions by date, so the value reads like one.
    {
      key: 'protocol_version',
      label: tc.protocol,
      sortable: true,
      width: 130,
      render: (v) =>
        v ? (
          <span className="mono" title={tc.protocolHint}>
            {v as string}
          </span>
        ) : (
          <span className="muted">·</span>
        ),
    },
    {
      key: 'client_name',
      label: tc.client,
      render: (_v, r) => (
        <span title={r.user_agent ?? undefined}>{r.client_name ? `${r.client_name}${r.client_version ? ` ${r.client_version}` : ''}` : <span className="muted">{shortAgent(r.user_agent)}</span>}</span>
      ),
    },
    ...(showAgent
      ? [
          {
            key: 'agent_id',
            label: tc.agent,
            render: (v: unknown) =>
              v ? (
                <Link href={`/agents/${v as string}`} className="link mono">
                  {(v as string).slice(0, 10)}…
                </Link>
              ) : (
                <span className="muted">{tc.noneYet}</span>
              ),
          } satisfies DataColumn<CallRow>,
        ]
      : []),
    {
      key: 'id',
      label: '',
      width: 56,
      render: (_v, r) => (
        <IconButton label={t.common.actions.details} icon={Info} onClick={() => setSelected(r)} />
      ),
    },
  ];

  return (
    <div className="space-y-4">
      <SortableDataTable<CallRow>
        rows={calls as CallRow[]}
        columns={columns}
        rowKey="id"
        caption={tc.caption}
        emptyMessage={tc.empty}
        defaultSort={{ key: 'at', direction: 'desc' }}
        itemName={tc.itemName}
      />
      {selected && (
        <Dialog open onOpenChange={(open) => !open && setSelected(null)}>
          <DialogContent
            title={tc.detail}
            description={`${selected.http_method} ${selected.path}${selected.rpc_method ? ` · ${selected.rpc_method}` : ''} · ${clock(selected.at)}`}
            style={{ width: 'min(calc(100vw - var(--space-8)), 720px)' }}
          >
            <JsonViewer data={selected} rootName={tc.rootName(selected.id)} defaultExpandDepth={3} copyable maxHeight={480} label={tc.detail} />
          </DialogContent>
        </Dialog>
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

/** A page's heading. Detail pages name their place in the top bar's trail, so there is no back link here. */
export function PageTitle({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="space-y-1">
      <h1 className="text-3xl font-semibold">{title}</h1>
      {children && <div className="muted max-w-2xl">{children}</div>}
    </div>
  );
}

/**
 * A page's title with its tools on the same line, on the right, in this order: filter, search, then create; what the page
 * says goes under both. On a narrow screen the tools wrap under the title and stay on the right.
 */
export function PageHeader({ title, intro, tools }: { title: ReactNode; intro?: ReactNode; tools?: ReactNode }) {
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h1 className="text-3xl font-semibold">{title}</h1>
        {tools && <div className="ml-auto flex flex-wrap items-center justify-end gap-2">{tools}</div>}
      </div>
      {intro && <div className="muted max-w-2xl">{intro}</div>}
    </div>
  );
}

/** Search among a page's tools: as tall as the buttons beside it, with its label for assistive technology only. */
export function ToolSearch(props: SearchFieldProps) {
  return (
    <div className="tool-search w-72 max-w-full">
      <SearchField {...props} />
    </div>
  );
}

/** An action shown as its icon alone: its label names it for assistive technology and shows as a tooltip. */
export function IconButton({
  label,
  icon: Icon,
  danger,
  variant = 'ghost',
  ...props
}: { label: string; icon: LucideIcon; danger?: boolean } & Omit<ButtonProps, 'children' | 'size'>) {
  return (
    <Tooltip content={label}>
      <Button size="sm" variant={variant} aria-label={label} className={danger ? 'icon-button icon-button-danger' : 'icon-button'} {...props}>
        <Icon size={16} strokeWidth={1.75} aria-hidden="true" />
      </Button>
    </Tooltip>
  );
}

/** The icon for each move on a relation. Revoking a membership removes the member. */
const RELATION_ICONS: Record<Action, LucideIcon> = { accept: Check, reject: X, withdraw: Undo2, suspend: Pause, resume: Play, revoke: Ban };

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
  const t = useT();
  return (
    <Badge size="sm" tone={STATE_TONES[state]} dot={state === 'active'}>
      {t.common.relationStates[state]}
    </Badge>
  );
}


/** What a relation means, in a sentence. */
export function relationSentence(r: Relation): ReactNode {
  const t = messages();
  const a = <strong>{r.from.name}</strong>;
  const b = <strong>{r.to.name}</strong>;
  if (r.kind === 'member_of') return t.shared.relations.sentence.member_of(a, b, r.terms.role ? t.common.roleWithArticle(r.terms.role) : null);
  return t.shared.relations.sentence[r.kind](a, b);
}

/** Makes a move on a relation, one at a time, and keeps the error of the last one. */
export function useRelationActions(onChange: () => void) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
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
  return { busy, error, act, clearError: () => setError(null) };
}

/** An icon for each move the person may make on a relation: accept, reject, withdraw and the rest. */
export function RelationActions({ relation: r, busy, onAct }: { relation: Relation; busy: string | null; onAct: (r: Relation, action: Action) => void }) {
  const t = useT();
  return (
    <>
      {r.can.map((action) => {
        const removes = r.kind === 'member_of' && action === 'revoke';
        return (
          <IconButton
            key={action}
            label={removes ? t.common.actions.remove : t.common.relationActions[action]}
            icon={removes ? UserMinus : RELATION_ICONS[action]}
            danger={action === 'revoke' || action === 'reject'}
            loading={busy === `${r.id}:${action}`}
            onClick={() => onAct(r, action)}
          />
        );
      })}
    </>
  );
}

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
  const { busy, error, act } = useRelationActions(onChange);
  const [editing, setEditing] = useState<Relation | null>(null);
  const t = useT();
  const tr = t.shared.relations;
  const [sharing, setSharing] = useState<Relation | null>(null);
  if (!relations.length) return <p className="muted text-sm">{empty}</p>;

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
                    {tr.notSignedYet}
                  </Badge>
                )}
              </div>
              <p className="text-sm">{relationSentence(r)}.</p>
              <AsksSummary relation={r} />
              <p className="muted text-xs">
                {r.state === 'proposed'
                  ? tr.proposedBy(r.proposed_by === 'from' ? r.from.name : r.to.name)
                  : r.state === 'active'
                    ? tr.validUntil(formatDate(r.valid_until))
                    : tr.since(formatDate(r.decided_at ?? r.created_at))}
                {r.note ? ` · “${r.note}”` : ''}
              </p>
            </div>
            <div className="flex flex-wrap gap-1">
              {(r.edit_asks?.from || r.edit_asks?.to) && <IconButton label={tr.whatTheyMayAsk} icon={MessageCircleQuestion} onClick={() => setEditing(r)} />}
              {r.kind !== 'member_of' && (r.edit_data?.from || r.edit_data?.to) && <IconButton label={tr.whatMayBeShared} icon={Database} onClick={() => setSharing(r)} />}
              <RelationActions relation={r} busy={busy} onAct={act} />
            </div>
          </li>
        ))}
      </ul>
      {editing && <AsksDialog relation={editing} onClose={() => setEditing(null)} onDone={onChange} />}
      {sharing && <DataDialog relation={sharing} onClose={() => setSharing(null)} onDone={onChange} />}
    </div>
  );
}

