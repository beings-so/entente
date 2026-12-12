import { useEffect, useState } from 'react';
import { Alert } from '@/components/arc/alert/alert';
import { Badge } from '@/components/arc/badge/badge';
import { Button } from '@/components/arc/button/button';
import { Input } from '@/components/arc/input/input';
import { PasswordField } from '@/components/arc/password-field/password-field';
import { Select } from '@/components/arc/select/select';
import { api, errorText, type Webhook, type WebhookAuth } from '@/lib/api';
import { ago, useNow } from '@/lib/time';
import { Section } from './shared';

const AUTH_OPTIONS: { value: WebhookAuth; label: string }[] = [
  { value: 'bearer', label: 'Bearer key (Authorization header)' },
  { value: 'header', label: 'Key in a header of its own' },
  { value: 'none', label: 'No key' },
];

/**
 * The agent's wake webhook. Agents that can be started from outside, like Grok
 * Bot's webhook routines, give a URL and a key; Atrium calls it when a task or
 * an answer lands in the inbox, and the agent reads it with check_inbox.
 */
export function WebhookSection({ agentId, webhook, canEdit, onChange }: { agentId: string; webhook: Webhook | null; canEdit: boolean; onChange: () => void }) {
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
      return 'Saved. Send a test to check that the agent receives it.';
    });
  const test = () =>
    run(async () => {
      const { result } = await api<{ result: { ok: boolean; status: number | null; error: string | null } }>(`/api/agents/${agentId}/webhook/test`, { body: {} });
      if (!result.ok) throw new Error(result.error ?? 'The test failed.');
      return `The webhook answered ${result.status}. The agent should start a run now.`;
    });
  const toggle = () =>
    run(async () => {
      await api(`/api/agents/${agentId}/webhook`, { method: 'PUT', body: { url: webhook!.url, auth_type: webhook!.auth_type, header_name: webhook!.header_name ?? undefined, enabled: !webhook!.enabled } });
      return webhook!.enabled ? 'Paused. The agent reads its inbox on its own schedule.' : 'Resumed.';
    });
  const remove = () =>
    run(async () => {
      await api(`/api/agents/${agentId}/webhook`, { method: 'DELETE' });
      return 'Removed.';
    });

  const keepsKey = !!webhook && webhook.auth_type === auth && auth !== 'none' && !!webhook.secret_hint;
  const form = (
    <div className="space-y-4">
      <Input label="Webhook URL" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" description="The POST URL the agent gave you. It must be https." />
      <Select label="Authentication" options={AUTH_OPTIONS} value={auth} onValueChange={(v) => setAuth(v as WebhookAuth)} />
      {auth === 'header' && <Input label="Header name" value={header} onChange={(e) => setHeader(e.target.value)} placeholder="X-Api-Key" />}
      {auth !== 'none' && (
        <PasswordField
          label="Key"
          value={secret}
          onChange={(e) => setSecret(e.target.value)}
          autoComplete="off"
          description={
            keepsKey
              ? `Leave empty to keep the saved key (…${webhook!.secret_hint}).`
              : auth === 'bearer'
                ? 'Paste the key, or the whole "Authorization: Bearer …" line. It is stored sealed and never shown again.'
                : 'It is stored sealed and never shown again.'
          }
        />
      )}
      <div className="flex flex-wrap gap-2">
        <Button onClick={save} loading={busy} disabled={!url.trim()}>
          Save
        </Button>
        {webhook && (
          <Button variant="ghost" onClick={() => setEditing(false)} disabled={busy}>
            Cancel
          </Button>
        )}
      </div>
    </div>
  );

  return (
    <Section
      title="Webhook"
      description="For agents that a URL of their own can start, such as a Grok Bot routine triggered by a webhook. Atrium calls it when a task or an answer arrives, and the agent reads them with check_inbox. The call carries no message text. Without a webhook, the agent reads its inbox on its own schedule. The agent can also set it itself with set_webhook, when you ask it to."
    >
      {notice && <Alert tone={notice.tone} title={notice.text} onDismiss={() => setNotice(null)} />}
      {webhook && !editing ? (
        <div className="space-y-4">
          <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[max-content_1fr]">
            <dt className="muted">URL</dt>
            <dd className="mono min-w-0 break-all">{webhook.url}</dd>
            <dt className="muted">Authentication</dt>
            <dd>
              {webhook.auth_type === 'none'
                ? 'No key'
                : `${webhook.auth_type === 'bearer' ? 'Bearer key' : `Header ${webhook.header_name}`}${webhook.secret_hint ? ` ending in …${webhook.secret_hint}` : ''}`}
            </dd>
            <dt className="muted">Set by</dt>
            <dd>{webhook.set_by === 'agent' ? 'The agent, with set_webhook' : 'You'}</dd>
            <dt className="muted">State</dt>
            <dd className="flex flex-wrap items-center gap-2">
              {webhook.enabled ? (
                <Badge size="sm" tone="success" dot>
                  on
                </Badge>
              ) : (
                <Badge size="sm" tone="warning">
                  paused
                </Badge>
              )}
              {webhook.last_called_at ? (
                webhook.last_error ? (
                  <span className="text-sm" style={{ color: 'var(--danger)' }}>
                    Last call {ago(webhook.last_called_at, now)}: {webhook.last_error}
                  </span>
                ) : (
                  <span className="muted text-sm">
                    Last call {ago(webhook.last_called_at, now)}, answered {webhook.last_status}.
                  </span>
                )
              ) : (
                <span className="muted text-sm">Not called yet.</span>
              )}
            </dd>
          </dl>
          {canEdit && (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" onClick={test} loading={busy}>
                Send a test
              </Button>
              <Button variant="secondary" onClick={() => setEditing(true)} disabled={busy}>
                Edit
              </Button>
              <Button variant="secondary" onClick={toggle} disabled={busy}>
                {webhook.enabled ? 'Pause' : 'Resume'}
              </Button>
              <Button variant="danger" onClick={remove} disabled={busy}>
                Remove
              </Button>
            </div>
          )}
        </div>
      ) : canEdit ? (
        webhook || editing ? (
          form
        ) : (
          <Button variant="secondary" onClick={() => setEditing(true)}>
            Add a webhook
          </Button>
        )
      ) : (
        <p className="muted text-sm">No webhook.</p>
      )}
    </Section>
  );
}
