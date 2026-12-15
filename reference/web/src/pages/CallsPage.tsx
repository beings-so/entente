import { useCallback, useState } from 'react';
import { AppWindow, Bot, CircleCheck, KeyRound, ListFilter, Route, type LucideIcon } from 'lucide-react';
import { EmptyState } from '@/components/arc/empty-state/empty-state';
import { FilterToolbar, type FilterChip, type FilterField } from '@/components/arc/filter-toolbar/filter-toolbar';
import type { Messages } from '@/i18n';
import { api, type Call } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { navigate, useLocation } from '@/lib/router';
import { usePolling } from '@/lib/time';
import { PageInfo, PageTools } from '@/lib/topbar';
import { CallsTable, IconButton, shortAgent, ToolSearch } from './shared';

/** What the call log filters by, as the directory does: each facet keeps the calls it describes. */
const FACETS = ['kind', 'status', 'agent', 'auth', 'client'] as const;
type Facet = (typeof FACETS)[number];

const FACET_ICONS: Record<Facet, LucideIcon> = { kind: Route, status: CircleCheck, agent: Bot, auth: KeyRound, client: AppWindow };

/** Which endpoint a call went to. The log keeps these four, and the consent page belongs to OAuth. */
function kindOf(call: Call): string {
  if (call.path === '/mcp') return 'mcp';
  if (call.path.startsWith('/a/')) return 'a2a';
  if (call.path.startsWith('/.well-known/')) return 'discovery';
  return 'oauth';
}

/** The class of a status, 2xx to 5xx. */
const statusClass = (call: Call): string => `${Math.floor(call.status / 100)}xx`;

/** The client as the table names it: what it announced, or else the product in its user agent. */
const clientOf = (call: Call): string => call.client_name ?? shortAgent(call.user_agent);

function valueOf(call: Call, facet: Facet): string {
  switch (facet) {
    case 'kind':
      return kindOf(call);
    case 'status':
      return statusClass(call);
    case 'agent':
      return call.agent_id ? 'some' : 'none';
    case 'auth':
      return call.auth;
    case 'client':
      return clientOf(call);
  }
}

/** The values a facet offers. Auth and client come from the calls loaded, the most common first. */
function facetOptions(facet: Facet, f: Messages['agents']['calls']['filters'], calls: Call[]): { value: string; label: string }[] {
  switch (facet) {
    case 'kind':
      return [
        { value: 'mcp', label: f.kind.mcp },
        { value: 'a2a', label: f.kind.a2a },
        { value: 'oauth', label: f.kind.oauth },
        { value: 'discovery', label: f.kind.discovery },
      ];
    case 'status':
      return [
        { value: '2xx', label: f.status.ok },
        { value: '3xx', label: f.status.redirect },
        { value: '4xx', label: f.status.client },
        { value: '5xx', label: f.status.server },
      ];
    case 'agent':
      return [
        { value: 'some', label: f.agent.some },
        { value: 'none', label: f.agent.none },
      ];
    case 'auth':
    case 'client': {
      const counts = new Map<string, number>();
      for (const call of calls) counts.set(valueOf(call, facet), (counts.get(valueOf(call, facet)) ?? 0) + 1);
      return [...counts.entries()]
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, 20)
        .map(([value]) => ({ value, label: value }));
    }
  }
}

/** Replaces the log's search or filters in the address, so a reload or a link keeps them. */
function setParams(change: Partial<Record<Facet | 'q', string | null>>) {
  const next = new URLSearchParams(window.location.search);
  for (const [key, value] of Object.entries(change)) {
    if (value) next.set(key, value);
    else next.delete(key);
  }
  const query = next.toString();
  navigate(`/calls${query ? `?${query}` : ''}`, true);
}

/** The most recent calls, as many as the log loads and the filters look at. */
const LATEST = 300;

/** Every call to the hub, those before a platform has a token among them. The filters work on the most recent calls, as loaded. */
export function CallsPage() {
  const t = useT().agents.calls;
  const f = t.filters;
  const { search } = useLocation();
  const params = new URLSearchParams(search);
  const q = params.get('q') ?? '';
  const active = FACETS.flatMap((facet) => {
    const value = params.get(facet);
    return value ? [{ facet, value }] : [];
  });
  const [calls, setCalls] = useState<Call[]>([]);
  const [filtering, setFiltering] = useState(false);

  const load = useCallback(() => {
    api<{ calls: Call[] }>(`/api/calls?limit=${LATEST}`)
      .then((r) => setCalls(r.calls))
      .catch(() => {});
  }, []);
  usePolling(load, 4000, []);

  // The search reads the request as the table shows it, the client, and the agent's id.
  const words = q.trim().toLowerCase();
  const found = calls.filter((c) =>
    [c.http_method, c.path, c.rpc_method, c.tool, c.client_name, c.user_agent, c.agent_id].some((part) => part?.toLowerCase().includes(words)),
  );
  const passes = (call: Call, skip?: Facet) => active.every((a) => a.facet === skip || valueOf(call, a.facet) === a.value);
  const shown = found.filter((call) => passes(call));

  const fields: FilterField[] = FACETS.map((facet) => {
    const Icon = FACET_ICONS[facet];
    return {
      id: facet,
      label: f[facet].label,
      icon: <Icon size={15} strokeWidth={1.75} aria-hidden="true" />,
      // Each value counts what it would show next to the other filters.
      options: facetOptions(facet, f, calls).map((o) => ({
        ...o,
        hint: found.filter((call) => passes(call, facet) && valueOf(call, facet) === o.value).length,
      })),
    };
  }).filter((field) => field.options.length > 0);
  const labelOf = (facet: Facet, value: string) => facetOptions(facet, f, calls).find((o) => o.value === value)?.label ?? value;
  const chips: FilterChip[] = active.map(({ facet, value }) => ({ id: facet, label: f[facet].label, value: labelOf(facet, value) }));

  return (
    <div className="space-y-6">
      <PageInfo>{t.description}</PageInfo>
      <PageTools>
        {/* The filters sit at the top of the page while open, and stay while any applies. */}
        <IconButton
          label={t.filter}
          icon={ListFilter}
          aria-pressed={filtering || chips.length > 0}
          onClick={() => setFiltering((open) => !open)}
        />
        <ToolSearch label={t.search} placeholder={t.searchPlaceholder} title={t.searchHint} value={q} onValueChange={(value) => setParams({ q: value })} />
      </PageTools>
      {(filtering || chips.length > 0) && (
        <FilterToolbar
          filters={chips}
          onRemove={(id) => setParams({ [id]: null })}
          onClearAll={() => setParams(Object.fromEntries(FACETS.map((facet) => [facet, null])))}
          addFilter={{
            fields,
            align: 'end',
            onAdd: (chip, field) => {
              const option = facetOptions(field.id as Facet, f, calls).find((o) => o.label === chip.value);
              if (option) setParams({ [field.id]: option.value });
            },
          }}
        />
      )}
      {calls.length > 0 && shown.length === 0 ? (
        <EmptyState title={t.noMatch} description={active.length ? f.noMatch(LATEST) : t.searchNoMatch(LATEST)} />
      ) : (
        <CallsTable calls={shown} showAgent />
      )}
    </div>
  );
}
