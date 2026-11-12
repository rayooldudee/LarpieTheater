import { profileSchema, profiles } from './profile.mjs';
import { friendsSchema, friends } from './friends.mjs';
import { discussionSchema, discussion } from './discussion.mjs';
import { scryptSync, timingSafeEqual } from 'node:crypto';

const sessionAge = 7 * 86400;
const encoder = new TextEncoder();
const hex = bytes => Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, '0')).join('');
const randomHex = size => hex(crypto.getRandomValues(new Uint8Array(size)));
const digest = async value => hex(await crypto.subtle.digest('SHA-256', encoder.encode(value)));

async function legacyHash(password, salt) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  return hex(await crypto.subtle.deriveBits({
    name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations: 100000
  }, key, 256));
}

function passwordHash(password, salt) {
  return 'scrypt-v1:' + scryptSync(password, salt, 32, {
    N: 32768, r: 8, p: 3, maxmem: 40 * 1024 * 1024
  }).toString('hex');
}

function hashesMatch(left, right) {
  return left.length === right.length && timingSafeEqual(encoder.encode(left), encoder.encode(right));
}

const reply = (body, status = 200, headers) => Response.json(body, { status, headers });
const cookie = (token, maxAge) =>
  '__Host-larpie=' + token + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + maxAge;

export class Accounts {
  constructor(ctx, env) {
    this.env = env;
    this.storage = ctx.storage;
    this.sql = this.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS users (name TEXT PRIMARY KEY, salt TEXT NOT NULL, hash TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, name TEXT NOT NULL, expires INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
      CREATE TABLE IF NOT EXISTS session_rooms (session TEXT NOT NULL, room TEXT NOT NULL, expires INTEGER NOT NULL, PRIMARY KEY(session, room));
      CREATE INDEX IF NOT EXISTS session_room_expiry ON session_rooms(expires);
      CREATE TABLE IF NOT EXISTS limits (key TEXT PRIMARY KEY, until INTEGER NOT NULL, attempts INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS limits_expiry ON limits(until);
    `);
    this.sql.exec(profileSchema);
    this.sql.exec(friendsSchema);
    this.sql.exec(discussionSchema);
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS oauth_flows (state TEXT PRIMARY KEY, proof TEXT NOT NULL, provider TEXT NOT NULL, redirect TEXT NOT NULL, nonce TEXT NOT NULL, verifier TEXT NOT NULL, session TEXT, expires INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS oauth_identities (provider TEXT NOT NULL, subject TEXT NOT NULL, name TEXT NOT NULL, PRIMARY KEY (provider, subject));
      CREATE TABLE IF NOT EXISTS oauth_emails (email TEXT PRIMARY KEY, name TEXT NOT NULL);
    `);
  }

  limited(key, maximum, now) {
    const [{ attempts }] = this.sql.exec(`
      INSERT INTO limits VALUES (?, ?, 1)
      ON CONFLICT(key) DO UPDATE SET attempts = attempts + 1 RETURNING attempts
    `, key, now + 600000).toArray();
    return attempts > maximum;
  }

  async revoke(id) {
    this.sql.exec('DELETE FROM sessions WHERE id = ?', id);
    const rooms = this.sql.exec('SELECT room FROM session_rooms WHERE session = ?', id).toArray();
    this.sql.exec('DELETE FROM session_rooms WHERE session = ?', id);
    await Promise.allSettled(rooms.map(({ room }) => this.env.ROOMS.getByName(room).fetch(
      'https://room/revoke', { method: 'POST', headers: { 'X-Larpie-Session': id } }
    )));
  }

  async fetch(request) {
    const action = new URL(request.url).pathname.slice(1);
    const now = Date.now();
    const token = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)__Host-larpie=([a-f0-9]{64})(?=;|$)/)?.[1];

    if (action === 'oauth-start') {
      const { state, proof, name, redirect, nonce, verifier, link } = await request.json();
      const session = link && token ? await digest(token) : null;
      if (link && (!session || !this.sql.exec('SELECT 1 FROM sessions WHERE id = ? AND expires > ?', session, now).toArray().length)) return reply({}, 401);
      this.sql.exec('DELETE FROM oauth_flows WHERE expires <= ?', now);
      this.sql.exec('INSERT INTO oauth_flows VALUES (?, ?, ?, ?, ?, ?, ?, ?)', state, proof, name, redirect, nonce, verifier, session, now + 600000);
      return reply({});
    }
    if (action === 'oauth-consume') {
      const { state, proof, name, redirect } = await request.json();
      const row = this.sql.exec('DELETE FROM oauth_flows WHERE state = ? AND proof = ? AND provider = ? AND redirect = ? AND expires > ? RETURNING nonce, verifier, session',
        state, proof, name, redirect, now).toArray()[0];
      return row ? reply(row) : reply({}, 401);
    }
    if (action === 'oauth-login') {
      const { provider, subject, email, session } = await request.json();
      const sessionName = session && this.sql.exec('SELECT name FROM sessions WHERE id = ? AND expires > ?', session, now).toArray()[0]?.name;
      if (session && !sessionName) return reply({}, 401);
      const identity = this.sql.exec('SELECT name FROM oauth_identities WHERE provider = ? AND subject = ?', provider, subject).toArray()[0]?.name;
      const matched = email && this.sql.exec('SELECT name FROM oauth_emails WHERE email = ?', email).toArray()[0]?.name;
      if (sessionName && ((identity && identity !== sessionName) || (matched && matched !== sessionName))) return reply({}, 409);
      let name = identity || sessionName || matched;
      this.storage.transactionSync(() => {
        if (!name) {
          do { name = 'larper_' + randomHex(6); }
          while (this.sql.exec('SELECT 1 FROM users WHERE name = ?', name).toArray().length);
          this.sql.exec('INSERT INTO users VALUES (?, ?, ?)', name, randomHex(16), 'oauth-only');
          this.sql.exec("INSERT INTO profiles (name, display, bio, public, subtitles, changed) VALUES (?, '', '', 1, '', ?)", name, now);
        }
        this.sql.exec('INSERT OR IGNORE INTO oauth_identities VALUES (?, ?, ?)', provider, subject, name);
        if (email && !matched) this.sql.exec('INSERT OR IGNORE INTO oauth_emails VALUES (?, ?)', email, name);
      });
      const fresh = randomHex(32);
      const id = await digest(fresh);
      this.sql.exec('DELETE FROM sessions WHERE expires <= ?', now);
      this.sql.exec('INSERT INTO sessions VALUES (?, ?, ?)', id, name, now + sessionAge * 1000);
      if (session) await this.revoke(session);
      return reply({ user: name }, 200, { 'Set-Cookie': cookie(fresh, sessionAge) });
    }

    if (action.startsWith('profile/') || action.startsWith('discussion/') || action.startsWith('friends/')) {
      const viewer = token && this.sql.exec('SELECT name FROM sessions WHERE id = ? AND expires > ?',
        await digest(token), now).toArray()[0]?.name;
      if (action.startsWith('friends/')) return friends(this.storage, request, viewer);
      return action.startsWith('discussion/') ? discussion(this.sql, request, viewer) : profiles(this.sql, request, viewer);
    }

    if (action === 'register-room') {
      const { session, room } = await request.json();
      const row = this.sql.exec('SELECT expires FROM sessions WHERE id = ? AND expires > ?', session, Date.now()).toArray()[0];
      if (!row) return reply({}, 401);
      if (!this.sql.exec('SELECT 1 FROM session_rooms WHERE session = ? AND room = ?', session, room).toArray().length) {
        const [{ count }] = this.sql.exec('SELECT count(*) AS count FROM session_rooms WHERE session = ?', session).toArray();
        if (count >= 24) return reply({}, 429);
        this.sql.exec('INSERT INTO session_rooms VALUES (?, ?, ?)', session, room, row.expires);
      }
      return reply({});
    }

    if (action === 'active') {
      const ids = await request.json();
      const active = ids.filter(id => this.sql.exec(
        'SELECT 1 FROM sessions WHERE id = ? AND expires > ?', id, now
      ).toArray().length);
      return reply(active);
    }

    if (action === 'quota') {
      const name = request.headers.get('X-Larpie-User');
      const kind = request.headers.get('X-Larpie-Quota');
      this.sql.exec('DELETE FROM limits WHERE until <= ?', now);
      const address = await digest(request.headers.get('CF-Connecting-IP') || 'local');
      const limited = this.limited(kind + ':ip:' + address, 25, now) ||
        this.limited(kind + ':user:' + name, kind === 'voice' ? 4 : 8, now);
      return reply({}, limited ? 429 : 200);
    }

    if (action === 'logout') {
      if (token) await this.revoke(await digest(token));
      return reply({ user: null }, 200, { 'Set-Cookie': cookie('', 0) });
    }

    if (action === 'session' || action === 'validate') {
      const id = token ? await digest(token) : null;
      const session = id && this.sql.exec(
        'SELECT name, expires FROM sessions WHERE id = ? AND expires > ?', id, now
      ).toArray()[0];
      if (!session) return reply({ user: null });
      return action === 'validate'
        ? reply({ user: session.name, id, expires: session.expires })
        : reply({ user: session.name });
    }

    if (action !== 'signup' && action !== 'login') return reply({}, 404);
    let input;
    try { input = await request.json(); } catch { return reply({ error: 'Invalid account request.' }, 400); }
    const name = typeof input?.username === 'string' ? input.username.trim().toLowerCase() : '';
    const password = input?.password;
    if (!/^[a-z0-9_]{3,24}$/.test(name) || typeof password !== 'string' ||
        password.length < 12 || password.length > 128) {
      return reply({ error: 'Use a 3–24 character username and a password with 12–128 characters.' }, 400);
    }

    const ip = await digest(request.headers.get('CF-Connecting-IP') || 'local');
    this.sql.exec('DELETE FROM limits WHERE until <= ?', now);
    if (this.limited('ip:' + ip, 35, now) || this.limited('pair:' + ip + ':' + name, 10, now)) {
      return reply({ error: 'Too many attempts. Try again in 10 minutes.' }, 429);
    }

    const user = this.sql.exec('SELECT salt, hash FROM users WHERE name = ?', name).toArray()[0];
    if (action === 'signup') {
      if (user) return reply({ error: 'That username is already taken.' }, 409);
      const salt = randomHex(16);
      const hash = passwordHash(password, salt);
      this.storage.transactionSync(() => {
        this.sql.exec('INSERT INTO users VALUES (?, ?, ?)', name, salt, hash);
        this.sql.exec("INSERT INTO profiles (name, display, bio, public, subtitles, changed) VALUES (?, '', '', 1, '', ?)", name, now);
      });
    } else {
      const legacy = Boolean(user && /^[a-f0-9]{64}$/.test(user.hash));
      const salt = user?.salt || '0'.repeat(32);
      const hash = legacy ? await legacyHash(password, salt) : passwordHash(password, salt);
      if (!user || !hashesMatch(hash, user.hash)) {
        return reply({ error: 'Username or password is incorrect.' }, 401);
      }
      if (legacy) {
        const nextSalt = randomHex(16);
        this.sql.exec('UPDATE users SET salt = ?, hash = ? WHERE name = ? AND hash = ?',
          nextSalt, passwordHash(password, nextSalt), name, user.hash);
      }
    }

    this.sql.exec('DELETE FROM sessions WHERE expires <= ?', now);
    this.sql.exec('DELETE FROM session_rooms WHERE expires <= ?', now);
    if (token) await this.revoke(await digest(token));
    const session = randomHex(32);
    this.sql.exec('INSERT INTO sessions VALUES (?, ?, ?)', await digest(session), name, now + sessionAge * 1000);
    return reply({ user: name }, 200, { 'Set-Cookie': cookie(session, sessionAge) });
  }
}
