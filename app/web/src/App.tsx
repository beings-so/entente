import { useEffect, useState } from 'react';
import { Badge } from '@/components/arc/badge/badge';
import { Button } from '@/components/arc/button/button';
import { api, ApiError } from '@/lib/api';
import { Link, navigate, useLocation } from '@/lib/router';
import { LoginPage } from '@/pages/LoginPage';
import { AgentsPage } from '@/pages/AgentsPage';
import { AgentPage } from '@/pages/AgentPage';
import { CallsPage } from '@/pages/CallsPage';
import { ConsentPage } from '@/pages/ConsentPage';

interface Me {
  hub: string;
  mcp_url: string;
  production: boolean;
}

export function App() {
  const { path, search } = useLocation();

  // The consent page is public: connectors send people there.
  if (path === '/consent') return <ConsentPage requestId={new URLSearchParams(search).get('request')} />;
  if (path === '/login') return <LoginPage />;
  return <Admin path={path} />;
}

function Admin({ path }: { path: string }) {
  const [me, setMe] = useState<Me | null>(null);

  useEffect(() => {
    api<Me>('/api/admin/me')
      .then(setMe)
      .catch((err) => {
        if (err instanceof ApiError && err.status === 401) navigate(`/login?next=${encodeURIComponent(path)}`, true);
      });
  }, [path]);

  if (!me) return null;

  const agentMatch = /^\/agents\/([^/]+)$/.exec(path);
  const page = agentMatch ? <AgentPage id={agentMatch[1]!} /> : path === '/calls' ? <CallsPage /> : <AgentsPage mcpUrl={me.mcp_url} />;

  return (
    <div className="min-h-screen">
      <header className="border-b" style={{ borderColor: 'var(--border)', background: 'var(--surface)' }}>
        <div className="mx-auto flex max-w-6xl items-center gap-4 px-6 py-3">
          <Link href="/" className="flex items-center gap-2" style={{ textDecoration: 'none', color: 'inherit' }}>
            <span className="text-lg font-semibold" style={{ fontFamily: 'var(--font-display)' }}>
              Atrium
            </span>
            <Badge size="sm" color="violet" pill>
              Phase 0 probe
            </Badge>
          </Link>
          <nav className="ml-4 flex gap-4 text-sm">
            <Link href="/" className="link">
              Agents
            </Link>
            <Link href="/calls" className="link">
              All calls
            </Link>
          </nav>
          <span className="muted mono ml-auto hidden sm:inline">{me.hub}</span>
          <Button
            size="sm"
            variant="ghost"
            onClick={async () => {
              await api('/api/admin/logout', { method: 'POST', body: {} });
              navigate('/login');
            }}
          >
            Sign out
          </Button>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-6 py-8">{page}</main>
    </div>
  );
}
