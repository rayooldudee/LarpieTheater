import { openMovies, openFilmSources } from './public/program.js';

export async function download(request, id, index) {
  const film = openMovies.find(item => item.id === id);
  const source = openFilmSources(film)[index];
  if (!source) return new Response('Download unavailable.', { status: 404 });
  if (index === 0) return new Response(null, { status: 302, headers: {
    Location: source.url, 'Cache-Control': 'public, max-age=1800', 'Referrer-Policy': 'no-referrer'
  } });
  const type = 'video/webm';
  const name = film.title.toLowerCase().replace(/[^a-z0-9]+/g, '-') + '-' +
    (index === 2 ? '480p' : '720p') + '.' + type.slice(6);
  const range = request.headers.get('Range');
  if (range && !/^bytes=(?:\d{1,14}-\d{0,14}|-\d{1,14})$/.test(range)) return new Response(null, { status: 416 });
  const upstreamHeaders = new Headers({
    'User-Agent': 'LarpieTheater/1.0 (https://github.com/rayooldudee/LarpieTheater)'
  });
  if (range) upstreamHeaders.set('Range', range);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const upstream = await fetch(source.url, {
      method: request.method, redirect: 'error', signal: controller.signal,
      headers: upstreamHeaders
    });
    if (upstream.status === 416) {
      const size = upstream.headers.get('Content-Range');
      return new Response(null, { status: 416, headers: size ? { 'Content-Range': size } : {} });
    }
    const content = upstream.headers.get('Content-Type') || '';
    if (!upstream.ok || !/^(video\/|application\/octet-stream)/i.test(content)) {
      await upstream.body?.cancel();
      return new Response('This download is temporarily unavailable.', { status: 502 });
    }
    const headers = new Headers({
      'Content-Type': type, 'Content-Disposition': 'attachment; filename="' + name + '"',
      'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=1800',
      Link: '<https://creativecommons.org/licenses/by/3.0/>; rel="license"'
    });
    for (const key of ['Content-Length','Content-Range','Accept-Ranges','Last-Modified','ETag']) {
      const value = upstream.headers.get(key);
      if (value !== null) headers.set(key, value);
    }
    return new Response(upstream.body, { status: upstream.status, headers });
  } catch {
    return new Response('This download is temporarily unavailable.', { status: 502 });
  } finally { clearTimeout(timeout); }
}
