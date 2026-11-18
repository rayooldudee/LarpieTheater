import { isAnimeTitle } from './program.js';

const tmdbId = /^[1-9]\d{0,11}$/;

export function providerTitleId(item) {
  const id = String(item?.tmdb || item?.id || '');
  return tmdbId.test(id) ? id : null;
}

// These entries match TMDB's first season to AniList episode numbers.
// Leave later seasons and split cours unmapped until their offsets are checked.
const animeFirstSeasons = {
  '30991': [1, 26],      // Cowboy Bebop (1998)
  '119100': [130003, 12], // Bocchi the Rock!
  '37854': [21, 61],      // One Piece: East Blue
  '95479': [113415, 24]   // Jujutsu Kaisen: first cour/season entry on AniList
};

function animeEpisode(item) {
  const mapping = item?.animePlayback;
  const [sourceSeason, sourceEpisode] = item?.type === 'movie' ? [1, 1] : item?.episode?.length ? item.episode : [1, 1];
  if (mapping && mapping.tmdbId === providerTitleId(item) && mapping.tmdbType === item.type &&
      mapping.season === sourceSeason && mapping.sourceEpisode === sourceEpisode &&
      Number.isSafeInteger(mapping.anilistId) && mapping.anilistId > 0 &&
      Number.isSafeInteger(mapping.episode) && mapping.episode > 0 && mapping.episode <= 10000) {
    return [mapping.anilistId, mapping.episode];
  }
  const match = animeFirstSeasons[providerTitleId(item)];
  const [season, episode] = item.episode?.length ? item.episode : [1, 1];
  return item.type === 'tv' && match && season === 1 && episode >= 1 && episode <= match[1]
    ? [match[0], episode] : null;
}

const vidSrc = {
  prefix: '/embed',
  params: { autonext: '0' },
  autoplay: 'autoplay',
  autoplayValue: '1',
  resume: 'startAt',
  events: 'vidsrc'
};

const movieTv = [
  { id: 'vidzee', label: 'VidZee', origin: 'https://player.vidzee.wtf', prefix: '/embed', params: { color: '0278fd' } },
  { id: 'viduki', label: 'Viduki', origin: 'https://www.viduki.net', prefix: '/1', params: { color: '0278fd' } },
  { id: 'vidy', label: 'Vidy', origin: 'https://www.vidy.st', params: { color: '0278fd', overlay: 'true' }, autoplay: 'autoplay', resume: 'progress', events: 'player' },
  { id: 'vidfast', label: 'VidFast', origin: 'https://vidfast.vc', params: { title: 'true', poster: 'true', theme: '0278fd', nextButton: 'false', autoNext: 'false' }, autoplay: 'autoPlay' },
  { id: 'vidlink', label: 'VidLink', origin: 'https://vidlink.pro', params: { primaryColor: '0278fd', title: 'true', poster: 'true', nextbutton: 'false' }, autoplay: 'autoplay', resume: 'startAt', events: 'player' },
  { id: 'vidrock', label: 'VidRock', origin: 'https://vidrock.to', params: { theme: '0278fd', autonext: 'false', download: 'false', nextbutton: 'false', episodeselector: 'false' }, autoplay: 'autoplay' },
  { id: 'viduki-multi', label: 'Viduki · Multi-language', origin: 'https://www.viduki.net', prefix: '/2', params: { color: '0278fd' } },
  { id: 'xpass', label: 'XPass · Premium', origin: 'https://play.xpass.top', prefix: '/e', autoplay: 'autostart', events: 'xpass' },
  { ...vidSrc, id: 'vidsrc', label: 'VidSrc · Primary', origin: 'https://vidsrc.sh' },
  { ...vidSrc, id: 'vidsrc-2', label: 'VidSrc · Mirror 1', origin: 'https://vidsrc2.ru' },
  { ...vidSrc, id: 'vidsrc-ir', label: 'VidSrc · Mirror 2', origin: 'https://vidsrc.ir' },
  { id: 'vidfast-legacy', label: 'VidFast · Legacy', origin: 'https://vidfast.to', prefix: '/embed' },
  { id: 'embed-api', label: 'Embed API', origin: 'https://watch.embed-api.stream', prefix: '/embed' }
];

const mega = {
  label: 'Megaplay', origin: 'https://megaplay.buzz', prefix: '/stream/ani',
  params: { k: '1' }, autoplay: 'autoPlay', events: 'mega'
};
const novus = {
  label: 'NovusCloud', origin: 'https://novuscloud.buzz', prefix: '/embed/ani',
  params: { k: '1', skipIntro: '1', skipOutro: '1' }, autoplay: 'autoPlay', autoplayValue: '1'
};
const anime = [
  { ...mega, id: 'mega-tcdn', label: 'Megaplay · TCDN', params: { ...mega.params, s: 'tcdn' } },
  { id: 'tryembed', label: 'TryEmbed', origin: 'https://tryembed.us.cc', prefix: '/embed/anime', params: { 'lang-type': 'false', autoNext: 'false', autoSkip: 'true' }, autoplay: 'autoplay' },
  { ...mega, id: 'mega' },
  { ...novus, id: 'novus-hd', label: 'NovusCloud · HD', prefix: '/embed/hd-1/ani' },
  { ...mega, id: 'mega-bcdn', label: 'Megaplay · BCDN', params: { ...mega.params, s: 'bcdn' } }
];
const hardSubs = [{ ...novus, id: 'novus' }, { ...mega, id: 'mega' }];

export const embedOrigins = [...new Set([...movieTv, ...anime].map(source => source.origin))];

export function providerAudioModes(item) {
  return animeEpisode(item) ? ['sub', 'dub', 'hsub'] : [];
}

export function providerSources(item, mode = 'standard') {
  const id = providerTitleId(item);
  if (!id || !['movie', 'tv'].includes(item.type)) return [];
  const animeTitle = isAnimeTitle(item) || Object.hasOwn(animeFirstSeasons, id);
  if (animeTitle && mode === 'standard') mode = 'sub';
  if (!animeTitle && mode !== 'standard') return [];
  if (mode === 'standard') {
    const episode = item.episode?.length ? item.episode : [1, 1];
    const path = [item.type, id, ...(item.type === 'tv' ? episode : [])].join('/');
    return movieTv.map(source => ({ ...source, path: (source.prefix || '') + '/' + path }));
  }
  const mapped = animeEpisode(item);
  if (!mapped || !['sub', 'dub', 'hsub'].includes(mode)) return [];
  const sources = mode === 'hsub' ? hardSubs : anime;
  return sources.map(source => ({ ...source, path: source.prefix + '/' + [...mapped, mode].join('/') }));
}

export function providerUrl(source, { resume = 0, startPlaying = false } = {}) {
  const url = new URL(source.path, source.origin);
  url.search = new URLSearchParams(source.params);
  if (source.autoplay && startPlaying) url.searchParams.set(source.autoplay, source.autoplayValue || 'true');
  if (source.resume && resume > 0) url.searchParams.set(source.resume, String(Math.floor(resume)));
  return url;
}

const eventStatus = {
  play: 'playing', timeupdate: 'playing', time: 'playing',
  pause: 'paused', seek: 'seeked', seeked: 'seeked',
  ended: 'completed', end: 'completed', complete: 'completed',
  ready: 'ready', error: 'error'
};

export function parseProviderEvent(source, data) {
  if (typeof data === 'string') {
    if (data.length > 4096) return null;
    try { data = JSON.parse(data); } catch { return null; }
  }
  if (!data || typeof data !== 'object') return null;
  let event;
  let status;
  let position;
  let duration;
  if (source.events === 'player') {
    const payload = data.type === 'PLAYER_EVENT' ? data.data || data : data;
    event = payload.event;
    position = payload.currentTime;
    duration = payload.duration;
  } else if (source.events === 'vidsrc' && data.type === 'PLAYER_EVENT') {
    const payload = data.data;
    if (!payload || !['playing', 'paused', 'seeked', 'completed'].includes(payload.player_status)) return null;
    status = payload.player_status;
    position = payload.player_progress;
    duration = payload.player_duration;
  } else if (source.events === 'xpass' && data.type === 'player.event' && data.event) {
    event = data.event.name;
    position = data.event.position;
    duration = data.event.duration;
  } else if (source.events === 'mega') {
    event = data.type === 'watching-log' ? 'timeupdate' : data.event;
    position = data.currentTime ?? data.time;
    duration = data.duration;
  }
  status ??= Object.hasOwn(eventStatus, event) ? eventStatus[event] : null;
  if (!status) return null;
  if (status === 'error' || status === 'ready') return { status };
  if (!Number.isFinite(position) || position < 0 || position > 86400) return null;
  return { status, position, duration: Number.isFinite(duration) && duration >= 0 && duration <= 86400 ? duration : 0 };
}
