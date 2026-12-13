import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Users } from 'lucide-react';
import { Input } from '@/components/arc/input/input';
import { Select } from '@/components/arc/select/select';
import { Button } from '@/components/arc/button/button';
import { Alert } from '@/components/arc/alert/alert';
import { Badge } from '@/components/arc/badge/badge';
import { Skeleton } from '@/components/arc/skeleton/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/arc/tabs/tabs';
import { api, errorText, type AgentSummary, type Group, type GroupDetail, type Member, type Role } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { useSession } from '@/lib/me';
import { Link } from '@/lib/router';
import { usePolling } from '@/lib/time';
import { useTrail } from '@/lib/trail';
import { PageTitle, PartyChip, RelationList, Secret, Section, StateBadge } from './shared';
import { OrgProfileTab } from './OrgProfile';

/** Roles in the order a role picker lists them. */
const ROLES: Role[] = ['member', 'admin', 'owner'];

export function GroupPage({ id }: { id: string }) {
  const t = useT();
  const w = t.groups.groupPage;
  const { me, refresh } = useSession();
  const [detail, setDetail] = useState<GroupDetail | null>(null);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api<GroupDetail>(`/api/groups/${id}`)
      .then(setDetail)
      .catch(() => setMissing(true));
  }, [id]);
  usePolling(load, 8000, [id]);
  // A team sits under its organization, so the trail passes through it on the way back.
  useTrail(
    detail
      ? [
          { label: t.shell.nav.organizations, href: '/groups' },
          ...(detail.group.kind === 'team' && detail.org ? [{ label: detail.org.name, href: `/groups/${detail.org.id}` }] : []),
          { label: detail.group.name },
        ]
      : null,
  );

  const run = async (fn: () => Promise<unknown>) => {
    setError(null);
    try {
      await fn();
      load();
      refresh();
    } catch (err) {
      setError(errorText(err));
    }
  };

  if (missing) return <Alert tone="warning" title={w.missing} />;
  if (!detail) return <Skeleton lines={6} label={w.loading} />;
  const { group, role } = detail;
  const admin = role === 'owner' || role === 'admin';
  const people = detail.members.filter((m) => m.party.kind === 'person');
  const agents = detail.members.filter((m) => m.party.kind === 'agent');
  const kind = group.kind;

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <PageTitle title={group.name} />
        <div className="flex flex-wrap items-center gap-2">
          <Badge size="sm" color={group.kind === 'org' ? 'violet' : 'teal'}>
            {t.common.kinds[group.kind]}
          </Badge>
          <Badge size="sm">{w.youAre(role)}</Badge>
          {group.kind === 'org' && group.public_visibility === 'listed' && (
            <Badge size="sm" tone="success" dot>
              {w.listedInDirectory}
            </Badge>
          )}
          <span className="muted mono">{group.party}</span>
        </div>
      </div>

      {error && <Alert tone="danger" title={error} onDismiss={() => setError(null)} />}

      <Tabs defaultValue="members">
        <TabsList aria-label={w.sections}>
          <TabsTrigger value="members">{w.tabs.people}</TabsTrigger>
          <TabsTrigger value="agents">{w.tabs.agents}</TabsTrigger>
          {group.kind === 'org' && <TabsTrigger value="teams">{w.tabs.teams}</TabsTrigger>}
          {group.kind === 'org' && <TabsTrigger value="profile">{w.tabs.profile}</TabsTrigger>}
          <TabsTrigger value="access">{w.tabs.access}</TabsTrigger>
        </TabsList>

        <TabsContent value="members" className="space-y-6 pt-6">
          <Section title={w.peopleTitle} description={w.peopleDescription(kind)}>
            <MemberList members={people} admin={admin} owner={role === 'owner'} self={me.user.key} run={run} />
          </Section>
          {admin && <AddPeople groupId={group.id} kind={kind} owner={role === 'owner'} onChange={load} needsOrg={group.kind === 'team'} />}
        </TabsContent>

        <TabsContent value="agents" className="space-y-6 pt-6">
          <Section title={w.agentsTitle} description={w.agentsDescription(kind)}>
            <MemberList members={agents} admin={admin} owner={role === 'owner'} self={me.user.key} run={run} />
            <LinkAgent groupId={group.id} linked={new Set(agents.map((a) => a.party.key))} run={run} />
          </Section>
        </TabsContent>

        {group.kind === 'org' && (
          <TabsContent value="teams" className="space-y-6 pt-6">
            <Section title={w.teamsTitle} description={w.teamsDescription}>
              {detail.teams.length ? (
                <ul className="space-y-2">
                  {detail.teams.map((team) => (
                    <li key={team.id} className="flex items-center gap-2">
                      <Users size={14} strokeWidth={1.75} aria-hidden="true" />
                      <Link href={`/groups/${team.id}`} className="link font-medium">
                        {team.name}
                      </Link>
                      <span className="muted mono text-xs">{team.party}</span>
                      {team.member && (
                        <Badge size="sm" tone="success">
                          {w.memberBadge}
                        </Badge>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted text-sm">{w.noTeams}</p>
              )}
              {admin && <NewTeam orgId={group.id} run={run} />}
            </Section>
          </TabsContent>
        )}

        {group.kind === 'org' && detail.profile && (
          <TabsContent value="profile" className="pt-6">
            <OrgProfileTab key={group.id} group={group} profile={detail.profile} role={role} onSaved={() => {
                load();
                refresh();
              }} />
          </TabsContent>
        )}

        <TabsContent value="access" className="space-y-6 pt-6">
          <Section title={w.holdsTitle(kind)} description={w.holdsDescription(kind)}>
            <RelationList relations={detail.relations} onChange={load} empty={w.holdsEmpty(kind)} />
          </Section>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function MemberList({ members, admin, owner, self, run }: { members: Member[]; admin: boolean; owner: boolean; self: string; run: (fn: () => Promise<unknown>) => void }) {
  const t = useT();
  const w = t.groups.memberList;
  const roleOptions = ROLES.map((value) => ({ value, label: t.groups.roleOptions[value] }));
  if (!members.length) return <p className="muted text-sm">{w.nobody}</p>;
  return (
    <ul className="divide-y" style={{ borderColor: 'var(--border)' }}>
      {members.map((m) => {
        const mine = m.party.key === self || m.party.owner === self;
        const act = (action: string) => run(() => api(`/api/relations/${m.membership}/${action}`, { body: {} }));
        return (
          <li key={m.membership} className="flex flex-wrap items-center gap-3 py-3" style={{ borderColor: 'var(--border)' }}>
            <div className="min-w-0 flex-1">
              <PartyChip party={m.party} href={m.party.kind === 'agent' && m.party.owner === self ? `/agents/${m.party.key.split(':')[1]}` : undefined} />
              {m.party.kind === 'agent' && m.party.owner && <span className="muted ml-9 block text-xs">{m.party.owner === self ? w.yourAgent : w.memberAgent}</span>}
            </div>
            {m.state !== 'active' && <StateBadge state={m.state} />}
            {m.state === 'proposed' && <span className="muted text-xs">{m.proposed_by === 'group' ? w.invited : w.askedToJoin}</span>}
            {m.party.kind === 'person' && m.state === 'active' && admin && owner ? (
              <div className="w-36">
                <Select label={t.groups.role} options={roleOptions} value={m.role ?? 'member'} onValueChange={(role) => run(() => api(`/api/memberships/${m.membership}`, { method: 'PATCH', body: { role } }))} />
              </div>
            ) : (
              m.role && <Badge size="sm">{t.common.roles[m.role]}</Badge>
            )}
            <div className="flex gap-2">
              {m.state === 'proposed' && m.proposed_by === 'member' && admin && (
                <>
                  <Button size="sm" onClick={() => act('accept')}>
                    {t.common.relationActions.accept}
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => act('reject')}>
                    {t.common.relationActions.reject}
                  </Button>
                </>
              )}
              {m.state === 'proposed' && ((m.proposed_by === 'group' && admin) || (m.proposed_by === 'member' && mine)) && (
                <Button size="sm" variant="secondary" onClick={() => act('withdraw')}>
                  {t.common.relationActions.withdraw}
                </Button>
              )}
              {m.state === 'active' && (admin || mine) && (
                <Button size="sm" variant={mine && m.party.key === self ? 'secondary' : 'danger'} onClick={() => act('revoke')}>
                  {m.party.key === self ? w.leave : t.common.actions.remove}
                </Button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function AddPeople({ groupId, kind, owner, onChange, needsOrg }: { groupId: string; kind: Group['kind']; owner: boolean; onChange: () => void; needsOrg: boolean }) {
  const t = useT();
  const w = t.groups.addPeople;
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('member');
  const [inviteRole, setInviteRole] = useState<Role>('member');
  const [invite, setInvite] = useState<string | null>(null);
  const [busy, setBusy] = useState<'email' | 'link' | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const roles = (owner ? ROLES : ROLES.filter((r) => r === 'member')).map((value) => ({ value, label: t.groups.roleOptions[value] }));

  async function byEmail(e: FormEvent) {
    e.preventDefault();
    setBusy('email');
    setMessage(null);
    try {
      await api(`/api/groups/${groupId}/members`, { body: { email, role } });
      setMessage({ tone: 'success', text: w.invited });
      setEmail('');
      onChange();
    } catch (err) {
      setMessage({ tone: 'danger', text: errorText(err) });
    } finally {
      setBusy(null);
    }
  }

  async function link() {
    setBusy('link');
    setMessage(null);
    try {
      const r = await api<{ url: string }>(`/api/groups/${groupId}/invites`, { body: { role: inviteRole } });
      setInvite(r.url);
    } catch (err) {
      setMessage({ tone: 'danger', text: errorText(err) });
    } finally {
      setBusy(null);
    }
  }

  return (
    <Section title={w.title} description={needsOrg ? w.teamsOnlyMembers : undefined}>
      <form onSubmit={byEmail} className="grid gap-3 md:grid-cols-[1fr_160px_auto] md:items-end">
        <Input label={w.email} type="email" value={email} onChange={(e) => setEmail(e.target.value)} description={w.emailDescription} required />
        <Select label={t.groups.role} options={roles} value={role} onValueChange={(v) => setRole(v as Role)} />
        <Button type="submit" loading={busy === 'email'} disabled={!email.includes('@')}>
          {w.invite}
        </Button>
      </form>
      <div className="grid gap-3 border-t pt-4 md:grid-cols-[1fr_160px_auto] md:items-end" style={{ borderColor: 'var(--border)' }}>
        <div className="text-sm">
          <div className="font-medium">{w.linkTitle}</div>
          <p className="muted">{w.linkDescription(kind)}</p>
        </div>
        <Select label={t.groups.role} options={roles} value={inviteRole} onValueChange={(v) => setInviteRole(v as Role)} />
        <Button variant="secondary" loading={busy === 'link'} onClick={link}>
          {w.makeLink}
        </Button>
      </div>
      {invite && <Secret label={w.linkTitle} value={invite} note={w.linkNote} />}
      {message && <Alert tone={message.tone} title={message.text} />}
    </Section>
  );
}

function LinkAgent({ groupId, linked, run }: { groupId: string; linked: Set<string>; run: (fn: () => Promise<unknown>) => void }) {
  const w = useT().groups.linkAgent;
  const [agents, setAgents] = useState<AgentSummary[]>([]);
  const [choice, setChoice] = useState('');
  useEffect(() => {
    api<{ agents: AgentSummary[] }>('/api/agents')
      .then((r) => setAgents(r.agents.filter((a) => !a.revoked_at)))
      .catch(() => {});
  }, []);
  const options = agents.filter((a) => !linked.has(a.key)).map((a) => ({ value: a.id, label: a.name }));
  if (!options.length) return null;
  return (
    <div className="flex flex-wrap items-end gap-3 border-t pt-4" style={{ borderColor: 'var(--border)' }}>
      <div className="min-w-64 flex-1">
        <Select label={w.label} options={options} value={choice} onValueChange={setChoice} placeholder={w.placeholder} />
      </div>
      <Button
        disabled={!choice}
        onClick={() =>
          run(async () => {
            await api(`/api/groups/${groupId}/agents`, { body: { agent_id: choice } });
            setChoice('');
          })
        }
      >
        {w.link}
      </Button>
    </div>
  );
}

function NewTeam({ orgId, run }: { orgId: string; run: (fn: () => Promise<unknown>) => void }) {
  const w = useT().groups.newTeam;
  const [name, setName] = useState('');
  return (
    <form
      className="flex flex-wrap items-end gap-3 border-t pt-4"
      style={{ borderColor: 'var(--border)' }}
      onSubmit={(e) => {
        e.preventDefault();
        run(async () => {
          await api(`/api/groups/${orgId}/teams`, { body: { name } });
          setName('');
        });
      }}
    >
      <div className="min-w-64 flex-1">
        <Input label={w.label} placeholder={w.placeholder} value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required />
      </div>
      <Button type="submit" disabled={!name.trim()}>
        {w.create}
      </Button>
    </form>
  );
}
