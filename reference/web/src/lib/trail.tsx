import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Crumb } from '@/components/arc/blocks/sidebar-rail/sidebar-rail';
import { useLocation } from './router';

/**
 * The trail in the top bar. The shell knows each section; a detail page knows what it shows, such as an
 * organization's name and, for a team, the organization above it. The page names its steps after the root,
 * and the steps before the last are links back, so pages need no back link of their own.
 */
type SetTrail = (path: string, crumbs: Crumb[] | null) => void;
const TrailContext = createContext<SetTrail>(() => {});
export const TrailProvider = TrailContext.Provider;

/** The shell's side: the steps a page named, kept with the path they belong to so a page left behind cannot leave its own. */
export function usePageTrail(): [{ path: string; crumbs: Crumb[] } | null, SetTrail] {
  const [trail, setTrail] = useState<{ path: string; crumbs: Crumb[] } | null>(null);
  const set = useCallback<SetTrail>((path, crumbs) => setTrail((current) => (crumbs ? { path, crumbs } : current?.path === path ? null : current)), []);
  return [trail, set];
}

/** A page's side: its steps after the root, or null while it has nothing to name yet. */
export function useTrail(crumbs: Crumb[] | null) {
  const set = useContext(TrailContext);
  const { path } = useLocation();
  const key = crumbs ? JSON.stringify(crumbs) : '';
  useEffect(() => {
    if (!crumbs) return;
    set(path, crumbs);
    return () => set(path, null);
    // The steps are compared by value, so a page that renders new arrays with the same words sets them once.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, path, set]);
}
