import { useCallback, useState } from 'react';
import { Alert } from '@/components/arc/alert/alert';
import { Badge } from '@/components/arc/badge/badge';
import { Button } from '@/components/arc/button/button';
import { Dialog, DialogContent } from '@/components/arc/dialog/dialog';
import { EmptyState } from '@/components/arc/empty-state/empty-state';
import { Skeleton } from '@/components/arc/skeleton/skeleton';
import { SortableDataTable, type DataColumn } from '@/components/arc/sortable-data-table/sortable-data-table';
import type { Messages } from '@/i18n';
import { api, type HeldMessage, type PartyInfo, type Relation } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { useSession } from '@/lib/me';
import { ago, clock, useNow, usePolling } from '@/lib/time';
import { PageTitle, PartyChip, RelationActions, RelationList, partyHref, relationSentence, useRelationActions } from './shared';
import { HeldCard } from './purpose-parts';

/** What waits: a message held for the person's OK, a relation for them to accept, or one they proposed. */
type Item = { kind: 'held'; held: HeldMessage } | { kind: 'accept'; relation: Relation } | { kind: 'waiting'; relation: Relation };
/** One line of the list. The plain fields are what its columns sort by. */
type Row = { key: string; between: string; type: string; when: string; item: Item } & Record<string, unknown>;
type Words = Messages['conversations']['needsYou'];

const TONES = { held: 'warning', accept: 'info', waiting: 'neutral' } as const;

function rowOf(item: Item, t: Words): Row {
  if (item.kind === 'held') {
    const h = item.held;
    return { key: `held:${h.id}`, between: h.from?.name ?? '', type: t.types.held, when: h.created_at, item };
  }
  const r = item.relation;
  return { key: `${item.kind}:${r.id}`, between: r.from.name, type: t.types[item.kind], when: r.created_at, item };
}

/**
 * What waits for the person: messages held for their OK (a write a relation
 * does not allow yet, text that tries to instruct an agent, data their side
 * does not share yet, an agent's first messages to someone new), and relations
 * proposed to them, their agents, or a group they run. Agents never accept on
 * their own; their owner does it here. One list, a row each; a held message
 * opens in a dialog with its choices.
 */
export function NeedsYouPage() {
  const tr = useT();
  const t = tr.conversations.needsYou;
  const { refresh } = useSession();
  const now = useNow(30000);
  const [approvals, setApprovals] = useState<Relation[] | null>(null);
  const [held, setHeld] = useState<HeldMessage[]>([]);
  const [mine, setMine] = useState<Relation[]>([]);
  const [done, setDone] = useState<string | null>(null);
  // The row whose dialog is open, by key: it follows the row as the list reloads, and closes once the row is gone.
  const [open, setOpen] = useState<string | null>(null);

  const load = useCallback(() => {
    api<{ approvals: Relation[]; held: HeldMessage[] }>('/api/approvals')
      .then((r) => {
        setApprovals(r.approvals);
        setHeld(r.held);
      })
      .catch(() => {});
    api<{ relations: Relation[] }>('/api/relations')
      .then((r) => setMine(r.relations.filter((x) => x.state === 'proposed' && x.can.includes('withdraw'))))
      .catch(() => {});
  }, []);
  usePolling(load, 8000, []);

  const changed = () => {
    load();
    refresh();
  };
  const { busy, error, act, clearError } = useRelationActions(changed);

  // A relation between two of the person's own agents is theirs to accept and
  // theirs to withdraw: it shows once, as a relation to accept.
  const waiting = approvals === null ? [] : mine.filter((m) => !approvals.some((a) => a.id === m.id));
  // Held messages first, then what the person accepts, then what waits on others.
  const items: Item[] = [
    ...held.map((h) => ({ kind: 'held' as const, held: h })),
    ...(approvals ?? []).map((r) => ({ kind: 'accept' as const, relation: r })),
    ...waiting.map((r) => ({ kind: 'waiting' as const, relation: r })),
  ];
  const rows = items.map((item) => rowOf(item, t));
  const selected = rows.find((row) => row.key === open)?.item ?? null;

  const columns: DataColumn<Row>[] = [
    {
      key: 'between',
      label: t.columns.between,
      sortable: true,
      width: 230,
      render: (_v, { item }) =>
        item.kind === 'held' ? (
          <Between from={item.held.from} to={item.held.to} />
        ) : (
          <Between from={item.relation.from} to={item.relation.to} both={item.relation.kind === 'talks_to'} />
        ),
    },
    {
      key: 'type',
      label: t.columns.type,
      sortable: true,
      width: 160,
      render: (_v, row) => (
        <Badge size="sm" tone={TONES[row.item.kind]} dot={row.item.kind !== 'waiting'}>
          {row.type}
        </Badge>
      ),
    },
    // Every column has a width: the table grows to their sum and scrolls on a narrow screen, so no column is squeezed to nothing.
    { key: 'what', label: t.columns.what, width: 320, render: (_v, { item }) => <What item={item} /> },
    {
      key: 'when',
      label: t.columns.when,
      sortable: true,
      width: 100,
      render: (_v, row) => (
        <span className="muted text-sm" title={clock(row.when)}>
          {ago(row.when, now)}
        </span>
      ),
    },
    {
      key: 'actions',
      label: '',
      width: 230,
      render: (_v, row) => (
        <div className="flex items-center justify-end gap-2 whitespace-nowrap">
          {row.item.kind === 'held' ? (
            <Button size="sm" onClick={() => setOpen(row.key)}>
              {t.review}
            </Button>
          ) : (
            <>
              <RelationActions relation={row.item.relation} busy={busy} onAct={act} />
              <Button size="sm" variant="ghost" onClick={() => setOpen(row.key)}>
                {tr.common.actions.details}
              </Button>
            </>
          )}
        </div>
      ),
    },
  ];

  return (
    <div className="space-y-6">
      <PageTitle title={t.title}>{t.intro}</PageTitle>
      {done && <Alert tone="success" title={done} onDismiss={() => setDone(null)} />}
      {error && <Alert tone="danger" title={error} onDismiss={clearError} />}
      {approvals === null ? (
        <Skeleton lines={4} label={t.loading} />
      ) : rows.length === 0 ? (
        <EmptyState title={t.emptyTitle} description={t.emptyDescription} />
      ) : (
        <SortableDataTable<Row> rows={rows} columns={columns} rowKey="key" caption={t.title} emptyMessage={t.emptyTitle} itemName={t.itemName} />
      )}
      {selected && (
        <Dialog open onOpenChange={(isOpen) => !isOpen && setOpen(null)}>
          {selected.kind === 'held' ? (
            <DialogContent
              title={tr.shared.held.label(selected.held.kind, selected.held.from?.name ?? tr.shared.held.theSender)}
              description={t.heldDescription}
              style={{ width: 'min(calc(100vw - var(--space-8)), 640px)' }}
            >
              <HeldCard
                bare
                held={selected.held}
                onDone={(outcome) => {
                  setOpen(null);
                  setDone(outcome);
                  changed();
                }}
              />
            </DialogContent>
          ) : (
            <DialogContent
              title={t.types[selected.kind]}
              description={selected.kind === 'accept' ? t.toAcceptDescription : t.othersDescription}
              style={{ width: 'min(calc(100vw - var(--space-8)), 640px)' }}
            >
              <RelationList relations={[selected.relation]} onChange={changed} empty="" />
            </DialogContent>
          )}
        </Dialog>
      )}
    </div>
  );
}

/** Who a row is between: the sender and the receiver, or both ways for a conversation. */
function Between({ from, to, both }: { from: PartyInfo | null; to: PartyInfo | null; both?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
      {from && <PartyChip party={from} compact href={partyHref(from)} />}
      {/* The arrow goes with the receiver, so a long pair wraps as sender, then "→ receiver". */}
      <span className="inline-flex min-w-0 items-center gap-2">
        <span className="muted">{both ? '⇄' : '→'}</span>
        {to && <PartyChip party={to} compact href={partyHref(to)} />}
      </span>
    </div>
  );
}

/** What a row is about: the held text and why it waits, or what the relation would allow. */
function What({ item }: { item: Item }) {
  if (item.kind === 'held') {
    const h = item.held;
    return (
      <div className="min-w-0 space-y-1">
        <p className="line-clamp-2 text-sm">“{h.text}”</p>
        {h.reasons[0] && <p className="muted line-clamp-1 text-xs">{h.reasons[0]}</p>}
      </div>
    );
  }
  const r = item.relation;
  return (
    <div className="min-w-0 space-y-1">
      <p className="text-sm">{relationSentence(r)}.</p>
      {r.note && <p className="muted line-clamp-1 text-xs">“{r.note}”</p>}
    </div>
  );
}
