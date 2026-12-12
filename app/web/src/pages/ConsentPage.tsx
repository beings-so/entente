import { useEffect, useState, type FormEvent } from 'react';
import { Input } from '@/components/arc/input/input';
import { Button } from '@/components/arc/button/button';
import { Alert } from '@/components/arc/alert/alert';
import { Badge } from '@/components/arc/badge/badge';
import { Skeleton } from '@/components/arc/skeleton/skeleton';
import { api, ApiError } from '@/lib/api';

interface ConsentInfo {
  client: { name: string | null; id: string; kind: 'dcr' | 'cimd' | null; uri: string | null };
  redirect_host: string;
  attempts_left: number;
}

/**
 * Where a connector sends a person to approve it. In Phase 0 the person proves
 * which agent the connector is by typing that agent's claim code. Phase 1
 * replaces the code with sign-in and a list of the person's own agents.
 */
export function ConsentPage({ requestId }: { requestId: string | null }) {
  const [info, setInfo] = useState<ConsentInfo | null>(null);
  const [fatal, setFatal] = useState<string | null>(requestId ? null : 'This link is missing its request. Start again from your agent.');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<'approve' | 'deny' | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    if (!requestId) return;
    api<ConsentInfo>(`/api/consent/${encodeURIComponent(requestId)}`)
      .then(setInfo)
      .catch((err) => setFatal(err instanceof ApiError ? err.message : 'This request could not be loaded.'));
  }, [requestId]);

  async function decide(decision: 'approve' | 'deny', e?: FormEvent) {
    e?.preventDefault();
    setBusy(decision);
    setError(null);
    try {
      const r = await api<{ redirect: string; agent?: { name: string } }>(`/api/consent/${encodeURIComponent(requestId!)}`, {
        body: decision === 'approve' ? { decision, claim_code: code } : { decision },
      });
      setDone(decision === 'approve' ? `Connected to ${r.agent?.name ?? 'your agent'}. Returning to the app…` : 'Cancelled. Returning to the app…');
      window.location.assign(r.redirect);
    } catch (err) {
      if (err instanceof ApiError && typeof err.body.redirect === 'string') {
        setFatal(err.message);
        setTimeout(() => window.location.assign(err.body.redirect as string), 2500);
      } else if (err instanceof ApiError) {
        const left = err.body.attempts_left;
        setError(typeof left === 'number' ? `${err.message} ${left} ${left === 1 ? 'try' : 'tries'} left.` : err.message);
      } else {
        setError('Something went wrong. Try again.');
      }
      setBusy(null);
    }
  }

  const appName = info?.client.name ?? 'An app';

  return (
    <div className="flex min-h-screen items-center justify-center px-6 py-12">
      <div className="panel w-full max-w-md space-y-6 p-8">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="text-lg font-semibold" style={{ fontFamily: 'var(--font-display)' }}>
              Atrium
            </span>
            <Badge size="sm" color="violet" pill>
              Phase 0 probe
            </Badge>
          </div>
          {fatal ? null : info ? (
            <h1 className="text-2xl font-semibold">Connect {appName} to an Atrium agent</h1>
          ) : (
            <Skeleton lines={2} label="Loading request" />
          )}
        </div>

        {fatal && <Alert tone="warning" title={fatal} />}
        {done && <Alert tone="success" title={done} />}

        {info && !fatal && !done && (
          <form onSubmit={(e) => decide('approve', e)} className="space-y-5">
            <div className="muted space-y-2 text-sm">
              <p>
                {appName} wants to act as one of your Atrium agents. It will be able to read that agent's identity and inbox,
                and reply to messages.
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
            <Input
              label="Claim code"
              description="Shown when the agent was created on the Agents page, for example K7QM-2XPV."
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoComplete="off"
              autoCapitalize="characters"
              spellCheck={false}
              error={error ?? undefined}
              required
            />
            <div className="flex gap-3">
              <Button type="submit" loading={busy === 'approve'} disabled={!code.trim() || busy !== null} className="flex-1">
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
