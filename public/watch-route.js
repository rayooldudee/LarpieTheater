const imdbId = /^tt\d{1,12}$/;
const numericId = /^[1-9]\d{0,11}$/;
const movieRoute = /^\/watch\/movie\/(tt\d{1,12}|[1-9]\d{0,11})\/?$/;
const tvRoute = /^\/watch\/tv\/([1-9]\d{0,11})\/(0|[1-9]\d{0,4})\/([1-9]\d{0,4})\/?$/;

function validEpisode(season, episode) {
  return Number.isInteger(season) && season >= 0 && season <= 10000 &&
    Number.isInteger(episode) && episode >= 1 && episode <= 10000;
}

export function watchPath(item) {
  if (item?.type === 'movie') {
    const id = String(item.id ?? '');
    if (imdbId.test(id) || numericId.test(id)) return '/watch/movie/' + id;
    return null;
  }
  if (item?.type !== 'tv') return null;
  const id = String(item.tmdb || item.id || '');
  const [season, episode] = item.episode?.length ? item.episode : [1, 1];
  return numericId.test(id) && validEpisode(season, episode)
    ? `/watch/tv/${id}/${season}/${episode}`
    : null;
}

export function parseWatchPath(pathname) {
  const movie = movieRoute.exec(pathname);
  if (movie) return { type: 'movie', id: movie[1], episode: [] };
  const tv = tvRoute.exec(pathname);
  if (!tv) return null;
  const season = Number(tv[2]);
  const episode = Number(tv[3]);
  return validEpisode(season, episode) ? { type: 'tv', id: tv[1], episode: [season, episode] } : null;
}
