import './network.css';
import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowRight, Bot, Building2, LayoutGrid, Maximize, Minus, Plus, RefreshCw, Users, Workflow, X } from 'lucide-react';
import { Alert } from '@/components/arc/alert/alert';
import { Avatar } from '@/components/arc/avatar/avatar';
import { Button } from '@/components/arc/button/button';
import { FloatingButtonGroup } from '@/components/arc/floating-button-group/floating-button-group';
import { SearchField } from '@/components/arc/search-field/search-field';
import { Select } from '@/components/arc/select/select';
import { api, errorText, PLATFORM_LABELS, type Action, type NetEdge, type NetEdgeKind, type NetNode, type NetworkData, type PartyInfo, type Relation } from '@/lib/api';
import { Link, navigate } from '@/lib/router';
import { creatable, edgeShapes, findInNetwork, fitView, focusView, MUTUAL_KINDS, NET_SIZE, netLayout, type Creatable, type Point, type View } from '@/lib/network';
import { AsksDialog, AsksSummary, DataDialog } from './purpose-parts';
import { KIND_LABELS, partyHref, relationSentence, StateBadge } from './shared';

/**
 * The network: the parties around a person and the relations between them, on
 * a canvas, after the Network of beings. Cards can be dragged and stay where
 * they are put; dragging from the dot on a card to another card starts a
 * relation, picked from what can hold between the two. Clicking a card or an
 * arrow puts it in focus, with its panel on the right.
 *
 * Relations here are Entente relations: proposing one asks the other side,
 * which answers in Needs you, unless the person runs both sides.
 */

const KIND_TEXT: Record<NetEdgeKind, string> = {
  consults: 'Consults',
  talks_to: 'Talks to',
  delegates: 'Delegates to',
  informs: 'Informs',
  reviews: 'Hands in for review to',
  authorizes: 'Authorizes',
  member_of: 'Member of',
  owns: 'Owns',
  part_of: 'Part of',
  starts: 'Can start',
};
const KIND_NOTE: Record<NetEdgeKind, string> = {
  consults: 'One way: the source may ask the target. The target decides what may be asked.',
  talks_to: 'Both ways: each side may ask the other, within what each allows.',
  delegates: 'The source hands tasks to the target, which acts on its behalf. What the target does for it carries the source in its origin.',
  informs: 'The source keeps the target posted. Updates take no answer.',
  reviews: 'The source hands in work, and the target approves it or asks for changes.',
  authorizes: 'The source decides on what the target does: before an action it is unsure about, the target asks, and the source approves or denies. A person is still asked where the hub asks for one.',
  member_of: 'Belongs to the group. Relations the group holds apply to its active members, but never for writes.',
  owns: 'The person the agent acts for. It comes with the agent and cannot change here.',
  part_of: 'The organization the team belongs to.',
  starts: 'May start this Claude Code routine: an agent with run_routine, a person in Atrium, and for a group each of its members. Only the routine’s owner changes it.',
};
const CREATE_NOTE: Record<Creatable, string> = {
  consults: 'The first may ask the second, one way.',
  talks_to: 'Each may ask the other.',
  delegates: 'The first hands tasks to the second, which acts for it.',
  informs: 'The first keeps the second posted.',
  reviews: 'The first hands in work for the second to review.',
  authorizes: 'The second asks the first before it acts.',
  member_of: 'Your agent joins the group and holds its relations.',
  starts: 'They may start your routine; for a group, each member may.',
};
/** Daily limits for starting a routine, per party that starts it. */
const ROUTINE_LIMITS = [{ value: 'none', label: 'No daily limit' }, ...[1, 2, 3, 5, 10, 20].map((n) => ({ value: String(n), label: `${n} a day` }))];
const ACTION_LABELS: Record<Action, string> = { accept: 'Accept', reject: 'Reject', withdraw: 'Withdraw', suspend: 'Suspend', resume: 'Resume', revoke: 'Revoke' };
const DERIVED: ReadonlySet<NetEdgeKind> = new Set(['owns', 'part_of']);

type Drag =
  | { mode: 'pan'; sx: number; sy: number; ox: number; oy: number }
  | { mode: 'node'; ref: string; sx: number; sy: number; px: number; py: number; moved: boolean }
  | { mode: 'link'; from: string };
interface Menu {
  src: string;
  dst: string;
  at: Point;
  kinds: Creatable[];
}
interface Notice {
  tone: 'success' | 'danger' | 'info';
  text: string;
}

export function NetworkPage() {
  const [data, setData] = useState<NetworkData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(
    () =>
      api<NetworkData>('/api/network')
        .then((d) => {
          setData(d);
          setError(null);
        })
        .catch((err) => setError(errorText(err))),
    [],
  );
  useEffect(() => {
    void load();
  }, [load]);
  if (!data) return error ? <div className="p-6"><Alert tone="danger" title={error} /></div> : null;
  return <NetworkCanvas data={data} reload={load} />;
}

function Face({ node, size = 28 }: { node: NetNode; size?: number }) {
  if (node.kind === 'person') return <Avatar name={node.name} src={node.avatar_url ?? undefined} size="sm" />;
  const Icon = node.kind === 'agent' ? Bot : node.kind === 'org' ? Building2 : node.kind === 'routine' ? Workflow : Users;
  return (
    <span className="net-face" data-kind={node.kind} style={{ width: size, height: size }} aria-hidden="true">
      <Icon size={size > 30 ? 20 : 15} strokeWidth={1.75} />
    </span>
  );
}

function NetworkCanvas({ data, reload }: { data: NetworkData; reload: () => Promise<void> }) {
  const nodes = data.nodes;
  const byRef = useMemo(() => new Map(nodes.map((n) => [n.key, n])), [nodes]);
  const refs = useMemo(() => nodes.map((n) => n.key), [nodes]);
  const edges = data.edges;
  const mineSet = useMemo(() => new Set(nodes.filter((n) => n.mine).map((n) => n.key)), [nodes]);
  const saved = useMemo(() => new Map(data.positions.map((p) => [p.ref, { x: p.x, y: p.y }])), [data.positions]);
  const base = useMemo(() => netLayout(refs, edges, saved), [refs, edges, saved]);
  const [local, setLocal] = useState<Map<string, Point>>(() => new Map());
  const pos = useMemo(() => {
    const m = new Map(base);
    for (const [k, v] of local) if (m.has(k)) m.set(k, v);
    return m;
  }, [base, local]);
  const shapes = useMemo(() => edgeShapes(edges, pos), [edges, pos]);

  const [selected, setSelected] = useState<{ node?: string; edge?: string } | null>(null);
  const node = selected?.node ? byRef.get(selected.node) : undefined;
  const edge = selected?.edge ? edges.find((e) => e.key === selected.edge) : undefined;
  const [menu, setMenu] = useState<Menu | null>(null);
  const [ghost, setGhost] = useState<{ from: Point; to: Point } | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [editing, setEditing] = useState<Relation | null>(null);
  const [sharing, setSharing] = useState<Relation | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setNotice(null), 5000);
    return () => window.clearTimeout(t);
  }, [notice]);

  // ---- the camera ------------------------------------------------------------

  const canvas = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ x: 40, y: 80, k: 1 });
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  }, [view]);
  /** The person moved the camera after a focus: do not reframe on our own. */
  const moved = useRef(false);
  const [flying, setFlying] = useState(false);
  const flyTimer = useRef(0);
  const flyTo = (next: View) => {
    setFlying(true);
    setView(next);
    window.clearTimeout(flyTimer.current);
    flyTimer.current = window.setTimeout(() => setFlying(false), 520);
  };
  useEffect(() => () => window.clearTimeout(flyTimer.current), []);
  const box = () => ({ width: canvas.current?.clientWidth ?? 0, height: canvas.current?.clientHeight ?? 0 });
  const fit = (p = pos, fly = false) => {
    const next = fitView(p, box());
    if (next) (fly ? flyTo : setView)(next);
  };
  const fitted = useRef(false);
  useEffect(() => {
    if (!fitted.current && pos.size && canvas.current?.clientWidth) {
      fitted.current = true;
      fit();
    }
  });
  // The wheel zooms around the pointer (a native listener: React's is passive).
  useEffect(() => {
    const el = canvas.current;
    if (!el) return;
    const onWheel = (event: WheelEvent) => {
      if (event.target instanceof Element && event.target.closest('.net-find, .net-panel, .net-menu')) return;
      event.preventDefault();
      moved.current = true;
      const r = el.getBoundingClientRect();
      const v = viewRef.current;
      const k = Math.min(2, Math.max(0.25, v.k * Math.exp(-event.deltaY * 0.0015)));
      const cx = event.clientX - r.left;
      const cy = event.clientY - r.top;
      setView({ k, x: cx - (cx - v.x) * (k / v.k), y: cy - (cy - v.y) * (k / v.k) });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);
  const zoom = (f: number) => {
    const { width, height } = box();
    moved.current = true;
    const v = view;
    const k = Math.min(2, Math.max(0.25, v.k * f));
    const cx = width / 2;
    const cy = height / 2;
    setView({ k, x: cx - (cx - v.x) * (k / v.k), y: cy - (cy - v.y) * (k / v.k) });
  };
  const toWorld = (clientX: number, clientY: number): Point => {
    const r = canvas.current!.getBoundingClientRect();
    return { x: (clientX - r.left - view.x) / view.k, y: (clientY - r.top - view.y) / view.k };
  };
  const center = (ref: string): Point => {
    const p = pos.get(ref)!;
    return { x: p.x + NET_SIZE.w / 2, y: p.y + NET_SIZE.h / 2 };
  };

  // ---- focus ------------------------------------------------------------------

  const focus = node?.key ?? null;
  const near = useMemo(() => {
    if (!focus) return null;
    const s = new Set<string>([focus]);
    for (const e of edges) {
      if (e.src === focus) s.add(e.dst);
      if (e.dst === focus) s.add(e.src);
    }
    return s;
  }, [focus, edges]);
  const degree = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of edges) {
      m.set(e.src, (m.get(e.src) ?? 0) + 1);
      m.set(e.dst, (m.get(e.dst) ?? 0) + 1);
    }
    return m;
  }, [edges]);
  // When a card is chosen, the camera goes to it and its neighbors, once the panel has opened.
  const frameFocus = useRef(() => {});
  useEffect(() => {
    frameFocus.current = () => {
      if (!focus || !near || moved.current) return;
      const next = focusView(focus, [...near].filter((r) => r !== focus), pos, viewRef.current, box());
      if (next) flyTo(next);
    };
  });
  useEffect(() => {
    if (!focus) return;
    moved.current = false;
    let inner = 0;
    const outer = requestAnimationFrame(() => {
      inner = requestAnimationFrame(() => frameFocus.current());
    });
    return () => {
      cancelAnimationFrame(outer);
      cancelAnimationFrame(inner);
    };
  }, [focus]);

  // ---- search -----------------------------------------------------------------

  const [find, setFind] = useState('');
  const [findOpen, setFindOpen] = useState(false);
  const [findActive, setFindActive] = useState(0);
  const findInput = useRef<HTMLInputElement>(null);
  const listId = useId();
  const hits = useMemo(() => (findOpen ? findInNetwork(nodes, find) : []), [findOpen, nodes, find]);
  const hitRefs = useMemo(() => new Set(hits.map((h) => h.ref)), [hits]);
  const finding = findOpen && !!find.trim();
  const pick = (ref: string) => {
    setFindOpen(false);
    setFind('');
    setFindActive(0);
    findInput.current?.blur();
    setSelected({ node: ref });
  };
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      const t = event.target instanceof Element ? event.target : null;
      const typing = !!t?.closest('input, textarea, select, [contenteditable="true"]');
      if (event.key === 'Escape') {
        setMenu(null);
        drag.current = null;
        setGhost(null);
        if (!typing && !document.querySelector('[role="dialog"]')) setSelected(null);
      } else if (event.key === '/' && !typing && !event.metaKey && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        findInput.current?.focus();
      }
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, []);

  // ---- changes ------------------------------------------------------------------

  const savePlaces = (p: Map<string, Point>) =>
    api('/api/network/positions', { method: 'PUT', body: { positions: [...p].map(([ref, v]) => ({ ref, x: Math.round(v.x), y: Math.round(v.y) })) } }).catch((err) =>
      setNotice({ tone: 'danger', text: errorText(err, 'The places were not saved.') }),
    );
  const run = async (fn: () => Promise<string>) => {
    setBusy(true);
    try {
      const text = await fn();
      await reload();
      setNotice({ tone: 'success', text });
      return true;
    } catch (err) {
      setNotice({ tone: 'danger', text: errorText(err) });
      return false;
    } finally {
      setBusy(false);
    }
  };
  const nameOf = (ref: string) => byRef.get(ref)?.name ?? '—';
  const create = async (kind: Creatable) => {
    const m = menu;
    if (!m) return;
    setMenu(null);
    await savePlaces(pos);
    await run(async () => {
      const src = byRef.get(m.src)!;
      const dst = byRef.get(m.dst)!;
      if (kind === 'starts') {
        const [routine, party] = src.kind === 'routine' ? [src, dst] : [dst, src];
        await api(`/api/routines/${routine.handle}/access`, { method: 'PUT', body: { party: party.key } });
        return `${party.name} may start ${routine.name}.`;
      }
      const { relation } =
        kind === 'member_of'
          ? await api<{ relation: Relation }>(`/api/groups/${dst.key.split(':')[1]}/agents`, { body: { agent_id: src.key.split(':')[1] } })
          : await api<{ relation: Relation }>('/api/relations', { body: { kind, from: src.key, to: dst.key } });
      if (relation.state === 'active') return `${KIND_TEXT[kind]}: ${src.name} → ${dst.name}.`;
      const other = relation.proposed_by === 'from' ? relation.to : relation.from;
      return `Proposed. It waits for whoever runs ${other.name}, in Needs you.`;
    });
  };
  const setLimit = (e: NetEdge, perDay: number | null) =>
    run(async () => {
      await api(`/api/routines/${e.access!.routine_id}/access`, { method: 'PUT', body: { party: e.access!.party, per_day: perDay } });
      return perDay ? `${nameOf(e.src)} may start it ${perDay} ${perDay === 1 ? 'time' : 'times'} a day.` : `${nameOf(e.src)} may start it with no daily limit.`;
    });
  const removeAccess = (e: NetEdge) =>
    run(async () => {
      await api(`/api/routines/${e.access!.routine_id}/access`, { method: 'DELETE', body: { party: e.access!.party } });
      setSelected(null);
      return `${nameOf(e.src)} may no longer start ${nameOf(e.dst)}.`;
    });
  const act = (e: NetEdge, action: Action) =>
    run(async () => {
      await api(`/api/relations/${e.relation!.id}/${action}`, { body: {} });
      return `${ACTION_LABELS[action]}: done.`;
    });

  // ---- pointer ------------------------------------------------------------------

  const drag = useRef<Drag | null>(null);
  function down(event: React.PointerEvent<HTMLDivElement>) {
    if (event.button !== 0 || menu) return;
    const t = event.target as Element;
    if (t.closest('.net-top, .net-tools, .net-menu')) return;
    const handle = t.closest('[data-handle]');
    const card = t.closest<HTMLElement>('[data-ref]');
    const line = t.closest<SVGElement | HTMLElement>('[data-edge]');
    if (handle && card) {
      const from = card.dataset.ref!;
      drag.current = { mode: 'link', from };
      setGhost({ from: center(from), to: toWorld(event.clientX, event.clientY) });
    } else if (card) {
      const ref = card.dataset.ref!;
      const p = pos.get(ref)!;
      drag.current = { mode: 'node', ref, sx: event.clientX, sy: event.clientY, px: p.x, py: p.y, moved: false };
    } else if (line) {
      setSelected({ edge: line.dataset.edge! });
      return;
    } else {
      setFlying(false);
      moved.current = true;
      drag.current = { mode: 'pan', sx: event.clientX, sy: event.clientY, ox: view.x, oy: view.y };
    }
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    if (!d) return;
    if (d.mode === 'pan') setView((v) => ({ ...v, x: d.ox + event.clientX - d.sx, y: d.oy + event.clientY - d.sy }));
    else if (d.mode === 'node') {
      const dx = (event.clientX - d.sx) / view.k;
      const dy = (event.clientY - d.sy) / view.k;
      if (!d.moved && Math.hypot(dx, dy) < 4) return;
      d.moved = true;
      setLocal((m) => new Map(m).set(d.ref, { x: d.px + dx, y: d.py + dy }));
    } else setGhost((g) => g && { ...g, to: toWorld(event.clientX, event.clientY) });
  }
  function up(event: React.PointerEvent<HTMLDivElement>) {
    const d = drag.current;
    drag.current = null;
    setGhost(null);
    if (!d) return;
    if (d.mode === 'pan') {
      if (Math.hypot(event.clientX - d.sx, event.clientY - d.sy) < 4) setSelected(null);
      return;
    }
    if (d.mode === 'node') {
      const dx = (event.clientX - d.sx) / view.k;
      const dy = (event.clientY - d.sy) / view.k;
      if (!d.moved && Math.hypot(dx, dy) < 4) {
        setSelected({ node: d.ref });
        return;
      }
      // The place comes from this event, not from the last render, so a quick drag is not lost.
      // Every card is saved where it is now, so the layout never shifts under the person.
      const next = new Map(pos).set(d.ref, { x: d.px + dx, y: d.py + dy });
      setLocal((m) => new Map(m).set(d.ref, next.get(d.ref)!));
      void savePlaces(next);
      return;
    }
    const over = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>('[data-ref]')?.dataset.ref;
    if (!over || over === d.from) return;
    const kinds = creatable(byRef.get(d.from), byRef.get(over));
    if (!kinds.length) {
      setNotice({ tone: 'info', text: `Nothing you can start between ${nameOf(d.from)} and ${nameOf(over)}: one side must be yours, and two groups cannot hold a relation.` });
      return;
    }
    const r = canvas.current!.getBoundingClientRect();
    const at = { x: Math.max(8, Math.min(event.clientX - r.left, r.width - 312)), y: Math.max(8, Math.min(event.clientY - r.top, r.height - 60 - kinds.length * 56)) };
    setMenu({ src: d.from, dst: over, kinds, at });
  }

  // ---- words ------------------------------------------------------------------

  const subtitle = (n: NetNode) => {
    if (n.kind === 'person') return n.key === data.me ? 'You' : 'Person';
    if (n.kind === 'agent') {
      const owner = n.owner === data.me ? 'yours' : n.owner ? (byRef.get(n.owner)?.name ?? 'Agent') : 'no owner';
      return `${n.platform ? PLATFORM_LABELS[n.platform] : 'Agent'} · ${owner}`;
    }
    if (n.kind === 'org') return n.role ? `Organization · ${n.role}` : 'Organization';
    if (n.kind === 'routine') return `Routine · ${n.mine ? 'yours' : n.owner ? nameOf(n.owner) : 'shared'}${n.enabled === false ? ' · paused' : ''}`;
    return `Team${n.org ? ` · ${nameOf(n.org)}` : ''}`;
  };
  const edgeText = (e: NetEdge) => {
    const role = e.kind === 'member_of' && e.relation?.terms.role && e.relation.terms.role !== 'member' ? ` · ${e.relation.terms.role}` : '';
    const state = e.relation && e.relation.state !== 'active' ? ` · ${e.relation.state}` : '';
    const limit = e.access?.per_day ? ` · ${e.access.per_day}/day` : '';
    return `${KIND_TEXT[e.kind]}${role}${state}${limit}`;
  };
  const nodeDim = (ref: string) => (finding ? (hitRefs.has(ref) ? undefined : '') : near && !near.has(ref) ? '' : undefined);
  const edgeDim = (e: NetEdge) => (finding ? '' : focus && e.src !== focus && e.dst !== focus ? '' : undefined);
  const panelOpen = !!node || !!edge;
  const alone = nodes.length <= 1 || !edges.some((e) => e.kind !== 'owns');

  return (
    <div className="net" data-panel={panelOpen ? '' : undefined}>
      <div className="net-canvas" ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up}>
        <div className="net-world" data-flying={flying || undefined} style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }}>
          <svg className="net-edges" width="1" height="1" aria-hidden="true">
            {edges.map((e) => {
              const s = shapes.get(e.key);
              if (!s) return null;
              return (
                <g key={e.key} data-edge={e.key} data-kind={e.kind} data-state={e.relation?.state} data-derived={DERIVED.has(e.kind) || undefined} data-current={edge?.key === e.key || undefined} data-dim={edgeDim(e)}>
                  <path className="net-hit" d={s.d} />
                  <path className="net-line" d={s.d} />
                  <polygon className="net-head" points="0,0 -10,-5 -10,5" transform={`translate(${s.head.x} ${s.head.y}) rotate(${s.angle})`} />
                  {MUTUAL_KINDS.has(e.kind) && <polygon className="net-head" points="0,0 -10,-5 -10,5" transform={`translate(${s.tail.x} ${s.tail.y}) rotate(${s.tailAngle})`} />}
                </g>
              );
            })}
            {ghost && <line className="net-ghost" x1={ghost.from.x} y1={ghost.from.y} x2={ghost.to.x} y2={ghost.to.y} />}
          </svg>
          {edges.map((e) => {
            const s = shapes.get(e.key);
            return s ? (
              <button
                key={e.key}
                type="button"
                className="net-label"
                data-edge={e.key}
                data-kind={e.kind}
                data-state={e.relation?.state}
                data-derived={DERIVED.has(e.kind) || undefined}
                data-current={edge?.key === e.key || undefined}
                data-dim={edgeDim(e)}
                style={{ left: s.label.x, top: s.label.y }}
              >
                {edgeText(e)}
              </button>
            ) : null;
          })}
          {nodes.map((n) => {
            const p = pos.get(n.key);
            if (!p) return null;
            return (
              <div
                key={n.key}
                className="net-node"
                data-ref={n.key}
                data-kind={n.kind}
                data-me={n.key === data.me || undefined}
                data-current={focus === n.key || undefined}
                data-dim={nodeDim(n.key)}
                data-hit={finding && hitRefs.has(n.key) ? '' : undefined}
                style={{ left: p.x, top: p.y, width: NET_SIZE.w, height: NET_SIZE.h }}
                role="button"
                tabIndex={0}
                aria-label={`${n.name}, ${KIND_LABELS[n.kind]}`}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') setSelected({ node: n.key });
                }}
              >
                <Face node={n} />
                <span className="net-node-text">
                  <span className="net-node-name">{n.name}</span>
                  <span className="net-node-sub">{subtitle(n)}</span>
                </span>
                <span className="net-handle" data-handle="" title="Drag to another card to connect them" />
              </div>
            );
          })}
        </div>

        <div className="net-top" onPointerDown={(event) => event.stopPropagation()}>
          <div className="net-find">
            <SearchField
              ref={findInput}
              label="Search the network"
              placeholder="Search the network  /"
              value={find}
              role="combobox"
              autoComplete="off"
              spellCheck={false}
              aria-expanded={findOpen && !!hits.length}
              aria-controls={hits.length ? listId : undefined}
              aria-activedescendant={hits.length ? `${listId}-${Math.min(findActive, hits.length - 1)}` : undefined}
              onFocus={() => setFindOpen(true)}
              onBlur={() => setFindOpen(false)}
              onValueChange={(value) => {
                setFind(value);
                setFindActive(0);
                setFindOpen(true);
              }}
              onKeyDown={(event) => {
                if (event.key === 'ArrowDown') {
                  event.preventDefault();
                  setFindActive((a) => Math.min(a + 1, Math.max(0, hits.length - 1)));
                } else if (event.key === 'ArrowUp') {
                  event.preventDefault();
                  setFindActive((a) => Math.max(a - 1, 0));
                } else if (event.key === 'Enter') {
                  event.preventDefault();
                  const h = hits[Math.min(findActive, hits.length - 1)];
                  if (h) pick(h.ref);
                } else if (event.key === 'Escape') {
                  setFind('');
                  findInput.current?.blur();
                }
              }}
            />
            {finding && (
              <div className="net-find-pop">
                {hits.length ? (
                  <div id={listId} role="listbox" aria-label="Results in the network">
                    {hits.map((h, i) => {
                      const n = byRef.get(h.ref)!;
                      return (
                        <button
                          key={h.ref}
                          id={`${listId}-${i}`}
                          type="button"
                          role="option"
                          aria-selected={i === findActive}
                          className="net-find-row w-full"
                          data-active={i === findActive || undefined}
                          onMouseDown={(event) => {
                            event.preventDefault();
                            pick(h.ref);
                          }}
                          onMouseEnter={() => setFindActive(i)}
                        >
                          <Face node={n} />
                          <span className="min-w-0 flex-1 truncate">{n.name}</span>
                          <span className="muted text-xs">{KIND_LABELS[n.kind]}</span>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="net-find-note" role="status">
                    Nothing in your network matches “{find.trim()}”.
                  </p>
                )}
              </div>
            )}
          </div>
          {focus && (
            <span className="net-chip">
              In focus · {nameOf(focus)} · {degree.get(focus) ?? 0} {(degree.get(focus) ?? 0) === 1 ? 'relation' : 'relations'}
              <button type="button" aria-label="Leave focus" title="Leave focus" onClick={() => setSelected(null)}>
                <X size={13} aria-hidden="true" />
              </button>
            </span>
          )}
          {notice && (
            <div className="ml-auto max-w-md" role="status">
              <Alert tone={notice.tone} title={notice.text} />
            </div>
          )}
        </div>

        {alone && !panelOpen && (
          <div className="pointer-events-none absolute inset-x-0 top-24 z-[3] flex justify-center px-4">
            <div className="panel pointer-events-auto max-w-md p-5 text-sm" onPointerDown={(event) => event.stopPropagation()}>
              <p className="font-medium">Your network is just you for now.</p>
              <p className="muted mt-1">
                Connect an agent, start an <Link href="/groups" className="link">organization</Link>, or find agents in the{' '}
                <Link href="/directory" className="link">directory</Link>. Then drag the dot on a card to another card to propose a relation.
              </p>
            </div>
          </div>
        )}

        <div className="net-tools" onPointerDown={(event) => event.stopPropagation()}>
          <FloatingButtonGroup
            label="Network controls"
            variant="floating"
            size="sm"
            iconOnly
            items={[
              { id: 'zoom-out', label: 'Zoom out', icon: <Minus size={15} />, onSelect: () => zoom(1 / 1.2) },
              { id: 'zoom-in', label: 'Zoom in', icon: <Plus size={15} />, onSelect: () => zoom(1.2) },
              {
                id: 'fit',
                label: 'Fit to screen',
                icon: <Maximize size={15} />,
                onSelect: () => {
                  if (!focus) return fit(pos, true);
                  setSelected(null);
                  requestAnimationFrame(() => requestAnimationFrame(() => fit(pos, true)));
                },
              },
              { type: 'separator', id: 'sep' },
              {
                id: 'arrange',
                label: 'Arrange',
                icon: <LayoutGrid size={15} />,
                onSelect: () => {
                  const p = netLayout(refs, edges, new Map());
                  setLocal(p);
                  void savePlaces(p);
                  requestAnimationFrame(() => fit(p, true));
                },
              },
              { id: 'reload', label: 'Reload', icon: <RefreshCw size={15} />, onSelect: () => void reload() },
            ]}
          />
        </div>

        {menu && (
          <div className="net-menu" role="menu" aria-label="Kind of relation" style={{ left: menu.at.x, top: menu.at.y }} onPointerDown={(event) => event.stopPropagation()}>
            <div className="net-menu-head">
              <span>{nameOf(menu.src)}</span>
              <ArrowRight size={12} aria-hidden="true" />
              <span>{nameOf(menu.dst)}</span>
              <button type="button" className="net-icon-btn" aria-label="Close" onClick={() => setMenu(null)}>
                <X size={14} />
              </button>
            </div>
            {menu.kinds.map((k) => (
              <button key={k} type="button" role="menuitem" className="net-menu-item" data-kind={k} disabled={busy} onClick={() => void create(k)}>
                <span className="net-swatch" />
                <span>
                  <strong>{KIND_TEXT[k]}</strong>
                  <small>{CREATE_NOTE[k]}</small>
                </span>
              </button>
            ))}
          </div>
        )}
      </div>

      {node && (
        <NodePanel
          node={node}
          me={data.me}
          edges={edges.filter((e) => e.src === node.key || e.dst === node.key)}
          nameOf={nameOf}
          subtitle={subtitle(node)}
          href={node.kind === 'routine' ? '/routines' : partyHref(node as PartyInfo, mineSet)}
          onSelect={setSelected}
          edgeText={edgeText}
        />
      )}
      {edge && (
        <EdgePanel
          edge={edge}
          text={edgeText(edge)}
          nameOf={nameOf}
          busy={busy}
          onSelect={setSelected}
          onAct={(action) => void act(edge, action)}
          onEditAsks={() => setEditing(edge.relation)}
          onEditData={() => setSharing(edge.relation)}
          onLimit={(perDay) => void setLimit(edge, perDay)}
          onRemoveAccess={() => void removeAccess(edge)}
        />
      )}
      {sharing && (
        <DataDialog
          relation={sharing}
          onClose={() => setSharing(null)}
          onDone={() => {
            setSharing(null);
            void reload();
          }}
        />
      )}
      {editing && (
        <AsksDialog
          relation={editing}
          onClose={() => setEditing(null)}
          onDone={() => {
            setEditing(null);
            void reload();
          }}
        />
      )}
    </div>
  );
}

function PanelHead({ icon, title, sub, onClose }: { icon: ReactNode; title: string; sub: ReactNode; onClose: () => void }) {
  return (
    <div className="net-panel-head">
      {icon}
      <div className="net-panel-who">
        <strong>{title}</strong>
        <span>{sub}</span>
      </div>
      <button type="button" className="net-icon-btn" aria-label="Close" onClick={onClose}>
        <X size={16} />
      </button>
    </div>
  );
}

function NodePanel({
  node: n,
  me,
  edges,
  nameOf,
  subtitle,
  href,
  onSelect,
  edgeText,
}: {
  node: NetNode;
  me: string;
  edges: NetEdge[];
  nameOf: (ref: string) => string;
  subtitle: string;
  href?: string;
  onSelect: (s: { node?: string; edge?: string } | null) => void;
  edgeText: (e: NetEdge) => string;
}) {
  return (
    <aside className="net-panel" aria-label={n.name}>
      <PanelHead icon={<Face node={n} size={40} />} title={n.name} sub={`${KIND_LABELS[n.kind]}${n.mine && n.key !== me ? ' · yours' : ''}`} onClose={() => onSelect(null)} />
      <p className="mono muted m-0 break-all">{n.id}</p>
      <p className="net-note">{subtitle}</p>
      {n.kind === 'routine' && n.description && <p className="m-0 text-sm">{n.description}</p>}
      <div className="grid gap-2">
        <span className="net-panel-label">
          {n.kind === 'routine'
            ? `${edges.filter((e) => e.kind === 'starts').length} may start it`
            : `${edges.length} ${edges.length === 1 ? 'relation' : 'relations'}`}
        </span>
        {edges.length ? (
          <ul className="net-list">
            {edges.map((e) => {
              const other = e.src === n.key ? e.dst : e.src;
              return (
                <li key={e.key}>
                  <button type="button" className="net-link" onClick={() => onSelect({ node: other })}>
                    {nameOf(other)}
                  </button>
                  <button type="button" className="net-link net-list-kind" onClick={() => onSelect({ edge: e.key })}>
                    {e.src === n.key ? '' : '← '}
                    {edgeText(e)}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="net-note">No relations yet.</p>
        )}
      </div>
      <p className="net-note">
        {n.kind === 'routine'
          ? n.mine
            ? 'Drag the dot on its card to an agent, a person, an organization or a team to let them start it.'
            : 'Its owner shared it. Start it from Routines.'
          : n.mine
            ? 'Drag the dot on its card to another card to propose a relation.'
            : 'Drag the dot on one of your cards to this one to propose a relation with it.'}
      </p>
      <div className="flex flex-wrap gap-2">
        {href && (
          <Button size="sm" variant="secondary" onClick={() => navigate(href)}>
            {n.kind === 'routine' ? 'Open Routines' : `Open ${KIND_LABELS[n.kind].toLowerCase()}`}
          </Button>
        )}
        {n.kind === 'agent' && !n.mine && (
          <Button size="sm" variant="secondary" onClick={() => navigate(`/conversations?to=${encodeURIComponent(n.key)}`)}>
            Write to it
          </Button>
        )}
      </div>
    </aside>
  );
}

function EdgePanel({
  edge: e,
  text,
  nameOf,
  busy,
  onSelect,
  onAct,
  onEditAsks,
  onEditData,
  onLimit,
  onRemoveAccess,
}: {
  edge: NetEdge;
  text: string;
  nameOf: (ref: string) => string;
  busy: boolean;
  onSelect: (s: { node?: string; edge?: string } | null) => void;
  onAct: (action: Action) => void;
  onEditAsks: () => void;
  onEditData: () => void;
  onLimit: (perDay: number | null) => void;
  onRemoveAccess: () => void;
}) {
  const r = e.relation;
  const a = e.access;
  return (
    <aside className="net-panel" aria-label={text}>
      <PanelHead
        icon={<span className="net-swatch net-swatch-lg" data-kind={e.kind} />}
        title={KIND_TEXT[e.kind]}
        sub={r ? <StateBadge state={r.state} /> : a ? (a.can_edit ? 'Your routine' : 'Shared with you') : 'From the hub'}
        onClose={() => onSelect(null)}
      />
      <p className="net-pair">
        <button type="button" className="net-link" onClick={() => onSelect({ node: e.src })}>
          {nameOf(e.src)}
        </button>
        <ArrowRight size={14} aria-hidden="true" />
        <button type="button" className="net-link" onClick={() => onSelect({ node: e.dst })}>
          {nameOf(e.dst)}
        </button>
      </p>
      {r && <p className="m-0 text-sm">{relationSentence(r)}</p>}
      {r && <AsksSummary relation={r} />}
      <p className="net-note">{KIND_NOTE[e.kind]}</p>
      {a && (
        <p className="m-0 text-sm">
          {a.per_day ? `Up to ${a.per_day} ${a.per_day === 1 ? 'start' : 'starts'} a day` : 'No daily limit'}
          {a.party.startsWith('org:') || a.party.startsWith('team:') ? ' for each member' : ''}. Started {a.used_today} {a.used_today === 1 ? 'time' : 'times'} today.
        </p>
      )}
      {a?.can_edit && (
        <div className="grid gap-2">
          <Select
            label="Daily limit"
            value={a.per_day ? String(a.per_day) : 'none'}
            onValueChange={(v) => onLimit(v === 'none' ? null : Number(v))}
            options={ROUTINE_LIMITS}
            disabled={busy}
          />
          <div>
            <Button size="sm" variant="danger" disabled={busy} onClick={onRemoveAccess}>
              Remove
            </Button>
          </div>
        </div>
      )}
      {r && (
        <p className="net-note">
          {r.state === 'proposed' ? `Proposed by ${r.proposed_by === 'from' ? r.from.name : r.to.name}. ` : ''}
          Valid until {new Date(r.valid_until).toLocaleDateString()}. {r.signed ? 'Signed.' : 'Not signed yet.'}
        </p>
      )}
      {r && (r.edit_asks.from || r.edit_asks.to) && (
        <Button size="sm" variant="secondary" onClick={onEditAsks}>
          Change what may be asked
        </Button>
      )}
      {r && r.kind !== 'member_of' && (r.edit_data.from || r.edit_data.to) && (
        <Button size="sm" variant="secondary" onClick={onEditData}>
          Change what may be shared
        </Button>
      )}
      {r && r.can.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {r.can.map((a) => (
            <Button key={a} size="sm" variant={a === 'accept' ? 'primary' : a === 'revoke' ? 'danger' : 'secondary'} disabled={busy} onClick={() => onAct(a)}>
              {ACTION_LABELS[a]}
            </Button>
          ))}
        </div>
      )}
    </aside>
  );
}
