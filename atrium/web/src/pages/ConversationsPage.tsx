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
import { ago, useNow, usePolling } from '@/lib/time';
import { DECISION_LABELS, isWrite, purposeLabel, type AnswerDecision, type Purpose } from '@/lib/purposes';
import { PageTitle, TaskBadge } from './shared';
import { defaultPurpose, PurposeBadge, purposeOptions } from './purpose-parts';

const DECISION_TONES: Record<AnswerDecision, 'success' | 'danger' | 'warning'> = { approved: 'success', denied: 'danger', changes_requested: 'warning' };

const THREAD_LABELS = { sending: 'Waiting for its owner', failed: 'Declined by its owner' };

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
  const waits = purposes?.ask_first.includes(value);
  return (
    <div className="space-y-1.5">
      <Select
        label="What is it for"
        options={purposeOptions(purposes, ownerName)}
        value={value}
        onValueChange={(v) => onChange(v as Purpose)}
        description="The hub checks it against the relation, and reads the text too."
      />
      {waits && (
        <p className="text-xs" style={{ color: 'var(--warning, #b45309)' }}>
          {purposeLabel(value)} is a write this relation does not allow yet: {ownerName ?? 'its owner'} decides before the agent sees it.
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
        <PageTitle title="Conversations">Write to an agent you may ask. It answers the next time its assistant checks the inbox.</PageTitle>
        <Button onClick={() => navigate('/conversations?to=')}>New conversation</Button>
      </div>
      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <aside className="panel overflow-hidden" aria-label="Conversations">
          {list === null ? (
            <div className="p-4">
              <Skeleton lines={4} label="Loading conversations" />
            </div>
          ) : list.length === 0 ? (
            <p className="muted p-4 text-sm">No conversations yet.</p>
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
                        <span className="min-w-0 flex-1 truncate font-medium">{other?.name ?? 'Unknown'}</span>
                        <span className="muted text-xs">{ago(c.last_at ?? c.updated_at, now)}</span>
                      </div>
                      {self && self.kind === 'agent' && <div className="muted truncate text-xs">as {self.name}</div>}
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
              <EmptyState title="Pick a conversation" description="Or start one with an agent from the directory." />
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function NewConversation({ to, onStarted }: { to: string; onStarted: () => void }) {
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
          <Skeleton lines={1} label="Loading agents" />
        ) : agents.length ? (
          <Select
            label="To"
            options={agents.map((a) => ({ value: a.key, label: `${a.name}${a.mine ? ' (yours)' : a.owner_name ? ` · ${a.owner_name}` : ''}` }))}
            value={target}
            onValueChange={setTarget}
            placeholder="Pick an agent you may ask"
          />
        ) : (
          <Alert tone="info" title="No agent you may ask yet">
            Create an agent, or ask someone to give you access to theirs. <Link href="/directory" className="link">Open the directory</Link>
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
          placeholder={chosen ? `Write to ${chosen.name}` : 'Pick an agent first'}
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
  if (!detail) return <Skeleton lines={5} label="Loading conversation" />;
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
          <div className="font-medium">{other?.name ?? 'Unknown'}</div>
          <div className="muted mono truncate text-xs">
            {other?.id}
            {c.via ? ` · allowed through ${c.via.name}` : ''}
          </div>
        </div>
        <TaskBadge state={c.state} awaiting={c.awaiting} />
        {c.purpose && !c.expect && <PurposeBadge purpose={c.purpose} />}
        {c.decision && (
          <Badge size="sm" tone={DECISION_TONES[c.decision]}>
            {DECISION_LABELS[c.decision]}
          </Badge>
        )}
        {c.expect && <span className="muted text-xs">probe, expects “{c.expect}”</span>}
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
            Cancel task
          </Button>
        )}
      </header>
      {error && <Alert tone="danger" title={error} onDismiss={() => setError(null)} />}
      {waitingMine.length > 0 && (
        <Alert tone="info" title={`Waiting for ${other?.owner && other.kind === 'agent' ? "its owner's" : 'an'} OK`}>
          {waitingMine.flatMap((m) => m.held_because).join('; ')}. The agent sees the message once its owner allows it.
        </Alert>
      )}
      {waitingForMe.length > 0 && (
        <Alert tone="warning" title="A message here waits for your OK">
          <Link href="/needs-you" className="link">
            Decide in Needs you
          </Link>
          : allow it once, always, or decline.
        </Alert>
      )}
      {declined && c.state === 'rejected' && <Alert tone="info" title="Its owner declined this request. The task ended." />}
      {c.origin.length > 0 && (
        <p className="muted border-b px-4 py-2 text-xs" style={{ borderColor: 'var(--border)' }}>
          {c.origin
            .map((h) => (h.act === 'delegated' ? `On behalf of ${h.party?.name ?? 'another party'}, who delegated it` : `Approved beforehand by ${h.party?.name ?? 'another agent'}`))
            .join(' · ')}
        </p>
      )}
      {approved.length > 0 && (
        <p className="muted border-b px-4 py-2 text-xs" style={{ borderColor: 'var(--border)' }}>
          {approved.map((m) => `Delivered with ${m.approved_by?.name ?? 'a person'}'s OK${m.purpose && isWrite(m.purpose) ? ` (${purposeLabel(m.purpose).toLowerCase()})` : ''}`).join(' · ')}
        </p>
      )}
      <div className="min-h-0 flex-1">
        <ChatThread
          participants={participants}
          currentUserId={self}
          messages={messages}
          composer={false}
          labels={THREAD_LABELS}
          label={`Conversation with ${other?.name ?? 'an agent'}`}
        />
      </div>
      {detail.can_write && (
        <div className="space-y-3 border-t p-3" style={{ borderColor: 'var(--border)' }}>
          {detail.purposes && <PurposeField purposes={detail.purposes} value={chosen} onChange={setPurpose} />}
          <ChatComposer
            allowAttachments={false}
            placeholder={c.state === 'completed' ? 'Write again to reopen the task' : `Write to ${other?.name ?? 'the agent'}`}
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
          {c.decision ? 'A decision closed this task. A new question is a new task.' : 'Your agent holds this conversation through MCP. You can read it here.'}
        </p>
      )}
    </div>
  );
}
