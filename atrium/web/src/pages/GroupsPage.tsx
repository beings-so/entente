import { useCallback, useState, type FormEvent } from 'react';
import { Building2, Users } from 'lucide-react';
import { Input } from '@/components/arc/input/input';
import { Button } from '@/components/arc/button/button';
import { Alert } from '@/components/arc/alert/alert';
import { Badge } from '@/components/arc/badge/badge';
import { EmptyState } from '@/components/arc/empty-state/empty-state';
import { Skeleton } from '@/components/arc/skeleton/skeleton';
import { api, errorText, type Group } from '@/lib/api';
import { Link, navigate } from '@/lib/router';
import { usePolling } from '@/lib/time';
import { useSession } from '@/lib/me';
import { PageTitle } from './shared';
import { DemoSection } from './DemoSection';

export function GroupsPage() {
  const { me } = useSession();
  const [groups, setGroups] = useState<Group[] | null>(null);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api<{ groups: Group[] }>('/api/groups')
      .then((r) => setGroups(r.groups))
      .catch(() => {});
  }, []);
  usePolling(load, 15000, []);

  async function create(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const { group } = await api<{ group: Group }>('/api/orgs', { body: { name } });
      navigate(`/groups/${group.id}`);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  const orgs = (groups ?? []).filter((g) => g.kind === 'org');
  const teamsOf = (org: Group) => (groups ?? []).filter((g) => g.kind === 'team' && g.org_id === org.id);
  const loose = (groups ?? []).filter((g) => g.kind === 'team' && !orgs.some((o) => o.id === g.org_id));

  return (
    <div className="space-y-8">
      <PageTitle title="Organizations">
        An organization groups people and agents. Teams live inside it. Give a team or the whole organization access to an agent, and every member can use it while
        they are a member.
      </PageTitle>

      <form onSubmit={create} className="panel grid gap-4 p-6 md:grid-cols-[1fr_auto] md:items-end">
        <Input label="New organization" placeholder="Casa Verde" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required />
        <Button type="submit" loading={busy} disabled={!name.trim()}>
          Create organization
        </Button>
        {error && (
          <div className="md:col-span-2">
            <Alert tone="danger" title={error} />
          </div>
        )}
      </form>

      {groups === null ? (
        <Skeleton lines={4} label="Loading organizations" />
      ) : groups.length === 0 ? (
        <EmptyState title="No organizations yet" description="Create one, or open an invitation link someone sent you." />
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {orgs.map((org) => (
            <article key={org.id} className="panel space-y-3 p-5">
              <div className="flex items-start gap-3">
                <Building2 size={18} strokeWidth={1.75} aria-hidden="true" className="mt-1" />
                <div className="min-w-0 flex-1">
                  <Link href={`/groups/${org.id}`} className="link text-lg font-semibold">
                    {org.name}
                  </Link>
                  <div className="muted mono truncate">{org.party}</div>
                </div>
                <Badge size="sm">{org.role}</Badge>
              </div>
              {teamsOf(org).length > 0 && (
                <ul className="space-y-1 pl-8 text-sm">
                  {teamsOf(org).map((t) => (
                    <li key={t.id} className="flex items-center gap-2">
                      <Users size={14} strokeWidth={1.75} aria-hidden="true" />
                      <Link href={`/groups/${t.id}`} className="link">
                        {t.name}
                      </Link>
                      <span className="muted text-xs">{t.role}</span>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          ))}
          {loose.map((t) => (
            <article key={t.id} className="panel space-y-1 p-5">
              <Link href={`/groups/${t.id}`} className="link font-semibold">
                {t.name}
              </Link>
              <div className="muted mono">{t.party}</div>
            </article>
          ))}
        </div>
      )}
      {me.operator && <DemoSection onChange={load} />}
    </div>
  );
}
