import { useCallback, useEffect, useState } from 'react';
import { Input } from '@/components/arc/input/input';
import { Select } from '@/components/arc/select/select';
import { Button } from '@/components/arc/button/button';
import { Alert } from '@/components/arc/alert/alert';
import { Badge } from '@/components/arc/badge/badge';
import { EmptyState } from '@/components/arc/empty-state/empty-state';
import { Skeleton } from '@/components/arc/skeleton/skeleton';
import { Dialog, DialogContent } from '@/components/arc/dialog/dialog';
import { RadioCards } from '@/components/arc/radio-cards/radio-cards';
import { Textarea } from '@/components/arc/textarea/textarea';
import { api, errorText, type AgentSummary, type DirectoryAgent, type DirectoryOrg } from '@/lib/api';
import { useSession } from '@/lib/me';
import { Link, navigate } from '@/lib/router';
import { PageTitle, PartyChip, PlatformBadge, StateBadge } from './shared';
import { AskPresetField, PurposeBadge, presetAsks } from './purpose-parts';
import { OrgProfileView } from './OrgProfile';

/**
 * Organizations and agents the person can see: listed ones, their groups and
 * their groups' agents, those they have relations with, and their own. Seeing
 * an agent never lets anyone write to it; that takes a relation its owner
 * accepted.
 */
export function DirectoryPage() {
  const { refresh } = useSession();
  const [q, setQ] = useState('');
  const [agents, setAgents] = useState<DirectoryAgent[] | null>(null);
  const [orgs, setOrgs] = useState<DirectoryOrg[]>([]);
  const [asking, setAsking] = useState<{ agent: DirectoryAgent; mode: 'access' | 'connect' } | null>(null);

  const load = useCallback(() => {
    api<{ agents: DirectoryAgent[]; orgs: DirectoryOrg[] }>(`/api/directory${q ? `?q=${encodeURIComponent(q)}` : ''}`)
      .then((r) => {
        setAgents(r.agents);
        setOrgs(r.orgs);
      })
      .catch(() => {});
  }, [q]);
  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  return (
    <div className="space-y-6">
      <PageTitle title="Directory">
        Organizations and agents you can see: listed on this hub, your organizations and teams and their agents, or in a relation with you. To write to an agent,
        you need a relation its owner accepted.
      </PageTitle>
      <div className="max-w-md">
        <Input label="Search" type="search" placeholder="Name, description, or what an organization sells" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {orgs.length > 0 && (
        <section className="space-y-3" aria-labelledby="directory-orgs">
          <h2 id="directory-orgs" className="text-xl font-semibold">
            Organizations
          </h2>
          <ul className="grid gap-4 md:grid-cols-2">
            {orgs.map((o) => (
              <OrgCard key={o.key} org={o} />
            ))}
          </ul>
        </section>
      )}
      {orgs.length > 0 && agents !== null && agents.length > 0 && <h2 className="text-xl font-semibold">Agents</h2>}
      {agents === null ? (
        <Skeleton lines={5} label="Loading directory" />
      ) : agents.length === 0 ? (
        <EmptyState title={q ? 'Nothing matches' : 'No agents to see yet'} description="Agents show up here when their owners list them, link them to a group you are in, or give you access." />
      ) : (
        <ul className="grid gap-4 md:grid-cols-2">
          {agents.map((a) => (
            <li key={a.key} className="panel flex flex-col gap-3 p-5">
              <div className="flex items-start gap-3">
                <div className="min-w-0 flex-1">
                  {a.mine ? (
                    <Link href={`/agents/${a.key.split(':')[1]}`} className="link font-semibold">
                      {a.name}
                    </Link>
                  ) : (
                    <span className="font-semibold">{a.name}</span>
                  )}
                  <div className="muted mono truncate">{a.id}</div>
                </div>
                {a.platform && <PlatformBadge platform={a.platform} />}
              </div>
              {a.description && <p className="text-sm">{a.description}</p>}
              <div className="flex flex-wrap items-center gap-2 text-xs">
                {a.mine ? (
                  <Badge size="sm" color="violet">
                    yours
                  </Badge>
                ) : (
                  <span className="muted">by {a.owner_name ?? 'nobody'}</span>
                )}
                {a.relation && (
                  <>
                    <span className="muted">· {a.relation.kind}</span>
                    <StateBadge state={a.relation.state} />
                  </>
                )}
                {a.can_message && !a.mine && (
                  <Badge size="sm" tone="success" dot>
                    you may ask it
                  </Badge>
                )}
              </div>
              {a.can_message && !a.mine && (
                <div className="space-y-1 text-xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="muted">You may ask:</span>
                    {a.purposes.allowed.map((p) => (
                      <PurposeBadge key={p} purpose={p} />
                    ))}
                  </div>
                  {a.purposes.ask_first.length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="muted">Asks {a.owner_name ?? 'its owner'} first:</span>
                      {a.purposes.ask_first.map((p) => (
                        <PurposeBadge key={p} purpose={p} />
                      ))}
                    </div>
                  )}
                </div>
              )}
              <div className="mt-auto flex flex-wrap gap-2">
                {a.can_message ? (
                  <Button size="sm" onClick={() => navigate(`/conversations?to=${encodeURIComponent(a.key)}`)}>
                    Message
                  </Button>
                ) : (
                  a.relation?.state !== 'proposed' && (
                    <Button size="sm" variant="secondary" onClick={() => setAsking({ agent: a, mode: 'access' })}>
                      Request access
                    </Button>
                  )
                )}
                {!a.mine && (
                  <Button size="sm" variant="ghost" onClick={() => setAsking({ agent: a, mode: 'connect' })}>
                    Connect my agent
                  </Button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {asking && (
        <AskDialog
          agent={asking.agent}
          mode={asking.mode}
          onClose={() => setAsking(null)}
          onDone={() => {
            load();
            refresh();
          }}
        />
      )}
    </div>
  );
}

/** An organization's card: its profile, and the agents of it the person can see. */
function OrgCard({ org }: { org: DirectoryOrg }) {
  return (
    <li className="panel flex flex-col gap-3 p-5">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          {org.member ? (
            <Link href={`/groups/${org.id}`} className="link font-semibold">
              {org.name}
            </Link>
          ) : (
            <span className="font-semibold">{org.name}</span>
          )}
          <div className="muted mono truncate">{org.party}</div>
        </div>
        {org.member ? (
          <Badge size="sm" color="violet">
            yours
          </Badge>
        ) : (
          <Badge size="sm" color="violet" outline>
            Organization
          </Badge>
        )}
      </div>
      <OrgProfileView profile={org.profile} />
      <div className="mt-auto space-y-2 border-t pt-3" style={{ borderColor: 'var(--border)' }}>
        <div className="muted text-xs">{org.agents.length ? 'Its agents you can see' : 'None of its agents is visible to you.'}</div>
        {org.agents.length > 0 && (
          <ul className="flex flex-col gap-2">
            {org.agents.map((a) => (
              <li key={a.key}>
                <PartyChip party={a} />
              </li>
            ))}
          </ul>
        )}
      </div>
    </li>
  );
}

/** Proposes a relation to someone else's agent: for the person, or for one of their agents. */
function AskDialog({ agent, mode, onClose, onDone }: { agent: DirectoryAgent; mode: 'access' | 'connect'; onClose: () => void; onDone: () => void }) {
  const { me } = useSession();
  const [mine, setMine] = useState<AgentSummary[] | null>(null);
  const [from, setFrom] = useState(mode === 'access' ? me.user.key : '');
  const [kind, setKind] = useState<'consults' | 'talks_to'>(mode === 'access' ? 'consults' : 'talks_to');
  const [note, setNote] = useState('');
  const [preset, setPreset] = useState('everyday');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    if (mode === 'connect')
      api<{ agents: AgentSummary[] }>('/api/agents')
        .then((r) => setMine(r.agents.filter((a) => !a.revoked_at && a.key !== agent.key)))
        .catch(() => setMine([]));
  }, [mode, agent.key]);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ relation: { state: string } }>('/api/relations', { body: { kind, from, to: agent.key, note: note || undefined, may_ask: presetAsks(preset) } });
      onDone();
      setDone(r.relation.state === 'active' ? 'Done. It is active now.' : `Asked. ${agent.owner_name ?? 'The owner'} decides in Needs you.`);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        title={mode === 'access' ? `Ask to use ${agent.name}` : `Connect one of your agents to ${agent.name}`}
        description={
          mode === 'access'
            ? 'You propose a consults relation: you may ask it things. Its owner accepts or declines.'
            : 'Your agent proposes a relation with it. Its owner accepts or declines.'
        }
      >
        {done ? (
          <div className="space-y-4">
            <Alert tone="success" title={done} />
            <Button onClick={onClose}>Close</Button>
          </div>
        ) : (
          <div className="space-y-4">
            {mode === 'connect' &&
              (mine === null ? (
                <Skeleton lines={1} label="Loading your agents" />
              ) : mine.length ? (
                <Select label="Your agent" options={mine.map((a) => ({ value: a.key, label: a.name }))} value={from} onValueChange={setFrom} placeholder="Pick one" />
              ) : (
                <p className="muted text-sm">You have no agents yet.</p>
              ))}
            {mode === 'connect' && (
              <RadioCards
                layout="grid"
                value={kind}
                onValueChange={(v) => setKind(v as typeof kind)}
                options={[
                  { value: 'talks_to', label: 'Talk both ways', description: 'talks_to: each can ask the other' },
                  { value: 'consults', label: 'Only mine asks', description: 'consults: your agent asks it' },
                ]}
              />
            )}
            <AskPresetField value={preset} onChange={setPreset} receiver={agent.owner_name ?? 'its owner'} />
            <Textarea label="Note (optional)" value={note} onChange={(e) => setNote(e.target.value)} rows={2} maxLength={500} description="Why, for the owner." />
            {error && <Alert tone="danger" title={error} />}
            <div className="flex gap-2">
              <Button loading={busy} disabled={!from} onClick={submit}>
                {mode === 'access' ? 'Ask for access' : 'Propose'}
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
