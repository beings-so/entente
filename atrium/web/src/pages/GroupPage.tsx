import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Users } from 'lucide-react';
import { Input } from '@/components/arc/input/input';
import { Select } from '@/components/arc/select/select';
import { Button } from '@/components/arc/button/button';
import { Alert } from '@/components/arc/alert/alert';
import { Badge } from '@/components/arc/badge/badge';
import { Skeleton } from '@/components/arc/skeleton/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/arc/tabs/tabs';
import { api, errorText, type AgentSummary, type GroupDetail, type Member, type Role } from '@/lib/api';
import { useSession } from '@/lib/me';
import { Link } from '@/lib/router';
import { usePolling } from '@/lib/time';
import { PageTitle, PartyChip, RelationList, Secret, Section, StateBadge } from './shared';
import { OrgProfileTab } from './OrgProfile';

const ROLE_OPTIONS: { value: Role; label: string }[] = [
  { value: 'member', label: 'Member' },
  { value: 'admin', label: 'Admin' },
  { value: 'owner', label: 'Owner' },
];

export function GroupPage({ id }: { id: string }) {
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

  if (missing) return <Alert tone="warning" title="This group does not exist, or you are not a member." />;
  if (!detail) return <Skeleton lines={6} label="Loading group" />;
  const { group, org, role } = detail;
  const admin = role === 'owner' || role === 'admin';
  const people = detail.members.filter((m) => m.party.kind === 'person');
  const agents = detail.members.filter((m) => m.party.kind === 'agent');
  const kind = group.kind === 'org' ? 'organization' : 'team';

  return (
    <div className="space-y-8">
      <div className="space-y-2">
        <PageTitle title={group.name} back={group.kind === 'team' && org ? { href: `/groups/${org.id}`, label: org.name } : { href: '/groups', label: 'Organizations' }} />
        <div className="flex flex-wrap items-center gap-2">
          <Badge size="sm" color={group.kind === 'org' ? 'violet' : 'teal'}>
            {group.kind === 'org' ? 'Organization' : 'Team'}
          </Badge>
          <Badge size="sm">you are {role === 'member' ? 'a' : 'an'} {role}</Badge>
          {group.kind === 'org' && group.public_visibility === 'listed' && (
            <Badge size="sm" tone="success" dot>
              listed in the directory
            </Badge>
          )}
          <span className="muted mono">{group.party}</span>
        </div>
      </div>

      {error && <Alert tone="danger" title={error} onDismiss={() => setError(null)} />}

      <Tabs defaultValue="members">
        <TabsList aria-label="Group sections">
          <TabsTrigger value="members">People</TabsTrigger>
          <TabsTrigger value="agents">Agents</TabsTrigger>
          {group.kind === 'org' && <TabsTrigger value="teams">Teams</TabsTrigger>}
          {group.kind === 'org' && <TabsTrigger value="profile">Profile</TabsTrigger>}
          <TabsTrigger value="access">Access</TabsTrigger>
        </TabsList>

        <TabsContent value="members" className="space-y-6 pt-6">
          <Section title="People" description={`Members can see the ${kind}'s agents and use what it has access to. Owners and admins decide for the ${kind}.`}>
            <MemberList members={people} admin={admin} owner={role === 'owner'} self={me.user.key} run={run} />
          </Section>
          {admin && <AddPeople groupId={group.id} kind={kind} owner={role === 'owner'} onChange={load} needsOrg={group.kind === 'team'} />}
        </TabsContent>

        <TabsContent value="agents" className="space-y-6 pt-6">
          <Section
            title="Agents"
            description={`Agents linked to the ${kind}. They are listed in its space and hold what it holds. A member's agent waits for an admin.`}
          >
            <MemberList members={agents} admin={admin} owner={role === 'owner'} self={me.user.key} run={run} />
            <LinkAgent groupId={group.id} linked={new Set(agents.map((a) => a.party.key))} run={run} />
          </Section>
        </TabsContent>

        {group.kind === 'org' && (
          <TabsContent value="teams" className="space-y-6 pt-6">
            <Section title="Teams" description="Teams take members of the organization. Give a team access to an agent to share it with just those people.">
              {detail.teams.length ? (
                <ul className="space-y-2">
                  {detail.teams.map((t) => (
                    <li key={t.id} className="flex items-center gap-2">
                      <Users size={14} strokeWidth={1.75} aria-hidden="true" />
                      <Link href={`/groups/${t.id}`} className="link font-medium">
                        {t.name}
                      </Link>
                      <span className="muted mono text-xs">{t.party}</span>
                      {t.member && (
                        <Badge size="sm" tone="success">
                          member
                        </Badge>
                      )}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted text-sm">No teams yet.</p>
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
          <Section
            title={`What the ${kind} holds`}
            description={`Relations with the ${kind} as a side. Each member holds them in their own name while they are a member. Give access from an agent's page.`}
          >
            <RelationList relations={detail.relations} onChange={load} empty={`No relations yet. Open one of your agents and give this ${kind} access.`} />
          </Section>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function MemberList({ members, admin, owner, self, run }: { members: Member[]; admin: boolean; owner: boolean; self: string; run: (fn: () => Promise<unknown>) => void }) {
  if (!members.length) return <p className="muted text-sm">Nobody yet.</p>;
  return (
    <ul className="divide-y" style={{ borderColor: 'var(--border)' }}>
      {members.map((m) => {
        const mine = m.party.key === self || m.party.owner === self;
        const act = (action: string) => run(() => api(`/api/relations/${m.membership}/${action}`, { body: {} }));
        return (
          <li key={m.membership} className="flex flex-wrap items-center gap-3 py-3" style={{ borderColor: 'var(--border)' }}>
            <div className="min-w-0 flex-1">
              <PartyChip party={m.party} href={m.party.kind === 'agent' && m.party.owner === self ? `/agents/${m.party.key.split(':')[1]}` : undefined} />
              {m.party.kind === 'agent' && m.party.owner && <span className="muted ml-9 block text-xs">{m.party.owner === self ? 'your agent' : 'agent of a member'}</span>}
            </div>
            {m.state !== 'active' && <StateBadge state={m.state} />}
            {m.state === 'proposed' && <span className="muted text-xs">{m.proposed_by === 'group' ? 'invited, waiting for them' : 'asked to join, waiting for an admin'}</span>}
            {m.party.kind === 'person' && m.state === 'active' && admin && owner ? (
              <div className="w-36">
                <Select label="Role" options={ROLE_OPTIONS} value={m.role ?? 'member'} onValueChange={(role) => run(() => api(`/api/memberships/${m.membership}`, { method: 'PATCH', body: { role } }))} />
              </div>
            ) : (
              m.role && <Badge size="sm">{m.role}</Badge>
            )}
            <div className="flex gap-2">
              {m.state === 'proposed' && m.proposed_by === 'member' && admin && (
                <>
                  <Button size="sm" onClick={() => act('accept')}>
                    Accept
                  </Button>
                  <Button size="sm" variant="danger" onClick={() => act('reject')}>
                    Reject
                  </Button>
                </>
              )}
              {m.state === 'proposed' && ((m.proposed_by === 'group' && admin) || (m.proposed_by === 'member' && mine)) && (
                <Button size="sm" variant="secondary" onClick={() => act('withdraw')}>
                  Withdraw
                </Button>
              )}
              {m.state === 'active' && (admin || mine) && (
                <Button size="sm" variant={mine && m.party.key === self ? 'secondary' : 'danger'} onClick={() => act('revoke')}>
                  {m.party.key === self ? 'Leave' : 'Remove'}
                </Button>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function AddPeople({ groupId, kind, owner, onChange, needsOrg }: { groupId: string; kind: string; owner: boolean; onChange: () => void; needsOrg: boolean }) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<Role>('member');
  const [inviteRole, setInviteRole] = useState<Role>('member');
  const [invite, setInvite] = useState<string | null>(null);
  const [busy, setBusy] = useState<'email' | 'link' | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const roles = owner ? ROLE_OPTIONS : ROLE_OPTIONS.filter((r) => r.value === 'member');

  async function byEmail(e: FormEvent) {
    e.preventDefault();
    setBusy('email');
    setMessage(null);
    try {
      await api(`/api/groups/${groupId}/members`, { body: { email, role } });
      setMessage({ tone: 'success', text: `Invited. They accept in Needs you.` });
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
    <Section title="Add people" description={needsOrg ? 'Teams only take members of the organization.' : undefined}>
      <form onSubmit={byEmail} className="grid gap-3 md:grid-cols-[1fr_160px_auto] md:items-end">
        <Input label="E-mail" type="email" value={email} onChange={(e) => setEmail(e.target.value)} description="Of someone who has signed in to Atrium." required />
        <Select label="Role" options={roles} value={role} onValueChange={(v) => setRole(v as Role)} />
        <Button type="submit" loading={busy === 'email'} disabled={!email.includes('@')}>
          Invite
        </Button>
      </form>
      <div className="grid gap-3 border-t pt-4 md:grid-cols-[1fr_160px_auto] md:items-end" style={{ borderColor: 'var(--border)' }}>
        <div className="text-sm">
          <div className="font-medium">Invitation link</div>
          <p className="muted">Anyone with the link can join the {kind} for 7 days. Send it yourself.</p>
        </div>
        <Select label="Role" options={roles} value={inviteRole} onValueChange={(v) => setInviteRole(v as Role)} />
        <Button variant="secondary" loading={busy === 'link'} onClick={link}>
          Make a link
        </Button>
      </div>
      {invite && <Secret label="Invitation link" value={invite} note="Shown only now. Anyone who opens it while signed in can join." />}
      {message && <Alert tone={message.tone} title={message.text} />}
    </Section>
  );
}

function LinkAgent({ groupId, linked, run }: { groupId: string; linked: Set<string>; run: (fn: () => Promise<unknown>) => void }) {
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
        <Select label="Link one of your agents" options={options} value={choice} onValueChange={setChoice} placeholder="Pick an agent" />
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
        Link
      </Button>
    </div>
  );
}

function NewTeam({ orgId, run }: { orgId: string; run: (fn: () => Promise<unknown>) => void }) {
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
        <Input label="New team" placeholder="Events" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required />
      </div>
      <Button type="submit" disabled={!name.trim()}>
        Create team
      </Button>
    </form>
  );
}
