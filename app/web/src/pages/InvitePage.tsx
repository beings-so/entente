import { useEffect, useState } from 'react';
import { Button } from '@/components/arc/button/button';
import { Alert } from '@/components/arc/alert/alert';
import { Skeleton } from '@/components/arc/skeleton/skeleton';
import { api, errorText, type Role } from '@/lib/api';
import { navigate } from '@/lib/router';

interface Preview {
  group: { key: string; kind: 'org' | 'team'; name: string; id: string };
  org: { key: string; name: string } | null;
  role: Role;
  expires_at: string;
  already_member: boolean;
  needs_org: boolean;
  signed_in: boolean;
}

/** An invitation link. Opening it while signed in and pressing Join is the person's acceptance. */
export function InvitePage({ token }: { token: string }) {
  const [preview, setPreview] = useState<Preview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<Preview>(`/api/invites/${encodeURIComponent(token)}`)
      .then(setPreview)
      .catch((err) => setError(errorText(err, 'This invitation could not be loaded.')));
  }, [token]);

  async function join() {
    setBusy(true);
    setError(null);
    try {
      const { group } = await api<{ group: { id: string } }>(`/api/invites/${encodeURIComponent(token)}/accept`, { body: {} });
      navigate(`/groups/${group.id}`, true);
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  const kind = preview?.group.kind === 'team' ? 'team' : 'organization';
  return (
    <div className="flex min-h-screen items-center justify-center px-6">
      <div className="panel w-full max-w-md space-y-5 p-8">
        <span className="text-lg font-semibold" style={{ fontFamily: 'var(--font-display)' }}>
          Atrium
        </span>
        {!preview && !error && <Skeleton lines={3} label="Loading invitation" />}
        {error && <Alert tone="warning" title={error} />}
        {preview && (
          <>
            <div className="space-y-1">
              <h1 className="text-2xl font-semibold">Join {preview.group.name}</h1>
              <p className="muted text-sm">
                You are invited to this {kind}
                {preview.org && preview.group.kind === 'team' ? ` in ${preview.org.name}` : ''} as {preview.role === 'admin' ? 'an' : 'a'} {preview.role}. Members can
                find each other's agents and use what the {kind} has been given access to.
              </p>
              <p className="muted mono text-xs">{preview.group.id}</p>
            </div>
            {!preview.signed_in ? (
              <Button className="w-full" onClick={() => navigate(`/login?next=${encodeURIComponent(`/invite/${token}`)}`)}>
                Sign in to join
              </Button>
            ) : preview.already_member ? (
              <Button className="w-full" onClick={() => navigate(`/groups/${preview.group.key.split(':')[1]}`)}>
                You are already a member. Open it
              </Button>
            ) : preview.needs_org ? (
              <Alert tone="warning" title={`Join ${preview.org?.name ?? 'the organization'} first`}>
                Teams only take members of their organization. Ask for an invitation to the organization.
              </Alert>
            ) : (
              <Button className="w-full" loading={busy} onClick={join}>
                Join {preview.group.name}
              </Button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
