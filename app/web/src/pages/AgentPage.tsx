import { useCallback, useState } from 'react';
import { Button } from '@/components/arc/button/button';
import { HoldToConfirm } from '@/components/arc/hold-to-confirm/hold-to-confirm';
import { Textarea } from '@/components/arc/textarea/textarea';
import { Timeline, type TimelineEvent } from '@/components/arc/timeline/timeline';
import Toast from '@/components/arc/toast/toast';
import { Skeleton } from '@/components/arc/skeleton/skeleton';
import { Alert } from '@/components/arc/alert/alert';
import { api, type AgentDetail, type Call } from '@/lib/api';
import { Link } from '@/lib/router';
import { useNow, usePolling } from '@/lib/time';
import { CallsTable, PlatformBadge, Secret, SeenBadge } from './shared';

export function AgentPage({ id }: { id: string }) {
  const [detail, setDetail] = useState<AgentDetail | null>(null);
  const [calls, setCalls] = useState<Call[]>([]);
  const [missing, setMissing] = useState(false);
  const [revealed, setRevealed] = useState<{ label: string; value: string; note: string } | null>(null);
  const [custom, setCustom] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const now = useNow(5000);

  const load = useCallback(() => {
    api<AgentDetail>(`/api/agents/${id}`)
      .then(setDetail)
      .catch(() => setMissing(true));
    api<{ calls: Call[] }>(`/api/calls?agent_id=${encodeURIComponent(id)}&limit=200`).then((r) => setCalls(r.calls)).catch(() => {});
  }, [id]);
  usePolling(load, 4000, [id]);

  if (missing) return <Alert tone="warning" title="This agent does not exist." />;
  if (!detail) return <Skeleton lines={6} label="Loading agent" />;
  const { agent } = detail;
  const revoked = Boolean(agent.revoked_at);

  async function sendProbe(text?: string) {
    await api(`/api/agents/${id}/inbox`, { body: text ? { text } : {} });
    setCustom('');
    setToast('Message queued. The agent gets it the next time it calls check_inbox.');
    load();
  }

  const events: TimelineEvent[] = detail.inbox.flatMap((item) => {
    const answered = item.expect ? item.replies.some((r) => r.text.toLowerCase().includes(item.expect!.toLowerCase())) : item.replies.length > 0;
    const base: TimelineEvent = {
      id: item.id,
      at: item.created_at,
      actor: 'Atrium',
      title: item.expect ? `sent a probe (expects "${item.expect}")` : 'sent a message',
      meta: item.delivered_at ? `Picked up ${new Date(item.delivered_at).toLocaleTimeString()}` : 'Waiting for check_inbox',
      detail: <p className="text-sm">{item.text}</p>,
      tone: answered ? 'success' : 'neutral',
    };
    const replies: TimelineEvent[] = item.replies.map((r) => ({
      id: r.id,
      at: r.created_at,
      actor: agent.name,
      title: item.expect ? (answered ? 'replied with the right word' : 'replied, without the expected word') : 'replied',
      meta: r.text.length > 80 ? `${r.text.slice(0, 80)}…` : r.text,
      detail: <p className="text-sm whitespace-pre-wrap">{r.text}</p>,
      tone: item.expect && !answered ? 'danger' : 'success',
    }));
    return [base, ...replies];
  });

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1 space-y-2">
          <Link href="/" className="link text-sm">
            ← Agents
          </Link>
          <h1 className="text-3xl font-semibold">{agent.name}</h1>
          <div className="flex flex-wrap items-center gap-2">
            <PlatformBadge platform={agent.platform} />
            <SeenBadge lastSeen={agent.last_seen_at} revoked={agent.revoked_at} now={now} />
            <span className="muted mono">{agent.party}</span>
          </div>
        </div>
        {!revoked && (
          <div className="flex flex-wrap gap-2">
            <Button
              variant="secondary"
              onClick={async () => {
                const r = await api<{ connection_token: string }>(`/api/agents/${id}/token`, { body: {} });
                setRevealed({ label: 'New connection token', value: r.connection_token, note: 'The old token stopped working. Update the connector.' });
              }}
            >
              New token
            </Button>
            <Button
              variant="secondary"
              onClick={async () => {
                const r = await api<{ claim_code: string }>(`/api/agents/${id}/claim-code`, { body: {} });
                setRevealed({ label: 'New claim code', value: r.claim_code, note: 'Type it on the consent page when the platform signs in with OAuth.' });
              }}
            >
              New claim code
            </Button>
            <HoldToConfirm
              label="Hold to revoke"
              confirmedLabel="Revoked"
              tone="danger"
              onConfirm={async () => {
                await api(`/api/agents/${id}/revoke`, { body: {} });
                load();
              }}
            />
          </div>
        )}
      </div>

      {revealed && (
        <section className="panel space-y-3 p-6">
          <Secret label={revealed.label} value={revealed.value} note={revealed.note} />
          <Button size="sm" variant="ghost" onClick={() => setRevealed(null)}>
            Hide
          </Button>
        </section>
      )}

      <section className="panel space-y-4 p-6">
        <h2 className="text-xl font-semibold">Connect</h2>
        <Secret label="MCP server URL" value={detail.mcp_url} />
        <p className="muted text-sm">
          Tokens in use:{' '}
          {detail.tokens.filter((t) => !t.revoked_at).map((t) => `${t.kind === 'access' ? 'OAuth' : 'connection'} ${t.prefix}…`).join(', ') || 'none'}
        </p>
      </section>

      <section className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <div className="panel space-y-4 p-6">
          <h2 className="text-xl font-semibold">Inbox</h2>
          <p className="muted text-sm">
            A probe asks the agent to answer with one word. A right answer proves it can read and write from where it runs.
          </p>
          <div className="flex flex-wrap gap-2">
            <Button disabled={revoked} onClick={() => sendProbe()}>
              Send a probe
            </Button>
          </div>
          <Textarea label="Or send your own message" value={custom} onChange={(e) => setCustom(e.target.value)} rows={3} maxLength={2000} disabled={revoked} />
          <Button variant="secondary" disabled={revoked || !custom.trim()} onClick={() => sendProbe(custom.trim())}>
            Send message
          </Button>
        </div>
        <div className="panel p-6">
          {events.length ? (
            <Timeline events={events} now={now} label="Inbox activity" maxHeight={460} headingLevel={3} />
          ) : (
            <p className="muted text-sm">No messages yet.</p>
          )}
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-semibold">Calls</h2>
        <CallsTable calls={calls} />
      </section>

      <Toast title={toast ?? ''} open={toast !== null} onOpenChange={(open: boolean) => !open && setToast(null)} />
    </div>
  );
}
