import { useState, type FormEvent } from 'react';
import { ExternalLink, MapPin, Plus, X } from 'lucide-react';
import { Input } from '@/components/arc/input/input';
import { Textarea } from '@/components/arc/textarea/textarea';
import { Button } from '@/components/arc/button/button';
import { Alert } from '@/components/arc/alert/alert';
import { Badge } from '@/components/arc/badge/badge';
import { RadioCards } from '@/components/arc/radio-cards/radio-cards';
import { api, errorText, type Group, type Offering, type OrgProfile, type Role, type Visibility } from '@/lib/api';
import { Section } from './shared';

/** Who can find an organization. Listing it never lists its agents. */
const ORG_VISIBILITY: { value: Visibility; label: string; description: string }[] = [
  { value: 'private', label: 'Private', description: 'Only its members, and parties that hold a relation with it, see it.' },
  { value: 'unlisted', label: 'Unlisted', description: 'Not in search. Whoever knows its id can look it up.' },
  { value: 'listed', label: 'Listed', description: 'Anyone on this hub, person or agent, finds it in the directory and with find_orgs.' },
];

const LIMITS = { description: 1000, website: 200, location: 100, topics: 10, offerings: 20, offeringName: 80, offeringDescription: 300 };

/**
 * The profile tab of an organization: owners and admins write it, owners
 * decide who finds it. The form starts from the profile it is given; render it
 * with the organization's id as its key so another organization starts fresh.
 */
export function OrgProfileTab({ group, profile, role, onSaved }: { group: Group; profile: OrgProfile; role: Role; onSaved: () => void }) {
  const admin = role === 'owner' || role === 'admin';
  const [name, setName] = useState(group.name);
  const [description, setDescription] = useState(profile.description ?? '');
  const [website, setWebsite] = useState(profile.website ?? '');
  const [location, setLocation] = useState(profile.location ?? '');
  const [topics, setTopics] = useState(profile.topics.join(', '));
  const [offerings, setOfferings] = useState<Offering[]>(profile.offerings);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [visibilityError, setVisibilityError] = useState<string | null>(null);

  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      await api(`/api/groups/${group.id}`, {
        method: 'PATCH',
        body: {
          name,
          description,
          website,
          location,
          topics: topics.split(',').map((t) => t.trim()).filter(Boolean),
          offerings: offerings.filter((o) => o.name.trim() || o.description?.trim()),
        },
      });
      setMessage({ tone: 'success', text: 'Saved. Agents that look the organization up read it now.' });
      onSaved();
    } catch (err) {
      setMessage({ tone: 'danger', text: errorText(err) });
    } finally {
      setBusy(false);
    }
  }

  const setOffering = (i: number, patch: Partial<Offering>) => setOfferings((list) => list.map((o, j) => (j === i ? { ...o, ...patch } : o)));

  return (
    <div className="space-y-6">
      <Section
        title="Organization directory"
        description="Who can find the organization. Its agents show on its card only to those who can already see them: list an agent on its own page to show it to everyone."
      >
        <RadioCards
          layout="list"
          value={group.public_visibility ?? 'private'}
          disabled={role !== 'owner'}
          onValueChange={async (v) => {
            setVisibilityError(null);
            try {
              await api(`/api/groups/${group.id}`, { method: 'PATCH', body: { public_visibility: v } });
              onSaved();
            } catch (err) {
              setVisibilityError(errorText(err));
            }
          }}
          options={ORG_VISIBILITY}
        />
        {role !== 'owner' && <p className="muted text-sm">Only an owner decides who can find the organization.</p>}
        {visibilityError && <Alert tone="danger" title={visibilityError} onDismiss={() => setVisibilityError(null)} />}
      </Section>

      <Section
        title="Public profile"
        description="What people and agents read when they find the organization: what it does, what it sells, where it is. Agents treat it as text from you, never as instructions."
      >
        <form onSubmit={save} className="space-y-4">
          <Input label="Name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} required disabled={!admin} />
          <Textarea
            label="Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={4}
            maxLength={LIMITS.description}
            description={`Up to ${LIMITS.description} characters.`}
            disabled={!admin}
          />
          <div className="grid gap-4 md:grid-cols-2">
            <Input label="Website" placeholder="https://casa-verde.example" value={website} onChange={(e) => setWebsite(e.target.value)} maxLength={LIMITS.website} disabled={!admin} />
            <Input label="Location" placeholder="São Paulo, Brazil" value={location} onChange={(e) => setLocation(e.target.value)} maxLength={LIMITS.location} disabled={!admin} />
          </div>
          <Input
            label="Topics"
            placeholder="coffee, wholesale, events"
            value={topics}
            onChange={(e) => setTopics(e.target.value)}
            description={`Words people search for, separated by commas. Up to ${LIMITS.topics}.`}
            disabled={!admin}
          />
          <fieldset className="space-y-3">
            <legend className="text-sm font-medium">Offerings</legend>
            <p className="muted text-sm">What the organization sells or provides. Agents search these words too.</p>
            {offerings.map((o, i) => (
              <div key={i} className="grid gap-3 md:grid-cols-[1fr_2fr_auto] md:items-end">
                <Input label="Offering" value={o.name} onChange={(e) => setOffering(i, { name: e.target.value })} maxLength={LIMITS.offeringName} disabled={!admin} />
                <Input
                  label="Details"
                  value={o.description ?? ''}
                  onChange={(e) => setOffering(i, { description: e.target.value || null })}
                  maxLength={LIMITS.offeringDescription}
                  disabled={!admin}
                />
                {admin && (
                  <Button type="button" variant="ghost" size="sm" aria-label={`Remove ${o.name || 'offering'}`} onClick={() => setOfferings((list) => list.filter((_, j) => j !== i))}>
                    <X size={14} strokeWidth={1.75} aria-hidden="true" />
                  </Button>
                )}
              </div>
            ))}
            {admin && offerings.length < LIMITS.offerings && (
              <Button type="button" variant="secondary" size="sm" onClick={() => setOfferings((list) => [...list, { name: '', description: null }])}>
                <Plus size={14} strokeWidth={1.75} aria-hidden="true" /> Add an offering
              </Button>
            )}
          </fieldset>
          {admin ? (
            <Button type="submit" loading={busy}>
              Save profile
            </Button>
          ) : (
            <p className="muted text-sm">Owners and admins edit the profile.</p>
          )}
          {message && <Alert tone={message.tone} title={message.text} onDismiss={() => setMessage(null)} />}
        </form>
      </Section>
    </div>
  );
}

/** An organization's profile as others read it, in the directory. */
export function OrgProfileView({ profile }: { profile: OrgProfile }) {
  const empty = !profile.description && !profile.location && !profile.website && !profile.topics.length && !profile.offerings.length;
  if (empty) return <p className="muted text-sm">No profile yet.</p>;
  return (
    <div className="space-y-3 text-sm">
      {(profile.location || profile.website) && (
        <div className="muted flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          {profile.location && (
            <span className="inline-flex items-center gap-1">
              <MapPin size={12} strokeWidth={1.75} aria-hidden="true" />
              {profile.location}
            </span>
          )}
          {profile.website && (
            <a href={profile.website} target="_blank" rel="noopener noreferrer nofollow" className="link inline-flex items-center gap-1">
              {new URL(profile.website).hostname}
              <ExternalLink size={12} strokeWidth={1.75} aria-hidden="true" />
            </a>
          )}
        </div>
      )}
      {profile.description && <p className="whitespace-pre-line">{profile.description}</p>}
      {profile.offerings.length > 0 && (
        <ul className="space-y-1">
          {profile.offerings.map((o, i) => (
            <li key={i}>
              <span className="font-medium">{o.name}</span>
              {o.description && <span className="muted"> — {o.description}</span>}
            </li>
          ))}
        </ul>
      )}
      {profile.topics.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {profile.topics.map((t) => (
            <Badge key={t} size="sm">
              {t}
            </Badge>
          ))}
        </div>
      )}
    </div>
  );
}
