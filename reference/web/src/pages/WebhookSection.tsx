import { useEffect, useState } from 'react';
import { Alert } from '@/components/arc/alert/alert';
import { Badge } from '@/components/arc/badge/badge';
import { Button } from '@/components/arc/button/button';
import { Input } from '@/components/arc/input/input';
import { PasswordField } from '@/components/arc/password-field/password-field';
import { Select } from '@/components/arc/select/select';
import { api, errorText, type Webhook, type WebhookAuth } from '@/lib/api';
import { useT } from '@/lib/i18n';
import { ago, useNow } from '@/lib/time';
import { Section } from './shared';

const AUTH_TYPES: WebhookAuth[] = ['bearer', 'header', 'none'];

/**
 * The agent's wake webhook. Agents that can be started from outside, like Grok
 * Bot's webhook routines, give a URL and a key; the hub calls it when a task or
 * an answer lands in the inbox, and the agent reads it with check_inbox.
 */
export function WebhookSection({ agentId, webhook, canEdit, onChange }: { agentId: string; webhook: Webhook | null; canEdit: boolean; onChange: () => void }) {
  const { common: tc, agents } = useT();
  const t = agents.webhook;
  const authOptions = AUTH_TYPES.map((value) => ({ value, label: t.authOptions[value] }));
  const now = useNow();
  const [editing, setEditing] = useState(false);
  const [url, setUrl] = useState('');
  const [auth, setAuth] = useState<WebhookAuth>('bearer');
  const [header, setHeader] = useState('');
  const [secret, setSecret] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  useEffect(() => {
    setUrl(webhook?.url ?? '');
    setAuth(webhook?.auth_type ?? 'bearer');
    setHeader(webhook?.header_name ?? '');
    setSecret('');
  }, [webhook, editing]);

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
      await api(`/api/agents/${agentId}/webhook`, {
        method: 'PUT',
        body: { url, auth_type: auth, header_name: auth === 'header' ? header : undefined, secret: secret || undefined, enabled: webhook?.enabled ?? true },
      });
      setEditing(false);
      return t.saved;
    });
  const test = () =>
    run(async () => {
      const { result } = await api<{ result: { ok: boolean; status: number | null; error: string | null } }>(`/api/agents/${agentId}/webhook/test`, { body: {} });
      if (!result.ok) throw new Error(result.error ?? t.testFailed);
      return t.testAnswered(result.status);
    });
  const toggle = () =>
    run(async () => {
      await api(`/api/agents/${agentId}/webhook`, { method: 'PUT', body: { url: webhook!.url, auth_type: webhook!.auth_type, header_name: webhook!.header_name ?? undefined, enabled: !webhook!.enabled } });
      return webhook!.enabled ? t.paused : t.resumed;
    });
  const remove = () =>
    run(async () => {
      await api(`/api/agents/${agentId}/webhook`, { method: 'DELETE' });
      return t.removed;
    });

  const keepsKey = !!webhook && webhook.auth_type === auth && auth !== 'none' && !!webhook.secret_hint;
  const form = (
    <div className="space-y-4">
      <Input label={t.url} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" description={t.urlDescription} />
      <Select label={t.authentication} options={authOptions} value={auth} onValueChange={(v) => setAuth(v as WebhookAuth)} />
      {auth === 'header' && <Input label={t.headerName} value={header} onChange={(e) => setHeader(e.target.value)} placeholder="X-Api-Key" />}
      {auth !== 'none' && (
        <PasswordField
          label={t.key}
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
          autoComplete="off"
          description={
            keepsKey ? t.keepKey(webhook!.secret_hint) : auth === 'bearer' ? t.bearerKeyHint : t.sealedHint
          }
        />
      )}
      <div className="flex flex-wrap gap-2">
        <Button onClick={save} loading={busy} disabled={!url.trim()}>
          {tc.actions.save}
        </Button>
        {webhook && (
          <Button variant="ghost" onClick={() => setEditing(false)} disabled={busy}>
            {tc.actions.cancel}
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <Section title={t.title} description={t.description}>
      {notice && <Alert tone={notice.tone} title={notice.text} onDismiss={() => setNotice(null)} />}
      {webhook && !editing ? (
        <div className="space-y-4">
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
            <dt className="muted">{t.urlTerm}</dt>
            <dd className="mono min-w-0 break-all">{webhook.url}</dd>
            <dt className="muted">{t.authentication}</dt>
            <dd>{webhook.auth_type === 'none' ? t.noKey : t.authSummary(webhook.auth_type === 'bearer', webhook.header_name, webhook.secret_hint)}</dd>
            <dt className="muted">{t.setBy}</dt>
            <dd>{webhook.set_by === 'agent' ? t.setByAgent : t.setByYou}</dd>
            <dt className="muted">{t.state}</dt>
            <dd className="flex flex-wrap items-center gap-2">
              {webhook.enabled ? (
                <Badge size="sm" tone="success" dot>
                  {t.on}
                </Badge>
              ) : (
                <Badge size="sm" tone="warning">
                  {t.pausedBadge}
                </Badge>
              )}
              {webhook.last_called_at ? (
                webhook.last_error ? (
                  <span className="text-sm" style={{ color: 'var(--danger)' }}>
                    {t.lastCallFailed(ago(webhook.last_called_at, now), webhook.last_error)}
                  </span>
                ) : (
                  <span className="muted text-sm">
                    {t.lastCallAnswered(ago(webhook.last_called_at, now), webhook.last_status)}
                  </span>
                )
              ) : (
                <span className="muted text-sm">{t.notCalled}</span>
              )}
            </dd>
          </dl>
          {canEdit && (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={test} loading={busy}>
                {t.sendTest}
              </Button>
              <Button variant="secondary" onClick={() => setEditing(true)} disabled={busy}>
                {t.edit}
              </Button>
              <Button variant="secondary" onClick={toggle} disabled={busy}>
                {webhook.enabled ? t.pause : t.resume}
              </Button>
              <Button variant="danger" onClick={remove} disabled={busy}>
                {tc.actions.remove}
              </Button>
            </div>
          )}
        </div>
      ) : canEdit ? (
        webhook || editing ? (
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
