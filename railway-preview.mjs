import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { download } from './downloads.mjs';
import { openMovies, officialAnimePrograms } from './public/program.js';

const publicDir = fileURLToPath(new URL('./public/', import.meta.url));
const films = openMovies.map(({ video, ...film }) => ({ ...film, feature: 'Open films' }));
const anime = officialAnimePrograms();
const catalog = [...films, ...anime];
const pages = new Set(['/', '/movies', '/tv', '/anime', '/live-tv', '/sports', '/following']);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8'
};
const headers = {
  'Cache-Control': 'no-store',
  'Content-Security-Policy': [
    "default-src 'self'",
    "script-src 'self' https://www.youtube.com/iframe_api https://www.youtube.com/s/player/",
    "style-src 'self'",
    "img-src 'self' https://image.tmdb.org",
    'frame-src https://www.youtube-nocookie.com',
    "media-src 'self' https://video.blender.org https://upload.wikimedia.org",
    "frame-ancestors 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "object-src 'none'"
  ].join('; '),
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Robots-Tag': 'noindex, nofollow'
};
const index = (await readFile(resolve(publicDir, 'index.html'), 'utf8'))
  .replace('</head>', '<link rel="stylesheet" href="/railway-preview.css">\n</head>')
  .replace('<main id="main-content">', '<main id="main-content"><p class="railway-preview-note">Railway preview. Browse the sample catalog or play an open film.</p>');

function send(response, method, status, type, body) {
  response.writeHead(status, { ...headers, 'Content-Type': type });
  response.end(method === 'HEAD' ? undefined : body);
}

function json(response, method, data, status = 200) {
  send(response, method, status, 'application/json; charset=utf-8', JSON.stringify(data));
}

function itemsFor(path, params) {
  if (path.endsWith('/spotlight')) return films;
  const query = (params.get('q') || '').trim().toLowerCase();
  if (query) return catalog.filter(item => item.title.toLowerCase().includes(query));
  if (params.get('section') === 'anime' || params.get('type') === 'tv' ||
      ['shows', 'episodes'].includes(params.get('feed'))) return anime;
  if (path.endsWith('/browse') || path === '/api/titles') return films;
  return [];
}

createServer(async (request, response) => {
  const { method } = request;
  if (method !== 'GET' && method !== 'HEAD') {
    return json(response, method, { error: 'This preview supports browsing and open film playback.' }, 405);
  }

  let url;
  let path;
  try {
    url = new URL(request.url, 'http://preview.local');
    path = decodeURIComponent(url.pathname);
  } catch {
    return json(response, method, { error: 'Invalid request.' }, 400);
  }

  if (path === '/api/auth/session') return json(response, method, { user: null });
  if (path === '/api/oauth/providers') return json(response, method, []);
  if (path === '/api/titles' || /^\/api\/media\/(?:spotlight|browse|upcoming|top|genre)$/.test(path)) {
    return json(response, method, { items: itemsFor(path, url.searchParams), page: 1, totalPages: 1 });
  }
  const variant = /^\/api\/download\/(tt\d{1,12})\/([0-2])$/.exec(path);
  if (variant) {
    const result = download(variant[1], Number(variant[2]));
    response.writeHead(result.status, { ...headers, ...Object.fromEntries(result.headers) });
    return response.end(method === 'HEAD' ? undefined : await result.text());
  }
  if (path.startsWith('/api/')) return json(response, method, { error: 'This feature requires the full Larpie service.' }, 404);
  if (pages.has(path.replace(/\/$/, '') || '/')) return send(response, method, 200, types['.html'], index);

  const file = resolve(publicDir, '.' + path);
  const type = types[extname(file)];
  if (file.startsWith(publicDir + (publicDir.endsWith(sep) ? '' : sep)) && type) {
    try {
      return send(response, method, 200, type, await readFile(file));
    } catch {}
  }
  return json(response, method, { error: 'Page not found.' }, 404);
}).listen(Number(process.env.PORT || 8080), '0.0.0.0');
