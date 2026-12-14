import { useCallback, useState, type FormEvent } from 'react';
import { Play, Plus, Workflow } from 'lucide-react';
import { Alert } from '@/components/arc/alert/alert';
import { Badge } from '@/components/arc/badge/badge';
import { Button } from '@/components/arc/button/button';
import { Dialog, DialogContent } from '@/components/arc/dialog/dialog';
import { EmptyState } from '@/components/arc/empty-state/empty-state';
import { Input } from '@/components/arc/input/input';
import { PasswordField } from '@/components/arc/password-field/password-field';
import { Skeleton } from '@/components/arc/skeleton/skeleton';
import { SortableDataTable, type DataColumn } from '@/components/arc/sortable-data-table/sortable-data-table';
import { Textarea } from '@/components/arc/textarea/textarea';
import { api, errorText, type Routine, type SharedRoutine } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { Link, navigate } from '@/lib/router';
import { ago, useNow, usePolling } from '@/lib/time';
import { RoutineStatus } from './RoutinePage';
import { IconButton, PageHeader, Section } from './shared';

type Row = Routine & Record<string, unknown>;

/**
 * Cloud routines: Claude Code routines with an API trigger, connected by their
 * owner, who picks who may start each one on the routine's page: their agents,
 * other agents, people, and organizations and teams (each member may). Agents
 * see them through list_routines and start them with run_routine; people start
 * them here.
 */
export function RoutinesPage() {
  const t = useT();
  const w = t.routines.page;
  const now = useNow();
  const [routines, setRoutines] = useState<Routine[] | null>(null);
  const [secrets, setSecrets] = useState(true);
  const [shared, setShared] = useState<SharedRoutine[]>([]);
  const [adding, setAdding] = useState(false);

  const load = useCallback(() => {
    api<{ routines: Routine[]; shared: SharedRoutine[]; secrets: boolean }>('/api/routines')
      .then((r) => {
        setRoutines(r.routines);
        setShared(r.shared);
        setSecrets(r.secrets);
      })
      .catch(() => {});
  }, []);
  usePolling(load, 20000, []);

  const columns: DataColumn<Row>[] = [
    {
      key: 'name',
      label: w.columns.routine,
      sortable: true,
      render: (_v, r) => (
        <div className="min-w-0">
          <Link href={`/routines/${r.id}`} className="link font-medium">
            {r.name}
          </Link>
          <div className="muted mono truncate">{r.trigger_id}</div>
        </div>
      ),
    },
    { key: 'enabled', label: w.columns.status, width: 120, render: (_v, r) => <RoutineStatus enabled={r.enabled} /> },
    {
      key: 'last_fired_at',
      label: w.columns.lastStart,
      sortable: true,
      width: 180,
      render: (_v, r) =>
        r.last_fired_at ? (
          <span style={r.last_error ? { color: 'var(--danger)' } : undefined}>{ago(r.last_fired_at, now)}</span>
        ) : (
          <span className="muted">{t.common.time.never}</span>
        ),
    },
    { key: 'access', label: w.columns.mayStart, numeric: true, width: 130, render: (_v, r) => r.access.length },
  ];

  return (
    <div className="space-y-8">
      <PageHeader
        title={w.title}
        intro={w.intro}
        tools={
          routines?.length ? (
            <Button size="sm" onClick={() => setAdding(true)}>
              <Plus size={16} strokeWidth={1.75} aria-hidden="true" /> {w.connect}
            </Button>
          ) : null
        }
      />

      {!secrets && <Alert tone="warning" title={w.noSecrets} />}
      {adding && <NewRoutineDialog onClose={() => setAdding(false)} onDone={load} />}

      {!routines ? (
        <Skeleton lines={3} label={w.loading} />
      ) : routines.length ? (
        <SortableDataTable<Row> rows={routines as Row[]} columns={columns} rowKey="id" caption={w.title} itemName={w.itemName} />
      ) : (
        <EmptyState
          icon={<Workflow size={24} strokeWidth={1.5} />}
          title={w.emptyTitle}
          description={w.emptyDescription}
          action={<Button onClick={() => setAdding(true)}>{w.connect}</Button>}
        />
      )}

      {shared.length > 0 && (
        <Section title={w.sharedTitle} description={w.sharedDescription}>
          <ul className="divide-y" style={{ borderColor: 'var(--border)' }}>
            {shared.map((r) => (
              <SharedRow key={r.id} routine={r} onChange={load} />
            ))}
          </ul>
        </Section>
      )}
    </div>
  );
}

function SharedRow({ routine: r, onChange }: { routine: SharedRoutine; onChange: () => void }) {
  const t = useT();
  const w = t.routines.sharedRow;
  const [running, setRunning] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const usedUp = !!r.per_day && r.used_today >= r.per_day;

  async function start() {
    setBusy(true);
    setNotice(null);
    try {
      await api(`/api/routines/${r.id}/run`, { body: { text } });
      setRunning(false);
      setText('');
      setNotice({ tone: 'success', text: w.started });
    } catch (err) {
      setNotice({ tone: 'danger', text: errorText(err) });
    } finally {
      setBusy(false);
      onChange();
    }
  }

  return (
    <li className="space-y-3 py-3">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="m-0 font-medium">
            <Link href={`/routines/${r.id}`} className="link">
              {r.name}
            </Link>
            {!r.enabled && (
              <Badge size="sm" tone="warning" className="ml-2">
                {t.routines.paused}
              </Badge>
            )}
          </p>
          {r.description && <p className="muted m-0 text-sm">{r.description}</p>}
          <p className="muted m-0 text-xs">
            {w.from(r.owner?.name ?? w.someone)}
            {r.via ? ` · ${t.routines.through(r.via.name)}` : ''} · {w.usage(r.used_today, r.per_day)}
          </p>
        </div>
        {!running && <IconButton label={t.routines.start} icon={Play} disabled={!r.enabled || usedUp} onClick={() => setRunning(true)} />}
      </div>
      {notice && <Alert tone={notice.tone} title={notice.text} onDismiss={() => setNotice(null)} />}
      {running && (
        <div className="space-y-3">
          <Textarea label={t.routines.textLabel} value={text} onChange={(e) => setText(e.target.value)} rows={3} />
          <div className="flex gap-2">
            <Button loading={busy} onClick={() => void start()}>
              {t.routines.start}
            </Button>
            <Button variant="ghost" onClick={() => setRunning(false)} disabled={busy}>
              {t.common.actions.cancel}
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

/** Connects a routine in a dialog, wherever the person is, then opens the routine's page. */
export function NewRoutineDialog({ onClose, onDone }: { onClose: () => void; onDone?: () => void }) {
  const t = useT();
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent title={t.routines.page.connect} description={t.routines.addRoutine.description}>
        <RoutineForm
          onDone={(routine) => {
            onDone?.();
            navigate(`/routines/${routine.id}`);
          }}
          onCancel={onClose}
        />
      </DialogContent>
    </Dialog>
  );
}

/** A routine's name, what it does, its API trigger and its token. */
function RoutineForm({ onDone, onCancel }: { onDone: (routine: Routine) => void; onCancel: () => void }) {
  const t = useT();
  const w = t.routines.addRoutine;
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { routine } = await api<{ routine: Routine }>('/api/routines', { body: { name, description, url, token } });
      onDone(routine);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <form className="space-y-4" onSubmit={submit}>
      {error && <Alert tone="danger" title={error} />}
      <Input label={w.name} value={name} onChange={(e) => setName(e.target.value)} placeholder={w.namePlaceholder} autoFocus />
      <Textarea
        label={w.whatItDoes}
        value={description}
        onChange={(e) => setDescription(e.target.value)}
        description={w.whatItDoesHint}
        rows={3}
      />
      <Input
        label={w.url}
        value={url}
        onChange={(e) => setUrl(e.target.value)}
        placeholder="https://api.anthropic.com/v1/claude_code/routines/trig_…/fire"
      />
      <PasswordField
        label={w.token}
        value={token}
        onChange={(e) => setToken(e.target.value)}
        autoComplete="off"
        description={w.tokenHint}
      />
      <div className="flex flex-wrap gap-2">
        <Button type="submit" loading={busy} disabled={!name.trim() || !url.trim() || !token.trim()}>
          {w.connect}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
          {t.common.actions.cancel}
        </Button>
      </div>
    </form>
  );
}
