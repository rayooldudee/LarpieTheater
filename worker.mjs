import { subtitleRequest } from './subtitle-tools.mjs';
import { traceSearch } from './discovery-tools.mjs';
import { matchesExpectedUser, accountChanged } from './session-guard.mjs';
import { partyOptions, smallPartyBody } from './party-directory.mjs';
import { curatedCatalog } from './open-catalog.mjs';
import { iceConfiguration } from './ice-config.mjs';
import { download } from './downloads.mjs';
import { oauth } from './oauth.mjs';
import { media, tmdbTitle } from './media.mjs';
import { embedOrigins, providerSources, providerUrl, providerAgreements, setVidsrcDomain } from './public/provider-sources.js';
import { parseWatchPath } from './public/watch-route.js';
import { score } from './playback-health.mjs';
export { Accounts } from './accounts.mjs';
export { Room } from './room.mjs';
export { PlaybackHealth } from './playback-health.mjs';

const tmdbOrigin = 'https://api.themoviedb.org/3';
const feeds = { movies: 'movies', shows: 'tvshows', episodes: 'episodes' };

async function getJson(url, headers, timeout = 9000) {
  const response = await fetch(url, { headers, signal: AbortSignal.timeout(timeout) });
  if (!response.ok) throw new Error('Upstream returned ' + response.status);
  return response.json();
}

function dateDaysAgo(days) {
  return new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
}

async function latestFromTmdb(feed, page, token) {
  if (page > 500) return { items: [], more: false, source: 'tmdb' };
  const type = feed === 'movies' ? 'movie' : 'tv';
  const headers = { Authorization: 'Bearer ' + token };
  const params = new URLSearchParams({
    page: String(page), language: 'en-US', include_adult: 'false', sort_by: 'popularity.desc'
  });
  const today = dateDaysAgo(0);
  const weekAgo = dateDaysAgo(7);
  if (feed === 'movies') {
    params.set('region', 'US');
    params.set('with_release_type', '4|5|6');
    params.set('release_date.gte', dateDaysAgo(45));
    params.set('release_date.lte', today);
  } else if (feed === 'shows') {
    params.set('first_air_date.gte', dateDaysAgo(45));
    params.set('first_air_date.lte', today);
  } else {
    params.set('air_date.gte', weekAgo);
    params.set('air_date.lte', today);
  }

  const data = await getJson(tmdbOrigin + '/discover/' + type + '?' + params, headers);
  const entries = (Array.isArray(data.results) ? data.results : []).filter(entry => !entry.adult && Number.isSafeInteger(entry.id));
  let items;
  if (feed === 'episodes') {
    const lookups = await Promise.allSettled(entries.slice(0, 6).map(async entry => {
      const show = await getJson(tmdbOrigin + '/tv/' + entry.id + '?language=en-US', headers, 4000);
      const episode = show.last_episode_to_air;
      if (!episode || typeof episode.air_date !== 'string' || episode.air_date < weekAgo ||
          episode.air_date > today || !Number.isInteger(episode.season_number) ||
          !Number.isInteger(episode.episode_number)) return null;
      return { ...tmdbTitle(entry, type, [episode.season_number, episode.episode_number]), episodeInfo: { season: episode.season_number, number: episode.episode_number, date: episode.air_date, title: episode.name, still: episode.still_path } };
    }));
    if (lookups.length && lookups.every(result => result.status === 'rejected')) {
      throw new Error('TMDB episode details unavailable');
    }
    items = lookups.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : []).sort((a,b) => b.episodeInfo.date.localeCompare(a.episodeInfo.date));
  } else {
    items = entries.map(entry => tmdbTitle(entry, type)).filter(item => item.releaseDate && item.releaseDate <= today);
  }
  return { items, more: page < Math.min(Number(data.total_pages), 500), source: 'tmdb' };
}

async function search(query, page, token) {
  const params = new URLSearchParams({ query, page: String(page), include_adult: 'false', language: 'en-US' });
  const data = await getJson(tmdbOrigin + '/search/multi?' + params, { Authorization: 'Bearer ' + token });
  return {
    items: data.results.filter(entry => ['movie', 'tv'].includes(entry.media_type))
      .map(entry => tmdbTitle(entry, entry.media_type)),
    more: page < Math.min(Number(data.total_pages), 500)
  };
}

const privateHeaders = {
  'Cache-Control': 'private, no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer'
};

export default {
  async scheduled(_event, env, ctx) {
    if (env.PLAYBACK_HEALTH === 'off') return;
    try {
      const health = env.HEALTH.getByName('playback');
      const response = await health.fetch('https://health/probe');
      if (!response.ok) return;
      const rows = await response.json();
      const testItem = { type: 'movie', tmdb: '550', id: '550', episode: [] };
      await Promise.all(rows.slice(0, 5).map(async row => {
        const source = providerSources(testItem).find(entry => entry.id === row.provider_id);
        if (!source) return;
        let dead = false;
        try {
          const result = await fetch(providerUrl(source).href, { redirect: 'follow', signal: AbortSignal.timeout(8000) });
          const text = (await result.text()).slice(0, 2000);
          dead = result.status >= 400 || text.length < 2000 ||
            /file (?:not|no longer) (?:found|available)|removing|removed|not available in your (?:country|region)|404/i.test(text);
        } catch { dead = true; }
        await health.fetch('https://health/record', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ providerId: row.provider_id, outcome: dead ? 'fail' : 'ok', key: '' })
        });
      }));
    } catch {}
  },
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const json = (body, status = 200) => Response.json(body, { status, headers: privateHeaders });
    const account = env.ACCOUNTS.getByName('accounts');
    const address = request.headers.get('CF-Connecting-IP') || 'unknown';
    const allowed = async binding => (await binding.limit({ key: address })).success;
    const rateError = () => Response.json({ error: 'Too many requests. Try again shortly.' }, {
      status: 429, headers: { ...privateHeaders, 'Retry-After': '60' }
    });
    const expected = request.headers.get('X-Larpie-Expected-User');
    const accountHeaders = { Cookie: request.headers.get('Cookie') || '', 'Content-Type': 'application/json',
      ...(expected === null ? {} : { 'X-Larpie-Expected-User': expected }) };
    const origin = request.headers.get('Origin');
    const isLocalOrigin = origin === url.origin;
    if (url.pathname === '/api/playback/sources' && request.method === 'GET') {
      const type = url.searchParams.get('type');
      const id = url.searchParams.get('id');
      const season = Number(url.searchParams.get('season') || 1);
      const episode = Number(url.searchParams.get('episode') || 1);
      const mode = url.searchParams.get('mode') || 'standard';
      if (!['movie','tv'].includes(type) || !/^[1-9]\d{0,11}$/.test(id || '') ||
          !['standard','sub','dub','hsub'].includes(mode) ||
          (type === 'tv' && (!Number.isInteger(season) || season < 0 || !Number.isInteger(episode) || episode < 1))) {
        return json({ error: 'Invalid source request.' }, 400);
      }
      const stub = env.HEALTH.getByName('playback');
      const domainResponse = await stub.fetch('https://health/provider-domain');
      if (domainResponse.ok) setVidsrcDomain((await domainResponse.json()).domain);
      let imdbId = null;
      if (providerAgreements.some(entry => ['bingeapi','vidcore','vidsrc'].includes(entry.providerId))) {
        const external = await stub.fetch('https://health/external_ids?tmdb=' + encodeURIComponent(id) + '&type=' + encodeURIComponent(type));
        if (external.ok) imdbId = (await external.json()).imdbId;
      }
      const item = { type, tmdb: id, id, imdbId, episode: type === 'tv' ? [season, episode] : [] };
      const staticSources = providerSources(item, mode);
      const visibleSources = staticSources.filter(source => source.id !== 'embedmaster' || env.EMBEDMASTER_KEY);
      const fallback = (degraded = true) => Response.json({ sources: visibleSources.map(source => ({
        id: source.id, label: source.label, url: providerUrl(source, source.id === 'embedmaster' ? { embedmasterKey: env.EMBEDMASTER_KEY } : {})?.href,
        mode: source.mode, health: 'up'
      })), degraded }, { headers: { ...privateHeaders, 'Cache-Control': 'no-store' } });
      if (env.PLAYBACK_HEALTH === 'off') return fallback(false);
      try {
        const healthResponse = await stub.fetch('https://health/health');
        if (!healthResponse.ok) throw new Error('Health unavailable');
        const health = await healthResponse.json();
        const agreed = new Set(providerAgreements.map(entry => entry.providerId));
        const healthById = new Map(health.map(row => [row.provider_id, row]));
        const now = Date.now();
        const sources = visibleSources.filter(source => agreed.has(source.id)).map(source => {
          const row = healthById.get(source.id);
          return { source, health: row || { provider_id: source.id, state: 'up', fails: 0, last_ok: 0, weight: 50 } };
        }).filter(({ health: row }) => row.state !== 'down' || now - (row.last_probe || 0) < 30 * 60 * 1000)
          .sort((a,b) => score(b.health, now) - score(a.health, now));
        let ordered = sources;
        if (sources.length < 2) {
          const down = visibleSources.filter(source => !sources.some(entry => entry.source.id === source.id))
            .filter(source => agreed.has(source.id)).map(source => ({ source, health: healthById.get(source.id) || { provider_id: source.id, state: 'down', fails: 0, last_ok: 0, weight: 50 } }));
          ordered = [...sources, ...down];
        }
        const output = [];
        for (const { source, health: row } of ordered) {
          const miss = await stub.fetch('https://health/miss?provider=' + encodeURIComponent(source.id) + '&key=' + encodeURIComponent(type + ':' + id + (type === 'tv' ? ':' + season + ':' + episode : '')));
          if (miss.ok && (await miss.json()).miss) continue;
          const url = providerUrl(source, source.id === 'embedmaster' ? { embedmasterKey: env.EMBEDMASTER_KEY } : {})?.href;
          if (url) output.push({ id: source.id, label: source.label, url, mode: source.mode, health: row.state });
        }
        return Response.json({ sources: output, degraded: false }, { headers: { ...privateHeaders, 'Cache-Control': 'no-store' } });
      } catch { return fallback(true); }
    }
    if (url.pathname === '/api/playback/report' && request.method === 'POST') {
      if (env.PLAYBACK_HEALTH === 'off') return json({ ok: true });
      if (!await allowed(env.REPORT_LIMIT)) return rateError();
      let body;
      try { body = request.headers.get('Content-Type')?.includes('application/json') ? await request.json() : JSON.parse(await request.text()); }
      catch { return json({ error: 'Invalid report.' }, 400); }
      const known = new Set(providerAgreements.map(entry => entry.providerId));
      if (!known.has(body.providerId) || !['ok','fail'].includes(body.outcome) ||
          (body.outcome === 'fail' && !['blocked','timeout','error'].includes(body.mode))) return json({ error: 'Invalid report.' }, 400);
      if (!['movie','tv'].includes(body.type) || !/^[1-9]\d{0,11}$/.test(String(body.id || ''))) return json({ error: 'Invalid report.' }, 400);
      const key = body.type + ':' + body.id + (body.type === 'tv' ? ':' + body.season + ':' + body.episode : '');
      try {
        const response = await env.HEALTH.getByName('playback').fetch('https://health/record', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ providerId: body.providerId, outcome: body.outcome, mode: body.mode, key })
        });
        return response.ok ? json({ ok: true }) : json({ error: 'Health unavailable.' }, 503);
      } catch { return json({ error: 'Health unavailable.' }, 503); }
    }
    if (url.pathname === '/api/playback/candidates' && request.method === 'POST') {
      if (request.headers.get('Authorization') !== 'Bearer ' + env.PLAYBACK_ADMIN_TOKEN) return json({ error: 'Unauthorized.' }, 401);
      let body;
      try { body = await request.json(); } catch { return json({ error: 'Invalid candidate.' }, 400); }
      if (typeof body.origin !== 'string' || typeof body.pathTemplate !== 'string') return json({ error: 'Invalid candidate.' }, 400);
      await env.HEALTH.getByName('playback').fetch('https://health/candidate', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      return json({ ok: true });
    }
    if (url.pathname === '/api/playback/provider-domain' && request.method === 'POST') {
      if (request.headers.get('Authorization') !== 'Bearer ' + env.PLAYBACK_ADMIN_TOKEN) return json({ error: 'Unauthorized.' }, 401);
      let body;
      try { body = await request.json(); } catch { return json({ error: 'Invalid domain.' }, 400); }
      const response = await env.HEALTH.getByName('playback').fetch('https://health/provider-domain', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
      });
      if (!response.ok) return json(await response.json(), response.status);
      setVidsrcDomain((await response.json()).domain);
      return json({ ok: true });
    }
    if (url.pathname.startsWith('/api/oauth/')) {
      if (!await allowed(env.ACCOUNT_LIMIT)) return rateError();
      return oauth(request, url, env, account, privateHeaders);
    }
    if (request.method === 'POST' && !isLocalOrigin) return json({ error: 'Invalid request origin.' }, 403);

    const auth = url.pathname.match(/^\/api\/auth\/(signup|login|logout|session|password)$/);
    if (auth) {
      if (request.method !== (auth[1] === 'session' ? 'GET' : 'POST')) return json({}, 405);
      if (!await allowed(env.ACCOUNT_LIMIT)) return rateError();
      let internal;
      if (['signup', 'login', 'password'].includes(auth[1])) {
        const reader = request.body?.getReader();
        if (!reader) return json({ error: 'Missing credentials.' }, 400);
        const decoder = new TextDecoder();
        let body = '';
        let length = 0;
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          length += value.byteLength;
          if (length > 4096) { await reader.cancel(); return json({}, 413); }
          body += decoder.decode(value, { stream: true });
        }
        body += decoder.decode();
        internal = new Request('https://accounts/' + auth[1], { method: 'POST', headers: request.headers, body });
      } else {
        internal = new Request('https://accounts/' + auth[1], { method: request.method, headers: request.headers });
      }
      const result = await account.fetch(internal);
      const response = new Response(result.body, result);
      for (const [name, value] of Object.entries(privateHeaders)) response.headers.set(name, value);
      return response;
    }

    const room = url.pathname.match(/^\/api\/room\/([a-f0-9]{32})$/);
    const voice = url.pathname.match(/^\/api\/ice\/([a-f0-9]{32})$/);
    const create = url.pathname === '/api/rooms' && request.method === 'POST';
    const directory=url.pathname==='/api/rooms' && request.method==='GET';
    const directoryJoin=url.pathname.match(/^\/api\/rooms\/([a-f0-9]{32})\/join$/);
    if (room || voice || create || directory || directoryJoin) {
      if (!await allowed(env.ROOM_LIMIT)) return rateError();
      if ((voice || directoryJoin) && request.method !== 'POST') return json({}, 405);
      let invite, expectedMember;
      if (room) {
        if (!isLocalOrigin || request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
          return json({ error: 'Invalid room connection.' }, 403);
        }
        const protocols = (request.headers.get('Sec-WebSocket-Protocol') || '').split(',').map(value => value.trim());
        const identities = protocols.filter(value => /^(?:account|user)\.[a-z0-9_]{3,24}$/.test(value)).map(value=>value.split('.')[1]);
        if (new Set(identities).size > 1) return json({error:accountChanged,code:'account_changed'},409);
        expectedMember = identities[0];
        invite = protocols.find(value => /^invite\.[a-f0-9]{32}$/.test(value))?.slice(7);
        if (!invite || !protocols.includes('larpie-v2')) return json({ error: 'A current invite is required.' }, 403);
      }
      const response = await account.fetch('https://accounts/validate', {
        headers: { Cookie: request.headers.get('Cookie') || '' }
      });
      const { user, id: sessionId, expires } = await response.json();
      if (!user) return json({ error: 'Sign in to join a room.' }, 401);
      if (!matchesExpectedUser(expected,user) || !matchesExpectedUser(expectedMember,user)) return json({error:accountChanged,code:'account_changed'},409);
      const member = { 'X-Larpie-User': user, 'X-Larpie-Session': sessionId, 'X-Larpie-Expires': String(expires) };
      if (directory) {
        const response=await account.fetch('https://accounts/party-directory');
        if(!response.ok)return json({error:'Party directory unavailable.'},503);
        const ids=await response.json();
        const results=await Promise.allSettled(ids.map(async id=>{
          const response=await env.ROOMS.getByName(id).fetch('https://room/directory');
          return response.ok?{id,...await response.json()}:null;
        }));
        return json({rooms:results.flatMap(r=>r.status==='fulfilled'&&r.value?[r.value]:[])});
      }
      if (directoryJoin) {
        const input=await smallPartyBody(request);
        if(!input||typeof input!=='object'||Array.isArray(input))return json({error:'Invalid join request.'},400);
        const limit=await account.fetch('https://accounts/quota',{method:'POST',headers:{'X-Larpie-User':user,'X-Larpie-Quota':'party-join','CF-Connecting-IP':address}});
        if(!limit.ok)return rateError();
        const result=await env.ROOMS.getByName(directoryJoin[1]).fetch('https://room/directory-join',{method:'POST',headers:member,body:JSON.stringify({password:input.password})});
        return json(await result.json(),result.status);
      }
      if (room) {
        const headers = { ...member, Upgrade: 'websocket', 'X-Larpie-Invite': invite, 'X-Larpie-Room': room[1] };
        return env.ROOMS.getByName(room[1]).fetch('https://room/connect', { headers });
      }
      if (voice) {
        const membership = await env.ROOMS.getByName(voice[1]).fetch('https://room/voice', { headers: member });
        if (!membership.ok) return json({ error: 'Join the room before starting voice.' }, 403);
      }
      if (create || (env.TURN_KEY_ID && env.TURN_API_TOKEN)) {
        const limit = await account.fetch('https://accounts/quota', {
          method: 'POST', headers: { 'X-Larpie-User': user, 'X-Larpie-Quota': create ? 'rooms' : 'voice', 'CF-Connecting-IP': address }
        });
        if (!limit.ok) return json({ error: 'Too many requests. Try again in 10 minutes.' }, 429);
      }
      if (create) {
        const options=partyOptions(await smallPartyBody(request));
        if(!options)return json({error:'Choose a room name and a valid password (6–64 characters for private parties).'},400);
        const id = crypto.randomUUID().replaceAll('-', '');
        const created = await env.ROOMS.getByName(id).fetch('https://room/create', { method: 'POST', headers: member, body:JSON.stringify(options) });
        if (!created.ok) return json({ error: 'Unable to create the room.' }, 502);
        if(options.visibility!=='invite'){
          const registered=await account.fetch('https://accounts/party-register',{method:'POST',body:JSON.stringify({room:id})});
          if(!registered.ok)return json({error:'Unable to list the room.'},503);
        }
        return json({ id, invite: (await created.json()).invite }, 201);
      }
      return json(await iceConfiguration(env));
    }

    if (url.pathname === '/api/friends' || url.pathname === '/api/people') {
      const write = request.method === 'POST' && url.pathname === '/api/friends';
      if (request.method !== 'GET' && !write) return json({}, 405);
      if (!await allowed(write ? env.ACCOUNT_LIMIT : env.CATALOG_LIMIT)) return rateError();
      const headers = accountHeaders;
      const init = { method: request.method, headers };
      if (write) {
        const reader = request.body?.getReader();
        if (!reader) return json({ error: 'Missing friend action.' }, 400);
        const chunks = [];
        let size = 0;
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > 2048) { await reader.cancel(); return json({ error: 'Invalid friend action.' }, 413); }
          chunks.push(value);
        }
        init.body = new Blob(chunks);
      }
      const result = await account.fetch('https://accounts/friends/' + (url.pathname === '/api/people' ? 'people' : 'list') + url.search, init);
      return json(await result.json(), result.status);
    }

    const comments = url.pathname.match(/^\/api\/discussion\/((?:movie|tv):\d{1,12})$/);
    if (comments) {
      if (!['GET', 'POST'].includes(request.method)) return json({}, 405);
      if (!await allowed(request.method === 'POST' ? env.ACCOUNT_LIMIT : env.CATALOG_LIMIT)) return rateError();
      const headers = accountHeaders;
      const init = { method: request.method, headers };
      if (request.method === 'POST') {
        const reader = request.body?.getReader();
        if (!reader) return json({ error: 'Missing comment data.' }, 400);
        const chunks = [];
        let size = 0;
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          size += value.byteLength;
          if (size > 8192) { await reader.cancel(); return json({ error: 'Comment data is too large.' }, 413); }
          chunks.push(value);
        }
        init.body = new Blob(chunks);
      }
      const result = await account.fetch('https://accounts/discussion/' + comments[1] + url.search, init);
      return json(await result.json(), result.status);
    }

    const profile = url.pathname.match(/^\/api\/profile\/(me|[a-z0-9_]{3,24})(?:\/(avatar|banner))?$/);
    if (profile) {
      if (request.method !== 'GET') return json({}, 405);
      if (!await allowed(env.CATALOG_LIMIT)) return rateError();
      const result = await account.fetch('https://accounts/profile/view/' + profile[1] + (profile[2] ? '/' + profile[2] : ''), {
        headers: accountHeaders
      });
      const response = new Response(result.body, result);
      for (const [name, value] of Object.entries(privateHeaders)) response.headers.set(name, value);
      return response;
    }

    if (url.pathname.startsWith('/api/profile-actions/')) {
      if (request.method !== 'POST') return json({}, 405);
      if (!await allowed(env.CATALOG_LIMIT)) return rateError();
      const action = url.pathname.slice('/api/profile-actions/'.length);
      if (!['settings', 'follow', 'entry', 'cosmetics', 'library-import', 'viewing-stats', 'viewing-journal'].includes(action)) return json({}, 404);
      const reader = request.body?.getReader();
      if (!reader) return json({ error: 'Missing profile data.' }, 400);
      const chunks = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > 380000) {
          await reader.cancel();
          return json({ error: 'Profile upload is too large.' }, 413);
        }
        chunks.push(value);
      }
      const result = await account.fetch('https://accounts/profile/' + action, {
        method: 'POST',
        headers: accountHeaders,
        body: new Blob(chunks)
      });
      return json(await result.json(), result.status);
    }

    const filmDownload = url.pathname.match(/^\/api\/download\/(tt\d{1,12})\/([0-2])$/);
    if (filmDownload) {
      if (!['GET','HEAD'].includes(request.method)) return json({}, 405);
      if (!await allowed(env.CATALOG_LIMIT)) return rateError();
      return download(filmDownload[1], Number(filmDownload[2]));
    }

    if (url.pathname === '/api/tools/subtitles') {
      if (request.method !== 'POST') return json({},405);
      if (!await allowed(env.ACCOUNT_LIMIT)) return rateError();
      const {user}=await (await account.fetch('https://accounts/validate',{headers:{Cookie:accountHeaders.Cookie}})).json();
      if(!user)return json({error:'Sign in to search for subtitles.'},401);
      if(!matchesExpectedUser(expected,user))return json({error:accountChanged,code:'account_changed'},409);
      const quota=await account.fetch('https://accounts/quota',{method:'POST',headers:{'X-Larpie-User':user,'X-Larpie-Quota':'captions','CF-Connecting-IP':address}});
      if(!quota.ok)return rateError();
      return subtitleRequest(request);
    }

    if (url.pathname === '/api/tools/scene') {
      if (request.method !== 'POST') return json({},405);
      if (!await allowed(env.CATALOG_LIMIT)) return rateError();
      return traceSearch(request);
    }

    if (url.pathname.startsWith('/api/media/')) {
      if (request.method !== 'GET') return json({}, 405);
      if (!await allowed(env.CATALOG_LIMIT)) return rateError();
      if (!env.TMDB_READ_TOKEN) { const fallback = curatedCatalog(url); return fallback ? json(fallback) : json({ error: 'Live metadata is not configured. Open films and available official uploads remain accessible.' }, 503); }
      try {
        const key = new Request(url.pathname === '/api/media/spotlight'
          ? url.origin + '/api/media/spotlight?policy=weekly-event-2&day=' + new Date().toISOString().slice(0,10)
          : url.origin + url.pathname + url.search);
        const cache = globalThis.caches?.default;
        const cached = await cache?.match(key);
        if (cached) return json(await cached.json());
        const result = await media(url, env.TMDB_READ_TOKEN);
        if (!result) return json({ error: 'Media not found.' }, 404);
        if (cache && ctx) ctx.waitUntil(cache.put(key, Response.json(result, {
          headers: { 'Cache-Control': 'public, max-age=300' }
        })).catch(() => {}));
        return json(result);
      } catch {
        const fallback = curatedCatalog(url);
        return fallback ? json(fallback) : json({ error: 'Media details are unavailable. Try again in a moment.' }, 502);
      }
    }

    if (url.pathname === '/api/titles') {
      if (request.method !== 'GET') return json({}, 405);
      if (!await allowed(env.CATALOG_LIMIT)) return rateError();
      const query = (url.searchParams.get('q') || '').trim().slice(0, 120);
      const feed = url.searchParams.get('feed') || 'movies';
      const page = Number(url.searchParams.get('page') || '1');
      if (!Object.hasOwn(feeds, feed) || !Number.isInteger(page) || page < 1 || page > 500) {
        return json({ error: 'Invalid catalog request.' }, 400);
      }
      if (!env.TMDB_READ_TOKEN) { const fallback = curatedCatalog(url); return fallback ? json(fallback) : json({ error: 'Live metadata is not configured. Open films and available official uploads remain accessible.' }, 503); }
      try {
        if (query) return json(await search(query, page, env.TMDB_READ_TOKEN));
        const cacheKey = new Request(url.origin + '/api/titles?feed=' + feed + '&page=' + page + '&catalog=tmdb-1');
        const cache = globalThis.caches?.default;
        const cached = await cache?.match(cacheKey);
        if (cached) return json(await cached.json());
        const data = await latestFromTmdb(feed, page, env.TMDB_READ_TOKEN);
        if (cache && ctx) ctx.waitUntil(cache.put(cacheKey, Response.json(data, {
          headers: { 'Cache-Control': 'public, max-age=120' }
        })).catch(() => {}));
        return json(data);
      } catch {
        const fallback = curatedCatalog(url);
        return fallback ? json(fallback) : json({ error: 'The catalog source is unavailable. Try again in a moment.' }, 502);
      }
    }

    const headers = new Headers(request.headers);
    headers.delete('Authorization');
    if (url.pathname.startsWith('/api/')) return json({ error: 'Not found.' }, 404);
    const offline = ['/offline', '/offline.html'].includes(url.pathname);
    const pageRequest = offline ? new Request(new URL('/offline', url), { method: request.method, headers }) :
      (/^\/(anime|movies|tv|live-tv|sports|following)\/?$/.test(url.pathname) || /^\/(?:title\/(?:movie|tv)\/|person\/)\d{1,12}\/?$/.test(url.pathname) || parseWatchPath(url.pathname))
      ? new Request(new URL('/', url), { method: request.method, headers })
      : new Request(request, { headers });
    const response = await env.ASSETS.fetch(pageRequest);
    const secured = new Response(response.body, response);
    for (const [name, value] of Object.entries(privateHeaders)) secured.headers.set(name, value);
    secured.headers.set('Content-Security-Policy', offline
      ? "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; media-src blob:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
      : `default-src 'self'; script-src 'self' https://www.youtube.com/iframe_api https://www.youtube.com/s/player/; style-src 'self'; img-src 'self' https://image.tmdb.org; frame-src https://www.youtube-nocookie.com ${embedOrigins.join(' ')}; media-src 'self' https://video.blender.org https://upload.wikimedia.org; connect-src 'self' ${url.protocol === 'https:' ? 'wss:' : 'ws:'}//${url.host}; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'`);
    if (url.protocol === 'https:') secured.headers.set('Strict-Transport-Security', 'max-age=31536000');
    secured.headers.set('Permissions-Policy', 'microphone=(self), camera=()');
    return secured;
  }
};

