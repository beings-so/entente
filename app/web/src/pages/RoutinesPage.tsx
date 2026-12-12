import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import { ExternalLink, Workflow } from 'lucide-react';
import { Alert } from '@/components/arc/alert/alert';
import { Badge } from '@/components/arc/badge/badge';
import { Button } from '@/components/arc/button/button';
import { EmptyState } from '@/components/arc/empty-state/empty-state';
import { Input } from '@/components/arc/input/input';
import { PasswordField } from '@/components/arc/password-field/password-field';
import { Select } from '@/components/arc/select/select';
import { Skeleton } from '@/components/arc/skeleton/skeleton';
import { Textarea } from '@/components/arc/textarea/textarea';
import { api, errorText, type AgentSummary, type Group, type PartyInfo, type Routine, type SharedRoutine } from '@/lib/api';
import { useSession } from '@/lib/me';
import { ago, useNow, usePolling } from '@/lib/time';
import { KIND_LABELS, PageTitle, Section } from './shared';

const LIMITS = [{ value: 'none', label: 'No daily limit' }, ...[1, 2, 3, 5, 10, 20].map((n) => ({ value: String(n), label: `${n} a day` }))];

interface Targets {
  people: PartyInfo[];
  groups: Group[];
  agents: PartyInfo[];
}

/**
 * Cloud routines: Claude Code routines with an API trigger, connected by their
 * owner, who picks who may start each one: their agents, other agents, people,
 * and organizations and teams (each member may). Agents see them through
 * list_routines and start them with run_routine; people start them here.
 */
export function RoutinesPage() {
  const { me } = useSession();
  const [routines, setRoutines] = useState<Routine[] | null>(null);
  const [secrets, setSecrets] = useState(true);
  const [shared, setShared] = useState<SharedRoutine[]>([]);
  const [agents, setAgents] = useState<AgentSummary[]>([]);
  const [targets, setTargets] = useState<Targets | null>(null);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    api<Targets>('/api/share-targets')
      .then(setTargets)
      .catch(() => {});
  }, []);

  const load = useCallback(() => {
    api<{ routines: Routine[]; shared: SharedRoutine[]; secrets: boolean }>('/api/routines')
      .then((r) => {
        setRoutines(r.routines);
        setShared(r.shared);
        setSecrets(r.secrets);
      })
      .catch(() => {});
    api<{ agents: AgentSummary[] }>('/api/agents')
      .then((r) => setAgents(r.agents.filter((a) => a.owner_id === me.user.id && !a.revoked_at)))
      .catch(() => {});
  }, [me.user.id]);
  usePolling(load, 20000, []);

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <PageTitle title="Routines">
          Claude Code routines you connect, and those shared with you. Connect a routine with its API trigger, then pick who may start it: your agents, other agents,
          people, and organizations or teams. Each routine also shows on your Network.
        </PageTitle>
        {routines && routines.length > 0 && !adding && <Button onClick={() => setAdding(true)}>Connect a routine</Button>}
      </div>

      {!secrets && <Alert tone="warning" title="This Atrium cannot store routine tokens yet: its operator must set SECRETS_KEY." />}
      {adding && (
        <AddRoutine
          onDone={() => {
            setAdding(false);
            load();
          }}
          onCancel={() => setAdding(false)}
        />
      )}

      {!routines ? (
        <Skeleton lines={3} label="Loading routines" />
      ) : routines.length ? (
        routines.map((r) => <RoutineCard key={r.id} routine={r} agents={agents} targets={targets} me={`person:${me.user.id}`} onChange={load} />)
      ) : (
        !adding && (
          <EmptyState
            icon={<Workflow size={24} strokeWidth={1.5} />}
            title="No routines yet"
            description="In Claude Code on the web, open a routine, add an API trigger and generate its token. Then connect it here."
            action={<Button onClick={() => setAdding(true)}>Connect a routine</Button>}
          />
        )
      )}

      {shared.length > 0 && (
        <Section title="Shared with you" description="Routines other people let you start, directly or through an organization or team you belong to.">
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
      setNotice({ tone: 'success', text: 'Started. Its owner sees the session in Claude Code.' });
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
            {r.name}
            {!r.enabled && (
              <Badge size="sm" tone="warning" className="ml-2">
                paused
              </Badge>
            )}
          </p>
          {r.description && <p className="muted m-0 text-sm">{r.description}</p>}
          <p className="muted m-0 text-xs">
            From {r.owner?.name ?? 'someone'}
            {r.via ? ` · through ${r.via.name}` : ''} · {r.per_day ? `${r.used_today} of ${r.per_day} today` : `${r.used_today} today, no daily limit`}
          </p>
        </div>
        {!running && (
          <Button size="sm" variant="secondary" disabled={!r.enabled || usedUp} onClick={() => setRunning(true)}>
            Start
          </Button>
        )}
      </div>
      {notice && <Alert tone={notice.tone} title={notice.text} onDismiss={() => setNotice(null)} />}
      {running && (
        <div className="space-y-3">
          <Textarea label="Text for this start (optional)" value={text} onChange={(e) => setText(e.target.value)} rows={3} />
          <div className="flex gap-2">
            <Button loading={busy} onClick={() => void start()}>
              Start
            </Button>
            <Button variant="ghost" onClick={() => setRunning(false)} disabled={busy}>
              Cancel
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}

function AddRoutine({ onDone, onCancel }: { onDone: () => void; onCancel: () => void }) {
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
      await api('/api/routines', { body: { name, description, url, token } });
      onDone();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <Section title="Connect a routine" description="In the routine, add an API trigger and click Generate token. Copy the URL and the token: the token is shown only once.">
      <form className="space-y-4" onSubmit={submit}>
        {error && <Alert tone="danger" title={error} />}
        <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Weekly report" />
        <Textarea
          label="What it does"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          description="Your agents read this to decide when to start it, and what text to send with it."
          rows={3}
        />
        <Input
          label="API URL or trigger id"
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://api.anthropic.com/v1/claude_code/routines/trig_…/fire"
        />
        <PasswordField
          label="Token"
          value={token}
          onChange={(e) => setToken(e.target.value)}
          autoComplete="off"
          description="Starts with sk-ant-oat01-. It can only start this routine. Atrium stores it sealed and never shows it again."
        />
        <div className="flex flex-wrap gap-2">
          <Button type="submit" loading={busy} disabled={!name.trim() || !url.trim() || !token.trim()}>
            Connect
          </Button>
          <Button type="button" variant="ghost" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
        </div>
      </form>
    </Section>
  );
}

function RoutineCard({
  routine: r,
  agents,
  targets,
  me,
  onChange,
}: {
  routine: Routine;
  agents: AgentSummary[];
  targets: Targets | null;
  me: string;
  onChange: () => void;
}) {
  const now = useNow();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [running, setRunning] = useState(false);
  const [text, setText] = useState('');
  const [newToken, setNewToken] = useState<string | null>(null);
  const [pick, setPick] = useState('');

  async function act(fn: () => Promise<string | null>) {
    setBusy(true);
    setNotice(null);
    try {
      const message = await fn();
      if (message) setNotice({ tone: 'success', text: message });
      onChange();
    } catch (err) {
      setNotice({ tone: 'danger', text: errorText(err) });
      onChange();
    } finally {
      setBusy(false);
    }
  }

  const granted = new Map(r.access.map((g) => [g.party.key, g] as const));
  const ownKeys = new Set(agents.map((a) => a.key));
  const others = r.access.filter((g) => !ownKeys.has(g.party.key));
  const share = (party: string, perDay: number | null = null) =>
    act(async () => {
      await api(`/api/routines/${r.id}/access`, { method: 'PUT', body: { party, per_day: perDay } });
      return null;
    });
  const unshare = (party: string) =>
    act(async () => {
      await api(`/api/routines/${r.id}/access`, { method: 'DELETE', body: { party } });
      return null;
    });
  const toggle = (a: AgentSummary) => (granted.has(a.key) ? unshare(a.key) : share(a.key));
  const setLimit = (party: string, value: string) => share(party, value === '' ? null : Number(value));
  const pickOptions = useMemo(() => {
    if (!targets) return [];
    const free = (key: string) => !granted.has(key) && !ownKeys.has(key) && key !== me;
    return [
      ...targets.groups.filter((g) => free(g.key)).map((g) => ({ value: g.key, label: `${g.name} (${g.kind === 'org' ? 'organization' : 'team'}, each member)` })),
      ...targets.people.filter((p) => free(p.key)).map((p) => ({ value: p.key, label: `${p.name} · person` })),
      ...targets.agents.filter((a) => free(a.key)).map((a) => ({ value: a.key, label: `${a.name} · agent` })),
    ];
  }, [targets, granted, ownKeys, me]);
  const limitFor = (party: string, g: { per_day: number | null; used_today: number }) => (
    <div className="flex items-end gap-3">
      <div style={{ width: 170 }}>
        <Select
          label="Daily limit"
          options={LIMITS}
          value={g.per_day ? String(g.per_day) : 'none'}
          disabled={busy}
          onValueChange={(v) => void setLimit(party, v === 'none' ? '' : v)}
        />
      </div>
      <span className="muted pb-2 text-xs">{g.used_today} today</span>
    </div>
  );

  return (
    <Section
      title={r.name}
      description={r.description ?? undefined}
      action={
        r.enabled ? (
          <Badge size="sm" tone="success" dot>
            on
          </Badge>
        ) : (
          <Badge size="sm" tone="warning">
            paused
          </Badge>
        )
      }
    >
      {notice && <Alert tone={notice.tone} title={notice.text} onDismiss={() => setNotice(null)} />}
      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
        <dt className="muted">Trigger</dt>
        <dd className="mono break-all">{r.trigger_id}</dd>
        <dt className="muted">Token</dt>
        <dd>{r.token_hint ? `ending in …${r.token_hint}` : 'saved'}</dd>
        <dt className="muted">Last start</dt>
        <dd>
          {r.last_fired_at ? (
            r.last_error ? (
              <span style={{ color: 'var(--danger)' }}>
                {ago(r.last_fired_at, now)}: {r.last_error}
              </span>
            ) : (
              <span>
                {ago(r.last_fired_at, now)}
                {r.last_session_url && (
                  <>
                    {' · '}
                    <a className="link inline-flex items-center gap-1" href={r.last_session_url} target="_blank" rel="noreferrer">
                      open the session <ExternalLink size={12} aria-hidden="true" />
                    </a>
                  </>
                )}
              </span>
            )
          ) : (
            'never'
          )}
        </dd>
      </dl>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Your agents that may start it</h3>
        {agents.length ? (
          <ul className="divide-y" style={{ borderColor: 'var(--border)' }}>
            {agents.map((a) => {
              const g = granted.get(a.key);
              return (
                <li key={a.id} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2">
                    <input type="checkbox" checked={!!g} disabled={busy} onChange={() => void toggle(a)} />
                    <span className="truncate font-medium">{a.name}</span>
                  </label>
                  {g && limitFor(a.key, g)}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="muted text-sm">You have no agents yet.</p>
        )}
        <p className="muted text-xs">These agents see the routine in list_routines and start it with run_routine. The routine itself allows 30 starts an hour.</p>
      </div>

      <div className="space-y-2">
        <h3 className="text-sm font-semibold">Shared with</h3>
        {others.length > 0 && (
          <ul className="divide-y" style={{ borderColor: 'var(--border)' }}>
            {others.map((g) => (
              <li key={g.party.key} className="flex flex-wrap items-center gap-3 py-2 text-sm">
                <div className="min-w-0 flex-1">
                  <span className="truncate font-medium">{g.party.name}</span>
                  <span className="muted ml-2 text-xs">
                    {KIND_LABELS[g.party.kind]}
                    {g.party.kind === 'org' || g.party.kind === 'team' ? ' · each member' : ''}
                  </span>
                </div>
                {limitFor(g.party.key, g)}
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => void unshare(g.party.key)}>
                  Remove
                </Button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1" style={{ maxWidth: 420 }}>
            <Select
              label="Let someone else start it"
              options={pickOptions}
              value={pick}
              onValueChange={setPick}
              placeholder={pickOptions.length ? 'An organization, a team, a person or an agent' : 'Nobody else to add'}
              disabled={busy || !pickOptions.length}
            />
          </div>
          <Button
            variant="secondary"
            disabled={busy || !pick}
            onClick={() => {
              const party = pick;
              setPick('');
              void share(party);
            }}
          >
            Share
          </Button>
        </div>
        <p className="muted text-xs">
          People start it from their Routines page; agents with run_routine. Shared with an organization or a team, each member may, and the limit counts per member. You can also drag
          from the routine to someone on your Network.
        </p>
      </div>

      {r.runs.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold">Latest starts</h3>
          <ul className="space-y-1 text-sm">
            {r.runs.map((x) => (
              <li key={x.id} className="flex flex-wrap items-center gap-2">
                <Badge size="sm" tone={x.status === 'started' ? 'success' : 'danger'}>
                  {x.status}
                </Badge>
                <span>
                  {x.by?.name ?? '—'}
                  {x.via && <span className="muted"> · through {x.via.name}</span>}
                </span>
                {x.session_url && (
                  <a className="link inline-flex items-center gap-1" href={x.session_url} target="_blank" rel="noreferrer">
                    session <ExternalLink size={12} aria-hidden="true" />
                  </a>
                )}
                {x.error && <span className="muted min-w-0 flex-1 truncate">{x.error}</span>}
                <span className="muted ml-auto text-xs">{ago(x.created_at, now)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {running && (
        <div className="space-y-3">
          <Textarea label="Text for this start (optional)" value={text} onChange={(e) => setText(e.target.value)} rows={3} />
          <div className="flex gap-2">
            <Button
              loading={busy}
              onClick={() =>
                act(async () => {
                  await api(`/api/routines/${r.id}/run`, { body: { text } });
                  setRunning(false);
                  setText('');
                  return 'Started. Open the session to follow it.';
                })
              }
            >
              Start
            </Button>
            <Button variant="ghost" onClick={() => setRunning(false)} disabled={busy}>
              Cancel
            </Button>
          </div>
        </div>
      )}
      {newToken !== null && (
        <div className="space-y-3">
          <PasswordField label="New token" value={newToken} onChange={(e) => setNewToken(e.target.value)} autoComplete="off" description="Generating a token in Claude Code revokes the old one." />
          <div className="flex gap-2">
            <Button
              loading={busy}
              disabled={!newToken.trim()}
              onClick={() =>
                act(async () => {
                  await api(`/api/routines/${r.id}`, { method: 'PATCH', body: { token: newToken } });
                  setNewToken(null);
                  return 'Token replaced.';
                })
              }
            >
              Save token
            </Button>
            <Button variant="ghost" onClick={() => setNewToken(null)} disabled={busy}>
              Cancel
            </Button>
          </div>
        </div>
      )}

      {!running && newToken === null && (
        <div className="flex flex-wrap gap-2">
          <Button variant="secondary" onClick={() => setRunning(true)} disabled={busy || !r.enabled}>
            Start now
          </Button>
          <Button variant="secondary" onClick={() => setNewToken('')} disabled={busy}>
            Replace token
          </Button>
          <Button
            variant="secondary"
            disabled={busy}
            onClick={() =>
              act(async () => {
                await api(`/api/routines/${r.id}`, { method: 'PATCH', body: { enabled: !r.enabled } });
                return r.enabled ? 'Paused. No agent can start it until you resume it.' : 'Resumed.';
              })
            }
          >
            {r.enabled ? 'Pause' : 'Resume'}
          </Button>
          <Button
            variant="danger"
            disabled={busy}
            onClick={() =>
              act(async () => {
                await api(`/api/routines/${r.id}`, { method: 'DELETE' });
                return null;
              })
            }
          >
            Remove
          </Button>
        </div>
      )}
    </Section>
  );
}
