import type { Request } from 'express';
import { portuguese } from './i18n-pt.js';

/**
 * Atrium's server writes in English. When it answers a person whose Atrium
 * speaks Portuguese, it turns each sentence it knows into Portuguese on the
 * way out: errors from the app API, the reasons a message waits, and the
 * OAuth error pages. Agents, the MCP server and other hubs always read the
 * English, so the codes and sentences they act on never change with a
 * person's language. A sentence without Portuguese goes out in English.
 */
export type Locale = 'en' | 'pt';

/** The web app keeps the person's choice in this cookie, so pages the server renders follow it too. */
export const LOCALE_COOKIE = 'atrium_locale';

/** The language of the person behind a request: the web app's choice, else what the browser prefers. */
export function localeOf(req: Request): Locale {
  const chosen = new RegExp(`(?:^|;)\\s*${LOCALE_COOKIE}=(en|pt)\\s*(?:;|$)`).exec(req.headers.cookie ?? '')?.[1];
  return chosen === 'en' || chosen === 'pt' ? chosen : fromAcceptLanguage(req.headers['accept-language']);
}

/** The language Atrium speaks that an Accept-Language header ranks highest, or English. */
export function fromAcceptLanguage(header: string | undefined): Locale {
  let best: { locale: Locale; q: number } | undefined;
  for (const part of (header ?? '').split(',')) {
    const [tag = '', ...params] = part.trim().toLowerCase().split(';');
    const lang = tag.split('-')[0];
    if (lang !== 'en' && lang !== 'pt') continue;
    const weight = params.map((p) => p.trim()).find((p) => p.startsWith('q='));
    const q = weight ? Number(weight.slice(2)) : 1;
    if (q > 0 && (!best || q > best.q)) best = { locale: lang, q };
  }
  return best?.locale ?? 'en';
}

/** A sentence in a person's language: its Portuguese when there is one, else the English as it is. */
export function translate(text: string, locale: Locale): string {
  return locale === 'pt' ? (portuguese(text) ?? text) : text;
}

/** `translate` for the person behind a request. */
export const say = (req: Request, text: string): string => translate(text, localeOf(req));
