import { providerAgreements, providers } from './public/provider-sources.js';

const HOUR = 60 * 60 * 1000;
const COOLDOWN = 30 * 60 * 1000;

export function score(health, now = Date.now()) {
  const stateMul = health.state === 'up' ? 1 : health.state === 'probation' ? 0.5 : 0;
  const freshness = Math.max(0, 1 - (now - (health.last_ok || 0)) / (6 * HOUR));
  return (health.weight || 0) * stateMul + freshness * 20 - (health.fails || 0) * 8;
}

export function recordFail(health, now = Date.now(), mode = 'timeout') {
  if (mode === 'blocked') {
    const blockedCount = (health.blocked_count || 0) + 1;
    return { ...health, blocked_count: blockedCount, last_fail: now, last_probe: blockedCount >= 2 ? now : (health.last_probe || 0),
      state: blockedCount >= 2 ? 'down' : health.state };
  }
  const fails = (health.fails || 0) + 1;
  return { ...health, fails, last_fail: now, last_probe: fails >= 3 ? now : (health.last_probe || 0),
    state: fails >= 3 ? 'down' : 'probation', blocked_count: health.blocked_count || 0 };
}

export function recordOk(health, now = Date.now()) {
  return { ...health, fails: 0, blocked_count: 0, state: 'up', last_ok: now };
}

export async function resolveExternalIds(tmdbId, type, token, fetchImpl = fetch) {
  if (!token) return null;
  const response = await fetchImpl('https://api.themoviedb.org/3/' + type + '/' + tmdbId + '/external_ids', {
    headers: { Authorization: 'Bearer ' + token }
  });
  if (!response.ok) return null;
  const data = await response.json();
  return typeof data?.imdb_id === 'string' && /^tt\d+$/.test(data.imdb_id) ? data.imdb_id : null;
}

export function probeEligible(health, now = Date.now()) {
  if (health.state === 'up') return false;
  if (health.state === 'probation') return (now - (health.last_probe || 0)) >= 5 * 60 * 1000;
  return now - (health.last_probe || 0) >= COOLDOWN &&
    now - (health.last_probe || 0) >= 5 * 60 * 1000;
}

export class PlaybackHealth {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS source_health (
        provider_id TEXT PRIMARY KEY, state TEXT NOT NULL DEFAULT 'up',
        fails INTEGER NOT NULL DEFAULT 0, last_ok INTEGER NOT NULL DEFAULT 0,
        last_fail INTEGER NOT NULL DEFAULT 0, last_probe INTEGER NOT NOT NULL DEFAULT 0,
        weight INTEGER NOT NOT NULL DEFAULT 50, blocked_count INTEGER NOT NOT NULL DEFAULT 0, added_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS external_ids (tmdb_id TEXT PRIMARY KEY, type TEXT NOT NULL, imdb_id TEXT,
        checked_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS provider_domains (provider_id TEXT PRIMARY KEY, domain TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS title_misses (provider_id TEXT NOT NULL, key TEXT NOT NULL, checked_at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS candidates (origin TEXT PRIMARY KEY, provider_id TEXT, passes INTEGER NOT NULL DEFAULT 0,
        titles TEXT NOT NULL DEFAULT '[]', first_seen INTEGER NOT NULL);
    `.replaceAll('NOT NOT', 'NOT'));
    try { this.sql.exec('ALTER TABLE source_health ADD COLUMN blocked_count INTEGER NOT NULL DEFAULT 0'); } catch {}
    this.seed();
  }

  seed() {
    const agreed = new Set(providerAgreements.map(entry => entry.providerId));
    for (const row of this.sql.exec('SELECT provider_id FROM source_health')) {
      if (!agreed.has(row.provider_id)) this.sql.exec('DELETE FROM source_health WHERE provider_id=?', row.provider_id);
    }
    for (const id of agreed) {
      const provider = providers.find(entry => entry.id === id);
      this.sql.exec('INSERT OR IGNORE INTO source_health (provider_id,weight,added_at) VALUES (?,?,?)',
        id, provider?.weight || 50, Date.now());
    }
  }

  row(id) {
    return [...this.sql.exec('SELECT * FROM source_health WHERE provider_id=?', id)][0];
  }

  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/external_ids') {
      const tmdbId = url.searchParams.get('tmdb');
      const type = url.searchParams.get('type');
      const cached = [...this.sql.exec('SELECT * FROM external_ids WHERE tmdb_id=? AND type=?', tmdbId, type)][0];
      if (cached && Date.now() - cached.checked_at < 30 * 24 * 60 * 60 * 1000) {
        return Response.json({ imdbId: cached.imdb_id || null });
      }
      const imdbId = await resolveExternalIds(tmdbId, type, this.env.TMDB_READ_TOKEN);
      this.sql.exec(`INSERT INTO external_ids (tmdb_id,type,imdb_id,checked_at) VALUES (?,?,?,?)
        ON CONFLICT(tmdb_id) DO UPDATE SET type=?,imdb_id=?,checked_at=?`,
        tmdbId, type, imdbId, Date.now(), type, imdbId, Date.now());
      return Response.json({ imdbId });
    }
    if (url.pathname === '/provider-domain') {
      if (request.method === 'POST') {
        const body = await request.json();
        if (body.providerId !== 'vidsrc' || typeof body.domain !== 'string' || !/^https?:\/\/[^/]+\/?$/.test(body.domain)) {
          return Response.json({ error: 'Invalid domain.' }, 400);
        }
        this.sql.exec(`INSERT INTO provider_domains (provider_id,domain) VALUES (?,?)
          ON CONFLICT(provider_id) DO UPDATE SET domain=?`, body.providerId, body.domain.replace(/\/$/, ''),
          body.domain.replace(/\/$/, ''));
        return Response.json({ ok: true, domain: body.domain.replace(/\/$/, '') });
      }
      const row = [...this.sql.exec("SELECT domain FROM provider_domains WHERE provider_id='vidsrc'")][0];
      return Response.json({ domain: row?.domain || 'https://vidsrc.me' });
    }
    if (url.pathname === '/health') {
      const rows = [...this.sql.exec('SELECT * FROM source_health')];
      return Response.json(rows);
    }
    if (url.pathname === '/record') {
      const body = await request.json();
      const id = body.providerId;
      let row = this.row(id);
      if (!row) return Response.json({ error: 'Unknown provider' }, 404);
      const now = Date.now();
      const next = body.outcome === 'ok' ? recordOk(row, now) : recordFail(row, now, body.mode);
      this.sql.exec(`UPDATE source_health SET state=?,fails=?,blocked_count=?,last_ok=?,last_fail=?,last_probe=? WHERE provider_id=?`,
        next.state, next.fails || 0, next.blocked_count || 0, next.last_ok, next.last_fail, next.last_probe, id);
      if (body.outcome === 'fail' && body.key) {
        this.sql.exec('INSERT INTO title_misses (provider_id,key,checked_at) VALUES (?,?,?)', id, body.key, now);
      }
      return Response.json({ ok: true });
    }
    if (url.pathname === '/probe') {
      const now = Date.now();
      const eligible = [...this.sql.exec("SELECT * FROM source_health WHERE state!='up'")].filter(row => probeEligible(row, now));
      const selected = eligible.slice(0, 5);
      for (const row of selected) {
        this.sql.exec("UPDATE source_health SET state='probation',last_probe=? WHERE provider_id=?", now, row.provider_id);
      }
      return Response.json(selected);
    }
    if (url.pathname === '/miss') {
      const providerId = url.searchParams.get('provider');
      const key = url.searchParams.get('key');
      const row = [...this.sql.exec('SELECT checked_at FROM title_misses WHERE provider_id=? AND key=? ORDER BY checked_at DESC LIMIT 1',
        providerId, key)][0];
      return Response.json({ miss: Boolean(row && Date.now() - row.checked_at < 6 * HOUR) });
    }
    if (url.pathname === '/candidate' && request.method === 'POST') {
      const body = await request.json();
      let candidate = [...this.sql.exec('SELECT * FROM candidates WHERE origin=?', body.origin)][0];
      if (!candidate) {
        this.sql.exec('INSERT INTO candidates (origin,passes,titles,first_seen) VALUES (?,0,?,?)',
          body.origin, '[]', Date.now());
        candidate = { passes: 0, titles: '[]' };
      }
      const titles = new Set(JSON.parse(candidate.titles || '[]'));
      const testIds = ['550', '278'];
      let passes = candidate.passes || 0;
      for (const id of testIds) {
        const path = (body.pathTemplate || '').replaceAll('{id}', id).replaceAll(':id', id);
        try {
          const response = await fetch(new URL(path, body.origin).href, { signal: AbortSignal.timeout(8000) });
          if (response.status < 400) { passes++; titles.add(id); }
        } catch {}
      }
      this.sql.exec('UPDATE candidates SET passes=?,titles=? WHERE origin=?', passes, JSON.stringify([...titles]), body.origin);
      if (passes >= 3 && titles.size >= 2) {
        const provider = providers.find(entry => entry.origin.replace(/\/$/, '') === body.origin.replace(/\/$/, '') &&
          providerAgreements.some(agreement => agreement.providerId === entry.id));
        if (provider) {
          this.sql.exec(`INSERT INTO source_health (provider_id,state,fails,last_ok,last_fail,last_probe,weight,added_at)
            VALUES (?, 'up',0,0,0,0,10,?) ON CONFLICT(provider_id) DO UPDATE SET weight=10`, provider.id, Date.now());
          this.sql.exec('UPDATE candidates SET provider_id=? WHERE origin=?', provider.id, body.origin);
        }
      }
      return Response.json({ ok: true });
    }
    return Response.json({ error: 'Not found' }, 404);
  }
}
