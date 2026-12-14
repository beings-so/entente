import { useEffect, useState } from 'react';
import { Button } from '@/components/arc/button/button';
import { Alert } from '@/components/arc/alert/alert';
import { Skeleton } from '@/components/arc/skeleton/skeleton';
import { LanguageSwitch } from '@/components/LanguageSwitch';
import { api, errorText, type Role } from '@/lib/api';
import { useT } from '@/lib/i18n';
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
  const t = useT();
  const ti = t.shell.invite;

  useEffect(() => {
    api<Preview>(`/api/invites/${encodeURIComponent(token)}`)
      .then(setPreview)
      .catch((err) => setError(errorText(err, ti.couldNotLoad)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  return (
    <div className="flex min-h-screen items-center justify-center px-6">
      <div className="panel w-full max-w-md space-y-5 p-8">
        <span className="text-lg font-semibold" style={{ fontFamily: 'var(--font-display)' }}>
          Atrium
        </span>
        {!preview && !error && <Skeleton lines={3} label={ti.loading} />}
        {error && <Alert tone="warning" title={error} />}
        {preview && (
          <>
            <div className="space-y-1">
              <h1 className="text-2xl font-semibold">{ti.join(preview.group.name)}</h1>
              <p className="muted text-sm">
                {ti.invited(preview.group.kind, preview.org && preview.group.kind === 'team' ? preview.org.name : null, t.common.roleWithArticle(preview.role))}
              </p>
              <p className="muted mono text-xs">{preview.group.id}</p>
            </div>
            {!preview.signed_in ? (
              <Button className="w-full" onClick={() => navigate(`/login?next=${encodeURIComponent(`/invite/${token}`)}`)}>
                {ti.signInToJoin}
              </Button>
            ) : preview.already_member ? (
              <Button className="w-full" onClick={() => navigate(`/groups/${preview.group.key.split(':')[1]}`)}>
                {ti.alreadyMember}
              </Button>
            ) : preview.needs_org ? (
              <Alert tone="warning" title={ti.joinOrgFirst(preview.org?.name ?? null)}>
                {ti.teamsOnlyMembers}
              </Alert>
            ) : (
              <Button className="w-full" loading={busy} onClick={join}>
                {ti.join(preview.group.name)}
              </Button>
            )}
          </>
        )}
        <LanguageSwitch className="justify-center border-t pt-4" />
      </div>
    </div>
  );
}
