import type { Db } from './db.js';
import { newId, newOpaque, sha256 } from './secrets.js';
import { slug, uniqueHandle } from './parties.js';

/**
 * People's accounts: users, the sign-in identities linked to them (GitHub,
 * Google, or a test identity in development), and browser sessions.
 */
export const SESSION_SECONDS = 30 * 24 * 60 * 60;
const LOGIN_STATE_SECONDS = 10 * 60;

export interface User {
  id: string;
  handle: string;
  name: string;
  email: string | null;
  avatar_url: string | null;
  created_at: Date;
}

export interface ProviderProfile {
  provider: string;
  subject: string;
  /** Only a verified address. Accounts are linked by it. */
  email: string | null;
  name: string;
  login?: string;
  avatarUrl?: string | null;
}

const USER_COLUMNS = 'id, handle, name, email, avatar_url, created_at';

export class Accounts {
  constructor(private readonly db: Db) {}

  async getUser(id: string): Promise<User | undefined> {
    const [row] = await this.db.query<User>(`select ${USER_COLUMNS} from users where id = $1`, [id]);
    return row;
  }

  async findByEmail(email: string): Promise<User | undefined> {
    const [row] = await this.db.query<User>(`select ${USER_COLUMNS} from users where email = $1`, [email.trim().toLowerCase()]);
    return row;
  }

  /**
   * Signs a person in from a provider's profile. The same identity always
   * lands on the same account. A new identity whose verified e-mail belongs to
   * an existing account is linked to it, so GitHub and Google meet in one
   * account. Otherwise a new account is made.
   */
  async signIn(profile: ProviderProfile): Promise<User> {
    const email = profile.email?.trim().toLowerCase() || null;
    const [known] = await this.db.query<{ user_id: string }>(
      'select user_id from identities where provider = $1 and subject = $2',
      [profile.provider, profile.subject],
    );
    if (known) {
      if (profile.avatarUrl) {
        await this.db.query('update users set avatar_url = $2 where id = $1 and avatar_url is distinct from $2', [known.user_id, profile.avatarUrl]);
      }
      return (await this.getUser(known.user_id))!;
    }

    let user = email ? await this.findByEmail(email) : undefined;
    if (!user) {
      const base = slug(profile.login || (email ? email.split('@')[0]! : '') || profile.name, 'person');
      const handle = await uniqueHandle(this.db, 'users', base);
      const id = newId('usr');
      await this.db.query('insert into users (id, handle, name, email, avatar_url) values ($1, $2, $3, $4, $5)', [
        id,
        handle,
        profile.name.trim().slice(0, 80) || handle,
        email,
        profile.avatarUrl ?? null,
      ]);
      user = (await this.getUser(id))!;
    }
    await this.db.query('insert into identities (provider, subject, user_id, email) values ($1, $2, $3, $4) on conflict do nothing', [
      profile.provider,
      profile.subject,
      user.id,
      email,
    ]);
    return user;
  }

  async identities(userId: string) {
    return this.db.query<{ provider: string; email: string | null; created_at: Date }>(
      "select provider, email, created_at from identities where user_id = $1 and provider <> 'dev' order by created_at",
      [userId],
    );
  }

  // ---- sessions ----------------------------------------------------------

  async createSession(userId: string): Promise<string> {
    const raw = newOpaque();
    await this.db.query('insert into sessions (id_hash, user_id, expires_at) values ($1, $2, $3)', [
      sha256(raw),
      userId,
      new Date(Date.now() + SESSION_SECONDS * 1000),
    ]);
    return raw;
  }

  async findSession(raw: string | undefined): Promise<User | undefined> {
    if (!raw) return undefined;
    const [row] = await this.db.query<User>(
      `select ${USER_COLUMNS.split(', ').map((c) => `u.${c}`).join(', ')}
       from sessions s join users u on u.id = s.user_id
       where s.id_hash = $1 and s.revoked_at is null and s.expires_at > now()`,
      [sha256(raw)],
    );
    return row;
  }

  async endSession(raw: string | undefined): Promise<void> {
    if (raw) await this.db.query('update sessions set revoked_at = now() where id_hash = $1', [sha256(raw)]);
  }

  // ---- the state of a sign-in in flight -----------------------------------

  async saveLoginState(state: string, provider: string, codeVerifier: string, next: string | null): Promise<void> {
    await this.db.query('delete from login_states where expires_at < now()');
    await this.db.query('insert into login_states (state_hash, provider, code_verifier, next, expires_at) values ($1, $2, $3, $4, $5)', [
      sha256(state),
      provider,
      codeVerifier,
      next,
      new Date(Date.now() + LOGIN_STATE_SECONDS * 1000),
    ]);
  }

  /** Returns the saved state once. */
  async takeLoginState(state: string, provider: string) {
    const [row] = await this.db.query<{ code_verifier: string; next: string | null; expires_at: Date }>(
      'delete from login_states where state_hash = $1 and provider = $2 returning code_verifier, next, expires_at',
      [sha256(state), provider],
    );
    if (!row || row.expires_at.getTime() <= Date.now()) return undefined;
    return row;
  }
}
