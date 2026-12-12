import { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/arc/button/button';
import { HoldToConfirm } from '@/components/arc/hold-to-confirm/hold-to-confirm';
import { Skeleton } from '@/components/arc/skeleton/skeleton';
import { Alert } from '@/components/arc/alert/alert';
import { Select } from '@/components/arc/select/select';
import { Input } from '@/components/arc/input/input';
import { Textarea } from '@/components/arc/textarea/textarea';
import { RadioCards } from '@/components/arc/radio-cards/radio-cards';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/arc/tabs/tabs';
import { Dialog, DialogContent } from '@/components/arc/dialog/dialog';
import { api, errorText, type AgentDetail, type Call, type Conversation, type Group, type PartyInfo, type ProposableKind, type Visibility } from '@/lib/api';
import { Link, navigate } from '@/lib/router';
import { ago, useNow, usePolling } from '@/lib/time';
import { useSession } from '@/lib/me';
import { CallsTable, PageTitle, PlatformBadge, RelationList, Secret, Section, SeenBadge, TaskBadge } from './shared';
import { AskPresetField, PurposeBadge, presetAsks } from './purpose-parts';
import { ActivityTab } from './ActivityTab';
import { WebhookSection } from './WebhookSection';

const reviewWords = (n: number) => (n === 0 ? 'none' : n === 1 ? '1 message' : `${n} messages`);

const VISIBILITY_OPTIONS: { value: Visibility; label: string; description: string }[] = [
  { value: 'private', label: 'Private', description: 'Only people and agents it has a relation with, and the groups you link it to, can see it.' },
  { value: 'unlisted', label: 'Unlisted', description: 'Not in search. Whoever knows its id can look it up and propose a relation.' },
  { value: 'listed', label: 'Listed', description: 'Anyone on this hub finds it in the directory and can propose a relation.' },
];

export function AgentPage({ id }: { id: string }) {
  const { refresh } = useSession();
  const [detail, setDetail] = useState<AgentDetail | null>(null);
  const [calls, setCalls] = useState<Call[]>([]);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [missing, setMissing] = useState(false);
  const [revealed, setRevealed] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [dialog, setDialog] = useState<'share' | 'connect' | null>(null);
  const now = useNow(5000);

  const load = useCallback(() => {
    api<AgentDetail>(`/api/agents/${id}`)
      .then(setDetail)
      .catch(() => setMissing(true));
    api<{ calls: Call[] }>(`/api/calls?agent_id=${encodeURIComponent(id)}&limit=200`)
      .then((r) => setCalls(r.calls))
      .catch(() => {});
    api<{ conversations: Conversation[] }>(`/api/conversations?agent=${encodeURIComponent(id)}`)
      .then((r) => setConversations(r.conversations))
      .catch(() => {});
  }, [id]);
  usePolling(load, 5000, [id]);
  const changed = () => {
    load();
    refresh();
  };

  if (missing) return <Alert tone="warning" title="This agent does not exist, or it is not yours." />;
  if (!detail) return <Skeleton lines={6} label="Loading agent" />;
  const { agent } = detail;
  const revoked = Boolean(agent.revoked_at);
  const canEdit = detail.mine && !revoked;
  const mine = new Set([agent.key]);
  // Who may ask whom comes from each relation's lists: in an authorizes, the to side asks.
  const usedBy = detail.relations.filter((r) => (r.to.key === agent.key && r.asks.from.length > 0) || (r.from.key === agent.key && r.asks.to.length > 0));
  const asks = detail.relations.filter((r) => (r.from.key === agent.key && r.asks.from.length > 0) || (r.to.key === agent.key && r.asks.to.length > 0));

  async function probe() {
    try {
      const r = await api<{ task_id: string; expect: string }>(`/api/agents/${id}/probe`, { body: {} });
      setNotice({ tone: 'success', text: `Probe sent. ${agent.name} should answer "${r.expect}" the next time it checks its inbox.` });
      load();
    } catch (err) {
      setNotice({ tone: 'danger', text: errorText(err) });
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1 space-y-2">
          <PageTitle title={agent.name} back={{ href: '/', label: 'My agents' }} />
          <div className="flex flex-wrap items-center gap-2">
            <PlatformBadge platform={agent.platform} />
            <SeenBadge lastSeen={agent.last_seen_at} revoked={agent.revoked_at} now={now} />
            <span className="muted mono">{agent.party}</span>
          </div>
          {!detail.mine && <p className="muted text-sm">Owned by {detail.owner?.name ?? 'nobody'}. You see it as an operator.</p>}
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => navigate(`/conversations?to=${encodeURIComponent(agent.key)}`)}>
              Write to it
            </Button>
            <Button variant="secondary" onClick={probe}>
              Send a probe
            </Button>
            <Button
              variant="secondary"
              onClick={async () => {
                const r = await api<{ connection_token: string }>(`/api/agents/${id}/token`, { body: {} });
                setRevealed(r.connection_token);
              }}
            >
              New token
            </Button>
            <HoldToConfirm
              label="Hold to revoke"
              confirmedLabel="Revoked"
              tone="danger"
              onConfirm={async () => {
                await api(`/api/agents/${id}/revoke`, { body: {} });
                changed();
              }}
            />
          </div>
        )}
      </div>

      {notice && <Alert tone={notice.tone} title={notice.text} onDismiss={() => setNotice(null)} />}
      {revealed && (
        <section className="panel space-y-3 p-6">
          <Secret label="New connection token" value={revealed} note="The old token stopped working. Update the connector. This is shown only now." />
          <Button size="sm" variant="ghost" onClick={() => setRevealed(null)}>
            Hide
          </Button>
        </section>
      )}

      <Tabs defaultValue="access">
        <TabsList aria-label="Agent sections">
          <TabsTrigger value="access">Access and connections</TabsTrigger>
          <TabsTrigger value="groups">Groups</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
          <TabsTrigger value="connect">Connect</TabsTrigger>
          <TabsTrigger value="calls">Calls</TabsTrigger>
        </TabsList>

        <TabsContent value="access" className="space-y-6 pt-6">
          <Section
            title="Who can use this agent"
            description="People, teams, organizations and agents that may ask it things. Each one is an Entente relation the other side accepted."
            action={
              canEdit && (
                <Button size="sm" onClick={() => setDialog('share')}>
                  Give access
                </Button>
              )
            }
          >
            <RelationList relations={usedBy} onChange={changed} mine={mine} empty="Nobody yet. Only you can write to it." />
          </Section>
          <Section
            title="What this agent can ask"
            description="Agents this one may send tasks to. talks_to relations show in both lists."
            action={
              canEdit && (
                <Button size="sm" variant="secondary" onClick={() => setDialog('connect')}>
                  Connect to an agent
                </Button>
              )
            }
          >
            <RelationList
              relations={asks}
              onChange={changed}
              mine={mine}
              empty="No connections yet. Your agent can also find agents and propose relations itself, with find_agents and propose_relation."
            />
          </Section>
          {detail.via_groups.length > 0 && (
            <Section title="Through its groups" description="Relations of the organizations and teams this agent belongs to. It holds them while it is a member.">
              <RelationList relations={detail.via_groups} onChange={changed} mine={mine} empty="" />
            </Section>
          )}
          <Section title="Public directory" description="Who can find this agent. Visibility decides who sees it, never what anyone may ask it.">
            <RadioCards
              layout="list"
              value={agent.public_visibility}
              disabled={!canEdit}
              onValueChange={async (v) => {
                await api(`/api/agents/${id}`, { method: 'PATCH', body: { public_visibility: v } });
                load();
              }}
              options={VISIBILITY_OPTIONS}
            />
          </Section>
          <Section
            title="First messages to someone new"
            description="Before your agent talks freely under a new relation, you see what it sends: its first messages there wait for you in Needs you, where you deliver them or trust it from then on."
          >
            <div className="w-full sm:w-72">
              <Select
                label="Review the first"
                value={agent.trust_review === null ? 'default' : String(agent.trust_review)}
                disabled={!canEdit}
                onValueChange={async (v) => {
                  await api(`/api/agents/${id}`, { method: 'PATCH', body: { trust_review: v === 'default' ? null : Number(v) } });
                  load();
                }}
                options={[
                  { value: 'default', label: `Atrium's default (${reviewWords(detail.trust_review_default)})` },
                  ...[1, 3, 5, 10].map((n) => ({ value: String(n), label: reviewWords(n) })),
                  { value: '0', label: 'None: never review' },
                ]}
              />
            </div>
            <p className="muted text-xs">Relations from before this setting existed are trusted already.</p>
          </Section>
        </TabsContent>

        <TabsContent value="groups" className="space-y-6 pt-6">
          <GroupsTab detail={detail} onChange={changed} canEdit={canEdit} />
        </TabsContent>

        <TabsContent value="activity" className="pt-6">
          <ActivityTab agentId={agent.id} />
        </TabsContent>

        <TabsContent value="connect" className="space-y-6 pt-6">
          <Section title="Connect" description="Add Atrium to the assistant as a remote MCP server. OAuth platforms open an Atrium page where you pick this agent.">
            <Secret label="MCP server URL" value={detail.mcp_url} />
            <p className="muted text-sm">
              In use:{' '}
              {detail.tokens
                .filter((t) => !t.revoked_at)
                .map((t) => `${t.kind === 'access' ? 'OAuth' : 'connection token'} ${t.prefix}…${t.last_used_at ? ` (used ${ago(t.last_used_at, now)})` : ''}`)
                .join(', ') || 'nothing yet'}
              . Inbox: {detail.inbox.unread} waiting.
            </p>
          </Section>
          <WebhookSection agentId={id} webhook={detail.webhook} canEdit={canEdit} onChange={load} />
          <Section title="Conversations" description="Tasks this agent sent or received, including probes.">
            {conversations.length ? (
              <ul className="space-y-2">
                {conversations.slice(0, 12).map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-2 text-sm">
                    <Link href={`/conversations/${c.id}`} className="link">
                      {c.direction === 'sent' ? `To ${c.to?.name ?? '?'}` : `From ${c.from?.name ?? '?'}`}
                    </Link>
                    <TaskBadge state={c.state} awaiting={c.awaiting} />
                    {c.purpose && !c.expect && <PurposeBadge purpose={c.purpose} />}
                    {c.expect && <span className="muted text-xs">probe, expects “{c.expect}”</span>}
                    <span className="muted min-w-0 flex-1 truncate">{c.last_text}</span>
                    <span className="muted text-xs">{ago(c.updated_at, now)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted text-sm">None yet. Send a probe to check the connection.</p>
            )}
          </Section>
        </TabsContent>

        <TabsContent value="calls" className="pt-6">
          <CallsTable calls={calls} />
        </TabsContent>
      </Tabs>

      {dialog && <RelationDialog mode={dialog} agent={detail} onClose={() => setDialog(null)} onDone={changed} />}
    </div>
  );
}

function GroupsTab({ detail, onChange, canEdit }: { detail: AgentDetail; onChange: () => void; canEdit: boolean }) {
  const [groups, setGroups] = useState<Group[]>([]);
  const [choice, setChoice] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<{ groups: Group[] }>('/api/groups')
      .then((r) => setGroups(r.groups))
      .catch(() => {});
  }, []);
  const linked = new Set(detail.memberships.filter((m) => m.state === 'active' || m.state === 'proposed').map((m) => m.to.key));
  const options = groups.filter((g) => !linked.has(g.key)).map((g) => ({ value: g.id, label: `${g.name} (${g.kind === 'org' ? 'organization' : 'team'})` }));

  return (
    <Section
      title="Organizations and teams"
      description="Linking the agent to a group lists it in the group's space and lets it hold what the group holds. A member's link waits for an admin."
    >
      <RelationList relations={detail.memberships} onChange={onChange} mine={new Set([detail.agent.key])} empty="Not in any group." />
      {canEdit &&
        (options.length ? (
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-64 flex-1">
              <Select label="Link to" options={options} value={choice} onValueChange={setChoice} placeholder="Pick one of your groups" />
            </div>
            <Button
              disabled={!choice}
              onClick={async () => {
                setError(null);
                try {
                  await api(`/api/groups/${choice}/agents`, { body: { agent_id: detail.agent.id } });
                  setChoice('');
                  onChange();
                } catch (err) {
                  setError(errorText(err));
                }
              }}
            >
              Link
            </Button>
          </div>
        ) : (
          <p className="muted text-sm">
            {groups.length ? 'Linked to all your groups.' : 'You are in no organization yet. '}
            {!groups.length && (
              <Link href="/groups" className="link">
                Create one
              </Link>
            )}
          </p>
        ))}
      {error && <Alert tone="danger" title={error} />}
    </Section>
  );
}

interface Targets {
  people: PartyInfo[];
  groups: Group[];
  agents: PartyInfo[];
}

/** Kinds whose terms list what may be asked; the others carry one fixed purpose. */
const LISTED: ProposableKind[] = ['consults', 'talks_to', 'delegates'];

/**
 * Proposes a relation for this agent. "share": someone gets to ask it.
 * "connect": it gets to ask another agent. The other side accepts in Needs you,
 * unless the person runs both sides.
 */
function RelationDialog({ mode, agent, onClose, onDone }: { mode: 'share' | 'connect'; agent: AgentDetail; onClose: () => void; onDone: () => void }) {
  const [targets, setTargets] = useState<Targets | null>(null);
  const [who, setWho] = useState<'person' | 'email' | 'group' | 'agent'>(mode === 'share' ? 'group' : 'agent');
  const [target, setTarget] = useState('');
  const [email, setEmail] = useState('');
  const [kind, setKind] = useState<ProposableKind>(mode === 'share' ? 'consults' : 'talks_to');
  const [note, setNote] = useState('');
  const [preset, setPreset] = useState('everyday');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);

  useEffect(() => {
    api<Targets>('/api/share-targets')
      .then(setTargets)
      .catch(() => {});
  }, []);

  const options = useMemo(() => {
    if (!targets) return [];
    if (who === 'person') return targets.people.map((p) => ({ value: p.key, label: `${p.name} · ${p.id}` }));
    if (who === 'group') return targets.groups.map((g) => ({ value: g.key, label: `${g.name} (${g.kind === 'org' ? 'organization' : 'team'})` }));
    if (who === 'agent') return targets.agents.filter((a) => a.key !== agent.agent.key).map((a) => ({ value: a.key, label: `${a.name} · ${a.id}` }));
    return [];
  }, [targets, who, agent.agent.key]);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const other = who === 'email' ? email.trim() : target;
      const chosen: ProposableKind = mode === 'share' && who !== 'agent' ? 'consults' : kind;
      const may_ask = LISTED.includes(chosen) ? presetAsks(preset) : undefined;
      // In an authorizes, the side that asks before acting is the to side.
      const asker = mode === 'share' ? other : agent.agent.key;
      const asked = mode === 'share' ? agent.agent.key : other;
      const [from, to] = chosen === 'authorizes' ? [asked, asker] : [asker, asked];
      const body = { kind: chosen, from, to, note: note || undefined, may_ask };
      const r = await api<{ relation: { state: string } }>('/api/relations', { body });
      onDone();
      setResult(r.relation.state === 'active' ? 'Done. It is active now.' : 'Proposed. It becomes active when the other side accepts in Needs you.');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const ready = who === 'email' ? /\S+@\S+\.\S+/.test(email) : !!target;
  const title = mode === 'share' ? `Give access to ${agent.agent.name}` : `Connect ${agent.agent.name} to an agent`;

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={title}
        description={
          mode === 'share'
            ? 'They will be able to ask it things (a consults relation). A group gives access to every member, people and agents, while they are members.'
            : 'Your agent will be able to send it tasks. talks_to lets both sides ask each other.'
        }
      >
        {result ? (
          <div className="space-y-4">
            <Alert tone="success" title={result} />
            <Button onClick={onClose}>Close</Button>
          </div>
        ) : (
          <div className="space-y-4">
            {mode === 'share' && (
              <RadioCards
                layout="grid"
                minColumnWidth={140}
                value={who}
                onValueChange={(v) => {
                  setWho(v as typeof who);
                  setTarget('');
                }}
                options={[
                  { value: 'group', label: 'A group', description: 'Team or organization' },
                  { value: 'person', label: 'A person', description: 'From your groups' },
                  { value: 'email', label: 'Someone by e-mail', description: 'Who has an account' },
                  { value: 'agent', label: 'An agent', description: 'One you can see' },
                ]}
              />
            )}
            {who === 'email' ? (
              <Input label="E-mail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} description="They must have signed in to Atrium once." />
            ) : !targets ? (
              <Skeleton lines={1} label="Loading" />
            ) : options.length ? (
              <Select label={who === 'group' ? 'Group' : who === 'person' ? 'Person' : 'Agent'} options={options} value={target} onValueChange={setTarget} placeholder="Pick one" />
            ) : (
              <p className="muted text-sm">
                {who === 'group'
                  ? 'You are in no organization or team yet.'
                  : who === 'person'
                    ? 'Nobody shares a group with you yet. Use an e-mail instead.'
                    : 'No other agent is visible to you. Agents become visible when they are listed, share a group with you, or have a relation with you.'}
              </p>
            )}
            {(mode === 'connect' || who === 'agent') && (
              <RadioCards
                layout="grid"
                value={kind}
                onValueChange={(v) => setKind(v as typeof kind)}
                options={
                  mode === 'connect'
                    ? [
                        { value: 'talks_to', label: 'Talk both ways', description: 'talks_to: each can ask the other' },
                        { value: 'consults', label: 'Only mine asks', description: 'consults: your agent asks it' },
                        { value: 'delegates', label: 'Mine delegates to it', description: 'delegates: it takes tasks from yours and acts on its behalf' },
                        { value: 'informs', label: 'Mine keeps it posted', description: 'informs: updates that take no answer' },
                        { value: 'reviews', label: 'It reviews mine', description: 'reviews: yours hands in work, it approves or asks for changes' },
                        { value: 'authorizes', label: 'Mine asks it first', description: 'authorizes: it approves or denies what yours is about to do' },
                      ]
                    : [
                        { value: 'consults', label: 'They ask mine', description: 'consults: their agent asks yours' },
                        { value: 'talks_to', label: 'Both ways', description: 'talks_to: each can ask the other' },
                        { value: 'delegates', label: 'They delegate to mine', description: 'delegates: yours takes their tasks and acts on their behalf' },
                        { value: 'informs', label: 'They keep mine posted', description: 'informs: updates that take no answer' },
                        { value: 'reviews', label: 'Mine reviews theirs', description: 'reviews: theirs hands in work, yours approves or asks for changes' },
                        { value: 'authorizes', label: 'Theirs asks mine first', description: 'authorizes: yours approves or denies what theirs is about to do' },
                      ]
                }
              />
            )}
            {(LISTED.includes(kind) || (mode === 'share' && who !== 'agent')) && (
              <AskPresetField value={preset} onChange={setPreset} receiver={mode === 'share' ? 'you' : 'its owner'} />
            )}
            <Textarea label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} description="Why, for whoever accepts it." />
            {error && <Alert tone="danger" title={error} />}
            <div className="flex gap-2">
              <Button loading={busy} disabled={!ready} onClick={submit}>
                {mode === 'share' ? 'Give access' : 'Propose'}
              </Button>
              <Button variant="ghost" onClick={onClose}>
                Cancel
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
