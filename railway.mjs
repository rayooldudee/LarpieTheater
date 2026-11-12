import { createServer, request as localRequest, STATUS_CODES } from 'node:http';
import { isIP } from 'node:net';
import { fileURLToPath } from 'node:url';
import { Miniflare } from 'miniflare';
import { Transform, pipeline } from 'node:stream';

const publicHost = process.env.RAILWAY_PUBLIC_DOMAIN;
if (!publicHost || !/^[a-z0-9.-]+$/i.test(publicHost)) {
  throw new Error('RAILWAY_PUBLIC_DOMAIN must name the public service.');
}
const publicOrigin = new URL('https://' + publicHost);
const path = name => fileURLToPath(new URL(name, import.meta.url));
const secretNames = ['TMDB_READ_TOKEN', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET',
  'APPLE_CLIENT_ID', 'APPLE_CLIENT_SECRET', 'TURN_KEY_ID', 'TURN_API_TOKEN'];
const bindings = Object.fromEntries(secretNames.filter(key => process.env[key]).map(key => [key, process.env[key]]));
const mf = new Miniflare({
  host: '127.0.0.1', port: 0, cf: false, compatibilityDate: '2026-07-30', compatibilityFlags: ['nodejs_compat'],
  name: 'larpie', modules: true, scriptPath: path('./worker.mjs'),
  modulesRules: [{ type: 'ESModule', include: ['**/*.mjs', '**/*.js'] }],
  assets: { workerName: 'larpie', directory: path('./public'), binding: 'ASSETS', run_worker_first: true, routerConfig: { invoke_user_worker_ahead_of_assets: true, has_user_worker: true } },
  bindings: { ...bindings, LICENSED_PLAYBACK_ONLY: '1' },
  durableObjects: {
    ACCOUNTS: { className: 'Accounts', useSQLite: true },
    ROOMS: { className: 'Room', useSQLite: true }
  },
  durableObjectsPersist: process.env.RAILWAY_VOLUME_MOUNT_PATH || process.env.LARPIE_DATA_DIR || path('./data'),
  ratelimits: {
    CATALOG_LIMIT: { namespace_id: '7401', simple: { limit: 120, period: 60 } },
    ACCOUNT_LIMIT: { namespace_id: '7402', simple: { limit: 30, period: 60 } },
    ROOM_LIMIT: { namespace_id: '7403', simple: { limit: 60, period: 60 } }
  }
});
const upstream = await mf.ready;
const requestHeaders = [
  'accept', 'accept-language', 'content-length', 'content-type', 'cookie',
  'if-modified-since', 'if-none-match', 'if-range', 'range', 'user-agent'
];
const socketHeaders = ['sec-websocket-key', 'sec-websocket-protocol', 'sec-websocket-version'];
const responseHopHeaders = new Set([
  'connection', 'keep-alive', 'proxy-authenticate', 'proxy-authorization',
  'te', 'trailer', 'transfer-encoding', 'upgrade'
]);
const maxBody = 2 * 1024 * 1024;

function requestTarget(request) {
  if (request.headers.host?.toLowerCase() !== publicOrigin.host ||
      !request.url?.startsWith('/') || request.url.length > 4096) return null;
  let url;
  try { url = new URL(request.url, publicOrigin); } catch { return null; }
  if (url.origin !== publicOrigin.origin || /^\/(?:cdn-cgi|__miniflare)(?:\/|$)/i.test(url.pathname)) return null;
  const target = new URL(upstream);
  target.pathname = url.pathname;
  target.search = url.search;
  return target;
}

function forwardHeaders(request, target, upgrade = false) {
  const headers = {};
  for (const name of upgrade ? [...requestHeaders, ...socketHeaders] : requestHeaders) {
    if (request.headers[name] !== undefined) headers[name] = request.headers[name];
  }
  const forwarded = request.headers['x-forwarded-for']?.split(',').at(-1).trim();
  const address = isIP(forwarded || '') ? forwarded : request.socket.remoteAddress;
  if (address) headers['cf-connecting-ip'] = address;
  headers['mf-original-url'] = publicOrigin.origin + target.pathname + target.search;
  if (request.headers.origin) headers.origin = request.headers.origin;
  if (upgrade) {
    headers.connection = 'Upgrade';
    headers.upgrade = 'websocket';
  }
  return headers;
}

function browserHeaders(incoming) {
  const headers = { ...incoming };
  for (const name of (headers.connection || '').split(',')) delete headers[name.trim().toLowerCase()];
  for (const name of responseHopHeaders) delete headers[name];
  for (const name of Object.keys(headers)) if (name.startsWith('mf-')) delete headers[name];
  if (headers.location === upstream.origin || headers.location?.startsWith(upstream.origin + '/')) {
    headers.location = publicOrigin.origin + headers.location.slice(upstream.origin.length);
  }
  if (typeof headers['content-security-policy'] === 'string') {
    headers['content-security-policy'] = headers['content-security-policy']
      .replaceAll('wss://' + upstream.host, 'wss://' + publicOrigin.host);
  }
  return headers;
}

function fail(response, status, message) {
  if (response.destroyed || response.writableEnded) return;
  if (response.headersSent) return response.destroy();
  response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  response.end(JSON.stringify({ error: message }));
}

const server = createServer({ requestTimeout: 30000, headersTimeout: 15000 }, (request, response) => {
  const target = requestTarget(request);
  if (!target) return fail(response, 400, 'Invalid Larpie address.');
  const method = request.method;
  if (!['GET', 'HEAD', 'POST'].includes(method)) return fail(response, 405, 'Method unavailable.');
  if (method === 'POST' && request.headers.origin !== publicOrigin.origin) {
    return fail(response, 403, 'Invalid request origin.');
  }
  const length = Number(request.headers['content-length'] || 0);
  if (method !== 'POST' && (length || request.headers['transfer-encoding'])) {
    return fail(response, 400, 'Request body is unavailable for this method.');
  }
  if (length > maxBody) {
    return fail(response, 413, 'Request is too large.');
  }
  const outgoing = localRequest(target, { method, headers: forwardHeaders(request, target) }, incoming => {
    response.writeHead(incoming.statusCode, browserHeaders(incoming.headers));
    pipeline(incoming, response, () => {});
  });
  outgoing.setTimeout(22000, () => outgoing.destroy());
  outgoing.on('error', () => fail(response, 502, 'Larpie is temporarily unavailable.'));
  response.on('close', () => { if (!response.writableFinished) outgoing.destroy(); });
  if (method !== 'POST') return outgoing.end();

  let size = 0;
  const limit = new Transform({
    transform(chunk, encoding, done) {
      size += chunk.length;
      if (size > maxBody) {
        fail(response, 413, 'Request is too large.');
        return done(new Error('Request limit exceeded'));
      }
      done(null, chunk);
    }
  });
  request.pipe(limit).pipe(outgoing);
  limit.on('error', () => { request.unpipe(limit); request.resume(); outgoing.destroy(); });
  request.on('error', () => outgoing.destroy());
});

function endSocket(socket, status) {
  socket.end('HTTP/1.1 ' + status + ' ' + STATUS_CODES[status] + '\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
}

server.on('upgrade', (request, client, head) => {
  const target = requestTarget(request);
  if (!target || !/^\/api\/room\/[a-f0-9]{32}$/.test(target.pathname) ||
      request.method !== 'GET' || request.headers.upgrade?.toLowerCase() !== 'websocket' ||
      request.headers.origin !== publicOrigin.origin) return endSocket(client, 403);

  const outgoing = localRequest(target, { headers: forwardHeaders(request, target, true) });
  outgoing.setTimeout(15000, () => outgoing.destroy());
  outgoing.on('error', () => { if (!client.destroyed) endSocket(client, 502); });
  client.on('error', () => outgoing.destroy());
  client.once('close', () => outgoing.destroy());
  outgoing.on('response', response => { response.resume(); endSocket(client, response.statusCode); });
  outgoing.on('upgrade', (response, room, roomHead) => {
    const reply = ['HTTP/1.1 101 Switching Protocols', 'Connection: Upgrade', 'Upgrade: websocket'];
    for (const name of ['sec-websocket-accept', 'sec-websocket-protocol']) {
      if (response.headers[name]) reply.push(name + ': ' + response.headers[name]);
    }
    client.write(reply.join('\r\n') + '\r\n\r\n');
    if (roomHead.length) client.write(roomHead);
    if (head.length) room.write(head);
    room.setTimeout(0);
    client.on('error', () => room.destroy());
    room.on('error', () => client.destroy());
    client.once('close', () => room.destroy());
    room.once('close', () => client.destroy());
    client.pipe(room).pipe(client);
  });
  outgoing.end();
});

server.listen(Number(process.env.PORT || 8080), '0.0.0.0');

process.once('SIGTERM', () => { server.close(); void mf.dispose().finally(() => process.exit()); });
