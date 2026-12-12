import { useEffect, useState, type FormEvent } from 'react';
import { Button } from '@/components/arc/button/button';
import { Input } from '@/components/arc/input/input';
import { Alert } from '@/components/arc/alert/alert';
import { LanguageSwitch } from '@/components/LanguageSwitch';
import { api, errorText } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { navigate } from '@/lib/router';

function safeNext(): string {
  const next = new URLSearchParams(window.location.search).get('next');
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
}

function GitHubMark() {
  return (
    <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" fill="currentColor">
      <path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z" />
    </svg>
  );
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 48 48" width="16" height="16" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.6-.4-3.9z" />
      <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z" />
    </svg>
  );
}

export function LoginPage() {
  const t = useT().shell.login;
  const [providers, setProviders] = useState<{ github: boolean; google: boolean; dev: boolean } | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(() => t.errors[new URLSearchParams(window.location.search).get('error') ?? ''] ?? null);
  const next = safeNext();

  useEffect(() => {
    api<{ github: boolean; google: boolean; dev: boolean }>('/api/auth/providers').then(setProviders).catch(() => setProviders({ github: false, google: false, dev: false }));
    // Already signed in: go straight on.
    api('/api/me')
      .then(() => navigate(next, true))
      .catch(() => {});
  }, [next]);

  async function devLogin(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/api/auth/dev-login', { body: { name, email: email || undefined } });
      navigate(next, true);
    } catch (err) {
      setError(errorText(err, t.couldNotSignIn));
    } finally {
      setBusy(false);
    }
  }

  const go = (provider: string) => {
    window.location.href = `/api/auth/login/${provider}?next=${encodeURIComponent(next)}`;
  };

  return (
    <div className="flex min-h-screen items-center justify-center px-6">
      <div className="panel w-full max-w-sm space-y-6 p-8">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">{t.title}</h1>
          <p className="muted text-sm">{t.intro}</p>
        </div>
        {error && <Alert tone="danger" title={error} />}
        {providers && (
          <div className="space-y-3">
            {providers.github && (
              <Button variant="secondary" className="w-full" onClick={() => go('github')}>
                <GitHubMark /> {t.continueWith('GitHub')}
              </Button>
            )}
            {providers.google && (
              <Button variant="secondary" className="w-full" onClick={() => go('google')}>
                <GoogleMark /> {t.continueWith('Google')}
              </Button>
            )}
            {!providers.github && !providers.google && !providers.dev && <Alert tone="warning" title={t.noProviders} />}
          </div>
        )}
        {providers?.dev && (
          <form onSubmit={devLogin} className="space-y-3 border-t pt-5" style={{ borderColor: 'var(--border)' }}>
            <div>
              <div className="text-sm font-medium">{t.testPerson}</div>
              <p className="muted text-xs">{t.devOnly}</p>
            </div>
            <Input label={t.name} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required />
            <Input label={t.email} type="email" value={email} onChange={(e) => setEmail(e.target.value)} description={t.emailHint} />
            <Button type="submit" loading={busy} disabled={!name.trim()} className="w-full">
              {t.signInAs(name.trim() || null)}
            </Button>
          </form>
        )}
        <LanguageSwitch className="justify-center border-t pt-4" />
      </div>
    </div>
  );
}
