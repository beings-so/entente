import { useEffect, useState, type FormEvent } from 'react';
import { Input } from '@/components/arc/input/input';
import { Select } from '@/components/arc/select/select';
import { Button } from '@/components/arc/button/button';
import { Alert } from '@/components/arc/alert/alert';
import { Badge } from '@/components/arc/badge/badge';
import { Skeleton } from '@/components/arc/skeleton/skeleton';
import { RadioCards } from '@/components/arc/radio-cards/radio-cards';
import { LanguageSwitch } from '@/components/LanguageSwitch';
import { api, ApiError, platformLabel, PLATFORMS, type Platform } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { ago } from '@/lib/time';

interface ConsentInfo {
  client: { name: string | null; id: string; kind: 'dcr' | 'cimd' | null; uri: string | null };
  redirect_host: string;
  signed_in: boolean;
  user: { name: string; handle: string } | null;
  agents: { id: string; name: string; handle: string; platform: Platform; last_seen_at: string | null }[];
  /** Set when the connector was added with one agent's own MCP URL: that agent, and whether the person owns it. */
  for_agent: { id: string; name: string; mine: boolean } | null;
}

const NEW = '__new__';

/**
 * Where a connector (Claude, ChatGPT, Muse…) sends a person to approve it.
 * The person signs in and picks which of their agents the connector acts as,
 * or makes a new one. A connector added with an agent's own MCP URL already
 * names its agent: the person only confirms it.
 */
export function ConsentPage({ requestId }: { requestId: string | null }) {
  const tr = useT();
  const t = tr.conversations.consent;
  const [info, setInfo] = useState<ConsentInfo | null>(null);
  const [fatal, setFatal] = useState<string | null>(requestId ? null : t.missingRequest);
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
        setChoice(i.for_agent ? i.for_agent.id : (i.agents[0]?.id ?? NEW));
      })
      .catch((err) => setFatal(err instanceof ApiError ? err.message : t.loadFailed));
  }, [requestId, t]);

  async function decide(decision: 'approve' | 'deny', e?: FormEvent) {
    e?.preventDefault();
    setBusy(decision);
    setError(null);
    try {
      const body = decision === 'deny' ? { decision } : choice === NEW ? { decision, new_agent: { name, platform } } : { decision, agent_id: choice };
      const r = await api<{ redirect: string; agent?: { name: string } }>(`/api/consent/${encodeURIComponent(requestId!)}`, { body });
      setDone(decision === 'approve' ? t.connectedAs(r.agent?.name) : t.cancelled);
      window.location.assign(r.redirect);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.failed);
      setBusy(null);
    }
  }

  const appName = info?.client.name ?? null;
  // An A2A agent does not sign in over MCP: Beings calls it.
  const platformOptions = PLATFORMS.filter((p) => p !== 'a2a').map((p) => ({ value: p, label: platformLabel(p) }));
  const here = `/consent?request=${encodeURIComponent(requestId ?? '')}`;

  return (
    <div className="flex min-h-screen items-center justify-center px-6 py-12">
      <div className="panel w-full max-w-md space-y-6 p-8">
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span className="text-lg font-semibold" style={{ fontFamily: 'var(--font-display)' }}>
              Beings
            </span>
            <Badge size="sm" color="violet" pill>
              Entente 0.1
            </Badge>
          </div>
          {fatal ? null : info ? <h1 className="text-2xl font-semibold">{t.title(appName)}</h1> : <Skeleton lines={2} label={t.loading} />}
        </div>

        {fatal && <Alert tone="warning" title={fatal} />}
        {done && <Alert tone="success" title={done} />}

        {info && !fatal && !done && !info.signed_in && (
          <div className="space-y-4">
            <p className="muted text-sm">{t.signInFirst(appName)}</p>
            <Button className="w-full" onClick={() => window.location.assign(`/login?next=${encodeURIComponent(here)}`)}>
              {t.signIn}
            </Button>
            <Button variant="ghost" className="w-full" loading={busy === 'deny'} onClick={() => decide('deny')}>
              {tr.common.actions.cancel}
            </Button>
          </div>
        )}

        {info && !fatal && !done && info.signed_in && info.for_agent && !info.for_agent.mine && (
          <div className="space-y-4">
            <Alert tone="danger" title={t.notYoursTitle}>
              {t.notYoursBody(info.for_agent.name)}
            </Alert>
            <Button variant="secondary" loading={busy === 'deny'} disabled={busy !== null} onClick={() => decide('deny')}>
              {tr.common.actions.cancel}
            </Button>
          </div>
        )}

        {info && !fatal && !done && info.signed_in && info.for_agent?.mine && (
          <form onSubmit={(e) => decide('approve', e)} className="space-y-5">
            <div className="muted space-y-2 text-sm">
              <p>{t.actsAsAgent(<strong>{info.user?.name}</strong>, appName, <strong>{info.for_agent.name}</strong>)}</p>
              <p>{t.returnTo(<span className="mono">{info.redirect_host}</span>)}</p>
            </div>
            {error && <Alert tone="danger" title={error} />}
            <div className="flex gap-3">
              <Button type="submit" loading={busy === 'approve'} disabled={busy !== null} className="flex-1">
                {t.connectAs(info.for_agent.name)}
              </Button>
              <Button type="button" variant="ghost" loading={busy === 'deny'} disabled={busy !== null} onClick={() => decide('deny')}>
                {tr.common.actions.cancel}
              </Button>
            </div>
          </form>
        )}

        {info && !fatal && !done && info.signed_in && !info.for_agent && (
          <form onSubmit={(e) => decide('approve', e)} className="space-y-5">
            <div className="muted space-y-2 text-sm">
              <p>{t.actsAsPicked(<strong>{info.user?.name}</strong>, appName)}</p>
              <p>
                {t.returnTo(
                  <span className="mono">{info.redirect_host}</span>,
                  info.client.kind === 'cimd' && info.client.id ? <span className="mono">{new URL(info.client.id).host}</span> : undefined,
                )}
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
                  description: `${platformLabel(a.platform)} · ${a.last_seen_at ? t.seen(ago(a.last_seen_at)) : t.neverConnected}`,
                })),
                { value: NEW, label: t.newAgent, description: t.newAgentDescription },
              ]}
            />
            {choice === NEW && (
              <div className="grid gap-3">
                <Input label={t.agentName} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder={t.agentNamePlaceholder(info.user?.name, appName)} required />
                <Select label={t.platform} options={platformOptions} value={platform} onValueChange={(v) => setPlatform(v as Platform)} />
              </div>
            )}
            {error && <Alert tone="danger" title={error} />}
            <div className="flex gap-3">
              <Button type="submit" loading={busy === 'approve'} disabled={busy !== null || !choice || (choice === NEW && !name.trim())} className="flex-1">
                {t.connect}
              </Button>
              <Button type="button" variant="ghost" loading={busy === 'deny'} disabled={busy !== null} onClick={() => decide('deny')}>
                {tr.common.actions.cancel}
              </Button>
            </div>
          </form>
        )}
        <LanguageSwitch className="justify-center border-t pt-4" />
      </div>
    </div>
  );
}
