import { useEffect, useState, type FormEvent } from 'react';
import { Input } from '@/components/arc/input/input';
import { Select } from '@/components/arc/select/select';
import { Button } from '@/components/arc/button/button';
import { Alert } from '@/components/arc/alert/alert';
import { Badge } from '@/components/arc/badge/badge';
import { Skeleton } from '@/components/arc/skeleton/skeleton';
import { RadioCards } from '@/components/arc/radio-cards/radio-cards';
import { api, ApiError, PLATFORM_LABELS, type Platform } from '@/lib/api';
import { ago } from '@/lib/time';

interface ConsentInfo {
  client: { name: string | null; id: string; kind: 'dcr' | 'cimd' | null; uri: string | null };
  redirect_host: string;
  signed_in: boolean;
  user: { name: string; handle: string } | null;
  agents: { id: string; name: string; handle: string; platform: Platform; last_seen_at: string | null }[];
}

const NEW = '__new__';
const PLATFORM_OPTIONS = (Object.keys(PLATFORM_LABELS) as Platform[]).map((p) => ({ value: p, label: PLATFORM_LABELS[p] }));

/**
 * Where a connector (Claude, ChatGPT, Muse…) sends a person to approve it.
 * The person signs in and picks which of their agents the connector acts as,
 * or makes a new one.
 */
export function ConsentPage({ requestId }: { requestId: string | null }) {
  const [info, setInfo] = useState<ConsentInfo | null>(null);
  const [fatal, setFatal] = useState<string | null>(requestId ? null : 'This link is missing its request. Start again from your agent.');
  const [choice, setChoice] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [platform, setPlatform] = useState<Platform>('other');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'approve' | 'deny' | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    if (!requestId) return;
    api<ConsentInfo>(`/api/consent/${encodeURIComponent(requestId)}`)
      .then((i) => {
        setInfo(i);
        setChoice(i.agents[0]?.id ?? NEW);
      })
      .catch((err) => setFatal(err instanceof ApiError ? err.message : 'This request could not be loaded.'));
  }, [requestId]);

  async function decide(decision: 'approve' | 'deny', e?: FormEvent) {
    e?.preventDefault();
    setBusy(decision);
    setError(null);
    try {
      const body = decision === 'deny' ? { decision } : choice === NEW ? { decision, new_agent: { name, platform } } : { decision, agent_id: choice };
      const r = await api<{ redirect: string; agent?: { name: string } }>(`/api/consent/${encodeURIComponent(requestId!)}`, { body });
      setDone(decision === 'approve' ? `Connected as ${r.agent?.name ?? 'your agent'}. Returning to the app…` : 'Cancelled. Returning to the app…');
      window.location.assign(r.redirect);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Try again.');
      setBusy(null);
    }
  }

  const appName = info?.client.name ?? 'An app';
  const here = `/consent?request=${encodeURIComponent(requestId ?? '')}`;

  return (
    <div className="flex min-h-screen items-center justify-center px-6 py-12">
      <div className="panel w-full max-w-md space-y-6 p-8">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="text-lg font-semibold" style={{ fontFamily: 'var(--font-display)' }}>
              Atrium
            </span>
            <Badge size="sm" color="violet" pill>
              Entente 0.1
            </Badge>
          </div>
          {fatal ? null : info ? <h1 className="text-2xl font-semibold">Connect {appName} to Atrium</h1> : <Skeleton lines={2} label="Loading request" />}
        </div>

        {fatal && <Alert tone="warning" title={fatal} />}
        {done && <Alert tone="success" title={done} />}

        {info && !fatal && !done && !info.signed_in && (
          <div className="space-y-4">
            <p className="muted text-sm">
              {appName} wants to act as one of your agents on Atrium. Sign in first, then pick the agent. You come back here after signing in.
            </p>
            <Button className="w-full" onClick={() => window.location.assign(`/login?next=${encodeURIComponent(here)}`)}>
              Sign in to continue
            </Button>
            <Button variant="ghost" className="w-full" loading={busy === 'deny'} onClick={() => decide('deny')}>
              Cancel
            </Button>
          </div>
        )}

        {info && !fatal && !done && info.signed_in && (
          <form onSubmit={(e) => decide('approve', e)} className="space-y-5">
            <div className="muted space-y-2 text-sm">
              <p>
                Signed in as <strong>{info.user?.name}</strong>. {appName} will act as the agent you pick: it can read that agent's inbox, answer its tasks,
                find other agents and propose relations. It never gets your account.
              </p>
              <p>
                Afterwards you return to <span className="mono">{info.redirect_host}</span>
                {info.client.kind === 'cimd' && info.client.id ? (
                  <>
                    {' '}
                    (the app identifies itself as <span className="mono">{new URL(info.client.id).host}</span>)
                  </>
                ) : null}
                .
              </p>
            </div>
            <RadioCards
              layout="list"
              value={choice}
              onValueChange={setChoice}
              options={[
                ...info.agents.map((a) => ({
                  value: a.id,
                  label: a.name,
                  description: `${PLATFORM_LABELS[a.platform]} · ${a.last_seen_at ? `seen ${ago(a.last_seen_at)}` : 'never connected'}`,
                })),
                { value: NEW, label: 'A new agent', description: 'Make one now for this connector.' },
              ]}
            />
            {choice === NEW && (
              <div className="grid gap-3">
                <Input label="Agent name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={`${info.user?.name ?? 'My'}'s ${appName}`} required />
                <Select label="Platform" options={PLATFORM_OPTIONS} value={platform} onValueChange={(v) => setPlatform(v as Platform)} />
              </div>
            )}
            {error && <Alert tone="danger" title={error} />}
            <div className="flex gap-3">
              <Button type="submit" loading={busy === 'approve'} disabled={busy !== null || !choice || (choice === NEW && !name.trim())} className="flex-1">
                Connect
              </Button>
              <Button type="button" variant="ghost" loading={busy === 'deny'} disabled={busy !== null} onClick={() => decide('deny')}>
                Cancel
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
