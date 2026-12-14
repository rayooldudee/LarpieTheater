// Observed URL patterns are not an authorization or playback guarantee.
// Only explicit, reviewed title/episode records in approvedPlayback may enable embeds.
const positiveId = /^[1-9]\d{0,11}$/;
const idOf = value => positiveId.test(String(value ?? '')) ? String(value) : null;
export function providerTitleId(item) {
  return idOf(item?.tmdb || item?.id);
}

const standard = (id, label, origin, path, query) => ({id, label, origin, path, query, modes:['standard']});
const anime = (id, label, origin, path, query, modes) => ({id, label, origin, path, query, modes});
const route = (prefix = '') => ({type, tmdbId, season, episode}) =>
  prefix + '/' + type + '/' + tmdbId + (type === 'tv' ? '/' + season + '/' + episode : '');
const aniRoute = prefix => ({anilistId, animeEpisode, mode}) =>
  prefix + '/' + anilistId + '/' + animeEpisode + '/' + mode;
const providers = [
  standard('viduki','Main 1 · Viduki','https://www.viduki.net',route('/1'),{color:'0278fd'}),
  standard('vidy','Main 2 · Vidy','https://www.vidy.st',route(),{color:'0278fd',episodeSelector:'false',nextEpisode:'false',autoplayNextEpisode:'false',overlay:'true'}),
  standard('vidfast','Main 3 · VidFast','https://vidfast.vc',route(),{title:'true',poster:'true',theme:'0278fd',nextButton:'false',autoNext:'false'}),
  standard('vidlink','Main 4 · VidLink','https://vidlink.pro',route(),{primaryColor:'0278fd',secondaryColor:'a2a2a2',iconColor:'eefdec',icons:'default',player:'jw',title:'true',poster:'true',nextbutton:'false'}),
  standard('vidrock','Main 5 · VidRock','https://vidrock.to',route(),{theme:'0278fd',autonext:'false',download:'false',nextbutton:'false',episodeselector:'false'}),
  standard('vidzee','Main 6 · VidZee','https://player.vidzee.wtf',route('/embed'),{color:'0278fd'}),
  standard('viduki-multi','Multi-language · Viduki','https://www.viduki.net',route('/2'),{color:'0278fd'}),
  standard('xpass','Premium · XPass','https://play.xpass.top',route('/e'),{}),
  anime('megaplay-tcdn','Anime 1 · Megaplay TCDN','https://megaplay.buzz',aniRoute('/stream/ani'),{s:'tcdn',k:'1'},['sub','dub']),
  anime('tryembed','Anime 2 · TryEmbed','https://tryembed.us.cc',aniRoute('/embed/anime'),{'lang-type':'false',autoNext:'false',autoSkip:'true'},['sub','dub']),
  anime('megaplay','Anime 3 · Megaplay','https://megaplay.buzz',aniRoute('/stream/ani'),{k:'1'},['sub','dub']),
  anime('novus-hd','Anime 4 · NovusCloud HD','https://novuscloud.buzz',aniRoute('/embed/hd-1/ani'),{k:'1',skipIntro:'1',skipOutro:'1'},['sub','dub']),
  anime('megaplay-bcdn','Anime 5 · Megaplay BCDN','https://megaplay.buzz',aniRoute('/stream/ani'),{s:'bcdn',k:'1'},['sub','dub']),
  anime('novus-hsub','Anime 1 · NovusCloud','https://novuscloud.buzz',aniRoute('/embed/ani'),{k:'1',skipIntro:'1',skipOutro:'1'},['hsub']),
  anime('megaplay-hsub','Anime 2 · Megaplay','https://megaplay.buzz',aniRoute('/stream/ani'),{k:'1'},['hsub'])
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

export function createProviderRegistry(approvals = []) {
  const records = approvals.filter(a => {
    const p = lookup.get(a.providerId);
    return p?.modes.includes(a.mode) && typeof a.authorization === 'string' && a.authorization.trim() &&
      /^(movie:[1-9]\d{0,11}|tv:[1-9]\d{0,11}:\d+:[1-9]\d*)$/.test(a.key) &&
      (a.mode === 'standard' || (idOf(a.anilistId) && idOf(a.animeEpisode)));
  }).map(a => Object.freeze({...a}));
  const issued = new WeakSet();
  const embedOrigins = Object.freeze([...new Set(records.map(a => lookup.get(a.providerId).origin))]);

  function matches(item, mode) {
    const key = itemKey(item);
    if (!key) return [];
    return records.filter(a => a.key === key && a.mode === mode &&
      (mode === 'standard' || !item.animePlayback ||
        (String(item.animePlayback.anilistId) === String(a.anilistId) &&
         String(item.animePlayback.episode) === String(a.animeEpisode))));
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
        anilistId:a.anilistId,animeEpisode:a.animeEpisode,mode});
      const source = Object.freeze({id:p.id,label:p.label,origin:p.origin,path,mode});
      issued.add(source);
      return source;
    });
  }
  function providerUrl(source, {startPlaying = false} = {}) {
    if (!source || !issued.has(source)) throw new Error('No authorized third-party embed is configured for this source.');
    const p = lookup.get(source.id);
    const url = new URL(source.path,p.origin);
    for (const [k,v] of Object.entries(p.query)) url.searchParams.set(k,v);
    const param = autoplayParam[p.id];
    if (param) url.searchParams.set(param,p.id.startsWith('novus') ? (startPlaying?'1':'0') : String(Boolean(startPlaying)));
    return url;
  }
  // No documented message contracts supplied; do not fabricate playback/seek events.
  function parseProviderEvent() { return null; }
  return {embedOrigins,providerAudioModes,providerSources,providerUrl,parseProviderEvent};
}
export const {embedOrigins,providerAudioModes,providerSources,providerUrl,parseProviderEvent} =
  createProviderRegistry(approvedPlayback);
export const hasProviderSource = item => providerSources(item).length > 0 || providerAudioModes(item).length > 0;
