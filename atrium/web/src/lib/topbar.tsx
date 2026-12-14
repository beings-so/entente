import { createContext, useContext, useLayoutEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Info } from 'lucide-react';
import { Button } from '@/components/arc/button/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/arc/popover/popover';
import { useT } from './i18n';

/**
 * What a page puts in the top bar: its tools on the trail's line, at the right end, and what the page is for, behind an
 * i beside the trail. Pages have no title of their own: the trail names them. The shell gives the places; the page
 * renders there through a portal, so its tools keep their state and handlers in the page.
 */
const ToolsPlace = createContext<HTMLElement | null>(null);
export const ToolsPlaceProvider = ToolsPlace.Provider;
const InfoPlace = createContext<HTMLElement | null>(null);
export const InfoPlaceProvider = InfoPlace.Provider;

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

/** What the page is for, in a panel that an i beside the trail opens. */
export function PageInfo({ children }: { children: ReactNode }) {
  const place = useContext(InfoPlace);
  const label = useT().shell.about;
  if (!place) return null;
  return createPortal(
    <Popover>
      <PopoverTrigger asChild>
        <Button size="sm" variant="ghost" aria-label={label} className="icon-button">
          <Info size={16} strokeWidth={1.75} aria-hidden="true" />
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-96 text-sm leading-relaxed">{children}</PopoverContent>
    </Popover>,
    place,
  );
}
