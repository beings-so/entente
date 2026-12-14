import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * A page's tools in the top bar, on the trail's line. The shell gives the place; the page renders its tools there
 * through a portal, so they keep their state and handlers in the page.
 */
const ToolsPlace = createContext<HTMLElement | null>(null);
export const ToolsPlaceProvider = ToolsPlace.Provider;

/** Below this width the top bar keeps the trail alone, and a page's tools stay at the top of the page. */
const ROOM = 640;

function useRoom(place: HTMLElement | null) {
  const [room, setRoom] = useState(false);
  // Measured before paint, so the tools never show in the page for a frame before moving up.
  useLayoutEffect(() => {
    const bar = place?.closest('header');
    if (!bar) return;
    setRoom(bar.getBoundingClientRect().width >= ROOM);
    const observer = new ResizeObserver(([entry]) => setRoom(entry!.contentRect.width >= ROOM));
    observer.observe(bar);
    return () => observer.disconnect();
  }, [place]);
  return room;
}

/**
 * A page's tools, in this order: filter, search, then create, or what the page can do to what it shows. They sit at
 * the right end of the top bar; on a narrow screen they stay where the page puts them, on the right.
 */
export function PageTools({ children }: { children: ReactNode }) {
  const place = useContext(ToolsPlace);
  const room = useRoom(place);
  const row = <div className="ml-auto flex flex-wrap items-center justify-end gap-2">{children}</div>;
  return place && room ? createPortal(row, place) : row;
}
