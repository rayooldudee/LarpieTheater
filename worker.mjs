import { matchesExpectedUser, accountChanged } from './session-guard.mjs';
import { download } from './downloads.mjs';
import { oauth } from './oauth.mjs';
import { media, tmdbTitle } from './media.mjs';
import { embedOrigins } from './public/provider-sources.js';
import { parseWatchPath } from './public/watch-route.js';
export { Accounts } from './accounts.mjs';
export { Room } from './room.mjs';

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
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const json = (body, status = 200) => Response.json(body, { status, headers: privateHeaders });
    const account = env.ACCOUNTS.getByName('accounts');
    const address = request.headers.get('CF-Connecting-IP') || 'unknown';
    const allowed = async binding => (await binding.limit({ key: address })).success;
    const rateError = () => Response.json({ error: 'Too many requests. Try again shortly.' }, {
      status: 429, headers: { ...privateHeaders, 'Retry-After': '60' }
    });
    const origin = request.headers.get('Origin');
    const isLocalOrigin = origin === url.origin;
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
    if (room || voice || create) {
      if (!await allowed(env.ROOM_LIMIT)) return rateError();
      if (voice && request.method !== 'POST') return json({}, 405);
      let invite;
      let expectedUser = request.headers.get('X-Larpie-Expected-User');
      if (room) {
        if (!isLocalOrigin || request.method !== 'GET' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
          return json({ error: 'Invalid room connection.' }, 403);
        }
        const protocols = (request.headers.get('Sec-WebSocket-Protocol') || '').split(',').map(value => value.trim());
        invite = protocols.find(value => /^invite\.[a-f0-9]{32}$/.test(value))?.slice(7);
        const identity = protocols.find(value => /^user\.[a-z0-9_]{3,24}$/.test(value));
        if (identity) expectedUser = identity.slice(5);
        if (!invite || !protocols.includes('larpie-v2')) return json({ error: 'A current invite is required.' }, 403);
      }
      const response = await account.fetch('https://accounts/validate', {
        headers: { Cookie: request.headers.get('Cookie') || '' }
      });
      const { user, id: sessionId, expires } = await response.json();
      if (!user) return json({ error: 'Sign in to join a room.' }, 401);
      if (!matchesExpectedUser(expectedUser, user)) return json({ error: accountChanged }, 409);
      const member = { 'X-Larpie-User': user, 'X-Larpie-Session': sessionId, 'X-Larpie-Expires': String(expires) };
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
        const id = crypto.randomUUID().replaceAll('-', '');
        const created = await env.ROOMS.getByName(id).fetch('https://room/create', { method: 'POST', headers: member });
        if (!created.ok) return json({ error: 'Unable to create the room.' }, 502);
        return json({ id, invite: (await created.json()).invite }, 201);
      }
      const iceServers = [{ urls: 'stun:stun.cloudflare.com:3478' }];
      if (env.TURN_KEY_ID && env.TURN_API_TOKEN) {
        try {
          const id = encodeURIComponent(env.TURN_KEY_ID);
          const response = await fetch('https://rtc.live.cloudflare.com/v1/turn/keys/' + id + '/credentials/generate-ice-servers', {
            method: 'POST',
            headers: { Authorization: 'Bearer ' + env.TURN_API_TOKEN, 'Content-Type': 'application/json' },
            body: JSON.stringify({ ttl: 3600 }), signal: AbortSignal.timeout(7000)
          });
          if (response.ok) {
            const config = await response.json();
            return json({ iceServers: config.iceServers, relay: true });
          }
        } catch {}
      }
      return json({ iceServers, relay: false });
    }

    if (url.pathname === '/api/friends' || url.pathname === '/api/people') {
      const write = request.method === 'POST' && url.pathname === '/api/friends';
      if (request.method !== 'GET' && !write) return json({}, 405);
      if (!await allowed(write ? env.ACCOUNT_LIMIT : env.CATALOG_LIMIT)) return rateError();
      const headers = new Headers({ Cookie: request.headers.get('Cookie') || '', 'Content-Type': 'application/json' });
      if (request.headers.has('X-Larpie-Expected-User')) headers.set('X-Larpie-Expected-User', request.headers.get('X-Larpie-Expected-User'));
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
      const headers = new Headers({ Cookie: request.headers.get('Cookie') || '', 'Content-Type': 'application/json' });
      if (request.headers.has('X-Larpie-Expected-User')) headers.set('X-Larpie-Expected-User', request.headers.get('X-Larpie-Expected-User'));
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
        headers: { Cookie: request.headers.get('Cookie') || '' }
      });
      const response = new Response(result.body, result);
      for (const [name, value] of Object.entries(privateHeaders)) response.headers.set(name, value);
      return response;
    }

    if (url.pathname.startsWith('/api/profile-actions/')) {
      if (request.method !== 'POST') return json({}, 405);
      if (!await allowed(env.CATALOG_LIMIT)) return rateError();
      const action = url.pathname.slice('/api/profile-actions/'.length);
      if (!['settings', 'follow', 'entry'].includes(action)) return json({}, 404);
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
      const headers = new Headers({ Cookie: request.headers.get('Cookie') || '', 'Content-Type': 'application/json' });
      if (request.headers.has('X-Larpie-Expected-User')) headers.set('X-Larpie-Expected-User', request.headers.get('X-Larpie-Expected-User'));
      const result = await account.fetch('https://accounts/profile/' + action, {
        method: 'POST',
        headers,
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

    if (url.pathname.startsWith('/api/media/')) {
      if (request.method !== 'GET') return json({}, 405);
      if (!await allowed(env.CATALOG_LIMIT)) return rateError();
      if (!env.TMDB_READ_TOKEN) return json({ error: 'The media catalog is not configured.' }, 503);
      try {
        const key = new Request(url.origin + url.pathname + url.search);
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
        return json({ error: 'Media details are unavailable. Try again in a moment.' }, 502);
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
      if (!env.TMDB_READ_TOKEN) return json({ error: 'The media catalog is not configured.' }, 503);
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
        return json({ error: 'The catalog source is unavailable. Try again in a moment.' }, 502);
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

