import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { session, startAtrium, type Session } from './helpers.js';

/**
 * Sign-in with GitHub and Google, against fake provider endpoints. Checks
 * PKCE and state, account linking by verified e-mail, sessions, operators,
 * and adopting agents from before accounts existed.
 */
let atrium: Awaited<ReturnType<typeof startAtrium>>;
let base: string;
const seen: { url: string; body: string }[] = [];
let googleProfile: Record<string, unknown> = { sub: 'g-1', email: 'op@example.test', email_verified: true, name: 'Op Google', picture: 'https://img.example/g.png' };

const fakeFetch: typeof fetch = async (input, init) => {
  const url = String(input);
  seen.push({ url, body: init?.body ? String(init.body) : '' });
  const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  if (url === 'https://github.com/login/oauth/access_token') {
    const form = new URLSearchParams(String(init?.body));
    return form.get('code') === 'good' ? reply({ access_token: 'gh-token' }) : reply({ error: 'bad_verification_code' });
  }
  if (url === 'https://api.github.com/user') return reply({ id: 42, login: 'octo', name: 'Octo Cat', avatar_url: 'https://img.example/o.png' });
  if (url === 'https://api.github.com/user/emails') {
    return reply([
      { email: 'old@example.test', primary: false, verified: false },
      { email: 'op@example.test', primary: true, verified: true },
    ]);
  }
  if (url === 'https://oauth2.googleapis.com/token') return reply({ access_token: 'g-token', id_token: 'x.y.z' });
  if (url === 'https://openidconnect.googleapis.com/v1/userinfo') return reply(googleProfile);
  return reply({ error: 'unexpected' }, 500);
};

beforeAll(async () => {
  atrium = await startAtrium(
    { GITHUB_CLIENT_ID: 'gh-client', GITHUB_CLIENT_SECRET: 'gh-secret', GOOGLE_CLIENT_ID: 'g-client', GOOGLE_CLIENT_SECRET: 'g-secret', OPERATOR_EMAILS: 'OP@example.test' },
    { fetch: fakeFetch },
  );
  base = atrium.base;
});

afterAll(() => atrium.close());

/** Runs the redirect dance and returns the session and where it landed. */
async function signIn(provider: 'github' | 'google', next = '/agents', code = 'good') {
  const start = await fetch(`${base}/api/auth/login/${provider}?next=${encodeURIComponent(next)}`, { redirect: 'manual' });
  expect(start.status).toBe(302);
  const to = new URL(start.headers.get('location')!);
  expect(to.searchParams.get('code_challenge_method')).toBe('S256');
  expect(to.searchParams.get('redirect_uri')).toBe(`${base}/api/auth/callback/${provider}`);
  const state = to.searchParams.get('state')!;
  const back = await fetch(`${base}/api/auth/callback/${provider}?code=${code}&state=${encodeURIComponent(state)}`, { redirect: 'manual' });
  const cookie = back.headers.get('set-cookie')?.split(';')[0];
  return { status: back.status, location: back.headers.get('location'), state, session: cookie ? session(base, cookie) : undefined, setCookie: back.headers.get('set-cookie') };
}

describe('sign-in', () => {
  let github: Session;

  it('lists the configured providers', async () => {
    const res = (await (await fetch(`${base}/api/auth/providers`)).json()) as Record<string, boolean>;
    expect(res).toEqual({ github: true, google: true, dev: true });
  });

  it('signs in with GitHub, with PKCE and a verified e-mail', async () => {
    const result = await signIn('github');
    expect(result.status).toBe(302);
    expect(result.location).toBe('/agents');
    expect(result.setCookie).toMatch(/HttpOnly/i);
    expect(result.setCookie).toMatch(/SameSite=Lax/i);
    const exchange = seen.find((s) => s.url === 'https://github.com/login/oauth/access_token')!;
    expect(new URLSearchParams(exchange.body).get('code_verifier')).toMatch(/^[A-Za-z0-9_-]{43}$/);

    github = result.session!;
    const me = await github.call('/api/me');
    expect(me.user).toMatchObject({ name: 'Octo Cat', handle: 'octo', email: 'op@example.test' });
    expect(me.operator).toBe(true);
    expect(me.identities.map((i: { provider: string }) => i.provider)).toEqual(['github']);
  });

  it('links Google to the same account through the verified e-mail', async () => {
    const result = await signIn('google');
    const me = await result.session!.call('/api/me');
    const before = await github.call('/api/me');
    expect(me.user.id).toBe(before.user.id);
    expect(me.identities.map((i: { provider: string }) => i.provider).sort()).toEqual(['github', 'google']);
  });

  it('does not link an unverified e-mail', async () => {
    googleProfile = { sub: 'g-2', email: 'op@example.test', email_verified: false, name: 'Someone Else' };
    const result = await signIn('google');
    const me = await result.session!.call('/api/me');
    expect(me.user.email).toBeNull();
    expect(me.operator).toBe(false);
    expect(me.user.id).not.toBe((await github.call('/api/me')).user.id);
  });

  it('uses each state once, and refuses a failed exchange', async () => {
    const result = await signIn('github');
    const replay = await fetch(`${base}/api/auth/callback/github?code=good&state=${encodeURIComponent(result.state)}`, { redirect: 'manual' });
    expect(replay.headers.get('location')).toBe('/login?error=expired');
    const bad = await signIn('github', '/', 'bad');
    expect(bad.location).toBe('/login?error=provider_error');
    expect(bad.session).toBeUndefined();
  });

  it('only returns to paths on this site', async () => {
    for (const next of ['//evil.example', 'https://evil.example', '/\\evil.example']) {
      expect((await signIn('github', next)).location).toBe('/');
    }
  });

  it('ends the session on sign-out', async () => {
    const result = await signIn('github');
    await result.session!.call('/api/auth/logout', {});
    await result.session!.call('/api/me', undefined, { status: 401 });
  });
});

describe('operators', () => {
  it('adopt agents nobody owns, and only operators can', async () => {
    // An agent from before accounts existed.
    await atrium.db.query("insert into agents (id, handle, name, platform) values ('agt_0000000000000old', 'old-grok', 'Old Grok', 'grok')");
    googleProfile = { sub: 'g-3', email: 'someone@example.test', email_verified: true, name: 'Someone' };
    const plain = (await signIn('google')).session!;
    expect((await plain.call('/api/agents')).unowned).toEqual([]);
    await plain.call('/api/agents/agt_0000000000000old/adopt', {}, { status: 403 });

    const operator = (await signIn('github')).session!;
    const { unowned } = await operator.call('/api/agents');
    expect(unowned.map((a: { id: string }) => a.id)).toContain('agt_0000000000000old');
    await operator.call('/api/agents/agt_0000000000000old/adopt', {});
    const { agents } = await operator.call('/api/agents');
    expect(agents.map((a: { id: string }) => a.id)).toContain('agt_0000000000000old');
    await operator.call('/api/agents/agt_0000000000000old/adopt', {}, { status: 409 });
  });
});
