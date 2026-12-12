import { useState } from 'react';
import { Badge } from '@/components/arc/badge/badge';
import { Button } from '@/components/arc/button/button';
import { CopyButton } from '@/components/arc/copy-button/copy-button';
import { JsonViewer } from '@/components/arc/json-viewer/json-viewer';
import { SortableDataTable, type DataColumn } from '@/components/arc/sortable-data-table/sortable-data-table';
import { PLATFORM_LABELS, type Call, type Platform } from '@/lib/api';
import { ago, clock } from '@/lib/time';
import { Link } from '@/lib/router';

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
