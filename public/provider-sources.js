// Provider-wide embedding permission is reported by the repository owner.
// Availability and rights are subject to the provider agreement; do not bypass restrictions.
const positiveId = /^[1-9]\d{0,11}$/;
const idOf = value => positiveId.test(String(value ?? '')) ? String(value) : null;
export function providerTitleId(item) {
  return idOf(item?.tmdb || item?.id);
}

const standard = (id, label, origin, path, query, events) => ({id, label, origin, path, query, modes:['standard'], ...(events ? {events} : {})});
const anime = (id, label, origin, path, query, modes) => ({id, label, origin, path, query, modes});
const route = (prefix = '') => ({type, tmdbId, season, episode}) =>
  prefix + '/' + type + '/' + tmdbId + (type === 'tv' ? '/' + season + '/' + episode : '');
const aniRoute = prefix => ({anilistId, animeEpisode, mode}) =>
  prefix + '/' + anilistId + '/' + animeEpisode + '/' + mode;
// Review the active VidSrc origins at https://vidsrc.domains before changing this list.
// Explicit origins only; do not automatically trust or import remote domain lists.
const vidSrcOrigins = Object.freeze([
  ['vidsrc','VidSrc','https://vidsrc.sh'],
  ['vidsrc2','VidSrc · Mirror 1','https://vidsrc2.ru'],
  ['vidsrc-ir','VidSrc · Mirror 2','https://vidsrc.ir']
]);
const superEmbedPath = ({type,tmdbId,season,episode}) =>
  '/?video_id=' + tmdbId + '&tmdb=1' + (type === 'tv' ? '&s=' + season + '&e=' + episode : '');
const twoEmbedPath = ({type,tmdbId,season,episode}) => type === 'movie'
  ? '/embed/' + tmdbId : '/embedtv/' + tmdbId + '&s=' + season + '&e=' + episode;
const malRoute = ({malId,animeEpisode,mode}) => '/anime/' + malId + '/' + animeEpisode + '/' + mode;
const providers = [
  standard('viduki','Main 1 · Viduki','https://www.viduki.net',route('/1'),{color:'0278fd'}),
  standard('vidy','Main 2 · Vidy','https://www.vidy.st',route(),{color:'0278fd',episodeSelector:'false',nextEpisode:'false',autoplayNextEpisode:'false',overlay:'true'}),
  standard('vidfast','Main 3 · VidFast','https://vidfast.vc',route(),{title:'true',poster:'true',theme:'0278fd',nextButton:'false',autoNext:'false'}),
  standard('vidlink','Main 4 · VidLink','https://vidlink.pro',route(),{primaryColor:'0278fd',secondaryColor:'a2a2a2',iconColor:'eefdec',icons:'default',player:'jw',title:'true',poster:'true',nextbutton:'false'}),
  standard('vidrock','Main 5 · VidRock','https://vidrock.to',route(),{theme:'0278fd',autonext:'false',download:'false',nextbutton:'false',episodeselector:'false'}),
  standard('vidzee','Main 6 · VidZee','https://player.vidzee.wtf',route('/embed'),{color:'0278fd'}),
  standard('viduki-multi','Multi-language · Viduki','https://www.viduki.net',route('/2'),{color:'0278fd'}),
  standard('xpass','Premium · XPass','https://play.xpass.top',route('/e'),{},'xpass'),
  // Candidate adapters: authorization remains separate from the URL definitions.
  ...vidSrcOrigins.map(([id,label,origin]) => standard(id,label,origin,route('/embed'),{})),
  standard('superembed','SuperEmbed','https://multiembed.mov',superEmbedPath,{}),
  standard('embedwave','EmbedWave','https://embedwave.cc',route('/embed'),{}),
  standard('2embed','2Embed','https://www.2embed.cc',twoEmbedPath,{}),
  standard('2embed-skin','2Embed · Mirror','https://www.2embed.skin',twoEmbedPath,{}),
  standard('vidspark','VidSpark','https://vidspark.to',route(),{theme:'0278fd'}),
  anime('megaplay-tcdn','Anime 1 · Megaplay TCDN','https://megaplay.buzz',aniRoute('/stream/ani'),{s:'tcdn',k:'1'},['sub','dub']),
  anime('tryembed','Anime 2 · TryEmbed','https://tryembed.us.cc',aniRoute('/embed/anime'),{'lang-type':'false',autoNext:'false',autoSkip:'true'},['sub','dub']),
  anime('megaplay','Anime 3 · Megaplay','https://megaplay.buzz',aniRoute('/stream/ani'),{k:'1'},['sub','dub']),
  anime('novus-hd','Anime 4 · NovusCloud HD','https://novuscloud.buzz',aniRoute('/embed/hd-1/ani'),{k:'1',skipIntro:'1',skipOutro:'1'},['sub','dub']),
  anime('megaplay-bcdn','Anime 5 · Megaplay BCDN','https://megaplay.buzz',aniRoute('/stream/ani'),{s:'bcdn',k:'1'},['sub','dub']),
  anime('novus-hsub','Anime 1 · NovusCloud','https://novuscloud.buzz',aniRoute('/embed/ani'),{k:'1',skipIntro:'1',skipOutro:'1'},['hsub']),
  anime('megaplay-hsub','Anime 2 · Megaplay','https://megaplay.buzz',aniRoute('/stream/ani'),{k:'1'},['hsub']),
  anime('vidlink-anime','Anime · VidLink','https://vidlink.pro',malRoute,{fallback:'true'},['sub','dub'])
];
const lookup = new Map(providers.map(p => [p.id,p]));
const autoplayParam = {vidfast:'autoPlay',vidlink:'autoplay',vidrock:'autoplay',xpass:'autostart',
  'megaplay-tcdn':'autoPlay',tryembed:'autoplay',megaplay:'autoPlay','novus-hd':'autoPlay',
  'megaplay-bcdn':'autoPlay','novus-hsub':'autoPlay','megaplay-hsub':'autoPlay'};
const episodeOf = item => item?.type === 'movie' ? [] : item?.episode?.length ? item.episode : [1,1];
function itemKey(item) {
  const id = providerTitleId(item);
  if (!id || !['movie','tv'].includes(item?.type)) return null;
  if (item.type === 'movie') return 'movie:' + id;
  const [s,e] = episodeOf(item);
  if (!Number.isInteger(s) || s < 0 || !Number.isSafeInteger(e) || e < 1) return null;
  return ['tv',id,s,e].join(':');
}

// A record must specify a reviewed exact title or episode and a provider/mode.
// Example shape (not an enabled integration):
// {key:'tv:123:1:1',providerId:'megaplay',mode:'sub',anilistId:456,animeEpisode:1,
//  authorization:'Reference to written permission and verified embed contract'}
const approvedPlayback = Object.freeze([]);

export function createProviderRegistry(approvals = [], providerAgreements = []) {
  const records = approvals.filter(a => {
    const p = lookup.get(a.providerId);
    return p?.modes.includes(a.mode) && typeof a.authorization === 'string' && a.authorization.trim() &&
      /^(movie:[1-9]\d{0,11}|tv:[1-9]\d{0,11}:\d+:[1-9]\d*)$/.test(a.key) &&
      (a.mode === 'standard' || (idOf(a.anilistId) && idOf(a.animeEpisode))) &&
      (a.providerId !== 'vidlink-anime' || idOf(a.malId));
  }).map(a => Object.freeze({...a}));
  const agreed = new Set(providerAgreements.filter(a => lookup.has(a.providerId) && typeof a.authorization === 'string' && a.authorization.trim()).map(a => a.providerId));
  const issued = new WeakSet();
  const embedOrigins = Object.freeze([...new Set([...records.map(a => lookup.get(a.providerId).origin),...providers.filter(p=>agreed.has(p.id)).map(p=>p.origin)])]);

  function mappedEpisode(item) {
    const map = item?.animePlayback;
    if (!map || item.animeMappingError || !idOf(map.anilistId) || !idOf(map.episode)) return null;
    const [season, episode] = item.type === 'movie' ? [1,1] : episodeOf(item);
    if (String(map.tmdbId) !== providerTitleId(item) || map.tmdbType !== item.type ||
        Number(map.season) !== season || Number(map.sourceEpisode) !== episode) return null;
    return {anilistId:idOf(map.anilistId),malId:idOf(map.malId),animeEpisode:idOf(map.episode)};
  }

  function matches(item, mode) {
    const key = itemKey(item);
    if (!key) return [];
    const exact = records.filter(a => a.key === key && a.mode === mode &&
      (mode === 'standard' || !item.animePlayback ||
        (String(item.animePlayback.anilistId) === String(a.anilistId) &&
         String(item.animePlayback.episode) === String(a.animeEpisode) &&
         (a.providerId !== 'vidlink-anime' || String(item.animePlayback.malId) === String(a.malId)))));
    const mapped = mode === 'standard' ? {} : mappedEpisode(item);
    if (!mapped) return exact;
    const existing = new Set(exact.map(a=>a.providerId));
    return [...exact,...providers.filter(p=>agreed.has(p.id) && p.modes.includes(mode) && !existing.has(p.id) && (p.id !== 'vidlink-anime' || mapped.malId)).map(p=>({key,providerId:p.id,mode,...mapped}))];
  }

  function providerAudioModes(item) {
    return ['sub','dub','hsub'].filter(mode => matches(item,mode).length);
  }
  function providerSources(item, mode = 'standard') {
    const [season,episode] = episodeOf(item);
    const found = new Map(matches(item,mode).map(a => [a.providerId,a]));
    return providers.filter(p => found.has(p.id)).map(p => {
      const a = found.get(p.id);
      const path = p.path({type:item.type,tmdbId:providerTitleId(item),season,episode,
        anilistId:a.anilistId,malId:a.malId,animeEpisode:a.animeEpisode,mode});
      const source = Object.freeze({id:p.id,label:p.label,origin:p.origin,path,mode,tmdbId:providerTitleId(item),type:item.type,season,episode,events:p.events});
      issued.add(source);
      return source;
    });
  }
  function providerUrl(source, {startPlaying = false, resume = 0} = {}) {
    if (!source || !issued.has(source)) throw new Error('No authorized third-party embed is configured for this source.');
    const p = lookup.get(source.id);
    const url = new URL(source.path,p.origin);
    for (const [k,v] of Object.entries(p.query)) url.searchParams.set(k,v);
    const param = autoplayParam[p.id];
    if (param) url.searchParams.set(param,p.id.startsWith('novus') ? (startPlaying?'1':'0') : String(Boolean(startPlaying)));
    if (['vidlink','vidspark'].includes(p.id) && Number.isFinite(resume) && resume > 0) url.searchParams.set('startAt',String(Math.floor(resume)));
    return url;
  }
  // VidLink documents PLAYER_EVENT; no guessed schemas for other origins.
  // `ready` and `error` carry no timing data, so they skip the position checks but
  // still identify the title when the payload supplies identity. `tmdbId` is accepted
  // alongside `mtmdbId` because the documented key spelling is unconfirmed.
  function parseProviderEvent(source, message) {
    if (!issued.has(source) || source.id !== 'vidlink' || message?.type !== 'PLAYER_EVENT') return null;
    const d = message.data;
    const statuses = {play:'playing',pause:'paused',seeked:'seeked',ended:'completed',
      timeupdate:'playing',error:'error',ready:'ready'};
    if (!d || !Object.hasOwn(statuses,d.event)) return null;
    const status = statuses[d.event];
    const timed = status !== 'error' && status !== 'ready';
    const id = d.mtmdbId ?? d.tmdbId;
    const identity = String(id) === source.tmdbId && d.mediaType === source.type &&
      (source.type !== 'tv' || (Number(d.season) === source.season && Number(d.episode) === source.episode));
    if (timed && !identity) return null;
    if (!timed && ((id != null && String(id) !== source.tmdbId) ||
        (d.mediaType != null && d.mediaType !== source.type) ||
        (source.type === 'tv' && ((d.season != null && Number(d.season) !== source.season) ||
          (d.episode != null && Number(d.episode) !== source.episode))))) return null;
    if (!timed) return {status,position:null,duration:null};
    const position = d.currentTime, duration = d.duration;
    if (!Number.isFinite(position) || !Number.isFinite(duration) || position < 0 || duration <= 0 || position > duration + 2) return null;
    return {status,position:Math.min(position,duration),duration};
  }
  return {embedOrigins,providerAudioModes,providerSources,providerUrl,parseProviderEvent};
}
// Owner reports permission from providers and their content partners, conditional on credits.
// Keep individual configuration IDs explicit so a provider can be removed immediately.
const providerAgreements = Object.freeze([
  'viduki','vidy','vidfast','vidlink','vidrock','vidzee','viduki-multi','xpass',
  'megaplay-tcdn','tryembed','megaplay','novus-hd','megaplay-bcdn','novus-hsub','megaplay-hsub'
].map(providerId=>({providerId,authorization:'Owner-reported embedding agreement, 2026-12-14'})));
export const {embedOrigins,providerAudioModes,providerSources,providerUrl,parseProviderEvent} =
  createProviderRegistry(approvedPlayback,providerAgreements);
export const hasProviderSource = item => providerSources(item).length > 0 || providerAudioModes(item).length > 0;

// Next source in a chain, or null when the current one is last.
export function fallbackIndex(index, length) {
  return Number.isInteger(index) && index >= 0 && index + 1 < length ? index + 1 : null;
}
