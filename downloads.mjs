import { openFilmSources } from './public/program.js';

export function download(id, index) {
  const source = openFilmSources({ id })[index];
  if (!source) return new Response('Download unavailable.', { status: 404 });

  const location = new URL(source.url);
  if (source.forceDownload) location.searchParams.set('download', '1');
  return new Response(null, {
    status: 302,
    headers: {
      Location: location.href,
      'Cache-Control': 'public, max-age=1800',
      'Referrer-Policy': 'no-referrer'
    }
  });
}
