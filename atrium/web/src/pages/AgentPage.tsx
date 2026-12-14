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
import { useT } from '@/lib/i18n';
import { Link, navigate } from '@/lib/router';
import { ago, useNow, usePolling } from '@/lib/time';
import { useSession } from '@/lib/me';
import { useTrail } from '@/lib/trail';
import { CallsTable, PageTitle, PlatformBadge, RelationList, Secret, Section, SeenBadge, TaskBadge } from './shared';
import { AskPresetField, PurposeBadge, presetAsks } from './purpose-parts';
import { ActivityTab } from './ActivityTab';
import { A2aSection } from './A2aSection';
import { WebhookSection } from './WebhookSection';

const VISIBILITIES: Visibility[] = ['private', 'unlisted', 'listed'];

export function AgentPage({ id }: { id: string }) {
  const { common: tc, agents: t, shell } = useT();
  const tp = t.agentPage;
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
  useTrail(detail ? [{ label: shell.nav.myAgents, href: '/' }, { label: detail.agent.name }] : null);
  const changed = () => {
    load();
    refresh();
  };

  if (missing) return <Alert tone="warning" title={tp.missing} />;
  if (!detail) return <Skeleton lines={6} label={tp.loading} />;
  const { agent } = detail;
  const revoked = Boolean(agent.revoked_at);
  const canEdit = detail.mine && !revoked;
  // An A2A agent is reached through its endpoint first; any other agent may have one too.
  const a2aFirst = agent.platform === 'a2a' || !!detail.endpoint;
  const a2a = <A2aSection agentId={id} endpoint={detail.endpoint} canEdit={canEdit} onChange={load} />;
  const mine = new Set([agent.key]);
  // Who may ask whom comes from each relation's lists: in an authorizes, the to side asks.
  const usedBy = detail.relations.filter((r) => (r.to.key === agent.key && r.asks.from.length > 0) || (r.from.key === agent.key && r.asks.to.length > 0));
  const asks = detail.relations.filter((r) => (r.from.key === agent.key && r.asks.from.length > 0) || (r.to.key === agent.key && r.asks.to.length > 0));

  async function probe() {
    try {
      const r = await api<{ task_id: string; expect: string }>(`/api/agents/${id}/probe`, { body: {} });
      setNotice({ tone: 'success', text: tp.probeSent(agent.name, r.expect) });
      load();
    } catch (err) {
      setNotice({ tone: 'danger', text: errorText(err) });
    }
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-start gap-4">
        <div className="min-w-0 flex-1 space-y-2">
          <PageTitle title={agent.name} />
          <div className="flex flex-wrap items-center gap-2">
            <PlatformBadge platform={agent.platform} />
            <SeenBadge lastSeen={agent.last_seen_at} revoked={agent.revoked_at} now={now} />
            <span className="muted mono">{agent.party}</span>
          </div>
          {!detail.mine && <p className="muted text-sm">{tp.ownedBy(detail.owner?.name ?? null)}</p>}
        </div>
        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <Button variant="secondary" onClick={() => navigate(`/conversations?to=${encodeURIComponent(agent.key)}`)}>
              {tp.writeToIt}
            </Button>
            <Button variant="secondary" onClick={probe}>
              {tp.sendProbe}
            </Button>
            <Button
              variant="secondary"
              onClick={async () => {
                const r = await api<{ connection_token: string }>(`/api/agents/${id}/token`, { body: {} });
                setRevealed(r.connection_token);
              }}
            >
              {tp.newToken}
            </Button>
            <HoldToConfirm
              label={tp.holdToRevoke}
              confirmedLabel={tp.revoked}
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
          <Secret label={tp.newConnectionToken} value={revealed} note={tp.newTokenNote} />
          <Button size="sm" variant="ghost" onClick={() => setRevealed(null)}>
            {tc.actions.hide}
          </Button>
        </section>
      )}

      <Tabs defaultValue={firstTab()}>
        <TabsList aria-label={tp.tabs.label}>
          <TabsTrigger value="access">{tp.tabs.access}</TabsTrigger>
          <TabsTrigger value="groups">{tp.tabs.groups}</TabsTrigger>
          <TabsTrigger value="activity">{tp.tabs.activity}</TabsTrigger>
          <TabsTrigger value="connect">{tp.tabs.connect}</TabsTrigger>
          <TabsTrigger value="calls">{tp.tabs.calls}</TabsTrigger>
        </TabsList>

        <TabsContent value="access" className="space-y-6 pt-6">
          <Section
            title={tp.usedBy.title}
            description={tp.usedBy.description}
            action={
              canEdit && (
                <Button size="sm" onClick={() => setDialog('share')}>
                  {tp.giveAccess}
                </Button>
              )
            }
          >
            <RelationList relations={usedBy} onChange={changed} mine={mine} empty={tp.usedBy.empty} />
          </Section>
          <Section
            title={tp.asks.title}
            description={tp.asks.description}
            action={
              canEdit && (
                <Button size="sm" variant="secondary" onClick={() => setDialog('connect')}>
                  {tp.connectToAgent}
                </Button>
              )
            }
          >
            <RelationList
              relations={asks}
              onChange={changed}
              mine={mine}
              empty={tp.asks.empty}
            />
          </Section>
          {detail.via_groups.length > 0 && (
            <Section title={tp.viaGroups.title} description={tp.viaGroups.description}>
              <RelationList relations={detail.via_groups} onChange={changed} mine={mine} empty="" />
            </Section>
          )}
          <Section title={tp.directory.title} description={tp.directory.description}>
            <RadioCards
              layout="list"
              value={agent.public_visibility}
              disabled={!canEdit}
              onValueChange={async (v) => {
                await api(`/api/agents/${id}`, { method: 'PATCH', body: { public_visibility: v } });
                load();
              }}
              options={VISIBILITIES.map((value) => ({ value, ...tp.visibilityOptions[value] }))}
            />
          </Section>
          <Section title={tp.firstMessages.title} description={tp.firstMessages.description}>
            <div className="w-full sm:w-72">
              <Select
                label={tp.firstMessages.reviewFirst}
                value={agent.trust_review === null ? 'default' : String(agent.trust_review)}
                disabled={!canEdit}
                onValueChange={async (v) => {
                  await api(`/api/agents/${id}`, { method: 'PATCH', body: { trust_review: v === 'default' ? null : Number(v) } });
                  load();
                }}
                options={[
                  { value: 'default', label: tp.firstMessages.atriumDefault(tp.firstMessages.count(detail.trust_review_default)) },
                  ...[1, 3, 5, 10].map((n) => ({ value: String(n), label: tp.firstMessages.count(n) })),
                  { value: '0', label: tp.firstMessages.never },
                ]}
              />
            </div>
            <p className="muted text-xs">{tp.firstMessages.note}</p>
          </Section>
        </TabsContent>

        <TabsContent value="groups" className="space-y-6 pt-6">
          <GroupsTab detail={detail} onChange={changed} canEdit={canEdit} />
        </TabsContent>

        <TabsContent value="activity" className="pt-6">
          <ActivityTab agentId={agent.id} />
        </TabsContent>

        <TabsContent value="connect" className="space-y-6 pt-6">
          {a2aFirst && a2a}
          <Section title={tp.connect.title} description={tp.connect.description}>
            <Secret label={t.mcpServerUrl} value={detail.mcp_url} />
            <p className="muted text-sm">
              {tp.connect.inUse(
                detail.tokens
                  .filter((k) => !k.revoked_at)
                  .map((k) => tp.connect.token(k.kind === 'access', k.prefix, k.last_used_at ? ago(k.last_used_at, now) : null))
                  .join(', ') || tp.connect.nothingYet,
                detail.inbox.unread,
              )}
            </p>
          </Section>
          <Section title={tp.reachedOverA2a.title} description={tp.reachedOverA2a.description}>
            <Secret label={tp.reachedOverA2a.card} value={detail.a2a.card_url} />
            <Secret label={tp.reachedOverA2a.endpoint} value={detail.a2a.url} />
            {agent.public_visibility === 'private' && <p className="muted text-xs">{tp.reachedOverA2a.privateNote}</p>}
          </Section>
          <WebhookSection agentId={id} webhook={detail.webhook} canEdit={canEdit} onChange={load} />
          {!a2aFirst && a2a}
          <Section title={tp.conversations.title} description={tp.conversations.description}>
            {conversations.length ? (
              <ul className="space-y-2">
                {conversations.slice(0, 12).map((c) => (
                  <li key={c.id} className="flex flex-wrap items-center gap-2 text-sm">
                    <Link href={`/conversations/${c.id}`} className="link">
                      {c.direction === 'sent' ? tp.conversations.to(c.to?.name ?? '?') : tp.conversations.from(c.from?.name ?? '?')}
                    </Link>
                    <TaskBadge state={c.state} awaiting={c.awaiting} />
                    {c.purpose && !c.expect && <PurposeBadge purpose={c.purpose} />}
                    {c.expect && <span className="muted text-xs">{tp.conversations.probe(c.expect)}</span>}
                    <span className="muted min-w-0 flex-1 truncate">{c.last_text}</span>
                    <span className="muted text-xs">{ago(c.updated_at, now)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="muted text-sm">{tp.conversations.empty}</p>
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
  const { agents } = useT();
  const t = agents.groupsTab;
  const [groups, setGroups] = useState<Group[]>([]);
  const [choice, setChoice] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    api<{ groups: Group[] }>('/api/groups')
      .then((r) => setGroups(r.groups))
      .catch(() => {});
  }, []);
  const linked = new Set(detail.memberships.filter((m) => m.state === 'active' || m.state === 'proposed').map((m) => m.to.key));
  const options = groups.filter((g) => !linked.has(g.key)).map((g) => ({ value: g.id, label: agents.groupOption(g.name, g.kind === 'org') }));

  return (
    <Section title={t.title} description={t.description}>
      <RelationList relations={detail.memberships} onChange={onChange} mine={new Set([detail.agent.key])} empty={t.empty} />
      {canEdit &&
        (options.length ? (
          <div className="flex flex-wrap items-end gap-3">
            <div className="min-w-64 flex-1">
              <Select label={t.linkTo} options={options} value={choice} onValueChange={setChoice} placeholder={t.placeholder} />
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
              {t.link}
            </Button>
          </div>
        ) : (
          <p className="muted text-sm">
            {groups.length ? t.linkedToAll : t.noOrganization}
            {!groups.length && (
              <Link href="/groups" className="link">
                {t.createOne}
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
  const { common: tc, agents } = useT();
  const t = agents.relationDialog;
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
    if (who === 'group') return targets.groups.map((g) => ({ value: g.key, label: agents.groupOption(g.name, g.kind === 'org') }));
    if (who === 'agent') return targets.agents.filter((a) => a.key !== agent.agent.key).map((a) => ({ value: a.key, label: `${a.name} · ${a.id}` }));
    return [];
  }, [targets, who, agent.agent.key, agents]);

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
      setResult(r.relation.state === 'active' ? t.active : t.proposed);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const ready = who === 'email' ? /\S+@\S+\.\S+/.test(email) : !!target;
  const title = mode === 'share' ? t.shareTitle(agent.agent.name) : t.connectTitle(agent.agent.name);
  const kinds = mode === 'connect' ? t.connectKinds : t.shareKinds;
  const kindOrder: ProposableKind[] =
    mode === 'connect' ? ['talks_to', 'consults', 'delegates', 'informs', 'reviews', 'authorizes'] : ['consults', 'talks_to', 'delegates', 'informs', 'reviews', 'authorizes'];

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={title}
        description={mode === 'share' ? t.shareDescription : t.connectDescription}
      >
        {result ? (
          <div className="space-y-4">
            <Alert tone="success" title={result} />
            <Button onClick={onClose}>{tc.actions.close}</Button>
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
                options={(['group', 'person', 'email', 'agent'] as const).map((value) => ({ value, ...t.who[value] }))}
              />
            )}
            {who === 'email' ? (
              <Input label={t.email} type="email" value={email} onChange={(e) => setEmail(e.target.value)} description={t.emailDescription} />
            ) : !targets ? (
              <Skeleton lines={1} label={t.loading} />
            ) : options.length ? (
              <Select label={t.targetLabels[who]} options={options} value={target} onValueChange={setTarget} placeholder={t.pickOne} />
            ) : (
              <p className="muted text-sm">{t.noTargets[who]}</p>
            )}
            {(mode === 'connect' || who === 'agent') && (
              <RadioCards
                layout="grid"
                value={kind}
                onValueChange={(v) => setKind(v as typeof kind)}
                options={kindOrder.map((value) => ({ value, ...kinds[value] }))}
              />
            )}
            {(LISTED.includes(kind) || (mode === 'share' && who !== 'agent')) && (
              <AskPresetField value={preset} onChange={setPreset} receiver={mode === 'share' ? t.receiverYou : t.receiverOwner} />
            )}
            <Textarea label={t.note} value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} description={t.noteDescription} />
            {error && <Alert tone="danger" title={error} />}
            <div className="flex gap-2">
              <Button loading={busy} disabled={!ready} onClick={submit}>
                {mode === 'share' ? agents.agentPage.giveAccess : t.propose}
              </Button>
              <Button variant="ghost" onClick={onClose}>
                {tc.actions.cancel}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

const TABS = ['access', 'groups', 'activity', 'connect', 'calls'];

/** The tab a link asks for (?tab=connect), or the first one. */
function firstTab(): string {
  const asked = new URLSearchParams(window.location.search).get('tab');
  return asked && TABS.includes(asked) ? asked : 'access';
}
