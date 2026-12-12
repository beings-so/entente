import { useState, type FormEvent } from 'react';
import { PasswordField } from '@/components/arc/password-field/password-field';
import { Button } from '@/components/arc/button/button';
import { Alert } from '@/components/arc/alert/alert';
import { api, ApiError } from '@/lib/api';
import { navigate } from '@/lib/router';

export function LoginPage() {
  const [key, setKey] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/api/admin/login', { body: { key } });
      const next = new URLSearchParams(window.location.search).get('next');
      navigate(next && next.startsWith('/') && !next.startsWith('//') ? next : '/', true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not sign in.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center px-6">
      <form onSubmit={submit} className="panel w-full max-w-sm space-y-5 p-8">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold">Atrium probe</h1>
          <p className="muted text-sm">The Phase 0 test server. Sign in with the admin key.</p>
        </div>
        {error && <Alert tone="danger" title={error} />}
        <PasswordField label="Admin key" value={key} onChange={(e) => setKey(e.target.value)} autoComplete="current-password" required />
        <Button type="submit" loading={busy} disabled={!key} className="w-full">
          Sign in
        </Button>
      </form>
    </div>
  );
}
