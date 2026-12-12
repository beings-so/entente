import { useCallback, useMemo, useState } from 'react';
import { Badge } from '@/components/arc/badge/badge';
import { Button } from '@/components/arc/button/button';
import { JsonViewer } from '@/components/arc/json-viewer/json-viewer';
import { Skeleton } from '@/components/arc/skeleton/skeleton';
import { SortableDataTable, type DataColumn } from '@/components/arc/sortable-data-table/sortable-data-table';
import { api, type Activity, type ActivityCheck } from '@/lib/api';
import { PURPOSES, purposeLabel } from '@/lib/purposes';
import { clock, usePolling } from '@/lib/time';
import { PurposeBadge } from './purpose-parts';
import { Section } from './shared';

type CheckRow = ActivityCheck & Record<string, unknown>;
type SummaryRow = { purpose: string; asked: number; asks: number; held: number; refused: number; always: number } & Record<string, unknown>;

const CODE_WORDS: Record<string, string> = {
  owner: 'from its owner',
  relation: 'under a relation',
  needs_person: 'a write that needs its owner',
  injection: 'text that tries to instruct it',
  secret: 'carried a credential',
  not_allowed: 'purpose not allowed',
  may_not: 'purpose never allowed',
  relation_required: 'no relation',
  data_class: 'data its side does not share',
  off_purpose: 'more than its purpose',
  trust_period: 'one of its first messages',
};

function Outcome({ c }: { c: ActivityCheck }) {
  if (c.decision === 'allow') {
    return (
      <Badge size="sm" tone="success">
        allowed
      </Badge>
    );
  }
  if (c.decision === 'deny') {
    return (
      <Badge size="sm" tone="danger">
        refused
      </Badge>
    );
  }
  const words = { once: 'allowed once', always: 'allowed always', trusted: 'delivered, then trusted', declined: 'declined', delivered: 'delivered' } as const;
  return (
    <Badge size="sm" tone={c.resolution === 'declined' ? 'danger' : c.resolution ? 'success' : 'warning'} dot={!c.resolution}>
      {c.resolution ? words[c.resolution] : 'waiting for a person'}
    </Badge>
  );
}

/**
 * What an agent was asked and asked for, by purpose, and what the hub decided
 * each time (spec 08, 8.6). Reads the check log: purposes and signals, never
 * the text of a refused message.
 */
export function ActivityTab({ agentId }: { agentId: string }) {
  const [activity, setActivity] = useState<Activity | null>(null);
  const [selected, setSelected] = useState<ActivityCheck | null>(null);
  const load = useCallback(() => {
    api<Activity>(`/api/agents/${agentId}/activity`)
      .then(setActivity)
      .catch(() => {});
  }, [agentId]);
  usePolling(load, 8000, [agentId]);

  const summary = useMemo<SummaryRow[]>(() => {
    if (!activity) return [];
    const rows = new Map<string, SummaryRow>();
    for (const r of activity.summary) {
      const purpose = r.purpose ?? 'none';
      const row = rows.get(purpose) ?? { purpose, asked: 0, asks: 0, held: 0, refused: 0, always: 0 };
      if (r.direction === 'in') row.asked += r.n;
      else row.asks += r.n;
      if (r.decision === 'hold') row.held += r.n;
      if (r.decision === 'deny') row.refused += r.n;
      if (r.resolution === 'always') row.always += r.n;
      rows.set(purpose, row);
    }
    const order = (p: string) => {
      const i = (PURPOSES as readonly string[]).indexOf(p);
      return i < 0 ? 99 : i;
    };
    return [...rows.values()].sort((a, b) => order(a.purpose) - order(b.purpose));
  }, [activity]);

  if (!activity) return <Skeleton lines={5} label="Loading activity" />;

  const summaryColumns: DataColumn<SummaryRow>[] = [
    { key: 'purpose', label: 'Purpose', render: (_v, r) => (r.purpose === 'none' ? <span className="muted">none given</span> : <PurposeBadge purpose={r.purpose} />) },
    { key: 'asked', label: 'Asked of it', sortable: true, numeric: true },
    { key: 'asks', label: 'It asked', sortable: true, numeric: true },
    { key: 'held', label: 'Waited for a person', sortable: true, numeric: true },
    { key: 'always', label: 'Allowed always', sortable: true, numeric: true },
    { key: 'refused', label: 'Refused', sortable: true, numeric: true },
  ];

  const other = (c: ActivityCheck) => (c.incoming ? c.from : c.to);
  const columns: DataColumn<CheckRow>[] = [
    { key: 'at', label: 'When', sortable: true, width: 150, render: (_v, r) => <span className="mono">{clock(r.at)}</span> },
    {
      key: 'incoming',
      label: '',
      width: 110,
      render: (_v, r) => <span className="muted text-xs">{r.direction === 'answer' ? (r.incoming ? 'answer to it' : 'its answer') : r.incoming ? 'asked of it' : 'it asked'}</span>,
    },
    {
      key: 'from',
      label: 'Who',
      render: (_v, r) => (
        <span className="text-sm">
          {other(r)?.name ?? 'unknown'}
          {r.via && <span className="muted text-xs"> · through {r.via.name}</span>}
        </span>
      ),
    },
    {
      key: 'purpose',
      label: 'Purpose',
      render: (_v, r) => (
        <span className="inline-flex flex-wrap items-center gap-1">
          {r.purpose ? <PurposeBadge purpose={r.purpose} /> : <span className="muted">·</span>}
          {r.inferred.map((p) => (
            <PurposeBadge key={p} purpose={p} title={`The text also asked to ${purposeLabel(p).toLowerCase()}`} />
          ))}
        </span>
      ),
    },
    { key: 'decision', label: 'Outcome', sortable: true, width: 160, render: (_v, r) => <Outcome c={r} /> },
    {
      key: 'reason',
      label: 'Why',
      render: (_v, r) => (
        <span className="muted text-xs">
          {r.code ? (CODE_WORDS[r.code] ?? r.code) : ''}
          {r.signals.length ? ` · ${r.signals.join('; ')}` : ''}
          {/* What the model found is already among the signals; say when it found nothing. */}
          {r.model && !r.signals.some((s) => s.startsWith('model:')) ? ' · the model found nothing' : ''}
        </span>
      ),
    },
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
    <div className="space-y-6">
      <Section title="By purpose" description="What this agent was asked, and asked others, in the last 30 days. Answers are not counted.">
        <SortableDataTable<SummaryRow>
          rows={summary}
          columns={summaryColumns}
          rowKey="purpose"
          caption="Requests by purpose"
          emptyMessage="Nothing yet. Requests show up here once someone writes to it or it writes to someone."
          itemName={{ one: 'purpose', other: 'purposes' }}
        />
      </Section>
      <Section title="Every check" description="One row per message the hub checked: what it was for, what the text asked, and what happened. Refused messages are not kept.">
        <SortableDataTable<CheckRow>
          rows={activity.checks as CheckRow[]}
          columns={columns}
          rowKey="id"
          caption="Checks"
          emptyMessage="No messages checked yet."
          defaultSort={{ key: 'at', direction: 'desc' }}
          itemName={{ one: 'check', other: 'checks' }}
        />
        {selected && (
          <div className="panel p-4">
            <JsonViewer data={selected} rootName={`check ${selected.id}`} defaultExpandDepth={2} copyable maxHeight={420} label="Check detail" />
          </div>
        )}
      </Section>
    </div>
  );
}
