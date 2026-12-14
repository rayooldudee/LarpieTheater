import { getCosmetics } from './cosmetics.mjs';
import {sourceSchema,sourceAction,visibleSources} from './source-store.mjs';
import {sourceOwner} from './public/source-registry.js';
import { matchesExpectedUser, accountChanged as accountChangedMessage } from './session-guard.mjs';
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

const legacyPassword = user => Boolean(user && /^[a-f0-9]{64}$/.test(user.hash));
const validPassword = password => typeof password === 'string' && password.length >= 12 && password.length <= 128;
async function checkPassword(password, user) {
  const salt = user?.salt || '0'.repeat(32);
  const hash = legacyPassword(user) ? await legacyHash(password, salt) : passwordHash(password, salt);
  return Boolean(user && hashesMatch(hash, user.hash));
}

const reply = (body, status = 200, headers) => Response.json(body, { status, headers });
const accountChanged = () => reply({ error: accountChangedMessage, code: "account_changed" }, 409);
const cookie = (token, maxAge) =>
  '__Host-larpie=' + token + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + maxAge;

export class Accounts {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.storage = ctx.storage;
    this.sql = this.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS users (name TEXT PRIMARY KEY, salt TEXT NOT NULL, hash TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, name TEXT NOT NULL, expires INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);
      CREATE INDEX IF NOT EXISTS session_name ON sessions(name);
      CREATE TABLE IF NOT EXISTS session_rooms (session TEXT NOT NULL, room TEXT NOT NULL, expires INTEGER NOT NULL, PRIMARY KEY(session, room));
      CREATE INDEX IF NOT EXISTS session_room_expiry ON session_rooms(expires);
      CREATE TABLE IF NOT EXISTS limits (key TEXT PRIMARY KEY, until INTEGER NOT NULL, attempts INTEGER NOT NULL);
      CREATE INDEX IF NOT EXISTS limits_expiry ON limits(until);
      CREATE TABLE IF NOT EXISTS party_directory (room TEXT PRIMARY KEY, created INTEGER NOT NULL);
    `);
    this.sql.exec(profileSchema);
    this.sql.exec(sourceSchema);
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
    const rooms = this.sql.exec('SELECT room, session FROM session_rooms WHERE session = ?', id).toArray();
    this.sql.exec('DELETE FROM session_rooms WHERE session = ?', id);
    await this.disconnectRooms(rooms);
  }

  disconnectRooms(rooms) {
    return Promise.allSettled(rooms.map(async ({ room, session }) => this.env.ROOMS.getByName(room).fetch(
      'https://room/revoke', { method: 'POST', headers: { 'X-Larpie-Session': session } }
    )));
  }

  async changePassword(request, token, now) {
    const needSession = () => reply({ error: 'Sign in to change your password.' }, 401);
    if (!token) return needSession();
    const sessionId = await digest(token);
    const active = this.sql.exec('SELECT name FROM sessions WHERE id = ? AND expires > ?', sessionId, now).toArray()[0];
    if (!active) return needSession();
    if (!matchesExpectedUser(request.headers.get("X-Larpie-Expected-User"), active.name)) return accountChanged();
    let input;
    try { input = await request.json(); } catch { return reply({ error: 'Invalid password request.' }, 400); }
    const { currentPassword, newPassword } = input || {};
    if (!validPassword(currentPassword) || !validPassword(newPassword) || !newPassword.isWellFormed()) {
      return reply({ error: 'Use passwords with 12–128 characters.' }, 400);
    }
    if (newPassword === currentPassword.toWellFormed()) {
      return reply({ error: 'Choose a different new password.' }, 400);
    }
    const { name } = active;
    const ip = await digest(request.headers.get('CF-Connecting-IP') || 'local');
    this.sql.exec('DELETE FROM limits WHERE until <= ?', now);
    if (this.limited('password:ip:' + ip, 20, now) || this.limited('password:user:' + name, 5, now)) {
      return reply({ error: 'Too many attempts. Try again in 10 minutes.' }, 429);
    }
    const user = this.sql.exec('SELECT salt, hash FROM users WHERE name = ?', name).toArray()[0];
    if (user?.hash === 'oauth-only') {
      return reply({ error: 'This account signs in through a provider. Manage your password there.' }, 409);
    }
    if (!await checkPassword(currentPassword, user)) {
      return reply({ error: 'Current password is incorrect.' }, 403);
    }

    const nextToken = randomHex(32);
    const nextId = await digest(nextToken);
    const salt = randomHex(16);
    const hash = passwordHash(newPassword, salt);
    const changedAt = Date.now();
    const rooms = this.storage.transactionSync(() => {
      const changed = this.sql.exec(`
        UPDATE users SET salt = ?, hash = ? WHERE name = ? AND hash = ?
        AND EXISTS (SELECT 1 FROM sessions WHERE id = ? AND name = ? AND expires > ?)
        RETURNING name
      `, salt, hash, name, user.hash, sessionId, name, changedAt).toArray();
      if (!changed.length) return null;
      const linked = this.sql.exec(`
        DELETE FROM session_rooms WHERE session IN (SELECT id FROM sessions WHERE name = ?)
        RETURNING room, session
      `, name).toArray();
      this.sql.exec('DELETE FROM oauth_flows WHERE session IN (SELECT id FROM sessions WHERE name = ?)', name);
      this.sql.exec('DELETE FROM sessions WHERE name = ?', name);
      this.sql.exec('INSERT INTO sessions VALUES (?, ?, ?)', nextId, name, changedAt + sessionAge * 1000);
      return linked;
    });
    if (!rooms) return needSession();
    if (rooms.length) this.ctx.waitUntil(this.disconnectRooms(rooms));
    return reply({ user: name }, 200, { 'Set-Cookie': cookie(nextToken, sessionAge) });
  }

  async fetch(request) {
    const action = new URL(request.url).pathname.slice(1);
    const now = Date.now();
    const token = (request.headers.get('Cookie') || '').match(/(?:^|;\s*)__Host-larpie=([a-f0-9]{64})(?=;|$)/)?.[1];

    if(action==='sources-public')return request.method==='GET'?reply({sources:visibleSources(this.sql)}):reply({},405);
    if(action==='sources-owner'){
      const id=token&&await digest(token);
      const active=id&&this.sql.exec('SELECT name FROM sessions WHERE id=? AND expires>?',id,now).toArray()[0];
      if(!active)return reply({error:'Sign in first.'},401);
      if(!matchesExpectedUser(request.headers.get('X-Larpie-Expected-User'),active.name))return accountChanged();
      if(!sourceOwner(this.env.LARPIE_SOURCE_OWNER,active.name))return reply({error:'Source Manager is restricted to the configured owner.'},403);
      let input;
      if(request.method==='POST'){
        try{input=await request.json()}catch{return reply({error:'Invalid source request.'},400)}
      }
      return sourceAction(this.sql,this.env.LARPIE_SOURCE_OWNER,active.name,request.method,input,request.headers.get('X-Larpie-Site-Origin'));
    }

    if (action === 'password') {
      return request.method === 'POST' ? this.changePassword(request, token, now) : reply({}, 405);
    }

    if (action === 'oauth-start') {
      const { state, proof, name, redirect, nonce, verifier, link, expected } = await request.json();
      const session = link && token ? await digest(token) : null;
      if (link) {
        const active = session && this.sql.exec('SELECT name FROM sessions WHERE id = ? AND expires > ?', session, now).toArray()[0];
        if (!active) return reply({}, 401);
        if (!matchesExpectedUser(expected, active.name)) return accountChanged();
      }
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
      const fresh = randomHex(32);
      const id = await digest(fresh);
      const sessionName = session && this.sql.exec('SELECT name FROM sessions WHERE id = ? AND expires > ?', session, Date.now()).toArray()[0]?.name;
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
          this.sql.exec("INSERT INTO profiles (name, display, bio, public, subtitles, changed) VALUES (?, '', '', 0, '', ?)", name, now);
          getCosmetics(this.sql, name);
        }
        this.sql.exec('INSERT OR IGNORE INTO oauth_identities VALUES (?, ?, ?)', provider, subject, name);
        if (email && !matched) this.sql.exec('INSERT OR IGNORE INTO oauth_emails VALUES (?, ?)', email, name);
      });
      this.sql.exec('DELETE FROM sessions WHERE expires <= ?', now);
      this.sql.exec('INSERT INTO sessions VALUES (?, ?, ?)', id, name, now + sessionAge * 1000);
      if (session) await this.revoke(session);
      return reply({ user: name }, 200, { 'Set-Cookie': cookie(fresh, sessionAge) });
    }

    if (action.startsWith('profile/') || action.startsWith('discussion/') || action.startsWith('friends/')) {
      const viewer = token && this.sql.exec('SELECT name FROM sessions WHERE id = ? AND expires > ?',
        await digest(token), now).toArray()[0]?.name;
      if (!matchesExpectedUser(request.headers.get('X-Larpie-Expected-User'), viewer)) return accountChanged();
      if (action.startsWith('friends/')) return friends(this.storage, request, viewer);
      return action.startsWith('discussion/') ? discussion(this.sql, request, viewer) : profiles(this.sql, request, viewer);
    }

    // Internal directory contains only room IDs; room objects decide what is visible.
    if (action === 'party-register' && request.method === 'POST') {
      const {room}=await request.json();
      if(!/^[a-f0-9]{32}$/.test(room))return reply({},400);
      this.sql.exec('DELETE FROM party_directory WHERE created < ?',now-7*86400000);
      this.sql.exec('INSERT OR REPLACE INTO party_directory VALUES (?, ?)',room,now);
      return reply({});
    }
    if (action === 'party-directory' && request.method === 'GET') {
      return reply(this.sql.exec('SELECT room FROM party_directory WHERE created > ? ORDER BY created DESC LIMIT 20',now-7*86400000).toArray().map(r=>r.room));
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
      if (request.headers.has('X-Larpie-Expected-User')) {
        const id = token && await digest(token);
        const active = id && this.sql.exec('SELECT name FROM sessions WHERE id = ? AND expires > ?', id, now).toArray()[0];
        if (!matchesExpectedUser(request.headers.get('X-Larpie-Expected-User'), active?.name)) return accountChanged();
      }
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
        : reply({ user: session.name, sourceOwner:sourceOwner(this.env.LARPIE_SOURCE_OWNER,session.name) });
    }

    if (action !== 'signup' && action !== 'login') return reply({}, 404);
    let input;
    try { input = await request.json(); } catch { return reply({ error: 'Invalid account request.' }, 400); }
    const name = typeof input?.username === 'string' ? input.username.trim().toLowerCase() : '';
    const password = input?.password;
    if (!/^[a-z0-9_]{3,24}$/.test(name) || !validPassword(password)) {
      return reply({ error: 'Use a 3–24 character username and a password with 12–128 characters.' }, 400);
    }

    const ip = await digest(request.headers.get('CF-Connecting-IP') || 'local');
    this.sql.exec('DELETE FROM limits WHERE until <= ?', now);
    if (this.limited('ip:' + ip, 35, now) || this.limited('pair:' + ip + ':' + name, 10, now)) {
      return reply({ error: 'Too many attempts. Try again in 10 minutes.' }, 429);
    }

    let user = this.sql.exec('SELECT salt, hash FROM users WHERE name = ?', name).toArray()[0];
    let authenticatedHash;
    if (action === 'signup') {
      if (user) return reply({ error: 'That username is already taken.' }, 409);
      const salt = randomHex(16);
      const hash = passwordHash(password, salt);
      this.storage.transactionSync(() => {
        this.sql.exec('INSERT INTO users VALUES (?, ?, ?)', name, salt, hash);
        this.sql.exec("INSERT INTO profiles (name, display, bio, public, subtitles, changed) VALUES (?, '', '', 0, '', ?)", name, now);
          getCosmetics(this.sql, name);
      });
    } else {
      if (!await checkPassword(password, user)) {
        return reply({ error: 'Username or password is incorrect.' }, 401);
      }
      authenticatedHash = user.hash;
      if (legacyPassword(user)) {
        const nextSalt = randomHex(16);
        const nextHash = passwordHash(password, nextSalt);
        const upgraded = this.sql.exec('UPDATE users SET salt = ?, hash = ? WHERE name = ? AND hash = ? RETURNING hash',
          nextSalt, nextHash, name, user.hash).toArray()[0];
        if (upgraded) authenticatedHash = nextHash;
        else {
          user = this.sql.exec('SELECT salt, hash FROM users WHERE name = ?', name).toArray()[0];
          if (!await checkPassword(password, user)) return reply({ error: 'Username or password is incorrect.' }, 401);
          authenticatedHash = user.hash;
        }
      }
    }

    const session = randomHex(32);
    const [id, previousId] = await Promise.all([digest(session), token ? digest(token) : null]);
    if (authenticatedHash && !this.sql.exec('SELECT 1 FROM users WHERE name = ? AND hash = ?', name, authenticatedHash).toArray().length) {
      return reply({ error: 'Username or password is incorrect.' }, 401);
    }
    this.sql.exec('DELETE FROM sessions WHERE expires <= ?', now);
    this.sql.exec('DELETE FROM session_rooms WHERE expires <= ?', now);
    this.sql.exec('INSERT INTO sessions VALUES (?, ?, ?)', id, name, now + sessionAge * 1000);
    if (previousId) await this.revoke(previousId);
    return reply({ user: name }, 200, { 'Set-Cookie': cookie(session, sessionAge) });
  }
}
