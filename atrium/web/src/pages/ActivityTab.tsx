import { useCallback, useMemo, useState } from 'react';
import { ChevronUp, Info } from 'lucide-react';
import { Badge } from '@/components/arc/badge/badge';
import { JsonViewer } from '@/components/arc/json-viewer/json-viewer';
import { Skeleton } from '@/components/arc/skeleton/skeleton';
import { SortableDataTable, type DataColumn } from '@/components/arc/sortable-data-table/sortable-data-table';
import { api, type Activity, type ActivityCheck } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { PURPOSES, purposeLabel } from '@/lib/purposes';
import { clock, usePolling } from '@/lib/time';
import { PurposeBadge } from './purpose-parts';
import { IconButton, Section } from './shared';

type CheckRow = ActivityCheck & Record<string, unknown>;
type SummaryRow = { purpose: string; asked: number; asks: number; held: number; refused: number; always: number } & Record<string, unknown>;

function Outcome({ c }: { c: ActivityCheck }) {
  const t = useT().agents.activity.outcome;
  if (c.decision === 'allow') {
    return (
      <Badge size="sm" tone="success">
        {t.allowed}
      </Badge>
    );
  }
  if (c.decision === 'deny') {
    return (
      <Badge size="sm" tone="danger">
        {t.refused}
      </Badge>
    );
  }
  return (
    <Badge size="sm" tone={c.resolution === 'declined' ? 'danger' : c.resolution ? 'success' : 'warning'} dot={!c.resolution}>
      {c.resolution ? t.resolutions[c.resolution] : t.waiting}
    </Badge>
  );
}

/**
 * What an agent was asked and asked for, by purpose, and what the hub decided
 * each time (spec 08, 8.6). Reads the check log: purposes and signals, never
 * the text of a refused message.
 */
export function ActivityTab({ agentId }: { agentId: string }) {
  const t = useT();
  const ta = t.agents.activity;
  const codeWords: Record<string, string | undefined> = ta.codes;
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

  if (!activity) return <Skeleton lines={5} label={ta.loading} />;

  const summaryColumns: DataColumn<SummaryRow>[] = [
    {
      key: 'purpose',
      label: ta.summaryColumns.purpose,
      render: (_v, r) => (r.purpose === 'none' ? <span className="muted">{ta.noneGiven}</span> : <PurposeBadge purpose={r.purpose} />),
    },
    { key: 'asked', label: ta.summaryColumns.asked, sortable: true, numeric: true },
    { key: 'asks', label: ta.summaryColumns.asks, sortable: true, numeric: true },
    { key: 'held', label: ta.summaryColumns.held, sortable: true, numeric: true },
    { key: 'always', label: ta.summaryColumns.always, sortable: true, numeric: true },
    { key: 'refused', label: ta.summaryColumns.refused, sortable: true, numeric: true },
  ];

  const other = (c: ActivityCheck) => (c.incoming ? c.from : c.to);
  const columns: DataColumn<CheckRow>[] = [
    { key: 'at', label: ta.columns.when, sortable: true, width: 150, render: (_v, r) => <span className="mono">{clock(r.at)}</span> },
    {
      key: 'incoming',
      label: '',
      width: 110,
      render: (_v, r) => (
        <span className="muted text-xs">
          {r.direction === 'answer' ? (r.incoming ? ta.direction.answerToIt : ta.direction.itsAnswer) : r.incoming ? ta.direction.askedOfIt : ta.direction.itAsked}
        </span>
      ),
    },
    {
      key: 'from',
      label: ta.columns.who,
      render: (_v, r) => (
        <span className="text-sm">
          {other(r)?.name ?? ta.unknown}
          {r.via && <span className="muted text-xs">{ta.via(r.via.name)}</span>}
        </span>
      ),
    },
    {
      key: 'purpose',
      label: ta.columns.purpose,
      render: (_v, r) => (
        <span className="inline-flex flex-wrap items-center gap-1">
          {r.purpose ? <PurposeBadge purpose={r.purpose} /> : <span className="muted">·</span>}
          {r.inferred.map((p) => (
            <PurposeBadge key={p} purpose={p} title={ta.inferred(purposeLabel(p))} />
          ))}
        </span>
      ),
    },
    { key: 'decision', label: ta.columns.outcome, sortable: true, width: 160, render: (_v, r) => <Outcome c={r} /> },
    {
      key: 'reason',
      label: ta.columns.why,
      render: (_v, r) => (
        <span className="muted text-xs">
          {r.code ? (codeWords[r.code] ?? r.code) : ''}
          {r.signals.length ? ` · ${r.signals.join('; ')}` : ''}
          {/* What the model found is already among the signals; say when it found nothing. */}
          {r.model && (r.model.injection ?? 'none') === 'none' && !r.model.writes?.length ? ta.modelFoundNothing : ''}
        </span>
      ),
    },
    {
      key: 'id',
      label: '',
      width: 56,
      render: (_v, r) => (
        <IconButton
          label={selected?.id === r.id ? t.common.actions.hide : t.common.actions.details}
          icon={selected?.id === r.id ? ChevronUp : Info}
          aria-expanded={selected?.id === r.id}
          onClick={() => setSelected(selected?.id === r.id ? null : r)}
        />
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <Section title={ta.byPurpose.title} description={ta.byPurpose.description}>
        <SortableDataTable<SummaryRow>
          rows={summary}
          columns={summaryColumns}
          rowKey="purpose"
          caption={ta.byPurpose.caption}
          emptyMessage={ta.byPurpose.empty}
          itemName={ta.byPurpose.itemName}
        />
      </Section>
      <Section title={ta.checks.title} description={ta.checks.description}>
        <SortableDataTable<CheckRow>
          rows={activity.checks as CheckRow[]}
          columns={columns}
          rowKey="id"
          caption={ta.checks.caption}
          emptyMessage={ta.checks.empty}
          defaultSort={{ key: 'at', direction: 'desc' }}
          itemName={ta.checks.itemName}
        />
        {selected && (
          <div className="panel p-4">
            <JsonViewer data={selected} rootName={ta.checks.rootName(selected.id)} defaultExpandDepth={2} copyable maxHeight={420} label={ta.checks.detail} />
          </div>
        )}
      </Section>
    </div>
  );
}
