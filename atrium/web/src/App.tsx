import { useCallback, useEffect, useState } from 'react';
import { Languages } from 'lucide-react';
import { Badge } from '@/components/arc/badge/badge';
import { UserMenu } from '@/components/arc/user-menu/user-menu';
import { api, ApiError, type Me } from '@/lib/api';
import { LOCALES, useLocale, useT } from '@/lib/i18n';
import { SessionContext } from '@/lib/me';
import { Link, navigate, useLocation } from '@/lib/router';
import { usePolling } from '@/lib/time';
import { LoginPage } from '@/pages/LoginPage';
import { AgentsPage } from '@/pages/AgentsPage';
import { AgentPage } from '@/pages/AgentPage';
import { CallsPage } from '@/pages/CallsPage';
import { ConsentPage } from '@/pages/ConsentPage';
import { DirectoryPage } from '@/pages/DirectoryPage';
import { ConversationsPage } from '@/pages/ConversationsPage';
import { GroupsPage } from '@/pages/GroupsPage';
import { GroupPage } from '@/pages/GroupPage';
import { InvitePage } from '@/pages/InvitePage';
import { NeedsYouPage } from '@/pages/NeedsYouPage';
import { NetworkPage } from '@/pages/NetworkPage';
import { RoutinesPage } from '@/pages/RoutinesPage';

export function App() {
  const { path, search } = useLocation();

  // Pages anyone can open: connectors send people to consent, invitations arrive by link.
  if (path === '/consent') return <ConsentPage requestId={new URLSearchParams(search).get('request')} />;
  if (path === '/login') return <LoginPage />;
  const invite = /^\/invite\/([^/]+)$/.exec(path);
  if (invite) return <InvitePage token={invite[1]!} />;
  return <Shell path={path} search={search} />;
}

const NAV = [
  { href: '/', label: 'myAgents', match: (p: string) => p === '/' || p.startsWith('/agents') },
  { href: '/conversations', label: 'conversations', match: (p: string) => p.startsWith('/conversations') },
  { href: '/network', label: 'network', match: (p: string) => p.startsWith('/network') },
  { href: '/directory', label: 'directory', match: (p: string) => p.startsWith('/directory') },
  { href: '/routines', label: 'routines', match: (p: string) => p.startsWith('/routines') },
  { href: '/groups', label: 'organizations', match: (p: string) => p.startsWith('/groups') },
] as const;

function Shell({ path, search }: { path: string; search: string }) {
  const [me, setMe] = useState<Me | null>(null);
  const [waiting, setWaiting] = useState(0);
  const t = useT().shell;
  const { locale, setLocale } = useLocale();
  // Two languages: the menu offers the other one, named in itself.
  const other = LOCALES.find((l) => l.value !== locale)!;

  useEffect(() => {
    api<Me>('/api/me')
      .then(setMe)
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) navigate(`/login?next=${encodeURIComponent(path + search)}`, true);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const refresh = useCallback(() => {
    api<{ approvals: unknown[]; held: unknown[] }>('/api/approvals')
      .then((r) => setWaiting(r.approvals.length + r.held.length))
      .catch(() => {});
  }, []);
  usePolling(refresh, 15000, [path]);

  if (!me) return null;

  const agent = /^\/agents\/([^/]+)$/.exec(path);
  const group = /^\/groups\/([^/]+)$/.exec(path);
  const conversation = /^\/conversations(?:\/([^/]+))?$/.exec(path);
  const page = agent ? (
    <AgentPage key={agent[1]} id={agent[1]!} />
  ) : group ? (
    <GroupPage key={group[1]} id={group[1]!} />
  ) : conversation ? (
    <ConversationsPage id={conversation[1] ?? null} to={new URLSearchParams(search).get('to')} />
  ) : path === '/network' ? (
    <NetworkPage />
  ) : path === '/routines' ? (
    <RoutinesPage />
  ) : path === '/directory' ? (
    <DirectoryPage />
  ) : path === '/groups' ? (
    <GroupsPage />
  ) : path === '/needs-you' ? (
    <NeedsYouPage />
  ) : path === '/calls' && me.operator ? (
    <CallsPage />
  ) : (
    <AgentsPage />
  );

  return (
    <SessionContext.Provider value={{ me, waiting, refresh }}>
      <div className="flex min-h-screen flex-col">
        <header className="border-b" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
          <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 gap-y-2 px-6 py-3">
            <Link href="/" className="flex items-center gap-2" style={{ textDecoration: 'none', color: 'inherit' }}>
              <span className="text-lg font-semibold" style={{ fontFamily: 'var(--font-display)' }}>
                Atrium
              </span>
              <Badge size="sm" color="violet" pill>
                Entente 0.1
              </Badge>
            </Link>
            <nav className="flex flex-wrap items-center gap-4 text-sm" aria-label={t.nav.label}>
              {NAV.map((item) => (
                <Link key={item.href} href={item.href} className="link" aria-current={item.match(path) ? 'page' : undefined} style={{ fontWeight: item.match(path) ? 600 : 400 }}>
                  {t.nav[item.label]}
                </Link>
              ))}
              <Link href="/needs-you" className="link inline-flex items-center gap-1.5" aria-current={path === '/needs-you' ? 'page' : undefined} style={{ fontWeight: path === '/needs-you' ? 600 : 400 }}>
                {t.nav.needsYou}
                {waiting > 0 && (
                  <Badge size="sm" tone="warning" pill>
                    {waiting}
                  </Badge>
                )}
              </Link>
              {me.operator && (
                <Link href="/calls" className="link" style={{ fontWeight: path === '/calls' ? 600 : 400 }}>
                  {t.nav.allCalls}
                </Link>
              )}
            </nav>
            <div className="ml-auto">
              <UserMenu
                user={{ name: me.user.name, email: me.user.email ?? me.user.party, avatarSrc: me.user.avatar_url ?? undefined, plan: me.operator ? t.operator : undefined }}
                showName
                showTheme={false}
                items={[
                  { label: t.nav.myAgents, onSelect: () => navigate('/') },
                  { label: t.nav.organizations, onSelect: () => navigate('/groups') },
                  { label: other.label, icon: <Languages size={16} strokeWidth={1.75} />, onSelect: () => setLocale(other.value) },
                ]}
                onSignOut={async () => {
                  await api('/api/auth/logout', { body: {} });
                  navigate('/login');
                }}
              />
            </div>
          </div>
        </header>
        {/* The network is a canvas: it takes the whole window under the header. */}
        {path === '/network' ? <main className="relative min-h-[480px] flex-1">{page}</main> : <main className="mx-auto w-full max-w-6xl px-6 py-8">{page}</main>}
      </div>
    </SessionContext.Provider>
  );
}
