const base = 'https://api.themoviedb.org/3';
const idPattern = /^\d{1,12}$/;
const date = value => (value.release_date || value.first_air_date || '').slice(0, 4);
const clean = entries => Array.isArray(entries) ? entries.filter(entry => entry && !entry.adult && Number.isSafeInteger(entry.id)) : [];

export function tmdbTitle(entry, type, episode = []) {
  return {
    title: entry.title || entry.name, type, id: String(entry.id), tmdb: String(entry.id),
    year: date(entry), poster: entry.poster_path, backdrop: entry.backdrop_path, overview: entry.overview,
    score: entry.vote_average, language: entry.original_language,
    genres: entry.genre_ids || entry.genres?.map(genre => genre.id) || [], episode,
    releaseDate: entry.release_date || entry.first_air_date || null
  };
}

const isoDate = (days = 0) => new Date(Date.now() - days * 86400000).toISOString().slice(0, 10);
const movies = entries => clean(entries).map(item => tmdbTitle(item, 'movie'));
const mixed = entries => clean(entries).filter(item => ['movie', 'tv'].includes(item.media_type)).map(item => tmdbTitle(item, item.media_type));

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

  if (path.length === 1 && path[0] === 'spotlight') {
    const window = { include_adult: 'false', sort_by: 'popularity.desc' };
    const [films, shows, spotlight] = await Promise.allSettled([
      get('/discover/movie', { ...window, region: 'US', with_release_type: '4|5|6',
        'release_date.gte': isoDate(-35), 'release_date.lte': isoDate() }),
      get('/discover/tv', { ...window, 'air_date.gte': isoDate(-14), 'air_date.lte': isoDate() }),
      get('/tv/259909')
    ]);
    const result = (part, type) => part.status === 'fulfilled' ? clean(part.value.results).map(item => tmdbTitle(item, type)) : [];
    const movieItems = result(films, 'movie').filter(item => item.backdrop);
    const tvItems = result(shows, 'tv').filter(item => item.backdrop);
    const dexter = spotlight.status === 'fulfilled' && spotlight.value;
    const seasonTwo = isoDate() >= '2026-10-30' && isoDate() <= '2026-12-31';
    if (dexter?.id && seasonTwo) tvItems.unshift({ ...tmdbTitle(dexter, 'tv'), feature: 'Season 2 now airing' });
    const blended = Array.from({ length: Math.max(movieItems.length, tvItems.length) }, (_, i) => [tvItems[i], movieItems[i]]).flat().filter(Boolean);
    if (blended.length < 10) {
      const backfill = await get('/trending/all/week').catch(() => ({}));
      blended.push(...mixed(backfill.results).filter(item => item.backdrop));
    }
    const seen = new Set();
    return { items: blended.filter(item => {
      const key = item.type + item.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 10) };

  }

  if (path.length === 1 && path[0] === 'browse') {
    const p = url.searchParams;
    const type = p.get('type') === 'movie' ? 'movie' : 'tv';
    const anime = p.get('section') === 'anime';
    const mode = p.get('mode') || 'popular';
    const q = (p.get('q') || '').trim().slice(0, 120);
    const year = /^(19|20)\d{2}$/.test(p.get('year') || '') ? p.get('year') : '';
    const genre = idPattern.test(p.get('genre') || '') ? p.get('genre') : '';
    const language = anime ? 'ja' : /^[a-z]{2}$/.test(p.get('language') || '') ? p.get('language') : '';
    const minimum = /^[1-9]$/.test(p.get('rating') || '') ? Number(p.get('rating')) : 0;
    const genreIds = [...new Set([...(anime ? ['16'] : []), ...(genre ? [genre] : [])])];
    const releaseField = type === 'movie' ? 'primary_release_date' : 'first_air_date';
    const sorts = { newest: releaseField + '.desc', rated: 'vote_average.desc', popular: 'popularity.desc' };
    const order = p.get('sort');
    const sort = Object.hasOwn(sorts, order) ? sorts[order] : sorts.popular;
    const params = { page, include_adult: 'false' };
    if (q) {
      const data = await get('/search/' + type, { ...params, query: q,
        ...(year ? { [type === 'movie' ? 'primary_release_year' : 'first_air_date_year']: year } : {}) });
      const list = clean(data.results).filter(item => (!language || item.original_language === language) &&
        genreIds.every(id => item.genre_ids?.includes(Number(id))) && (item.vote_average || 0) >= minimum);
      if (p.get('sort') === 'rated') list.sort((a, b) => b.vote_average - a.vote_average);
      if (p.get('sort') === 'newest') list.sort((a, b) =>
        (b.release_date || b.first_air_date || '').localeCompare(a.release_date || a.first_air_date || ''));
      return { items: list.map(item => tmdbTitle(item, type)), more: page < Math.min(500, Number(data.total_pages)) };
    }
    if (genreIds.length) params.with_genres = genreIds.join(',');
    if (language) params.with_original_language = language;
    if (minimum) params['vote_average.gte'] = minimum;
    if (sort === 'vote_average.desc') params['vote_count.gte'] = anime ? 30 : 100;
    if (year) {
      params[releaseField + '.gte'] = year + '-01-01';
      params[releaseField + '.lte'] = year + '-12-31';
    }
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
    const data = await get('/discover/' + type, params);
    return { items: clean(data.results).map(item => tmdbTitle(item, type)), more: page < Math.min(500, Number(data.total_pages)) };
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
      const featured = page === 1 && today < '2026-12-18' ? await Promise.allSettled(
        ['Avengers: Doomsday', 'Dune: Part Three'].map(async title => {
          const response = await get('/search/multi', { query: title, include_adult: 'false' });
          const match = clean(response.results).find(item => item.media_type === 'movie' && item.title === title);
          return match && { ...match, release_date: '2026-12-18' };
        })
      ) : [];
      const priority = featured.flatMap(part => part.status === 'fulfilled' && part.value ? [part.value] : []);
      items = movies([...priority, ...upcoming.filter(item => !priority.some(entry => entry.id === item.id))]);
    }
    return { items, more: page < Math.min(500, Number(result.total_pages)) };
  }

  if (path[0] === 'episode' && path.length === 4 && path.slice(1).every(value => idPattern.test(value))) {
    const [, id, season, episode] = path;
    const [show, details] = await Promise.all([get('/tv/' + id), get('/tv/' + id + '/season/' + season)]);
    const following = details.episodes?.find(item => item.episode_number === Number(episode) + 1 && item.air_date && item.air_date <= isoDate());
    const nextSeason = show.seasons?.find(item => item.season_number === Number(season) + 1 && item.air_date && item.air_date <= isoDate());
    return { next: following ? [Number(season), following.episode_number] : nextSeason ? [nextSeason.season_number, 1] : null,
      endedTotal: ['Ended', 'Canceled'].includes(show.status) && !show.next_episode_to_air ? show.number_of_episodes : 0 };
  }

  if (path[0] === 'find' && path.length === 3 && ['movie', 'tv'].includes(path[1]) && /^tt\d{1,12}$/.test(path[2])) {
    const result = await get('/find/' + path[2], { external_source: 'imdb_id' });
    return { id: String(result[path[1] === 'movie' ? 'movie_results' : 'tv_results']?.[0]?.id || '') };
  }

  if (path[0] === 'detail' && path.length === 3 && ['movie', 'tv'].includes(path[1]) && idPattern.test(path[2])) {
    const [, type, id] = path;
    const details = await get('/' + type + '/' + id, { append_to_response: 'credits,recommendations,similar,watch/providers,videos' });
    const people = (people, cap) => clean(people).slice(0, cap).map(person => ({
      id: person.id, name: person.name, portrait: person.profile_path,
      role: person.character || person.job || 'Creator'
    }));
    const providers = details['watch/providers']?.results?.US;
    const supported = [...(providers?.flatrate || []), ...(providers?.free || []), ...(providers?.ads || []),
      ...(providers?.rent || []), ...(providers?.buy || [])];
    return {
      ...tmdbTitle(details, type), tagline: details.tagline, runtime: details.runtime || details.episode_run_time?.[0],
      seasons: details.number_of_seasons,
      seasonList: (details.seasons || []).filter(season => Number.isInteger(season.season_number)).map(season => ({
        number: season.season_number, title: season.name, count: season.episode_count, date: season.air_date
      })),
      nextEpisode: details.next_episode_to_air?.air_date ? {
        season: details.next_episode_to_air.season_number, number: details.next_episode_to_air.episode_number,
        date: details.next_episode_to_air.air_date
      } : null,
      trailer: (details.videos?.results || []).find(video => video.official && video.type === 'Trailer' &&
        video.site === 'YouTube' && /^[a-zA-Z0-9_-]{11}$/.test(video.key))?.key || null,
      studios: (details.production_companies || []).slice(0, 4).map(company => company.name).filter(Boolean),
      date: details.release_date || details.first_air_date,
      genreLabels: details.genres || [], collection: details.belongs_to_collection || null,
      cast: people(details.credits?.cast, 30),
      directors: people([...(details.credits?.crew || []).filter(person => person.job === 'Director'), ...(details.created_by || [])], 8),
      recommendations: [...new Map([...clean(details.recommendations?.results), ...clean(details.similar?.results)]
        .map(item => [item.id, tmdbTitle(item, item.media_type || type)])).values()],
      providers: [...new Map(supported.map(item => [item.provider_id, { name: item.provider_name, logo: item.logo_path }])).values()].slice(0, 12),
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
