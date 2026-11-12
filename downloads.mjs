import { openMovies, openFilmSources } from './public/program.js';

export function download(id, index) {
  const film = openMovies.find(item => item.id === id);
  const source = openFilmSources(film)[index];
  if (!source) return new Response('Download unavailable.', { status: 404 });

  const location = new URL(source.url);
  if (index !== 0) location.searchParams.set('download', '1');
  return new Response(null, {
    status: 302,
    headers: {
      Location: location.href,
      'Cache-Control': 'public, max-age=1800',
      'Referrer-Policy': 'no-referrer'
    }
  });
}
