import { openMovies, officialAnimeEpisode, animeViewingOptions, isAnimeTitle } from './program.js?v=51';
import { hasProviderSource } from './provider-sources.js?v=51';

// A generic availability lookup is not evidence of an available provider.
export const openFilm = item => item.type === 'movie' && openMovies.find(movie => movie.id === item.id || movie.catalogId === (item.tmdb || item.id));
const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
export function playbackStatus(item) {
  const release = item.episodeInfo?.date || item.releaseDate || item.date;
  if (/^\d{4}-\d{2}-\d{2}$/.test(release || '') && release > new Date().toISOString().slice(0, 10)) {
    const date = new Date(release + 'T12:00:00Z');
    if (Number.isFinite(+date)) return { kind: 'upcoming', label: 'Upcoming', date: dateFormat.format(date) };
  }
  if (openFilm(item) || officialAnimeEpisode(item)) return { kind: 'direct', label: 'Plays on Larpie' };
  if (hasProviderSource(item)) return { kind: 'direct', label: 'Embedded player · availability varies' };
  const options = isAnimeTitle(item) ? animeViewingOptions(item).filter(option => option.url !== item.watchLink) : [];
  const provider = options.find(source => source.label === 'Crunchyroll');
  if (options.length || item.providers?.length) {
    return { kind: 'provider', label: provider ? provider.label + ' listing' : 'Provider listings' };
  }
  return { kind: 'catalog', label: 'Title details' };
}
export const canWatch = status => status.kind === 'direct';
