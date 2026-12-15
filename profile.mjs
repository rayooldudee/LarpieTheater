import {journalSchema,journal} from './viewing-journal.mjs';
import { cosmeticsSchema, visibleCosmetics, updateCosmetics } from './cosmetics.mjs';
const kinds = ['actor', 'director', 'collection', 'genre'];
const states = ['watching', 'want', 'watched'];
const namePattern = /^[a-z0-9_]{3,24}$/;
const assetPattern = /^\/[a-zA-Z0-9_.-]{1,120}$/;
const picturePattern = /^data:image\/jpeg;base64,(\/9j\/[a-zA-Z0-9+/]*={0,2})$/;

const json = (data, status = 200) => Response.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
const error = (message, status = 400) => json({ error: message }, status);
const trimmed = (value, size) => typeof value === 'string' ? value.trim().slice(0, size) : '';
const image = value => assetPattern.test(value || '') ? value : null;
const number = value => typeof value === 'number' && Number.isFinite(value) ? value : 0;

export const profileSchema = `
  ${cosmeticsSchema}
  ${journalSchema}
  CREATE TABLE IF NOT EXISTS profiles (
    name TEXT PRIMARY KEY,
    display TEXT NOT NULL,
    bio TEXT NOT NULL,
    public INTEGER NOT NULL,
    avatar TEXT,
    banner TEXT,
    subtitles TEXT NOT NULL,
    changed INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS larp_log (
    name TEXT NOT NULL,
    title_key TEXT NOT NULL,
    item TEXT NOT NULL,
    state TEXT,
    rating INTEGER,
    position REAL NOT NULL,
    duration REAL NOT NULL,
    changed INTEGER NOT NULL,
    PRIMARY KEY (name, title_key)
  );
  CREATE INDEX IF NOT EXISTS larp_log_recent ON larp_log(name, changed DESC);
  CREATE TABLE IF NOT EXISTS larp_playback (
    name TEXT NOT NULL, title_key TEXT NOT NULL, season INTEGER NOT NULL, episode INTEGER NOT NULL,
    position REAL NOT NULL, duration REAL NOT NULL, complete INTEGER NOT NULL, stamp INTEGER NOT NULL,
    PRIMARY KEY (name, title_key, season, episode)
  );
  CREATE TABLE IF NOT EXISTS larp_library_action (
    name TEXT NOT NULL, title_key TEXT NOT NULL, stamp INTEGER NOT NULL,
    PRIMARY KEY (name, title_key)
  );
  CREATE TABLE IF NOT EXISTS larp_follow (
    name TEXT NOT NULL,
    kind TEXT NOT NULL,
    id INTEGER NOT NULL,
    label TEXT NOT NULL,
    changed INTEGER NOT NULL,
    PRIMARY KEY (name, kind, id)
  );
`;

function safeMedia(value) {
  if (!value || !['movie', 'tv'].includes(value.type)) return null;
  const tmdb = String(value.tmdb || (/^\d+$/.test(String(value.id)) ? value.id : ''));
  const id = String(value.id || '');
  if (!/^(tt)?\d{1,12}$/.test(id) || (tmdb && !/^\d{1,12}$/.test(tmdb))) return null;
  const title = trimmed(value.title, 160);
  if (!title) return null;
  const episode = Array.isArray(value.episode) && value.episode.length === 2 && value.type === 'tv' &&
    value.episode.every(n => Number.isInteger(n) && n >= 0 && n <= 10000) ? value.episode : [];
  return {
    id, tmdb: tmdb || null, type: value.type, title, episode, officialOnly: value.officialOnly === true,
    year: /^\d{4}$/.test(value.year || '') ? String(value.year) : '',
    poster: image(value.poster), backdrop: image(value.backdrop),
    genres: Array.isArray(value.genres) ? value.genres.filter(n => Number.isInteger(n) && n > 0 && n < 100000).slice(0, 12) : []
  };
}

function picture(value, maxSize) {
  if (value === null) return null;
  if (typeof value !== 'string' || value.length > maxSize || !picturePattern.test(value)) {
    throw new Error('Choose a smaller JPEG image.');
  }
  const encoded = value.split(',')[1];
  if (encoded.length % 4 !== 0 || !atob(encoded).endsWith('\xff\xd9')) throw new Error('Choose a valid JPEG image.');
  return encoded;
}

function getProfile(sql, name) {
  return sql.exec('SELECT * FROM profiles WHERE name = ?', name).toArray()[0] || {
    display: '', bio: '', public: 1, avatar: null, banner: null, subtitles: '', changed: 0
  };
}

function getLists(sql, name, isOwner) {
  return sql.exec('SELECT title_key, item, state, rating, position, duration, changed FROM larp_log WHERE name = ? ORDER BY changed DESC LIMIT 500', name)
    .toArray().filter(row => isOwner || row.state || row.rating).map(row => {
      const entry = { key: row.title_key, item: JSON.parse(row.item), state: row.state, rating: row.rating };
      return isOwner ? { ...entry, position: row.position, duration: row.duration, changed: row.changed } : entry;
    });
}

function view(sql, name, viewer, asset) {
  if (!namePattern.test(name) || !sql.exec('SELECT 1 FROM users WHERE name = ?', name).toArray().length) {
    return error('Profile not found.', 404);
  }
  const row = getProfile(sql, name);
  const isOwner = viewer === name;
  if (!isOwner && !row.public) return error('Profile not found.', 404);
  if (asset) {
    if (!row[asset]) return error('Image not found.', 404);
    const bytes = Uint8Array.from(atob(row[asset]), character => character.charCodeAt(0));
    return new Response(bytes, { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'private, no-store' } });
  }
  const assetUrl = key => row[key] ? '/api/profile/' + name + '/' + key + '?v=' + row.changed : null;
  return json({
    profile: { name, display: row.display || name, bio: row.bio, public: Boolean(row.public), avatar: assetUrl('avatar'), banner: assetUrl('banner'), ...visibleCosmetics(sql,name,viewer), ...(isOwner ? { subtitles: row.subtitles } : {}) },
    entries: getLists(sql, name, isOwner),
    follows: isOwner ? sql.exec('SELECT kind, id, label FROM larp_follow WHERE name = ? ORDER BY changed DESC', name).toArray() : []
  });
}

export async function profiles(sql, request, viewer) {
  const [, action, name, asset] = new URL(request.url).pathname.slice(1).split('/');
  if (request.method === 'GET') {
    if (name === 'me' && !viewer) return error('Sign in to view your library.', 401);
    return view(sql, name === 'me' ? viewer : name, viewer, asset);
  }
  if (!viewer) return error('Sign in to change your profile.', 401);
  let data;
  try { data = await request.json(); } catch { return error('Invalid request.'); }
  if (!data || typeof data !== 'object') return error('Invalid request.');
  const now = Date.now();
  if (action === 'viewing-journal') return journal(sql,viewer,data);
  if (action === 'library-import') {
    if (!Array.isArray(data.entries)||data.entries.length>15) return error('Choose up to fifteen titles per import.');
    const entries=data.entries.map(row=>({item:safeMedia(row?.item),state:row?.state,rating:row?.rating}));
    if(entries.some(row=>!row.item||row.item.type!=='movie'||!row.item.tmdb||!['want','watched'].includes(row.state)||row.rating!==null&&(!Number.isInteger(row.rating)||row.rating<1||row.rating>10))) return error('Invalid import data.');
    let count=sql.exec('SELECT count(*) AS total FROM larp_log WHERE name = ? AND (state IS NOT NULL OR rating IS NOT NULL)',viewer).toArray()[0].total;
    let imported=0;
    for(const row of entries){
      const key='movie:'+row.item.tmdb;
      if(count>=500||sql.exec('SELECT 1 FROM larp_log WHERE name = ? AND title_key = ?',viewer,key).toArray().length)continue;
      const item={...row.item,episode:[]};
      sql.exec('INSERT INTO larp_log VALUES (?, ?, ?, ?, ?, ?, ?, ?)',viewer,key,JSON.stringify(item),row.state,row.rating,0,0,now);
      sql.exec('INSERT OR IGNORE INTO larp_import_record VALUES (?,?,?,?)',viewer,key,'Letterboxd',now);
      count++;imported++;
    }
    return json({imported,skipped:entries.length-imported});
  } else if(action==='viewing-stats'){
    const year=new Date(now).getUTCFullYear();
    const start=Date.UTC(year,0,1),end=Date.UTC(year+1,0,1);
    const query=(where,args)=>sql.exec("SELECT count(*) AS completed, coalesce(sum(CASE WHEN duration>0 THEN duration ELSE 0 END),0) AS runtime, coalesce(sum(CASE WHEN season=0 AND episode=0 THEN 1 ELSE 0 END),0) AS films, coalesce(sum(CASE WHEN episode>0 THEN 1 ELSE 0 END),0) AS episodes FROM larp_playback WHERE name = ? AND complete=1 "+where,viewer,...args).toArray()[0];
    return json({year,all:query('',[]),annual:query('AND stamp>=? AND stamp<?',[start,end])});
  } else if (action === 'cosmetics') {
    if (!updateCosmetics(sql, viewer, data)) return error('Choose a decoration, frame and effect from the free collection.');
  } else if (action === 'settings') {
    const row = getProfile(sql, viewer);
    let avatar, banner;
    try {
      avatar = Object.hasOwn(data, 'avatar') ? picture(data.avatar, 100000) : row.avatar;
      banner = Object.hasOwn(data, 'banner') ? picture(data.banner, 270000) : row.banner;
    } catch (e) { return error(e.message); }
    const display = Object.hasOwn(data,'display') ? trimmed(data.display,40) : row.display;
    const bio = Object.hasOwn(data,'bio') ? trimmed(data.bio,300) : row.bio;
    const subtitles = Object.hasOwn(data,'subtitles') ? (/^[a-z]{2}$/.test(data.subtitles || '') ? data.subtitles : '') : row.subtitles;
    if (Object.hasOwn(data,'public') && typeof data.public !== 'boolean') return error('Invalid profile visibility.');
    sql.exec('INSERT OR REPLACE INTO profiles VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      viewer, display, bio, typeof data.public === "boolean" ? Number(data.public) : row.public || data.publish === true ? 1 : 0, avatar, banner, subtitles, now);
  } else if (action === 'follow') {
    const id = Number(data.id);
    if (!kinds.includes(data.kind) || !Number.isSafeInteger(id) || id <= 0) return error('Invalid follow.');
    if (data.remove === true) {
      sql.exec('DELETE FROM larp_follow WHERE name = ? AND kind = ? AND id = ?', viewer, data.kind, id);
    } else {
      const label = trimmed(data.label, 90);
      if (!label) return error('A follow needs a name.');
      const count = sql.exec('SELECT count(*) AS total FROM larp_follow WHERE name = ?', viewer).toArray()[0].total;
      if (count >= 100) return error('Remove a follow before adding another.', 409);
      sql.exec('INSERT OR REPLACE INTO larp_follow VALUES (?, ?, ?, ?, ?)', viewer, data.kind, id, label, now);
    }
  } else if (action === 'entry') {
    const item = safeMedia(data.item);
    if (!item) return error('Invalid title.');
    const key = item.type + ':' + (item.tmdb || item.id);
    const previous = sql.exec('SELECT state, rating, position, duration, item, changed FROM larp_log WHERE name = ? AND title_key = ?', viewer, key).toArray()[0];
    if (data.wantOnly === true && previous?.state && previous.state !== 'want') return view(sql, viewer, viewer);
    if (data.opened === true) {
      if (item.type === 'tv' && item.episode.length !== 2) return error('Choose an episode first.');
      const stamp = Math.min(now, Math.trunc(number(data.stamp))) || now;
      const manual = sql.exec('SELECT stamp FROM larp_library_action WHERE name = ? AND title_key = ?', viewer, key).toArray()[0];
      if ((manual && stamp <= manual.stamp) || (previous && stamp < previous.changed) || previous?.state === 'watched') return view(sql, viewer, viewer);
      const before = previous && JSON.parse(previous.item);
      const sameEpisode = before && JSON.stringify(before.episode || []) === JSON.stringify(item.episode);
      if (previous?.state === 'watching' && sameEpisode) return view(sql, viewer, viewer);
      if (!previous && sql.exec('SELECT count(*) AS total FROM larp_log WHERE name = ? AND (state IS NOT NULL OR rating IS NOT NULL)', viewer).toArray()[0].total >= 500) return error('Your library is full.', 409);
      const stored = { ...item, poster: item.poster || before?.poster || null, backdrop: item.backdrop || before?.backdrop || null,
        genres: item.genres.length ? item.genres : before?.genres || [], officialOnly: item.officialOnly || before?.officialOnly === true };
      sql.exec('INSERT OR REPLACE INTO larp_log VALUES (?, ?, ?, ?, ?, ?, ?, ?)', viewer, key, JSON.stringify(stored),
        'watching', previous?.rating ?? null, sameEpisode ? previous.position : 0, sameEpisode ? previous.duration : 0, now);
      return view(sql, viewer, viewer);
    }
    if (data.playback === true) {
      if (item.type === 'tv' && item.episode.length !== 2) return error('Choose an episode first.');
      if (!previous && sql.exec('SELECT count(*) AS total FROM larp_log WHERE name = ? AND (state IS NOT NULL OR rating IS NOT NULL)', viewer).toArray()[0].total >= 500) {
        return error('Your library is full.', 409);
      }
      const stamp = Math.min(now, Math.trunc(number(data.stamp))) || now;
      const manual = sql.exec('SELECT stamp FROM larp_library_action WHERE name = ? AND title_key = ?', viewer, key).toArray()[0];
      if (manual && stamp <= manual.stamp) return data.quiet ? json({ ok: true }) : view(sql, viewer, viewer);
      const duration = Math.min(86400, Math.max(0, number(data.duration)));
      const position = Math.min(duration || 86400, Math.max(0, number(data.position)));
      const complete = data.complete === true;
      const [season, episode] = item.type === 'movie' ? [0, 0] : item.episode;
      const recent = sql.exec('SELECT max(stamp) AS stamp FROM larp_playback WHERE name = ? AND title_key = ?', viewer, key).toArray()[0].stamp;
      const saved = sql.exec(`
        INSERT INTO larp_playback VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(name, title_key, season, episode) DO UPDATE SET
          position = excluded.position, duration = excluded.duration,
          complete = max(larp_playback.complete, excluded.complete), stamp = excluded.stamp
        WHERE excluded.stamp >= larp_playback.stamp RETURNING stamp
      `, viewer, key, season, episode, position, duration, Number(complete), stamp).toArray()[0];
      if (!saved || (recent && recent > stamp)) return data.quiet ? json({ ok: true }) : view(sql, viewer, viewer);
      const total = Math.trunc(number(data.endedTotal));
      const completed = total > 0 && item.type === 'tv' ? sql.exec(
        'SELECT count(*) AS total FROM larp_playback WHERE name = ? AND title_key = ? AND season > 0 AND complete = 1', viewer, key
      ).toArray()[0].total : 0;
      const finished = complete && (item.type === 'movie' || (total > 0 && completed >= total));
      const next = data.next;
      const hasNext = complete && !finished && item.type === 'tv' && Array.isArray(next) && next.length === 2 &&
        next.every(value => Number.isInteger(value) && value >= 1 && value <= 10000);
      const before = previous && JSON.parse(previous.item);
      const stored = { ...item, poster: item.poster || before?.poster || null, backdrop: item.backdrop || before?.backdrop || null,
        genres: item.genres.length ? item.genres : before?.genres || [], officialOnly: item.officialOnly || before?.officialOnly === true, episode: hasNext ? next : item.episode };
      sql.exec('INSERT OR REPLACE INTO larp_log VALUES (?, ?, ?, ?, ?, ?, ?, ?)', viewer, key, JSON.stringify(stored),
        finished ? 'watched' : 'watching', previous?.rating ?? null, hasNext ? 0 : position, hasNext ? 0 : duration, now);
      return data.quiet === true ? json({ ok: true }) : view(sql, viewer, viewer);
    }
    if (data.remove === true) {
      sql.exec('DELETE FROM larp_log WHERE name = ? AND title_key = ?', viewer, key);
    } else {
      if (!previous && sql.exec('SELECT count(*) AS total FROM larp_log WHERE name = ? AND (state IS NOT NULL OR rating IS NOT NULL)', viewer).toArray()[0].total >= 500) {
        return error('Remove a title before adding another.', 409);
      }
      if (Object.hasOwn(data, 'state') && data.state !== null && !states.includes(data.state)) return error('Invalid list.');
      if (Object.hasOwn(data, 'rating') && data.rating !== null &&
          (!Number.isInteger(data.rating) || data.rating < 1 || data.rating > 10)) return error('Invalid rating.');
      const state = Object.hasOwn(data, 'state') ? data.state : previous?.state ?? null;
      const rating = Object.hasOwn(data, 'rating') ? data.rating : previous?.rating ?? null;
      const duration = Object.hasOwn(data, 'duration') ? Math.min(86400, Math.max(0, number(data.duration))) : previous?.duration ?? 0;
      const position = Object.hasOwn(data, 'position') ? Math.min(duration || 86400, Math.max(0, number(data.position))) : previous?.position ?? 0;
      const savedItem = previous ? JSON.parse(previous.item) : null;
      const stored = { ...item,
        poster: item.poster || savedItem?.poster || null, backdrop: item.backdrop || savedItem?.backdrop || null,
        genres: item.genres.length ? item.genres : savedItem?.genres || [],
        officialOnly: item.officialOnly || savedItem?.officialOnly === true,
        episode: !Object.hasOwn(data, 'position') && !item.episode.length ? savedItem?.episode || [] : item.episode
      };
      if (Object.hasOwn(data, 'state')) {
        sql.exec('INSERT OR REPLACE INTO larp_library_action VALUES (?, ?, ?)', viewer, key, now);
        sql.exec('DELETE FROM larp_library_action WHERE name = ? AND stamp < ?', viewer, now - 86400000);
      }
      if (state === null && rating === null) sql.exec('DELETE FROM larp_log WHERE name = ? AND title_key = ?', viewer, key);
      else {
        sql.exec('INSERT OR REPLACE INTO larp_log VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          viewer, key, JSON.stringify(stored), state, rating, position, duration, now);
      }
    }
  } else return error('Profile action not found.', 404);
  return view(sql, viewer, viewer);
}
