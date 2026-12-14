import { createServer, STATUS_CODES } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { pipeline, Transform } from 'node:stream';
import { fileURLToPath } from 'node:url';

const origin = new URL('https://larpietheater.alrybfj47.workers.dev');
// Explicit hostname takes precedence over a stale platform-generated value after a domain rename.
const host = process.env.LARPIE_PUBLIC_DOMAIN || process.env.RAILWAY_PUBLIC_DOMAIN;
if (!host || !/^[a-z0-9.-]+$/i.test(host)) throw new Error('Missing Railway public domain');
const publicOrigin = new URL('https://' + host);
const hop = new Set(['connection','keep-alive','proxy-authenticate','proxy-authorization','te','trailer','transfer-encoding','upgrade']);
const allowed = ['accept','accept-language','content-type','content-length','cookie','range','if-range','if-none-match','if-modified-since','user-agent','sec-fetch-site','sec-fetch-mode','sec-fetch-dest'];
const maxBody = 2 * 1024 * 1024;
export function target(req) {
  if (req.headers.host?.toLowerCase() !== publicOrigin.host || !req.url?.startsWith('/') || req.url.startsWith('//') || req.url.length > 8192) return null;
  try {
    const url = new URL(req.url, origin);
    return url.origin === origin.origin && !url.username && !url.password ? url : null;
  } catch { return null; }
}
export function headers(req, ws = false) {
  const result = {};
  for (const key of allowed) if (req.headers[key] !== undefined) result[key] = req.headers[key];
  if (req.headers.origin) result.origin = origin.origin;
  if (ws) {
    for (const key of ['sec-websocket-key','sec-websocket-version','sec-websocket-protocol']) if (req.headers[key]) result[key] = req.headers[key];
    result.connection = 'Upgrade'; result.upgrade = 'websocket';
  }
  return result;
}
export function browserHeaders(input, api = false) {
  const result = {...input};
  for (const key of (result.connection || '').split(',')) delete result[key.trim().toLowerCase()];
  for (const key of hop) delete result[key];
  if (result.location?.startsWith(origin.origin + '/')) result.location = publicOrigin.origin + result.location.slice(origin.origin.length);
  if (typeof result['content-security-policy'] === 'string') result['content-security-policy'] = result['content-security-policy'].replaceAll('wss://' + origin.host, 'wss://' + publicOrigin.host).replaceAll(origin.origin, publicOrigin.origin);
  if (Array.isArray(result['set-cookie'])) result['set-cookie'] = result['set-cookie'].map(cookie => cookie.replace(/;\s*Domain=\.?larpietheater\.alrybfj47\.workers\.dev/ig, ''));
  delete result['alt-svc'];
  result['x-content-type-options'] = 'nosniff';
  result['referrer-policy'] = 'no-referrer';
  result['strict-transport-security'] = 'max-age=31536000';
  result['x-frame-options'] = 'DENY';
  result['permissions-policy'] = 'microphone=(self), camera=(), geolocation=()';
  if (api || result['set-cookie']) {
    result['cache-control'] = 'private, no-store';
    delete result['cdn-cache-control'];
    delete result['surrogate-control'];
  }
  return result;
}
function fail(res, status, message) {
  if (res.destroyed || res.writableEnded) return;
  if (res.headersSent) return res.destroy();
  res.writeHead(status, browserHeaders({'content-type':'application/json'}, true));
  res.end(JSON.stringify({error:message}));
}
export function requestProblem(req) {
  if (!['GET','HEAD','POST'].includes(req.method)) return [405,'Method unavailable.'];
  if (req.method === 'POST' && req.headers.origin !== publicOrigin.origin) return [403,'Invalid request origin.'];
  if (req.method !== 'POST' && (Number(req.headers['content-length'] || 0) !== 0 || req.headers['transfer-encoding'])) return [400,'Unexpected request body.'];
  const length = Number(req.headers['content-length'] || 0);
  if (!Number.isSafeInteger(length) || length < 0) return [400,'Invalid request length.'];
  const limit = /^\/api\/auth\/(?:signup|login|password)$/.test(new URL(req.url, publicOrigin).pathname) ? 4096 : maxBody;
  if (length > limit) return [413,'Request too large.'];
  return null;
}
export const server = createServer({requestTimeout:30000,headersTimeout:15000,maxHeaderSize:16384}, (req,res) => {
  const url = target(req);
  if (!url) return fail(res,400,'Invalid site address.');
  const problem = requestProblem(req);
  if (problem) return fail(res,...problem);
  const bodyLimit = /^\/api\/auth\/(?:signup|login|password)$/.test(url.pathname) ? 4096 : maxBody;
  const outgoing = httpsRequest(url, {method:req.method,headers:headers(req)}, incoming => {
    clearTimeout(deadline);
    incoming.on('error',()=>res.destroy());
    res.writeHead(incoming.statusCode, browserHeaders(incoming.headers, url.pathname.startsWith('/api/')));
    pipeline(incoming,res,()=>{});
  });
  outgoing.setTimeout(25000,()=>outgoing.destroy());
  const deadline = setTimeout(()=>outgoing.destroy(),30000);
  deadline.unref();
  res.once('close',()=>clearTimeout(deadline));
  res.once('finish',()=>clearTimeout(deadline));
  outgoing.on('error',()=>fail(res,502,'Larpie is temporarily unavailable.'));
  res.on('close',()=>{if (!res.writableFinished) outgoing.destroy();});
  let bytes=0;
  const limit = new Transform({transform(chunk,encoding,done) {
    bytes += chunk.length;
    if (bytes > bodyLimit) {fail(res,413,'Request too large.');done(new Error('Body limit'));} else done(null,chunk);
  }});
  limit.on('error',()=>{req.unpipe(limit);req.resume();outgoing.destroy();});
  req.on('error',()=>outgoing.destroy());
  req.pipe(limit).pipe(outgoing);
});
function end(socket,status) { socket.end('HTTP/1.1 '+status+' '+STATUS_CODES[status]+'\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'); }
server.on('upgrade',(req,client,head)=>{
  const url=target(req);
  if (!url || req.method !== 'GET' || !/^\/api\/room\/[a-f0-9]{32}$/.test(url.pathname) || req.headers.origin !== publicOrigin.origin || req.headers.upgrade?.toLowerCase() !== 'websocket') return end(client,403);
  const outgoing=httpsRequest(url,{headers:headers(req,true)});
  outgoing.setTimeout(15000,()=>outgoing.destroy());
  outgoing.on('error',()=>{if(!client.destroyed)end(client,502);});
  outgoing.on('response',res=>{res.resume();end(client,res.statusCode);});
  outgoing.on('upgrade',(res,room,roomHead)=>{
    const response=['HTTP/1.1 101 Switching Protocols','Connection: Upgrade','Upgrade: websocket'];
    for(const key of ['sec-websocket-accept','sec-websocket-protocol']) if(res.headers[key])response.push(key+': '+res.headers[key]);
    client.write(response.join('\r\n')+'\r\n\r\n');
    if(roomHead.length)client.write(roomHead);
    if(head.length)room.write(head);
    room.setTimeout(0);
    client.on('error',()=>room.destroy());room.on('error',()=>client.destroy());
    client.once('close',()=>room.destroy());room.once('close',()=>client.destroy());
    client.pipe(room).pipe(client);
  });
  client.on('error',()=>outgoing.destroy());client.once('close',()=>outgoing.destroy());outgoing.end();
});
server.maxHeadersCount = 64;
server.maxRequestsPerSocket = 1000;
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  server.listen(Number(process.env.PORT || 8080),'0.0.0.0');
  process.once('SIGTERM',()=>{server.close();setTimeout(()=>process.exit(),1000).unref();});
}

