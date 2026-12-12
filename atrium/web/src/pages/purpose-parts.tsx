import { useMemo, useState } from 'react';
import { Alert } from '@/components/arc/alert/alert';
import { Badge } from '@/components/arc/badge/badge';
import { Button } from '@/components/arc/button/button';
import { Dialog, DialogContent } from '@/components/arc/dialog/dialog';
import { RadioCards } from '@/components/arc/radio-cards/radio-cards';
import SegmentedControl from '@/components/arc/segmented-control/segmented-control';
import { Select } from '@/components/arc/select/select';
import { api, errorText, type HeldMessage, type Limit, type Relation } from '@/lib/api';
import { ASK_PRESETS, EVERYDAY, LIMIT_OPTIONS, PURPOSE_HINTS, PURPOSES, purposeLabel, isPurpose, isWrite, WRITES, type Purpose } from '@/lib/purposes';
import { ago, useNow } from '@/lib/time';
import { DATA_CLASSES, DATA_HINTS, dataLabel } from '@/lib/data';
import { PartyChip } from './shared';

/** A purpose as a tag. Writes stand out: they change something in the receiver's world. */
export function PurposeBadge({ purpose, title }: { purpose: string; title?: string }) {
  const write = isWrite(purpose);
  return (
    <Badge size="sm" color={write ? 'amber' : undefined} outline={!write} title={title ?? (isPurpose(purpose) ? PURPOSE_HINTS[purpose] : undefined)}>
      {purposeLabel(purpose).toLowerCase()}
    </Badge>
  );
}

export function limitWords(limit: Limit | undefined): string | null {
  if (!limit) return null;
  const parts = [];
  if (limit.per_day) parts.push(`up to ${limit.per_day} a day`);
  if (limit.until) parts.push(`until ${new Date(limit.until).toLocaleDateString()}`);
  return parts.join(', ') || null;
}

/** What each side of a relation may ask, under the relation's sentence. */
export function AsksSummary({ relation: r }: { relation: Relation }) {
  if (r.kind === 'member_of') return null;
  // informs, reviews and authorizes carry one fixed purpose; only the others list purposes and hold writes.
  const listing = r.kind === 'consults' || r.kind === 'talks_to' || r.kind === 'delegates';
  const line = (who: string | null, list: Purpose[]) => {
    const everyday = EVERYDAY.every((p) => list.includes(p));
    const shown = everyday ? list.filter((p) => isWrite(p)) : list;
    return (
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        <span className="muted">{who ? `${who} may ask:` : 'May ask:'}</span>
        {everyday && (
          <Badge size="sm" outline title={EVERYDAY.map((p) => purposeLabel(p)).join(', ')}>
            everyday requests
          </Badge>
        )}
        {shown.map((p) => {
          const limit = limitWords(r.terms.limits?.[p]);
          return (
            <span key={p} className="inline-flex items-center gap-1">
              <PurposeBadge purpose={p} />
              {limit && <span className="muted">({limit})</span>}
            </span>
          );
        })}
        {!list.length && <span className="muted">nothing</span>}
        {listing && !list.some((p) => isWrite(p)) && list.length > 0 && <span className="muted">· writes ask first</span>}
      </div>
    );
  };
  return (
    <div className="space-y-1">
      {r.kind === 'authorizes' ? line(r.to.name, r.asks.to) : line(r.kind === 'talks_to' ? r.from.name : null, r.asks.from)}
      {r.kind === 'talks_to' && line(r.to.name, r.asks.to)}
      <DataSummary relation={r} />
    </div>
  );
}

/** What data may leave each side, when either side lets out more than text. */
function DataSummary({ relation: r }: { relation: Relation }) {
  if (!r.data) return null;
  const plain = (list: string[]) => list.length === 1 && list[0] === 'text';
  if (plain(r.data.from) && plain(r.data.to)) return null;
  const line = (who: string, list: string[]) => (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <span className="muted">{who} may share:</span>
      {list.map((c) => (
        <Badge key={c} size="sm" outline={c === 'text'} color={c === 'text' ? undefined : 'sky'} title={DATA_HINTS[c]}>
          {dataLabel(c).toLowerCase()}
        </Badge>
      ))}
    </div>
  );
  return (
    <>
      {line(r.from.name, r.data.from)}
      {line(r.to.name, r.data.to)}
    </>
  );
}

/**
 * Chooses what data may leave the person's own side of a relation (spec 02,
 * 2.3). Text always may; credentials never. A message that carries more
 * waits for them first.
 */
export function DataDialog({ relation: r, onClose, onDone }: { relation: Relation; onClose: () => void; onDone: () => void }) {
  const sides = (['from', 'to'] as const).filter((s) => r.edit_data[s]);
  const [side, setSide] = useState<'from' | 'to'>(sides[0] ?? 'from');
  const [chosen, setChosen] = useState<Set<string>>(() => new Set(r.data[sides[0] ?? 'from']));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const own = side === 'from' ? r.from : r.to;
  const other = side === 'from' ? r.to : r.from;

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/relations/${r.id}/data`, { method: 'PUT', body: { side, data_classes: DATA_CLASSES.filter((c) => c === 'text' || chosen.has(c)) } });
      onDone();
      onClose();
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={`What ${own.name} may share with ${other.name}`}
        description="Plain text always goes. Anything else your side does not share here waits for you first, where you can let it go once or from then on. Passwords and keys never go."
      >
        <div className="space-y-4">
          {sides.length > 1 && (
            <SegmentedControl
              label="Which side"
              value={side}
              onValueChange={(v) => {
                setSide(v as 'from' | 'to');
                setChosen(new Set(r.data[v as 'from' | 'to']));
              }}
              options={[
                { value: 'from', label: `${r.from.name} shares` },
                { value: 'to', label: `${r.to.name} shares` },
              ]}
            />
          )}
          <ul className="divide-y" style={{ borderColor: 'var(--border)' }}>
            {DATA_CLASSES.filter((c) => c !== 'text').map((c) => (
              <li key={c} className="flex flex-wrap items-center gap-3 py-2.5" style={{ borderColor: 'var(--border)' }}>
                <div className="min-w-0 flex-1">
                  <div className="text-sm font-medium">{dataLabel(c)}</div>
                  <div className="muted text-xs">{DATA_HINTS[c]}</div>
                </div>
                <SegmentedControl
                  label={`${dataLabel(c)} from ${own.name}`}
                  value={chosen.has(c) ? 'yes' : 'no'}
                  onValueChange={(v) => {
                    const next = new Set(chosen);
                    if (v === 'yes') next.add(c);
                    else next.delete(c);
                    setChosen(next);
                  }}
                  options={[
                    { value: 'no', label: 'Ask me first' },
                    { value: 'yes', label: 'Shared' },
                  ]}
                />
              </li>
            ))}
          </ul>
          {error && <Alert tone="danger" title={error} />}
          <div className="flex gap-2">
            <Button loading={busy} onClick={save}>
              Save
            </Button>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

type Choice = 'yes' | 'no' | 'first';

function limitChoice(limit: Limit | undefined): string {
  if (!limit) return 'none';
  const match = LIMIT_OPTIONS.find((o) => o.limit?.per_day !== undefined && o.limit.per_day === limit.per_day && !limit.until);
  return match?.value ?? 'keep';
}

/**
 * Changes what one side of a relation may ask (spec 02, 2.12). Only the
 * receiving side opens it: everyday purposes are allowed or not, writes are
 * allowed or asked first, with an optional limit.
 */
export function AsksDialog({ relation: r, onClose, onDone }: { relation: Relation; onClose: () => void; onDone: () => void }) {
  const sides = (['from', 'to'] as const).filter((s) => r.edit_asks[s]);
  const [side, setSide] = useState<'from' | 'to'>(sides[0] ?? 'from');
  const asker = side === 'from' ? r.from : r.to;
  const receiver = side === 'from' ? r.to : r.from;
  const initial = useMemo(() => {
    const list = r.asks[side];
    return Object.fromEntries(PURPOSES.map((p) => [p, list.includes(p) ? 'yes' : isWrite(p) ? 'first' : 'no'])) as Record<Purpose, Choice>;
  }, [r, side]);
  const [choices, setChoices] = useState<Record<Purpose, Choice>>(initial);
  const [limits, setLimits] = useState<Record<string, string>>(() => Object.fromEntries(WRITES.map((p) => [p, limitChoice(r.terms.limits?.[p])])));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setBusy(true);
    setError(null);
    try {
      const allowed = PURPOSES.filter((p) => choices[p] === 'yes');
      const everyday = EVERYDAY.every((p) => allowed.includes(p));
      const may_ask = everyday ? ['*', ...allowed.filter((p) => isWrite(p))] : allowed;
      if (!may_ask.length) throw new Error('Allow at least one purpose, or suspend the relation instead.');
      const sent: Record<string, Limit | { days?: number; per_day?: number } | null> = {};
      for (const p of WRITES) {
        const choice = limits[p];
        if (choices[p] !== 'yes' || choice === 'none') sent[p] = null;
        else if (choice === 'keep') sent[p] = r.terms.limits?.[p] ?? null;
        else sent[p] = LIMIT_OPTIONS.find((o) => o.value === choice)?.limit ?? null;
      }
      await api(`/api/relations/${r.id}/asks`, { method: 'PUT', body: { side, may_ask, limits: sent } });
      onDone();
      onClose();
    } catch (err) {
      setError(err instanceof Error && !('status' in err) ? err.message : errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={`What ${asker.name} may ask`}
        description={`Everyday purposes go through without you. A write ${asker.name} may not do yet waits for your OK the first time, and you can allow it from then on.`}
      >
        <div className="space-y-4">
          {sides.length > 1 && (
            <SegmentedControl
              label="Which side"
              value={side}
              onValueChange={(v) => {
                setSide(v as 'from' | 'to');
                const list = r.asks[v as 'from' | 'to'];
                setChoices(Object.fromEntries(PURPOSES.map((p) => [p, list.includes(p) ? 'yes' : isWrite(p) ? 'first' : 'no'])) as Record<Purpose, Choice>);
              }}
              options={[
                { value: 'from', label: `${r.from.name} asks` },
                { value: 'to', label: `${r.to.name} asks` },
              ]}
            />
          )}
          <ul className="divide-y" style={{ borderColor: 'var(--border)' }}>
            {PURPOSES.map((p) => (
              <li key={p} className="flex flex-wrap items-center gap-3 py-2.5" style={{ borderColor: 'var(--border)' }}>
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    {purposeLabel(p)}
                    {isWrite(p) && (
                      <Badge size="sm" color="amber">
                        write
                      </Badge>
                    )}
                  </div>
                  <div className="muted text-xs">{PURPOSE_HINTS[p]}</div>
                </div>
                <SegmentedControl
                  label={`${purposeLabel(p)} for ${asker.name}`}
                  value={choices[p]}
                  onValueChange={(v) => setChoices({ ...choices, [p]: v as Choice })}
                  options={
                    isWrite(p)
                      ? [
                          { value: 'first', label: 'Ask me first' },
                          { value: 'yes', label: 'Allowed' },
                        ]
                      : [
                          { value: 'yes', label: 'Allowed' },
                          { value: 'no', label: 'Not allowed' },
                        ]
                  }
                />
                {isWrite(p) && choices[p] === 'yes' && (
                  <div className="w-full sm:w-56">
                    <Select
                      label={`Limit on ${purposeLabel(p).toLowerCase()}`}
                      value={limits[p]}
                      onValueChange={(v) => setLimits({ ...limits, [p]: v })}
                      options={[
                        ...LIMIT_OPTIONS.map((o) => ({ value: o.value, label: o.label })),
                        ...(limits[p] === 'keep' || limitChoice(r.terms.limits?.[p]) === 'keep'
                          ? [{ value: 'keep', label: `Keep: ${limitWords(r.terms.limits?.[p]) ?? 'as it is'}` }]
                          : []),
                      ]}
                    />
                  </div>
                )}
              </li>
            ))}
          </ul>
          <p className="muted text-xs">
            This changes the relation for {asker.name} asking {receiver.name}. The other side is told; it may narrow its own list, never widen it.
          </p>
          {error && <Alert tone="danger" title={error} />}
          <div className="flex gap-2">
            <Button loading={busy} onClick={save}>
              Save
            </Button>
            <Button variant="ghost" onClick={onClose}>
              Cancel
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * A message held for this person (spec 02, 2.12). On the receiving side:
 * allow it once, allow its writes from this sender from now on, or decline.
 * On the sending side, what their own agent sends: deliver it, let the data
 * it carries go from now on, trust the agent under this relation after its
 * first messages, or block it.
 */
export function HeldCard({ held: h, onDone }: { held: HeldMessage; onDone: (outcome: string) => void }) {
  const now = useNow(30000);
  const [limit, setLimit] = useState('none');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const writes = h.grant.filter((p) => isWrite(p));
  const sender = h.from?.name ?? 'the sender';
  const receiver = h.to?.name ?? 'the other side';
  const sending = h.side === 'sending';
  const noticed = h.signals.filter((s) => !h.reasons.includes(s));
  const shareWords = h.share.map((c) => dataLabel(c).toLowerCase()).join(', ');

  async function decide(decision: 'once' | 'always' | 'trust' | 'decline') {
    setBusy(decision);
    setError(null);
    try {
      const chosen = LIMIT_OPTIONS.find((o) => o.value === limit)?.limit;
      const r = await api<{ state: string; granted?: string[]; shared?: string[] }>(`/api/held/${h.id}`, {
        body: { decision, limit: decision === 'always' ? chosen : undefined },
      });
      onDone(
        r.state === 'declined'
          ? sending && h.kind === 'answer'
            ? `Blocked. ${sender} was told, and may answer again.`
            : `Declined. ${sender} was told.`
          : r.state === 'held'
            ? `Released on your side. ${receiver}'s person sees it next.`
            : decision === 'trust'
              ? `Delivered. ${sender} talks to ${receiver} without your review from now on.`
              : r.shared?.length
                ? `Delivered. ${r.shared.map((c) => dataLabel(c).toLowerCase()).join(', ')} may go to ${receiver} from now on.`
                : r.granted?.length
                  ? `Delivered. ${sender} may ${r.granted.join(', ')} from now on${chosen ? ` (${LIMIT_OPTIONS.find((o) => o.value === limit)!.label.toLowerCase()})` : ''}.`
                  : 'Delivered this once.',
      );
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <article className="panel space-y-3 p-4" aria-label={`Held ${h.kind} from ${sender}`}>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {h.from && <PartyChip party={h.from} compact />}
        <span className="muted">→</span>
        {h.to && <PartyChip party={h.to} compact />}
        {h.via && <span className="muted text-xs">through {h.via.name}</span>}
        <span className="muted ml-auto text-xs">{ago(h.created_at, now)}</span>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {sending ? (
          <span className="muted">
            {h.kind === 'answer' ? `Your agent's answer to ${receiver}` : `What your agent wants to send to ${receiver}`}
            {h.share.length > 0 && ` · carries ${shareWords}`}
          </span>
        ) : h.kind === 'answer' ? (
          <span className="muted">An answer to a task your agent sent</span>
        ) : (
          <>
            <span className="muted">Declared</span>
            {h.purpose && <PurposeBadge purpose={h.purpose} />}
            {h.inferred.length > 0 && (
              <>
                <span className="muted">· the text also asks to</span>
                {h.inferred.map((p) => (
                  <PurposeBadge key={p} purpose={p} />
                ))}
              </>
            )}
          </>
        )}
      </div>
      <blockquote className="whitespace-pre-wrap rounded-md border px-3 py-2 text-sm" style={{ borderColor: 'var(--border)' }}>
        {h.text}
      </blockquote>
      <div className="space-y-1 text-xs">
        <div className="font-medium">Why it waits</div>
        <ul className="muted list-disc space-y-0.5 pl-4">
          {h.reasons.map((reason) => (
            <li key={reason}>{reason}</li>
          ))}
        </ul>
        {noticed.length > 0 && <p className="muted">Also noticed: {noticed.join('; ')}.</p>}
      </div>
      {error && <Alert tone="danger" title={error} />}
      <div className="flex flex-wrap items-end gap-2">
        <Button size="sm" variant="secondary" loading={busy === 'once'} disabled={!!busy} onClick={() => decide('once')}>
          {sending || h.kind === 'answer' ? 'Deliver it' : writes.length ? 'Allow once' : 'Deliver anyway'}
        </Button>
        {h.options.includes('always') && h.share.length > 0 && (
          <Button size="sm" loading={busy === 'always'} disabled={!!busy} onClick={() => decide('always')}>
            Always let {shareWords} go to {receiver}
          </Button>
        )}
        {h.options.includes('trust') && (
          <Button size="sm" loading={busy === 'trust'} disabled={!!busy} onClick={() => decide('trust')}>
            Deliver, and trust {sender} with {receiver}
          </Button>
        )}
        {h.options.includes('always') && writes.length > 0 && !h.share.length && (
          <>
            <Button size="sm" loading={busy === 'always'} disabled={!!busy} onClick={() => decide('always')}>
              Always allow {writes.join(', ')} from {sender}
            </Button>
            <div className="w-44">
              <Select label="Limit" value={limit} onValueChange={setLimit} options={LIMIT_OPTIONS.map((o) => ({ value: o.value, label: o.label }))} />
            </div>
          </>
        )}
        <Button size="sm" variant="danger" loading={busy === 'decline'} disabled={!!busy} onClick={() => decide('decline')}>
          {h.kind === 'answer' ? 'Block it' : 'Decline'}
        </Button>
      </div>
    </article>
  );
}

/** Purposes for the composer: allowed ones first, then the writes that would wait for the owner. */
export function purposeOptions(purposes: { allowed: Purpose[]; ask_first: Purpose[] } | null, ownerName?: string) {
  if (!purposes) return PURPOSES.map((p) => ({ value: p, label: `${purposeLabel(p)} · ${PURPOSE_HINTS[p].toLowerCase()}` }));
  return PURPOSES.map((p) => {
    const allowed = purposes.allowed.includes(p);
    const first = purposes.ask_first.includes(p);
    return {
      value: p,
      label: `${purposeLabel(p)}${first ? ` · asks ${ownerName ?? 'its owner'} first` : allowed ? '' : ' · not allowed'}`,
      disabled: !allowed && !first,
    };
  });
}

export function defaultPurpose(purposes: { allowed: Purpose[] } | null): Purpose {
  if (!purposes) return 'ask';
  return purposes.allowed.includes('ask') ? 'ask' : (purposes.allowed[0] ?? 'ask');
}

/** What may be asked under a new relation. Writes are never granted up front. */
export function AskPresetField({ value, onChange, receiver }: { value: string; onChange: (v: string) => void; receiver: string }) {
  return (
    <div className="space-y-2">
      <div className="text-sm font-medium">What may be asked</div>
      <RadioCards
        layout="grid"
        minColumnWidth={150}
        value={value}
        onValueChange={onChange}
        options={ASK_PRESETS.map((p) => ({ value: p.value, label: p.label, description: p.description }))}
      />
      <p className="muted text-xs">
        Writes (schedule, send, change, transact) are asked of {receiver} the first time. {receiver} can allow them once, or always from then on.
      </p>
    </div>
  );
}

export const presetAsks = (value: string) => ASK_PRESETS.find((p) => p.value === value)?.may_ask ?? ['*'];
