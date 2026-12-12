import { useCallback, useState, type FormEvent } from 'react';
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
import { api, errorText, type AgentSummary, type Routine } from '@/lib/api';
import { useSession } from '@/lib/me';
import { ago, useNow, usePolling } from '@/lib/time';
import { PageTitle, Section } from './shared';

const LIMITS = [{ value: 'none', label: 'No daily limit' }, ...[1, 2, 3, 5, 10, 20].map((n) => ({ value: String(n), label: `${n} a day` }))];

/**
 * Cloud routines: Claude Code routines with an API trigger, connected by their
 * owner, who picks which of their agents may start each one. Agents see them
 * through list_routines and start them with run_routine.
 */
export function RoutinesPage() {
  const { me } = useSession();
  const [routines, setRoutines] = useState<Routine[] | null>(null);
  const [secrets, setSecrets] = useState(true);
  const [agents, setAgents] = useState<AgentSummary[]>([]);
  const [adding, setAdding] = useState(false);

  const load = useCallback(() => {
    api<{ routines: Routine[]; secrets: boolean }>('/api/routines')
      .then((r) => {
        setRoutines(r.routines);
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
          Claude Code routines your agents may start. Connect a routine with its API trigger, then pick which of your agents can start it.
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
        routines.map((r) => <RoutineCard key={r.id} routine={r} agents={agents} onChange={load} />)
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
    </div>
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

function RoutineCard({ routine: r, agents, onChange }: { routine: Routine; agents: AgentSummary[]; onChange: () => void }) {
  const now = useNow();
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [running, setRunning] = useState(false);
  const [text, setText] = useState('');
  const [newToken, setNewToken] = useState<string | null>(null);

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

  const granted = new Map(r.agents.flatMap((g) => (g.agent ? [[g.agent.key, g] as const] : [])));
  const toggle = (a: AgentSummary) =>
    act(async () => {
      if (granted.has(a.key)) await api(`/api/routines/${r.id}/agents/${a.id}`, { method: 'DELETE' });
      else await api(`/api/routines/${r.id}/agents/${a.id}`, { method: 'PUT', body: {} });
      return null;
    });
  const setLimit = (a: AgentSummary, value: string) =>
    act(async () => {
      await api(`/api/routines/${r.id}/agents/${a.id}`, { method: 'PUT', body: { per_day: value === '' ? null : Number(value) } });
      return null;
    });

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
        <h3 className="text-sm font-semibold">Agents that may start it</h3>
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
                  {g && (
                    <div className="flex items-end gap-3">
                      <div style={{ width: 170 }}>
                        <Select
                          label="Daily limit"
                          options={LIMITS}
                          value={g.per_day ? String(g.per_day) : 'none'}
                          disabled={busy}
                          onValueChange={(v) => void setLimit(a, v === 'none' ? '' : v)}
                        />
                      </div>
                      <span className="muted pb-2 text-xs">{g.used_today} today</span>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="muted text-sm">You have no agents yet.</p>
        )}
        <p className="muted text-xs">These agents see the routine in list_routines and start it with run_routine. The routine itself allows 30 starts an hour.</p>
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
                <span>{x.by?.name ?? '—'}</span>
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
