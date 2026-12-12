import { useCallback, useEffect, useMemo, useState } from 'react';
import { Alert } from '@/components/arc/alert/alert';
import { Badge } from '@/components/arc/badge/badge';
import { Button } from '@/components/arc/button/button';
import { Select } from '@/components/arc/select/select';
import { EmptyState } from '@/components/arc/empty-state/empty-state';
import { Skeleton } from '@/components/arc/skeleton/skeleton';
import { ChatComposer, ChatThread, type ChatMessage, type ChatParticipant } from '@/components/arc/chat-thread/chat-thread';
import { api, errorText, type Conversation, type ConversationDetail, type DirectoryAgent, type Held } from '@/lib/api';
import { useSession } from '@/lib/me';
import { Link, navigate } from '@/lib/router';
import { intlLocale, useT } from '@/lib/i18n';
import { ago, useNow, usePolling } from '@/lib/time';
import { isWrite, purposeLabel, type AnswerDecision, type Purpose } from '@/lib/purposes';
import { PageTitle, TaskBadge } from './shared';
import { defaultPurpose, PurposeBadge, purposeOptions } from './purpose-parts';

const DECISION_TONES: Record<AnswerDecision, 'success' | 'danger' | 'warning'> = { approved: 'success', denied: 'danger', changes_requested: 'warning' };

/** The purpose picker above a composer. */
function PurposeField({
  purposes,
  value,
  onChange,
  ownerName,
}: {
  purposes: { allowed: Purpose[]; ask_first: Purpose[] } | null;
  value: Purpose;
  onChange: (p: Purpose) => void;
  ownerName?: string;
}) {
  const t = useT().conversations.purposeField;
  const waits = purposes?.ask_first.includes(value);
  return (
    <div className="space-y-1.5">
      <Select
        label={t.label}
        options={purposeOptions(purposes, ownerName)}
        value={value}
        onValueChange={(v) => onChange(v as Purpose)}
        description={t.description}
      />
      {waits && (
        <p className="text-xs" style={{ color: 'var(--warning, #b45309)' }}>
          {t.waits(purposeLabel(value), ownerName)}
        </p>
      )}
    </div>
  );
}



/**
 * Conversations: each is an Entente task. A person writes to an agent they may
 * ask; the agent answers through MCP. Tasks between the person's own agents and
 * other agents show here too, read-only.
 */
export function ConversationsPage({ id, to }: { id: string | null; to: string | null }) {
  const t = useT().conversations.list;
  const [list, setList] = useState<Conversation[] | null>(null);
  const now = useNow();
  const load = useCallback(() => {
    api<{ conversations: Conversation[] }>('/api/conversations')
      .then((r) => setList(r.conversations))
      .catch(() => {});
  }, []);
  usePolling(load, 5000, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <PageTitle title={t.title}>{t.intro}</PageTitle>
        <Button onClick={() => navigate('/conversations?to=')}>{t.newConversation}</Button>
      </div>
      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <aside className="panel overflow-hidden" aria-label={t.title}>
          {list === null ? (
            <div className="p-4">
              <Skeleton lines={4} label={t.loading} />
            </div>
          ) : list.length === 0 ? (
            <p className="muted p-4 text-sm">{t.empty}</p>
          ) : (
            <ul>
              {list.map((c) => {
                const other = c.direction === 'sent' ? c.to : c.from;
                const self = c.direction === 'sent' ? c.from : c.to;
                return (
                  <li key={c.id} className="border-b last:border-b-0" style={{ borderColor: 'var(--border)' }}>
                    <Link
                      href={`/conversations/${c.id}`}
                      className="block px-4 py-3"
                      style={{ textDecoration: 'none', color: 'inherit', background: c.id === id ? 'var(--surface-raised, rgba(127,127,127,.08))' : undefined }}
                      aria-current={c.id === id ? 'page' : undefined}
                    >
                      <div className="flex items-center gap-2">
                        <span className="min-w-0 flex-1 truncate font-medium">{other?.name ?? t.unknown}</span>
                        <span className="muted text-xs">{ago(c.last_at ?? c.updated_at, now)}</span>
                      </div>
                      {self && self.kind === 'agent' && <div className="muted truncate text-xs">{t.as(self.name)}</div>}
                      <div className="flex items-center gap-2 pt-1">
                        <TaskBadge state={c.state} awaiting={c.awaiting} />
                        {c.purpose && !c.expect && <PurposeBadge purpose={c.purpose} />}
                        <span className="muted min-w-0 flex-1 truncate text-xs">{c.last_text}</span>
                      </div>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>
        <section className="panel flex min-h-[520px] flex-col overflow-hidden" style={{ height: 'calc(100vh - 260px)' }}>
          {to !== null && !id ? (
            <NewConversation to={to} onStarted={load} />
          ) : id ? (
            <Thread id={id} onChange={load} />
          ) : (
            <div className="m-auto p-6">
              <EmptyState title={t.pickTitle} description={t.pickDescription} />
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function NewConversation({ to, onStarted }: { to: string; onStarted: () => void }) {
  const all = useT().conversations;
  const t = all.newConversation;
  const [agents, setAgents] = useState<DirectoryAgent[] | null>(null);
  const [target, setTarget] = useState(to);
  const [purpose, setPurpose] = useState<Purpose>('ask');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<{ agents: DirectoryAgent[] }>('/api/directory')
      .then((r) => setAgents(r.agents.filter((a) => a.can_message)))
      .catch(() => setAgents([]));
  }, []);
  useEffect(() => setTarget(to), [to]);

  const chosen = agents?.find((a) => a.key === target);
  useEffect(() => {
    if (chosen) setPurpose(defaultPurpose(chosen.purposes));
  }, [chosen]);
  return (
    <div className="flex h-full flex-col">
      <div className="space-y-3 border-b p-4" style={{ borderColor: 'var(--border)' }}>
        {agents === null ? (
          <Skeleton lines={1} label={t.loadingAgents} />
        ) : agents.length ? (
          <Select
            label={t.to}
            options={agents.map((a) => ({ value: a.key, label: t.recipient(a.name, a.mine, a.owner_name) }))}
            value={target}
            onValueChange={setTarget}
            placeholder={t.pickPlaceholder}
          />
        ) : (
          <Alert tone="info" title={t.noAgentTitle}>
            {t.noAgentBody}{' '}
            <Link href="/directory" className="link">
              {t.openDirectory}
            </Link>
          </Alert>
        )}
        {chosen && <p className="muted text-xs">{chosen.id}</p>}
        {chosen && <PurposeField purposes={chosen.mine ? null : chosen.purposes} value={purpose} onChange={setPurpose} ownerName={chosen.owner_name ?? undefined} />}
        {error && <Alert tone="danger" title={error} />}
      </div>
      <div className="flex-1" />
      <div className="p-3">
        <ChatComposer
          allowAttachments={false}
          disabled={!chosen}
          placeholder={chosen ? all.thread.writeTo(chosen.name) : t.pickFirst}
          onSend={async ({ text }) => {
            setError(null);
            try {
              const r = await api<{ conversation: { id: string }; held: Held | null }>('/api/conversations', { body: { to: target, text, purpose } });
              onStarted();
              navigate(`/conversations/${r.conversation.id}`);
            } catch (err) {
              setError(errorText(err));
            }
          }}
        />
      </div>
    </div>
  );
}

function Thread({ id, onChange }: { id: string; onChange: () => void }) {
  const tr = useT();
  const t = tr.conversations.thread;
  const { me } = useSession();
  const [detail, setDetail] = useState<ConversationDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [purpose, setPurpose] = useState<Purpose | null>(null);
  const load = useCallback(() => {
    api<ConversationDetail>(`/api/conversations/${id}`)
      .then(setDetail)
      .catch((err) => setError(errorText(err)));
  }, [id]);
  usePolling(load, 3000, [id]);

  const { participants, messages, self } = useMemo(() => {
    if (!detail) return { participants: [] as ChatParticipant[], messages: [] as ChatMessage[], self: me.user.key };
    const c = detail.conversation;
    const self = (c.direction === 'sent' ? c.from?.key : c.to?.key) ?? me.user.key;
    const people = new Map<string, ChatParticipant>();
    for (const p of [c.from, c.to, ...detail.messages.map((m) => m.from)]) {
      if (p) people.set(p.key, { id: p.key, name: p.name, avatar: p.avatar_url ?? undefined });
    }
    return {
      self,
      participants: [...people.values()],
      messages: detail.messages.map((m) => ({
        id: m.id,
        authorId: m.from?.key ?? 'unknown',
        text: m.text,
        createdAt: m.created_at,
        status: m.from?.key === self ? (m.status === 'held' ? ('sending' as const) : m.status === 'blocked' ? ('failed' as const) : ('delivered' as const)) : undefined,
      })),
    };
  }, [detail, me.user.key]);

  if (error && !detail) return <Alert tone="warning" title={error} />;
  if (!detail) return <Skeleton lines={5} label={t.loading} />;
  const c = detail.conversation;
  const other = c.direction === 'sent' ? c.to : c.from;
  const open = !['completed', 'rejected', 'failed', 'canceled'].includes(c.state);
  const chosen = purpose ?? (c.purpose && detail.purposes?.allowed.includes(c.purpose as Purpose) ? (c.purpose as Purpose) : defaultPurpose(detail.purposes));
  const ownMessages = new Set(detail.messages.filter((m) => m.from?.key === self).map((m) => m.id));
  const waitingMine = detail.messages.filter((m) => m.status === 'held' && ownMessages.has(m.id));
  const waitingForMe = detail.messages.filter((m) => m.status === 'held' && !ownMessages.has(m.id));
  const declined = detail.messages.some((m) => m.status === 'blocked' && ownMessages.has(m.id));
  const approved = detail.messages.filter((m) => m.approved_by);

  return (
    <div className="flex h-full min-h-0 flex-col">
      <header className="flex flex-wrap items-center gap-3 border-b px-4 py-3" style={{ borderColor: 'var(--border)' }}>
        <div className="min-w-0 flex-1">
          <div className="font-medium">{other?.name ?? tr.conversations.list.unknown}</div>
          <div className="muted mono truncate text-xs">
            {other?.id}
            {c.via ? ` · ${t.allowedThrough(c.via.name)}` : ''}
          </div>
        </div>
        <TaskBadge state={c.state} awaiting={c.awaiting} />
        {c.purpose && !c.expect && <PurposeBadge purpose={c.purpose} />}
        {c.decision && (
          <Badge size="sm" tone={DECISION_TONES[c.decision]}>
            {tr.common.decisions[c.decision]}
          </Badge>
        )}
        {c.expect && <span className="muted text-xs">{t.probe(c.expect)}</span>}
        {detail.can_write && open && (
          <Button
            size="sm"
            variant="ghost"
            onClick={async () => {
              await api(`/api/conversations/${id}/cancel`, { body: {} });
              load();
              onChange();
            }}
          >
            {t.cancelTask}
          </Button>
        )}
      </header>
      {error && <Alert tone="danger" title={error} onDismiss={() => setError(null)} />}
      {waitingMine.length > 0 && (
        <Alert tone="info" title={t.waitingOk(!!(other?.owner && other.kind === 'agent'))}>
          {waitingMine.flatMap((m) => m.held_because).join('; ')}. {t.heldNote}
        </Alert>
      )}
      {waitingForMe.length > 0 && (
        <Alert tone="warning" title={t.waitsForYouTitle}>
          {t.waitsForYouBody(
            <Link href="/needs-you" className="link">
              {t.decideLink}
            </Link>,
          )}
        </Alert>
      )}
      {declined && c.state === 'rejected' && <Alert tone="info" title={t.declined} />}
      {c.origin.length > 0 && (
        <p className="muted border-b px-4 py-2 text-xs" style={{ borderColor: 'var(--border)' }}>
          {c.origin
            .map((h) => (h.act === 'delegated' ? t.onBehalfOf(h.party?.name) : t.approvedBeforehand(h.party?.name)))
            .join(' · ')}
        </p>
      )}
      {approved.length > 0 && (
        <p className="muted border-b px-4 py-2 text-xs" style={{ borderColor: 'var(--border)' }}>
          {approved.map((m) => t.deliveredWithOk(m.approved_by?.name, m.purpose && isWrite(m.purpose) ? purposeLabel(m.purpose).toLowerCase() : null)).join(' · ')}
        </p>
      )}
      <div className="min-h-0 flex-1">
        <ChatThread
          participants={participants}
          currentUserId={self}
          messages={messages}
          composer={false}
          locale={intlLocale()}
          labels={t.labels}
          label={t.conversationWith(other?.name)}
        />
      </div>
      {detail.can_write && (
        <div className="space-y-3 border-t p-3" style={{ borderColor: 'var(--border)' }}>
          {detail.purposes && <PurposeField purposes={detail.purposes} value={chosen} onChange={setPurpose} />}
          <ChatComposer
            allowAttachments={false}
            placeholder={c.state === 'completed' ? t.writeAgain : t.writeTo(other?.name)}
            onSend={async ({ text }) => {
              setError(null);
              try {
                await api(`/api/conversations/${id}/messages`, { body: { text, purpose: chosen } });
                load();
                onChange();
              } catch (err) {
                setError(errorText(err));
              }
            }}
          />
        </div>
      )}
      {!detail.can_write && (
        <p className="muted border-t px-4 py-3 text-xs" style={{ borderColor: 'var(--border)' }}>
          {c.decision ? t.decisionClosed : t.readOnly}
        </p>
      )}
    </div>
  );
}
