import { animeMappings } from './anime-mappings.mjs';

const metadataCache = new Map();
const pending = new Map();
const ttl = 6 * 60 * 60 * 1000;
const positive = n => Number.isSafeInteger(n) && n > 0;
const query = 'query ($id: Int!) { Media(id: $id, type: ANIME) { id idMal episodes status isAdult title { english romaji native } nextAiringEpisode { episode } } }';

async function json(url, init = {}) {
  const response = await fetch(url, { ...init, redirect: 'error', signal: AbortSignal.timeout(4500) });
  if (!response.ok) throw new Error('Anime metadata unavailable');
  return response.json();
}

export async function animeMetadata(anilistId, malId) {
  const key = anilistId + ':' + malId;
  const cached = metadataCache.get(key);
  if (cached && cached.until > Date.now()) return cached.value;
  if (pending.has(key)) return pending.get(key);
  const work = (async () => {
    const [ani, mal, zip] = await Promise.allSettled([
      json('https://graphql.anilist.co', { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({query, variables:{id:anilistId}}) }),
      positive(malId) ? json('https://api.jikan.moe/v4/anime/' + malId) : Promise.reject(),
      json('https://api.ani.zip/mappings?anilist_id=' + anilistId)
    ]);
    const a = ani.status === 'fulfilled' && ani.value.data?.Media;
    const m = mal.status === 'fulfilled' && mal.value.data;
    const z = zip.status === 'fulfilled' && zip.value;
    const validA = a?.id === anilistId;
    const validM = m?.mal_id === malId;
    const validZ = Number(z?.mappings?.anilist_id) === anilistId;
    const value = {
      title: validA ? a.title?.english || a.title?.romaji : validM ? m.title_english || m.title : validZ ? z.titles?.en || z.titles?.['x-jat'] : null,
      count: validA && positive(a.episodes) ? a.episodes : validM && positive(m.episodes) ? m.episodes : validZ && positive(z.episodeCount) ? z.episodeCount : null,
      adult: Boolean(validA && a.isAdult),
      sources: [validA && 'AniList', validM && 'MyAnimeList (Jikan)', validZ && 'ani.zip'].filter(Boolean)
    };
    if (value.sources.length) {
      if (metadataCache.size >= 512) metadataCache.delete(metadataCache.keys().next().value);
      metadataCache.set(key,{value,until:Date.now()+ttl});
    }
    return value;
  })();
  pending.set(key,work);
  try { return await work; } finally { pending.delete(key); }
}

export function selectAnimeMapping({type,id,season=1,episode=1,seasons=[]}) {
  const rows = animeMappings[type + ':' + id] || [];
  if (!positive(episode) || !Number.isInteger(season) || season < 0) return null;
  if (type === 'movie') {
    const unique = [...new Map(rows.map(r=>[r[0],r])).values()];
    return unique.length === 1 ? {anilistId:unique[0][0],malId:unique[0][1],episode:1,bound:1} : null;
  }
  const seasonal = rows.filter(r=>r[2] === season && r[3] < episode).sort((a,b)=>b[3]-a[3]);
  if (seasonal.length) {
    const row = seasonal[0];
    if (seasonal.some(r=>r[3] === row[3] && r[0] !== row[0])) return null;
    const next = rows.filter(r=>r[2] === season && r[3] > row[3]).sort((a,b)=>a[3]-b[3])[0];
    const count = seasons.find(s=>s.season_number===season)?.episode_count;
    return {anilistId:row[0],malId:row[1],episode:episode-row[3],bound:next ? next[3]-row[3] : positive(count) ? count-row[3] : null};
  }
  const continuous = rows.filter(r=>r[2] === null);
  if (continuous.length !== 1) return null;
  const earlier = seasons.filter(s=>s.season_number > 0 && s.season_number < season);
  if (season === 0 || earlier.length !== season-1 || earlier.some(s=>!positive(s.episode_count))) return null;
  const absolute = earlier.reduce((n,s)=>n+s.episode_count,episode);
  return {anilistId:continuous[0][0],malId:continuous[0][1],episode:absolute,bound:null};
}

export async function resolveAnimeEpisode(input) {
  const selected = selectAnimeMapping(input);
  if (!selected) return {mapping:null,error:'This anime is missing an unambiguous season mapping.'};
  const metadata = await animeMetadata(selected.anilistId,selected.malId);
  if (metadata.adult || (metadata.count && selected.episode > metadata.count) || (selected.bound && selected.episode > selected.bound)) {
    return {mapping:null,error:'This episode is outside the mapped anime entry.'};
  }
  return {
    mapping:{anilistId:selected.anilistId,malId:selected.malId,episode:selected.episode,tmdbId:String(input.id),tmdbType:input.type,season:input.season,sourceEpisode:input.episode},
    metadata:{title:metadata.title,episodes:metadata.count,sources:metadata.sources},
    mappingSource:'Fribb/anime-lists'
  };
}
