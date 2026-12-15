import {plotTerms} from './discovery-tools.mjs';
import { resolveAnimeEpisode } from './anime.mjs';
import { rankSpotlight, spotlightWindows } from './spotlight-ranking.mjs';
import { activeSpotlightEvents, eventSpotlightEntry, combineSpotlight } from './spotlight-events.mjs';
const base = 'https://api.themoviedb.org/3';
const idPattern = /^\d{1,12}$/;
const date = value => (value.release_date || value.first_air_date || '').slice(0, 4);
const clean = entries => Array.isArray(entries) ? entries.filter(entry => entry && !entry.adult && Number.isSafeInteger(entry.id)) : [];

export function tmdbTitle(entry, type, episode = []) {
  return {
    title: entry.title || entry.name, type, id: String(entry.id), tmdb: String(entry.id),
    year: date(entry), poster: entry.poster_path, backdrop: entry.backdrop_path, overview: entry.overview,
    score: (entry.release_date || entry.first_air_date || '') > isoDate() ? null : entry.vote_average, language: entry.original_language, originalTitle: entry.original_title || entry.original_name,
    genres: entry.genre_ids || entry.genres?.map(genre => genre.id) || [], episode,
    releaseDate: entry.release_date || entry.first_air_date || null
  };
}

const isoDate = (days = 0) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);
const isAnime = item => item.original_language === 'ja' && item.genre_ids?.includes(16);
const datePattern = /^20\d{2}-\d{2}-\d{2}$/;
const animeParams = { with_original_language: 'ja', with_genres: '16', include_adult: 'false' };
const animeTitle = (item, episode = []) => ({ ...tmdbTitle(item, 'tv', episode), officialOnly: true });
const episodeItem = ep => ep?.air_date && Number.isInteger(ep.season_number) && Number.isInteger(ep.episode_number) ? {
  season: ep.season_number, number: ep.episode_number, date: ep.air_date, title: ep.name, still: ep.still_path
} : null;
const filterIds = value => /^\d{1,12}(?:[|,]\d{1,12}){0,4}$/.test(value || '') ? value : '';
const movies = entries => clean(entries).map(item => tmdbTitle(item, 'movie'));
const mixed = entries => clean(entries).filter(item => ['movie', 'tv'].includes(item.media_type)).map(item => tmdbTitle(item, item.media_type));

function recommendations(details, type) {
  const titles = new Map();
  for (const item of [...clean(details.recommendations?.results), ...clean(details.similar?.results)]) {
    const mediaType = item.media_type || type;
    const key = mediaType + ':' + item.id;
    if (['movie', 'tv'].includes(mediaType) && !titles.has(key)) titles.set(key, tmdbTitle(item, mediaType));
  }
  return [...titles.values()];
}

function contentRating(details, type) {
  if (type === 'tv') {
    return details.content_ratings?.results?.find(region => region.iso_3166_1 === 'US' && region.rating)?.rating || null;
  }
  const releases = details.release_dates?.results?.find(region => region.iso_3166_1 === 'US')?.release_dates || [];
  return releases.find(release => release.type === 3 && release.certification)?.certification ||
    releases.find(release => release.certification)?.certification || null;
}

export async function media(url, token) {
  const path = url.pathname.split('/').slice(3);
  const page = Math.min(500, Math.max(1, parseInt(url.searchParams.get('page'), 10) || 1));
  const headers = { Authorization: 'Bearer ' + token, Accept: 'application/json' };
  async function get(path, params = {}) {
    const query = new URLSearchParams({ language: 'en-US', ...params });
    const response = await fetch(base + path + '?' + query, { headers, signal: AbortSignal.timeout(7000) });
    if (!response.ok) throw new Error('Metadata source returned ' + response.status);
    return response.json();
  }


  if (path.length===1 && path[0]==='plot') {
    const query=(url.searchParams.get('q')||'').trim().slice(0,160);
    if(query.length<2)return {items:[],keywords:[]};
    const terms=plotTerms(query),groups=await Promise.allSettled(terms.map(term=>get('/search/keyword',{query:term})));
    const tags=[...new Map(groups.flatMap((out,i)=>out.status==='fulfilled'?clean(out.value.results).filter(t=>typeof t.name==='string').slice(0,i===0?3:1):[]).map(t=>[t.id,t])).values()].slice(0,5);
    if(!tags.length)return {items:[],keywords:[]};
    const params={with_keywords:tags.map(t=>t.id).join('|'),include_adult:'false',sort_by:'popularity.desc'};
    const [films,shows]=await Promise.all([get('/discover/movie',params),get('/discover/tv',params)]);
    const items=[...clean(films.results).map(item=>({item,type:'movie'})),...clean(shows.results).map(item=>({item,type:'tv'}))].sort((a,b)=>(b.item.popularity||0)-(a.item.popularity||0)).slice(0,16).map(({item,type})=>tmdbTitle(item,type));
    return {items,keywords:tags.map(t=>t.name)};
  }

  if (path[0] === 'anime' && path[1] === 'resolve' && path.length === 6) {
    const [, , type, id, seasonText, episodeText] = path;
    const season = Number(seasonText), episode = Number(episodeText);
    if (!['movie','tv'].includes(type) || !idPattern.test(id) || !Number.isInteger(season) || season < 0 || season > 1000 || !Number.isInteger(episode) || episode < 1 || episode > 10000) return null;
    const detail = await get('/' + type + '/' + id);
    if (detail.adult || detail.original_language !== 'ja' || !detail.genres?.some(g=>g.id === 16)) return null;
    if (type === 'tv') {
      const data = await get('/tv/' + id + '/season/' + season);
      const entry = data.episodes?.find(e=>e.episode_number === episode);
      if (!entry?.air_date || entry.air_date > isoDate()) return {mapping:null,error:'This episode has not aired.'};
    } else if (!detail.release_date || detail.release_date > isoDate()) return {mapping:null,error:'This film has not been released.'};
    return resolveAnimeEpisode({type,id,season,episode,seasons:detail.seasons || []});
  }

  if (path.length === 1 && path[0] === 'spotlight') {
    const window = { include_adult: 'false', sort_by: 'popularity.desc' };
    const today=isoDate();
    const eventsPromise=Promise.allSettled(activeSpotlightEvents(today).map(async title=>{
      const data=await get('/search/movie',{query:title,include_adult:'false',year:'2026'});
      const entry=eventSpotlightEntry(title,data.results,today);
      return entry?{...tmdbTitle(entry,'movie'),feature:entry.feature,spotlightEvent:true}:null;
    }));
    const [films, shows, daily, weekly] = await Promise.allSettled([
      get('/discover/movie', { ...window, region: 'US', with_release_type: '3|4|5|6',
        'primary_release_date.gte': isoDate(-spotlightWindows.film), 'primary_release_date.lte': isoDate(),
        'release_date.lte': isoDate() }),
      get('/discover/tv', { ...window, 'air_date.gte': isoDate(-spotlightWindows.episode), 'air_date.lte': isoDate() }),
      get('/trending/all/day'),
      get('/trending/all/week')
    ]);
    const entries=part=>part.status==='fulfilled'?clean(part.value.results):[];
    const events=(await eventsPromise).flatMap(result=>result.status==='fulfilled'&&result.value?[result.value]:[]);
    if(!events.length&&[films,shows,daily,weekly].every(part=>part.status==='rejected'))throw new Error('Featured catalog unavailable.');
    const sources={movie:entries(films),tv:entries(shows),daily:entries(daily),weekly:entries(weekly)};
    // Confirm fresh episodes for older series instead of treating old premieres as recent.
    const oldTV=new Map();
    for(const source of ['daily','weekly','tv']){
      const rows=sources[source];
      for(const entry of rows){
        if((source==='tv'||entry.media_type==='tv')&&entry.first_air_date<isoDate(-spotlightWindows.premiere)&&entry.first_air_date<=isoDate()){
          if(!oldTV.has(entry.id))oldTV.set(entry.id,entry);
        }
      }
    }
    // Keep upstream requests bounded under Workers free-plan subrequest limits.
    const checked=await Promise.allSettled([...oldTV.keys()].slice(0,20).map(async id=>[id,await get('/tv/'+id)]));
    const details=new Map(checked.flatMap(r=>r.status==='fulfilled'?[r.value]:[]));
    for(const source of ['tv','daily','weekly'])sources[source]=sources[source].map(entry=>{
      const detail=(source==='tv'||entry.media_type==='tv')&&details.get(entry.id);
      return detail?{...entry,last_episode_to_air:detail.last_episode_to_air}:entry;
    });
    const regular=rankSpotlight(sources,today).map(({entry,type,feature})=>({...tmdbTitle(entry,type),feature}));
    const picks=combineSpotlight(events,regular);
    if(!picks.length)return {items:[]};
    const art = await Promise.all(picks.map(async item => {
      try {
        const detail = await get('/' + item.type + '/' + item.id, { append_to_response: 'images', include_image_language: 'en,null' });
        return { ...item, runtime: detail.runtime, seasons: detail.number_of_seasons,
          logo: (detail.images?.logos || []).find(image => image.iso_639_1 === 'en')?.file_path || null,
          portrait: (detail.images?.posters || []).find(image => image.iso_639_1 === null)?.file_path || null };
      } catch { return item; }
    }));
    return { items: art };
  }

  if (path[0] === 'anime' && path[1] === 'schedule' && path.length === 2) {
    const today = isoDate();
    const from = isoDate(-6);
    const to = isoDate(6);
    const baseParams = { ...animeParams, sort_by: 'popularity.desc', 'first_air_date.lte': to };
    const batches = await Promise.allSettled([
      get('/discover/tv', { ...baseParams, 'air_date.gte': from, 'air_date.lte': today }),
      get('/discover/tv', { ...baseParams, 'air_date.gte': today, 'air_date.lte': to })
    ]);
    if (batches.every(batch => batch.status === 'rejected')) throw new Error('Episode listings are unavailable.');
    const candidates = [...new Map(batches.flatMap(batch => batch.status === 'fulfilled'
      ? clean(batch.value.results).slice(0, 12).map(item => [item.id, item]) : [])).values()];
    const details = await Promise.allSettled(candidates.map(item => get('/tv/' + item.id)));
    const entries = details.flatMap(result => {
      if (result.status !== 'fulfilled') return [];
      const item = result.value;
      return [item.last_episode_to_air, item.next_episode_to_air].map(episodeItem)
        .filter(ep => ep && ep.season > 0 && ep.date >= from && ep.date <= to)
        .map(ep => ({ ...animeTitle(item, [ep.season, ep.number]), episodeInfo: ep }));
    });
    const key = item => [item.id, ...item.episode].join(':');
    const unique = [...new Map(entries.map(item => [key(item), item])).values()];
    return { from, to, items: unique.sort((a, b) => a.episodeInfo.date.localeCompare(b.episodeInfo.date) || a.title.localeCompare(b.title)) };
  }

  if (path[0] === 'anime' && path[1] === 'holiday' && path.length === 2) {
    const christmas = url.searchParams.get('season') === 'christmas';
    const titles = christmas
      ? ['Tokyo Godfathers', 'The Disappearance of Haruhi Suzumiya', 'The Boy and the Heron', 'Wolf Children', 'The Tunnel to Summer, the Exit of Goodbyes']
      : ['A Silent Voice', 'Wolf Children', 'Only Yesterday', 'Kiki’s Delivery Service', 'From Up on Poppy Hill', 'My Neighbor Totoro'];
    const normalize = value => value?.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
    const results = await Promise.allSettled(titles.map(async title => {
      const data = await get('/search/movie', { query: title.replace('’', "'"), include_adult: 'false' });
      const entry = clean(data.results).find(item => item.genre_ids?.includes(16) && normalize(item.title) === normalize(title));
      return entry ? { ...tmdbTitle(entry, 'movie'), officialOnly: true } : null;
    }));
    return { items: results.flatMap(result => result.status === 'fulfilled' && result.value ? [result.value] : []) };
  }

  if (path[0] === 'anime' && path[1] === 'ranked' && path.length === 2) {
    const period = url.searchParams.get('period');
    if (period === 'season') {
      const result = await get('/discover/tv', { ...animeParams, sort_by: 'popularity.desc',
        'air_date.gte': isoDate(-90), 'air_date.lte': isoDate(), 'first_air_date.lte': isoDate() });
      return { items: clean(result.results).slice(0, 10).map(item => animeTitle(item)) };
    }
    const time = period === 'day' ? 'day' : 'week';
    const results = await Promise.allSettled([1, 2, 3, 4].map(page => get('/trending/tv/' + time, { page })));
    if (results.every(result => result.status === 'rejected')) throw new Error('Anime trends are unavailable.');
    const items = results.flatMap(result => result.status === 'fulfilled' ? clean(result.value.results).filter(isAnime) : []);
    return { items: [...new Map(items.map(item => [item.id, item])).values()].slice(0, 10).map(item => animeTitle(item)) };
  }

  if (path[0] === 'providers' && path.length === 2 && ['movie', 'tv'].includes(path[1])) {
    const data = await get('/watch/providers/' + path[1], { watch_region: 'US' });
    return { items: (data.results || []).filter(item => Number.isInteger(item.provider_id) && item.provider_name)
      .sort((a, b) => (a.display_priorities?.US ?? a.display_priority) - (b.display_priorities?.US ?? b.display_priority))
      .slice(0, 80).map(item => ({ id: item.provider_id, name: item.provider_name })) };
  }

  if (path[0] === 'lookup' && path.length === 2 && ['person', 'company'].includes(path[1])) {
    const query = (url.searchParams.get('q') || '').trim().slice(0, 80);
    if (query.length < 2) return { items: [] };
    const data = await get('/search/' + path[1], { query, include_adult: 'false' });
    return { items: clean(data.results).slice(0, 8).map(item => ({ id: item.id, name: item.name })) };
  }

  if (path[0] === 'person' && path.length === 2 && idPattern.test(path[1])) {
    const person = await get('/person/' + path[1], { append_to_response: 'combined_credits,images' });
    const combined = person.combined_credits || {};
    const unique = entries => [...new Map(mixed(entries).map(item => [item.type + ':' + item.id, item])).values()].slice(0, 60);
    const crew = clean(combined.crew);
    const director = crew.filter(item => item.job === 'Director' || item.job === 'Series Director');
    const creator = crew.filter(item => ['Creator', 'Writer', 'Screenplay', 'Story', 'Original Story', 'Executive Producer'].includes(item.job));
    const credits = [
      { label: 'Acting', items: unique(combined.cast) },
      { label: 'Directing', items: unique(director) },
      { label: 'Writing & creation', items: unique(creator) },
      { label: 'Other crew credits', items: unique(crew.filter(item => !director.includes(item) && !creator.includes(item))) }
    ];
    return {
      name: person.name, biography: person.biography, portrait: person.profile_path, knownFor: person.known_for_department,
      birthday: person.birthday, birthplace: person.place_of_birth,
      images: (person.images?.profiles || []).slice(0, 12).map(image => image.file_path),
      credits, items: unique([...clean(combined.cast), ...crew])
    };
  }

  if (path.length === 1 && path[0] === 'browse') {
    const p = url.searchParams;
    const type = p.get('type') === 'movie' ? 'movie' : 'tv';
    const anime = p.get('section') === 'anime';
    const mode = p.get('mode') || 'popular';
    const q = (p.get('q') || '').trim().slice(0, 120);
    const year = /^(19|20)\d{2}$/.test(p.get('year') || '') ? p.get('year') : '';
    const genre = filterIds(p.get('genre'));
    const language = anime ? 'ja' : /^[a-z]{2}$/.test(p.get('language') || '') ? p.get('language') : '';
    const minimum = /^[1-9]$/.test(p.get('rating') || '') ? Number(p.get('rating')) : 0;
    const genreIds = genre.split(/[,|]/).filter(Boolean);
    const anyGenre = genre.includes('|');
    const letter = anime && /^[A-Z#]$/.test(p.get('letter') || '') ? p.get('letter') : '';
    const start = datePattern.test(p.get('from') || '') ? p.get('from') : '';
    const end = datePattern.test(p.get('to') || '') ? p.get('to') : '';
    const cast = filterIds(p.get('cast'));
    const crew = filterIds(p.get('crew'));
    const company = filterIds(p.get('company'));
    const provider = filterIds(p.get('provider'));
    const status = /^[0-5]$/.test(p.get('status') || '') ? p.get('status') : '';
    const kind = /^[0-6]$/.test(p.get('kind') || '') ? p.get('kind') : '';
    const titleName = item => item.title || item.name || '';
    const startsWith = item => {
      const title = titleName(item).trim().normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase();
      return !letter || (letter === '#' ? /^\d/.test(title) : title.startsWith(letter));
    };
    const releaseField = type === 'movie' ? 'primary_release_date' : 'first_air_date';
    const sorts = { newest: releaseField + '.desc', oldest: releaseField + '.asc', rated: 'vote_average.desc',
      popular: 'popularity.desc', alpha: (type === 'tv' ? 'name' : 'title') + '.asc', votes: 'vote_count.desc' };
    const order = p.get('sort');
    const sort = Object.hasOwn(sorts, order) ? sorts[order] : sorts.popular;
    const params = { page, include_adult: 'false' };
    if (q || (letter && letter !== '#')) {
      const data = await get('/search/' + type, { ...params, query: q || letter,
        ...(year ? { [type === 'movie' ? 'primary_release_year' : 'first_air_date_year']: year } : {}) });
      const matchesGenre = item => !genreIds.length || genreIds[anyGenre ? 'some' : 'every'](id => item.genre_ids?.includes(Number(id)));
      const list = clean(data.results).filter(item => (!language || item.original_language === language) &&
        (!anime || isAnime(item)) && startsWith(item) && matchesGenre(item) && (item.vote_average || 0) >= minimum &&
        (!start || (item.release_date || item.first_air_date) >= start) && (!end || (item.release_date || item.first_air_date) <= end));
      if (p.get('sort') === 'rated') list.sort((a, b) => b.vote_average - a.vote_average);
      if (p.get('sort') === 'newest') list.sort((a, b) =>
        (b.release_date || b.first_air_date || '').localeCompare(a.release_date || a.first_air_date || ''));
      if (letter || order === 'alpha') list.sort((a, b) => titleName(a).localeCompare(titleName(b)));
      return { items: list.map(item => tmdbTitle(item, type)), more: page < Math.min(500, Number(data.total_pages)) };
    }
    if (anime) params.with_genres = '16';
    if (genre) params.with_genres = anime && !anyGenre ? '16,' + genre : genre;
    if (company) params.with_companies = company;
    if (provider) Object.assign(params, { with_watch_providers: provider, watch_region: 'US' });
    if (type === 'movie') {
      if (cast) params.with_cast = cast;
      if (crew) params.with_crew = crew;
    } else {
      if (status) params.with_status = status;
      if (kind) params.with_type = kind;
    }
    if (language) params.with_original_language = language;
    if (minimum) params['vote_average.gte'] = minimum;
    if (sort === 'vote_average.desc') params['vote_count.gte'] = anime ? 30 : 100;
    if (year) {
      params[releaseField + '.gte'] = year + '-01-01';
      params[releaseField + '.lte'] = year + '-12-31';
    }
    if (start) params[releaseField + '.gte'] = [params[releaseField + '.gte'], start].filter(Boolean).sort().at(-1);
    if (end) params[releaseField + '.lte'] = [params[releaseField + '.lte'], end].filter(Boolean).sort()[0];
    if (anime && mode === 'upcoming') {
      params[releaseField + '.gte'] = [params[releaseField + '.gte'], isoDate(1)].filter(Boolean).sort().at(-1);
      params.sort_by = releaseField + '.asc';
    } else {
      params[releaseField + '.lte'] = [params[releaseField + '.lte'], isoDate()].filter(Boolean).sort()[0];
      params.sort_by = sort;
    }
    if (anime && type === 'tv' && mode === 'airing') {
      params['air_date.gte'] = isoDate(-8);
      params['air_date.lte'] = isoDate();
    }
    if (anime && type === 'tv' && mode === 'completed') params.with_status = '3|4';
    if (anime && mode === 'new') params[releaseField + '.gte'] = [params[releaseField + '.gte'], isoDate(-90)].filter(Boolean).sort().at(-1);
    if (anime && mode === 'az') params.sort_by = sorts.alpha;
    const data = await get('/discover/' + type, params);
    return { items: clean(data.results).filter(item => (!anime || isAnime(item)) && startsWith(item)).map(item => tmdbTitle(item, type)), more: page < Math.min(500, Number(data.total_pages)) };
  }

  if (path[0] === 'season' && path.length === 3 && path.slice(1).every(value => idPattern.test(value))) {
    const [, id, season] = path;
    const details = await get('/tv/' + id + '/season/' + season);
    return { name: details.name, episodes: (details.episodes || []).map(item => ({
      number: item.episode_number, title: item.name, overview: item.overview, still: item.still_path,
      runtime: item.runtime, date: item.air_date, aired: Boolean(item.air_date && item.air_date <= isoDate())
    })).filter(item => Number.isInteger(item.number) && item.number > 0) };
  }

  if (path.length === 1 && ['anime', 'genre'].includes(path[0])) {
    const genre = url.searchParams.get('id') || '';
    const type = url.searchParams.get('type') === 'tv' || path[0] === 'anime' ? 'tv' : 'movie';
    if (path[0] === 'genre' && !idPattern.test(genre)) return null;
    const result = await get('/discover/' + type, {
      page, sort_by: 'popularity.desc', include_adult: 'false',
      with_genres: path[0] === 'anime' ? '16' : genre,
      ...(type === 'tv' ? { 'first_air_date.lte': isoDate() } : { 'primary_release_date.lte': isoDate() }),
      ...(path[0] === 'anime' ? { with_original_language: 'ja' } : {})
    });
    return { items: clean(result.results).map(item => tmdbTitle(item, type)), more: page < Math.min(500, Number(result.total_pages)) };
  }

  if (path.length === 1 && ['upcoming', 'top', 'holiday'].includes(path[0])) {
    if (path[0] === 'holiday') {
      const titles = url.searchParams.get('season') === 'christmas'
        ? ['Home Alone', 'Home Alone 2: Lost in New York', 'Elf', 'The Muppet Christmas Carol', 'Klaus',
          'The Polar Express', 'The Nightmare Before Christmas', 'How the Grinch Stole Christmas',
          'A Charlie Brown Christmas', 'Arthur Christmas', 'The Santa Clause', 'Jingle All the Way',
          'A Christmas Story', 'Christmas Vacation', 'The Holiday', 'Love Actually',
          "It's a Wonderful Life", 'Miracle on 34th Street', 'Scrooged', 'White Christmas',
          'The Holdovers', 'Die Hard', 'The Christmas Chronicles', 'The Grinch']
        : ['Free Birds', 'Planes, Trains and Automobiles', 'A Charlie Brown Thanksgiving', 'Home for the Holidays',
          'Pieces of April', 'Dutch', "What's Cooking?", 'The Myth of Fingerprints', 'Hannah and Her Sisters',
          'Avalon', 'The Ice Storm', 'Son in Law', 'An Old Fashioned Thanksgiving', 'Jim Henson’s Turkey Hollow',
          'Tower Heist', 'Fantastic Mr. Fox', 'Knives Out', 'Addams Family Values'];
      const normalize = title => title.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]/g, '');
      const found = await Promise.allSettled(titles.map(async title => {
        const results = clean((await get('/search/movie', { query: title.replace('’', "'"), include_adult: 'false' })).results);
        const match = results.find(item => item.title?.toLowerCase() === title.toLowerCase()) ||
          results.find(item => normalize(item.title) === normalize(title));
        return match && tmdbTitle(match, 'movie');
      }));
      return { items: found.flatMap(item => item.status === 'fulfilled' && item.value ? [item.value] : []) };
    }
    const result = path[0] === 'top' ? await get('/movie/top_rated', { page })
      : await get('/movie/upcoming', { page, region: 'US' });
    let items = movies(result.results);
    if (path[0] === 'upcoming') {
      const today = isoDate();
      const upcoming = clean(result.results).filter(item => item.release_date > today);
      items = movies(upcoming);
    }
    return { items, more: page < Math.min(500, Number(result.total_pages)) };
  }

  if (path[0] === 'episode' && path.length === 4 && path.slice(1).every(value => idPattern.test(value))) {
    const [, id, season, episode] = path;
    const [show, details] = await Promise.all([get('/tv/' + id), get('/tv/' + id + '/season/' + season)]);
    const following = details.episodes?.find(item => item.episode_number === Number(episode) + 1 && item.air_date && item.air_date <= isoDate());
    const nextSeason = show.seasons?.find(item => item.season_number === Number(season) + 1 && item.air_date && item.air_date <= isoDate());
    const preceding = details.episodes?.find(item => item.episode_number === Number(episode) - 1);
    const previousSeason = show.seasons?.find(item => item.season_number === Number(season) - 1 && item.season_number > 0 && item.episode_count > 0);
    return { previous: preceding ? [Number(season), preceding.episode_number] :
      previousSeason ? [previousSeason.season_number, previousSeason.episode_count] : null, next: following ? [Number(season), following.episode_number] : nextSeason ? [nextSeason.season_number, 1] : null,
      endedTotal: ['Ended', 'Canceled'].includes(show.status) && !show.next_episode_to_air ? show.number_of_episodes : 0 };
  }

  if (path[0] === 'find' && path.length === 3 && ['movie', 'tv'].includes(path[1]) && /^tt\d{1,12}$/.test(path[2])) {
    const result = await get('/find/' + path[2], { external_source: 'imdb_id' });
    return { id: String(result[path[1] === 'movie' ? 'movie_results' : 'tv_results']?.[0]?.id || '') };
  }

  if (path[0] === 'recommendations' && path.length === 3 && ['movie', 'tv'].includes(path[1]) && idPattern.test(path[2])) {
    const [, type, id] = path;
    const result = await get('/' + type + '/' + id, { append_to_response: 'recommendations,similar' });
    return { items: recommendations(result, type) };
  }

  if (path[0] === 'detail' && path.length === 3 && ['movie', 'tv'].includes(path[1]) && idPattern.test(path[2])) {
    const [, type, id] = path;
    const certification = type === 'tv' ? 'content_ratings' : 'release_dates';
    const details = await get('/' + type + '/' + id, {
      append_to_response: 'credits,recommendations,similar,watch/providers,videos,reviews,images,' + certification,
      include_image_language: 'en,ja,null'
    });
    const people = (people, cap) => clean(people).slice(0, cap).map(person => ({
      id: person.id, name: person.name, portrait: person.profile_path,
      role: person.character || person.job || 'Creator'
    }));
    const providers = details['watch/providers']?.results?.US;
    const supported = new Map();
    for (const [key, label] of [['flatrate', 'Subscription'], ['free', 'Free'], ['ads', 'With ads'], ['rent', 'Rent'], ['buy', 'Buy']]) {
      for (const item of providers?.[key] || []) {
        if (!supported.has(item.provider_id)) supported.set(item.provider_id, { name: item.provider_name, logo: item.logo_path, options: [] });
        supported.get(item.provider_id).options.push(label);
      }
    }
    return {
      ...tmdbTitle(details, type), tagline: details.tagline, runtime: details.runtime || details.episode_run_time?.[0],
      contentRating: contentRating(details, type),
      seasons: details.number_of_seasons,
      seasonList: (details.seasons || []).filter(season => Number.isInteger(season.season_number)).map(season => ({
        number: season.season_number, title: season.name, count: season.episode_count, date: season.air_date,
        poster: season.poster_path, overview: season.overview
      })),
      nextEpisode: episodeItem(details.next_episode_to_air), lastEpisode: episodeItem(details.last_episode_to_air),
      logo: (details.images?.logos || []).find(image => image.iso_639_1 === 'en')?.file_path || null,
      photos: (details.images?.backdrops || []).slice(0, 8).map(image => image.file_path),
      reviews: (details.reviews?.results || []).slice(0, 5).map(review => ({
        author: review.author, rating: review.author_details?.rating, content: (review.content || '').slice(0, 1800), url: review.url
      })),
      trailer: (details.videos?.results || []).find(video => video.official && video.type === 'Trailer' &&
        video.site === 'YouTube' && /^[a-zA-Z0-9_-]{11}$/.test(video.key))?.key || null,
      studios: (details.production_companies || []).slice(0, 4).map(company => company.name).filter(Boolean),
      date: details.release_date || details.first_air_date,
      genreLabels: details.genres || [], collection: details.belongs_to_collection || null,
      cast: people(details.credits?.cast, 30),
      directors: people([...(details.credits?.crew || []).filter(person => person.job === 'Director'), ...(details.created_by || [])], 8),
      recommendations: recommendations(details, type),
      providers: [...supported.values()].slice(0, 12),
      watchLink: providers?.link || null,
      spoken: (details.spoken_languages || []).map(language => language.english_name).filter(Boolean)
    };
  }

  if (path[0] === 'follow' && path.length === 3 && idPattern.test(path[2])) {
    const [, kind, id] = path;
    if (kind === 'collection') return { items: movies((await get('/collection/' + id)).parts) };
    if (kind === 'actor' || kind === 'director') {
      const person = await get('/person/' + id + '/combined_credits');
      const credits = kind === 'director' ? (person.crew || []).filter(credit => ['Director','Creator','Executive Producer'].includes(credit.job)) : person.cast;
      return { items: [...new Map(mixed(credits).map(item => [item.type + ':' + item.id, item])).values()].sort((a, b) => b.year.localeCompare(a.year)) };
    }
  }
  return null;
}

