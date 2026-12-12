import type { NetEdge, NetEdgeKind, NetNode } from './api';

/**
 * The network canvas, as pure functions: where cards sit, how arrows bend and
 * where the camera goes. Ported from the Network of beings, which draws an
 * organization the same way.
 *
 * Coordinates are world coordinates of a card's top-left corner.
 */

export const NET_SIZE = { w: 196, h: 52 } as const;
export interface Point {
  x: number;
  y: number;
}

const isGroup = (ref: string) => ref.startsWith('org:') || ref.startsWith('team:');

/**
 * Where each card goes: its saved place when there is one; the others by a
 * deterministic force layout (all repel, edges pull, a little gravity), with
 * saved cards held still.
 */
export function netLayout(refs: string[], edges: Pick<NetEdge, 'src' | 'dst'>[], saved: Map<string, Point>, iterations = 260): Map<string, Point> {
  const pos = new Map<string, Point>();
  const free = refs.filter((r) => !saved.has(r));
  // Start: free cards on a grid, people and agents first and groups to the right, stable by order.
  const parties = free.filter((r) => !isGroup(r));
  const groups = free.filter(isGroup);
  const cols = Math.max(1, Math.ceil(Math.sqrt(parties.length || 1)));
  parties.forEach((r, i) => pos.set(r, { x: (i % cols) * 280, y: Math.floor(i / cols) * 150 }));
  groups.forEach((r, i) => pos.set(r, { x: cols * 280 + 120, y: i * 130 }));
  for (const r of refs) if (saved.has(r)) pos.set(r, { ...saved.get(r)! });
  if (!free.length) return pos;
  const linked = edges.filter((e) => pos.has(e.src) && pos.has(e.dst) && e.src !== e.dst);
  const ideal = 280;
  for (let it = 0; it < iterations; it++) {
    const cool = 1 - it / iterations;
    const force = new Map<string, Point>(refs.map((r) => [r, { x: 0, y: 0 }]));
    for (let i = 0; i < refs.length; i++) {
      for (let j = i + 1; j < refs.length; j++) {
        const a = pos.get(refs[i]!)!;
        const b = pos.get(refs[j]!)!;
        let dx = a.x - b.x;
        let dy = a.y - b.y;
        let d2 = dx * dx + dy * dy;
        if (d2 < 1) {
          dx = i - j || 1;
          dy = 1;
          d2 = dx * dx + dy * dy;
        }
        const d = Math.sqrt(d2);
        const f = (ideal * ideal) / d;
        const fa = force.get(refs[i]!)!;
        const fb = force.get(refs[j]!)!;
        fa.x += (dx / d) * f;
        fa.y += (dy / d) * f;
        fb.x -= (dx / d) * f;
        fb.y -= (dy / d) * f;
      }
    }
    for (const e of linked) {
      const a = pos.get(e.src)!;
      const b = pos.get(e.dst)!;
      const dx = a.x - b.x;
      const dy = a.y - b.y;
      const d = Math.max(1, Math.hypot(dx, dy));
      const f = (d * d) / ideal;
      const fa = force.get(e.src)!;
      const fb = force.get(e.dst)!;
      fa.x -= (dx / d) * f;
      fa.y -= (dy / d) * f;
      fb.x += (dx / d) * f;
      fb.y += (dy / d) * f;
    }
    // Gravity toward the middle, so cards without relations are not pushed far away.
    let cx = 0;
    let cy = 0;
    for (const r of refs) {
      const p = pos.get(r)!;
      cx += p.x;
      cy += p.y;
    }
    cx /= refs.length;
    cy /= refs.length;
    for (const r of free) {
      const p = pos.get(r)!;
      const f = force.get(r)!;
      f.x += (cx - p.x) * 2;
      f.y += (cy - p.y) * 2;
    }
    const step = 40 * cool + 2;
    for (const r of free) {
      const f = force.get(r)!;
      const p = pos.get(r)!;
      const m = Math.max(1, Math.hypot(f.x, f.y));
      p.x += (f.x / m) * Math.min(step, m);
      p.y += (f.y / m) * Math.min(step, m);
    }
  }
  for (const r of free) {
    const p = pos.get(r)!;
    p.x = Math.round(p.x);
    p.y = Math.round(p.y);
  }
  return pos;
}

export interface View {
  x: number;
  y: number;
  k: number;
}

/** Room left for the search above and the toolbar below. */
export const FRAME = { min: 0.6, max: 1, top: 72, bottom: 76, side: 40 } as const;

/** The view that fits every card between the search and the toolbar. */
export function fitView(pos: Map<string, Point>, box: { width: number; height: number }): View | null {
  if (!pos.size) return null;
  const all = [...pos.values()];
  const minX = Math.min(...all.map((v) => v.x));
  const minY = Math.min(...all.map((v) => v.y));
  const w = Math.max(...all.map((v) => v.x)) + NET_SIZE.w - minX;
  const h = Math.max(...all.map((v) => v.y)) + NET_SIZE.h - minY;
  const k = Math.max(0.3, Math.min(1, (box.width - 96) / w, (box.height - FRAME.top - FRAME.bottom) / h));
  return { k, x: (box.width - w * k) / 2 - minX * k, y: Math.max(FRAME.top, (box.height - h * k) / 2) - minY * k };
}

/**
 * Where to put the camera to show a card and the cards linked to it: all in
 * view, zoom between `min` and `max`. Null when they are already in view and
 * readable, so the camera stays put.
 */
export function focusView(focus: string, near: string[], pos: Map<string, Point>, view: View, box: { width: number; height: number }): View | null {
  const own = pos.get(focus);
  if (!own) return null;
  const pts = [own, ...near.map((r) => pos.get(r)).filter((p): p is Point => !!p)];
  const inside = (p: Point) => {
    const sx = p.x * view.k + view.x;
    const sy = p.y * view.k + view.y;
    return sx >= 16 && sx + NET_SIZE.w * view.k <= box.width - 16 && sy >= FRAME.top && sy + NET_SIZE.h * view.k <= box.height - FRAME.bottom;
  };
  if (view.k >= FRAME.min && pts.every(inside)) return null;
  const minX = Math.min(...pts.map((p) => p.x));
  const minY = Math.min(...pts.map((p) => p.y));
  const w = Math.max(...pts.map((p) => p.x)) + NET_SIZE.w - minX;
  const h = Math.max(...pts.map((p) => p.y)) + NET_SIZE.h - minY;
  const fit = Math.min(FRAME.max, (box.width - 2 * FRAME.side) / w, (box.height - FRAME.top - FRAME.bottom) / h);
  const k = Math.max(FRAME.min, fit);
  const fits = w * k <= box.width - 32 && h * k <= box.height - FRAME.top - FRAME.bottom;
  const c = fits ? { x: minX + w / 2, y: minY + h / 2 } : { x: own.x + NET_SIZE.w / 2, y: own.y + NET_SIZE.h / 2 };
  return { k, x: box.width / 2 - c.x * k, y: (FRAME.top + box.height - FRAME.bottom) / 2 - c.y * k };
}

/** Where a line leaving a card's center in direction (dx, dy) crosses its border. */
export function boxExit(center: Point, dx: number, dy: number, pad = 4): Point {
  const hw = NET_SIZE.w / 2 + pad;
  const hh = NET_SIZE.h / 2 + pad;
  if (!dx && !dy) return center;
  const t = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity);
  return { x: center.x + dx * t, y: center.y + dy * t };
}

/** Relations that go both ways: one line with a head at each end. */
export const MUTUAL_KINDS: ReadonlySet<NetEdgeKind> = new Set<NetEdgeKind>(['talks_to']);

export interface EdgeShape {
  d: string;
  label: Point;
  head: Point;
  angle: number;
  tail: Point;
  tailAngle: number;
}

/**
 * One curve per edge. Edges between the same two cards fan out side by side;
 * the arrowhead sits on the border of the target card.
 */
export function edgeShapes(edges: Pick<NetEdge, 'key' | 'src' | 'dst'>[], pos: Map<string, Point>): Map<string, EdgeShape> {
  const out = new Map<string, EdgeShape>();
  const pairs = new Map<string, string[]>();
  const pairKey = (a: string, b: string) => [a, b].sort().join('|');
  for (const e of edges) {
    if (!pos.has(e.src) || !pos.has(e.dst)) continue;
    const k = pairKey(e.src, e.dst);
    pairs.set(k, [...(pairs.get(k) ?? []), e.key]);
  }
  const center = (r: string): Point => {
    const p = pos.get(r)!;
    return { x: p.x + NET_SIZE.w / 2, y: p.y + NET_SIZE.h / 2 };
  };
  const r1 = (v: number) => Math.round(v * 10) / 10;
  for (const e of edges) {
    if (!pos.has(e.src) || !pos.has(e.dst)) continue;
    const group = pairs.get(pairKey(e.src, e.dst))!;
    const i = group.indexOf(e.key);
    const n = group.length;
    // The fan is measured along the pair's canonical direction, so A→B and B→A do not overlap.
    const [ca, cb] = e.src < e.dst ? [center(e.src), center(e.dst)] : [center(e.dst), center(e.src)];
    const len = Math.max(1, Math.hypot(cb.x - ca.x, cb.y - ca.y));
    const nx = -(cb.y - ca.y) / len;
    const ny = (cb.x - ca.x) / len;
    const bend = (i - (n - 1) / 2) * 46;
    const a = center(e.src);
    const b = center(e.dst);
    const mid = { x: (a.x + b.x) / 2 + nx * bend, y: (a.y + b.y) / 2 + ny * bend };
    const start = boxExit(a, mid.x - a.x, mid.y - a.y, 6);
    const end = boxExit(b, mid.x - b.x, mid.y - b.y, 6);
    // The quadratic's control point, so the curve passes through `mid` at t = 0.5.
    const c = { x: 2 * mid.x - (start.x + end.x) / 2, y: 2 * mid.y - (start.y + end.y) / 2 };
    out.set(e.key, {
      d: `M${r1(start.x)},${r1(start.y)} Q${r1(c.x)},${r1(c.y)} ${r1(end.x)},${r1(end.y)}`,
      label: { x: r1(mid.x), y: r1(mid.y) },
      head: { x: r1(end.x), y: r1(end.y) },
      angle: (Math.atan2(end.y - c.y, end.x - c.x) * 180) / Math.PI,
      tail: { x: r1(start.x), y: r1(start.y) },
      tailAngle: (Math.atan2(start.y - c.y, start.x - c.x) * 180) / Math.PI,
    });
  }
  return out;
}

export type Creatable = 'consults' | 'talks_to' | 'delegates' | 'informs' | 'reviews' | 'authorizes' | 'member_of' | 'starts';

/**
 * What a person can start by dragging from `src` to `dst`. The hub still
 * checks everything; this only keeps the menu to what can work.
 * - consults, talks_to and informs: one side must be the person's own, and not both groups;
 * - delegates: to an agent, with no group on either side;
 * - reviews and authorizes: between two agents;
 * - member_of: the person's own agent into a group they can open;
 * - starts: between the person's own routine and an agent, a person or a group
 *   (either way round), never its owner.
 */
export function creatable(src: NetNode | undefined, dst: NetNode | undefined): Creatable[] {
  if (!src || !dst || src.key === dst.key) return [];
  if (src.kind === 'routine' || dst.kind === 'routine') {
    const [routine, party] = src.kind === 'routine' ? [src, dst] : [dst, src];
    return routine.mine && party.kind !== 'routine' && party.key !== routine.owner ? ['starts'] : [];
  }
  const out: Creatable[] = [];
  if (src.kind === 'agent' && src.mine && isGroup(dst.key) && dst.role) out.push('member_of');
  if (!(src.mine || dst.mine)) return out;
  if (!(isGroup(src.key) && isGroup(dst.key))) out.push('consults', 'talks_to', 'informs');
  if (dst.kind === 'agent' && !isGroup(src.key)) out.push('delegates');
  if (src.kind === 'agent' && dst.kind === 'agent') out.push('reviews', 'authorizes');
  return out;
}

export interface FindHit {
  ref: string;
  name: string;
  score: number;
}

/** Cards whose name, handle or public id contain the query, best first. */
export function findInNetwork(nodes: NetNode[], query: string): FindHit[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const hits: FindHit[] = [];
  for (const n of nodes) {
    const name = n.name.toLowerCase();
    const at = name.indexOf(q);
    const score = at === 0 ? 0 : at > 0 ? (name[at - 1] === ' ' ? 1 : 2) : n.handle.toLowerCase().includes(q) || n.id.toLowerCase().includes(q) ? 3 : -1;
    if (score >= 0) hits.push({ ref: n.key, name: n.name, score });
  }
  return hits.sort((a, b) => a.score - b.score || a.name.localeCompare(b.name)).slice(0, 8);
}
