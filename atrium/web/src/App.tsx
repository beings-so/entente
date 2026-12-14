import { useCallback, useEffect, useState } from 'react';
import { Activity, BookUser, Bot, Inbox, Languages, Waypoints, type LucideIcon } from 'lucide-react';
import { SidebarRail, type Crumb, type Section } from '@/components/arc/blocks/sidebar-rail/sidebar-rail';
import { ArcProvider } from '@/components/arc/lib/arc-provider';
import { UserMenu } from '@/components/arc/user-menu/user-menu';
import type { Messages } from '@/i18n';
import { api, ApiError, type Me } from '@/lib/api';
import { LOCALES, useLocale, useT } from '@/lib/i18n';
import { SessionContext } from '@/lib/me';
import { Link, navigate, Redirect, useLocation } from '@/lib/router';
import { useTheme } from '@/lib/theme';
import { usePolling } from '@/lib/time';
import { InfoPlaceProvider, ToolsPlaceProvider } from '@/lib/topbar';
import { TrailProvider, usePageTrail } from '@/lib/trail';
import { LoginPage } from '@/pages/LoginPage';
import { AgentsPage } from '@/pages/AgentsPage';
import { AgentPage } from '@/pages/AgentPage';
import { CallsPage } from '@/pages/CallsPage';
import { ConsentPage } from '@/pages/ConsentPage';
import { DirectoryPage } from '@/pages/DirectoryPage';
import { GroupPage } from '@/pages/GroupPage';
import { InvitePage } from '@/pages/InvitePage';
import { NeedsYouPage } from '@/pages/NeedsYouPage';
import { NetworkPage } from '@/pages/NetworkPage';
import { RoutinePage } from '@/pages/RoutinePage';

export function App() {
  const { path, search } = useLocation();

  // Pages anyone can open: connectors send people to consent, invitations arrive by link.
  if (path === '/consent') return <ConsentPage requestId={new URLSearchParams(search).get('request')} />;
  if (path === '/login') return <LoginPage />;
  const invite = /^\/invite\/([^/]+)$/.exec(path);
  if (invite) return <InvitePage token={invite[1]!} />;
  return <Shell path={path} search={search} />;
}

type Nav = Messages['shell']['nav'];
type Item = { id: string; href: string; label: keyof Omit<Nav, 'label' | 'connections' | 'waiting'>; icon: LucideIcon; match: (path: string) => boolean };

const YOURS: Item[] = [
  // What waits for the person comes first: it is where they act.
  { id: 'needs-you', href: '/needs-you', label: 'needsYou', icon: Inbox, match: (p) => p === '/needs-you' },
  // Agents and routines share one list; each has a page of its own under it.
  { id: 'agents', href: '/', label: 'myAgents', icon: Bot, match: (p) => p === '/' || p.startsWith('/agents') || p.startsWith('/routines') },
];
const CONNECTIONS: Item[] = [
  { id: 'network', href: '/network', label: 'network', icon: Waypoints, match: (p) => p === '/network' },
  // Organizations are in the directory: an organization's page sits under it.
  { id: 'directory', href: '/directory', label: 'directory', icon: BookUser, match: (p) => p === '/directory' || p.startsWith('/groups') },
];
const OPERATOR: Item[] = [{ id: 'calls', href: '/calls', label: 'allCalls', icon: Activity, match: (p) => p === '/calls' }];

/** The trail after the root until a page names its own: the section, and under it the kind of page a detail page is. */
function crumbsFor(path: string, item: Item | undefined, t: Messages['shell']): Crumb[] {
  if (/^\/agents\/[^/]+$/.test(path)) return [{ label: t.nav.myAgents, href: '/' }, { label: t.crumbs.agent }];
  if (/^\/groups\/[^/]+$/.test(path)) return [{ label: t.nav.directory, href: '/directory' }, { label: t.crumbs.organization }];
  if (/^\/routines\/[^/]+$/.test(path)) return [{ label: t.nav.myAgents, href: '/' }, { label: t.crumbs.routine }];
  return [{ label: t.nav[item?.label ?? 'myAgents'] }];
}

function Shell({ path, search }: { path: string; search: string }) {
  const [me, setMe] = useState<Me | null>(null);
  const [waiting, setWaiting] = useState(0);
  const [theme, setTheme] = useTheme();
  const [pageTrail, setPageTrail] = usePageTrail();
  // The right end of the top bar, where the page puts its tools, and the place beside the trail for what it is for.
  const [toolsPlace, setToolsPlace] = useState<HTMLElement | null>(null);
  const [infoPlace, setInfoPlace] = useState<HTMLElement | null>(null);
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
  const routine = /^\/routines\/([^/]+)$/.exec(path);
  const page = agent ? (
    <AgentPage key={agent[1]} id={agent[1]!} />
  ) : routine ? (
    <RoutinePage key={routine[1]} id={routine[1]!} />
  ) : group ? (
    <GroupPage key={group[1]} id={group[1]!} />
  ) : /^\/conversations(\/|$)/.test(path) ? (
    // Conversations left the web app: what agents said to each other is in the call log, which operators read.
    <Redirect to={me.operator ? '/calls' : '/'} />
  ) : path === '/network' ? (
    <NetworkPage />
  ) : path === '/routines' ? (
    // Routines joined My agents; old links land there.
    <Redirect to="/" />
  ) : path === '/directory' ? (
    <DirectoryPage />
  ) : path === '/groups' ? (
    // The organizations page joined the directory; old links land there.
    <Redirect to="/directory?show=orgs&whose=yours" />
  ) : path === '/needs-you' ? (
    <NeedsYouPage />
  ) : path === '/calls' && me.operator ? (
    <CallsPage />
  ) : (
    <AgentsPage />
  );

  const entries = (items: Item[]) =>
    items.map(({ match: _match, ...item }) => ({
      ...item,
      label: t.nav[item.label],
      ...(item.id === 'needs-you' ? { count: waiting, countLabel: t.nav.waiting } : {}),
    }));
  const sections: Section[] = [
    { id: 'yours', items: entries(YOURS) },
    { id: 'connections', heading: t.nav.connections, items: entries(CONNECTIONS) },
    ...(me.operator ? [{ id: 'operator', heading: t.operator, items: entries(OPERATOR) }] : []),
  ];
  const current = [...YOURS, ...CONNECTIONS, ...(me.operator ? OPERATOR : [])].find((item) => item.match(path));
  const crumbs: Crumb[] = [{ label: 'Atrium', href: '/' }, ...(pageTrail?.path === path ? pageTrail.crumbs : crumbsFor(path, current, t))];

  return (
    <SessionContext.Provider value={{ me, waiting, refresh }}>
      <TrailProvider value={setPageTrail}>
        <ArcProvider link={Link}>
          <SidebarRail
            brand={{ name: 'Atrium', detail: 'Entente 0.1' }}
            sections={sections}
            active={current?.id ?? ''}
            crumbs={crumbs}
            trailEnd={<div ref={setInfoPlace} className="flex items-center" />}
            topbarEnd={<div ref={setToolsPlace} className="topbar-tools flex items-center gap-2" />}
            // The network is a canvas: it takes the whole area under the top bar.
            bleed={path === '/network'}
            profile={({ collapsed }) => (
              <UserMenu
                user={{ name: me.user.name, email: me.user.email ?? me.user.party, avatarSrc: me.user.avatar_url ?? undefined, plan: me.operator ? t.operator : undefined }}
                showName={!collapsed}
                showChevron={false}
                align="start"
                theme={theme}
                onThemeChange={setTheme}
                // The pages are in the sidebar already, so the menu keeps what belongs to the account.
                items={[
                  { label: other.label, icon: <Languages size={16} strokeWidth={1.75} />, onSelect: () => setLocale(other.value) },
                ]}
                onSignOut={async () => {
                  await api('/api/auth/logout', { body: {} });
                  navigate('/login');
                }}
              />
            )}
          >
            <ToolsPlaceProvider value={toolsPlace}>
              <InfoPlaceProvider value={infoPlace}>
                {path === '/network' ? page : <div className="mx-auto w-full max-w-6xl px-6 pt-4 pb-10 max-sm:px-4">{page}</div>}
              </InfoPlaceProvider>
            </ToolsPlaceProvider>
          </SidebarRail>
        </ArcProvider>
      </TrailProvider>
    </SessionContext.Provider>
  );
}
