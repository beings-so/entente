import { useEffect, useState } from 'react';
import { intlLocale, messages } from './i18n';

/** "just now", "5 min ago", "3 h ago", "2 days ago", in the current language. */
export function ago(iso: string | null | undefined, now = Date.now()): string {
  const t = messages().common.time;
  if (!iso) return t.never;
  const seconds = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (seconds < 45) return t.justNow;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return t.minutesAgo(minutes);
  const hours = Math.round(minutes / 60);
  if (hours < 36) return t.hoursAgo(hours);
  return t.daysAgo(Math.round(hours / 24));
}

export function clock(iso: string): string {
  return new Date(iso).toLocaleString(intlLocale(), { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

/** A ticking "now", for relative labels. */
export function useNow(intervalMs = 15_000): number {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

/** Runs `fn` now and every `intervalMs` while the page is visible. */
export function usePolling(fn: () => void, intervalMs: number, deps: unknown[]) {
  useEffect(() => {
    fn();
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') fn();
    }, intervalMs);
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
}
