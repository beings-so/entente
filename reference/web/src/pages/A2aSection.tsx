import { useEffect, useState } from 'react';
import { Alert } from '@/components/arc/alert/alert';
import { Badge } from '@/components/arc/badge/badge';
import { Button } from '@/components/arc/button/button';
import { Input } from '@/components/arc/input/input';
import { PasswordField } from '@/components/arc/password-field/password-field';
import { Select } from '@/components/arc/select/select';
import { api, errorText, type Endpoint, type WebhookAuth } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { ago, useNow } from '@/lib/time';
import { Secret, Section } from './shared';

const AUTH_TYPES: WebhookAuth[] = ['none', 'bearer', 'header'];
const ENTENTE_URI = 'https://entente.example/draft';

/** Where the claim goes in the card: the Entente extension's params. */
const claimSnippet = (claim: string) =>
  JSON.stringify({ capabilities: { extensions: [{ uri: ENTENTE_URI, params: { hub_claims: [claim] } }] } }, null, 2);

/**
 * An outside A2A agent (connecting-agents.md, 3.7). The owner gives its Agent
 * Card URL and the key the hub calls it with, then proves they control it by
 * putting a one-time code in the card. From then on the hub sends the agent
 * its tasks over A2A and brings its answers back.
 */
export function A2aSection({ agentId, endpoint, canEdit, onChange }: { agentId: string; endpoint: Endpoint | null; canEdit: boolean; onChange: () => void }) {
  const { common: tc, agents } = useT();
  const t = agents.a2a;
  const tw = agents.webhook;
  const authOptions = AUTH_TYPES.map((value) => ({ value, label: tw.authOptions[value] }));
  const now = useNow();
  const [editing, setEditing] = useState(false);
  const [cardUrl, setCardUrl] = useState('');
  const [auth, setAuth] = useState<WebhookAuth>('none');
  const [header, setHeader] = useState('');
  const [secret, setSecret] = useState('');
  /** The claim, shown once: only right after the hub issued it. */
  const [claim, setClaim] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  useEffect(() => {
    setCardUrl(endpoint?.card_url ?? '');
    setAuth(endpoint?.auth_type ?? 'none');
    setHeader(endpoint?.header_name ?? '');
    setSecret('');
  }, [endpoint, editing]);
  useEffect(() => {
    if (endpoint?.verified_at || !endpoint) setClaim(null);
  }, [endpoint]);

  async function run(fn: () => Promise<string>) {
    setBusy(true);
    setNotice(null);
    try {
      setNotice({ tone: 'success', text: await fn() });
      onChange();
    } catch (err) {
      setNotice({ tone: 'danger', text: errorText(err) });
    } finally {
      setBusy(false);
    }
  }

  const save = () =>
    run(async () => {
      const r = await api<{ endpoint: Endpoint; claim: string | null }>(`/api/agents/${agentId}/endpoint`, {
        method: 'PUT',
        body: { card_url: cardUrl, auth_type: auth, header_name: auth === 'header' ? header : undefined, secret: secret || undefined },
      });
      if (r.claim) setClaim(r.claim);
      setEditing(false);
      return r.endpoint.verified_at ? t.savedVerified : t.saved;
    });
  const verify = () =>
    run(async () => {
      await api(`/api/agents/${agentId}/endpoint/verify`, { body: {} });
      return endpoint?.verified_at ? t.readAgain : t.verified;
    });
  const newClaim = () =>
    run(async () => {
      const r = await api<{ claim: string }>(`/api/agents/${agentId}/endpoint/claim`, { body: {} });
      setClaim(r.claim);
      return t.newCode;
    });
  const toggle = () =>
    run(async () => {
      await api(`/api/agents/${agentId}/endpoint`, { method: 'PATCH', body: { enabled: !endpoint!.enabled } });
      return endpoint!.enabled ? t.paused : t.resumed;
    });
  const remove = () =>
    run(async () => {
      await api(`/api/agents/${agentId}/endpoint`, { method: 'DELETE' });
      return t.removed;
    });

  const keepsKey = !!endpoint && endpoint.auth_type === auth && auth !== 'none' && !!endpoint.secret_hint;
  const form = (
    <div className="space-y-4">
      <Input label={t.cardUrl} value={cardUrl} onChange={(e) => setCardUrl(e.target.value)} placeholder="https://…" description={t.cardUrlDescription} />
      <Select label={tw.authentication} options={authOptions} value={auth} onValueChange={(v) => setAuth(v as WebhookAuth)} description={t.authDescription} />
      {auth === 'header' && <Input label={tw.headerName} value={header} onChange={(e) => setHeader(e.target.value)} placeholder="X-Api-Key" />}
      {auth !== 'none' && (
        <PasswordField
          label={tw.key}
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
          autoComplete="off"
          description={keepsKey ? tw.keepKey(endpoint!.secret_hint) : auth === 'bearer' ? tw.bearerKeyHint : tw.sealedHint}
        />
      )}
      <div className="flex flex-wrap gap-2">
        <Button onClick={save} loading={busy} disabled={!cardUrl.trim()}>
          {tc.actions.save}
        </Button>
        {(endpoint || editing) && (
          <Button variant="ghost" onClick={() => setEditing(false)} disabled={busy}>
            {tc.actions.cancel}
          </Button>
        )}
      </div>
    </div>
  );

  const proof = endpoint && !endpoint.verified_at && canEdit && (
    <div className="panel space-y-3 p-4">
      <div className="font-medium">{t.proveTitle}</div>
      <p className="muted text-sm">{t.proveSteps}</p>
      {claim ? (
        <>
          <Secret label={t.claimLabel} value={claim} note={t.claimNote} />
          <pre className="mono panel overflow-x-auto p-3 text-xs">{claimSnippet(claim)}</pre>
        </>
      ) : (
        <p className="text-sm">{t.claimGone}</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button onClick={verify} loading={busy}>
          {t.check}
        </Button>
        <Button variant="secondary" onClick={newClaim} disabled={busy}>
          {t.getCode}
        </Button>
      </div>
    </div>
  );

  return (
    <Section title={t.title} description={t.description}>
      {notice && <Alert tone={notice.tone} title={notice.text} onDismiss={() => setNotice(null)} />}
      {endpoint && !editing ? (
        <div className="space-y-4">
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
            <dt className="muted">{t.agentTerm}</dt>
            <dd className="min-w-0">
              <span className="font-medium">{endpoint.card.name}</span>
              {endpoint.card.description && <span className="muted"> · {endpoint.card.description}</span>}
            </dd>
            <dt className="muted">{t.cardTerm}</dt>
            <dd className="mono min-w-0 break-all">{endpoint.card_url}</dd>
            <dt className="muted">{t.endpointTerm}</dt>
            <dd className="min-w-0">
              <span className="mono break-all">{endpoint.url}</span> <span className="muted">· {t.version(endpoint.protocol_version)}</span>
            </dd>
            <dt className="muted">{t.updatesTerm}</dt>
            <dd>{endpoint.push ? t.push : t.poll}</dd>
            <dt className="muted">{t.ententeTerm}</dt>
            <dd>{endpoint.card.entente ? t.entente : t.noEntente}</dd>
            {endpoint.card.skills.length > 0 && (
              <>
                <dt className="muted">{t.skillsTerm}</dt>
                <dd className="flex flex-wrap gap-1.5">
                  {endpoint.card.skills.map((s) => (
                    <Badge key={s.id} size="sm" outline>
                      <span title={s.description ?? undefined}>{s.name}</span>
                    </Badge>
                  ))}
                </dd>
              </>
            )}
            <dt className="muted">{tw.authentication}</dt>
            <dd>{endpoint.auth_type === 'none' ? tw.noKey : tw.authSummary(endpoint.auth_type === 'bearer', endpoint.header_name, endpoint.secret_hint)}</dd>
            <dt className="muted">{t.state}</dt>
            <dd className="flex flex-wrap items-center gap-2">
              {!endpoint.verified_at ? (
                <Badge size="sm" tone="warning" dot>
                  {t.unproven}
                </Badge>
              ) : endpoint.enabled ? (
                <Badge size="sm" tone="success" dot>
                  {t.delivering}
                </Badge>
              ) : (
                <Badge size="sm" tone="warning">
                  {t.pausedBadge}
                </Badge>
              )}
              {endpoint.verified_at &&
                (endpoint.last_called_at ? (
                  endpoint.last_error ? (
                    <span className="text-sm" style={{ color: 'var(--danger)' }}>
                      {tw.lastCallFailed(ago(endpoint.last_called_at, now), endpoint.last_error)}
                    </span>
                  ) : (
                    <span className="muted text-sm">{tw.lastCallAnswered(ago(endpoint.last_called_at, now), endpoint.last_status)}</span>
                  )
                ) : (
                  <span className="muted text-sm">{tw.notCalled}</span>
                ))}
            </dd>
          </dl>
          {proof}
          {canEdit && (
            <div className="flex flex-wrap gap-2">
              {endpoint.verified_at && (
                <Button variant="secondary" onClick={verify} loading={busy}>
                  {t.readCard}
                </Button>
              )}
              <Button variant="secondary" onClick={() => setEditing(true)} disabled={busy}>
                {tw.edit}
              </Button>
              {endpoint.verified_at && (
                <Button variant="secondary" onClick={toggle} disabled={busy}>
                  {endpoint.enabled ? tw.pause : tw.resume}
                </Button>
              )}
              <Button variant="danger" onClick={remove} disabled={busy}>
                {tc.actions.remove}
              </Button>
            </div>
          )}
        </div>
      ) : canEdit ? (
        endpoint || editing ? (
          form
        ) : (
          <Button variant="secondary" onClick={() => setEditing(true)}>
            {t.add}
          </Button>
        )
      ) : (
        <p className="muted text-sm">{t.none}</p>
      )}
    </Section>
  );
}
