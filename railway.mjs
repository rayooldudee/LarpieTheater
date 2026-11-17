import { createServer, STATUS_CODES } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { pipeline, Transform } from 'node:stream';

const origin = new URL('https://larpietheater.alrybfj47.workers.dev');
const host = process.env.RAILWAY_PUBLIC_DOMAIN;
if (!host || !/^[a-z0-9.-]+$/i.test(host)) throw new Error('Missing Railway public domain');
const publicOrigin = new URL('https://' + host);
const hop = new Set(['connection','keep-alive','proxy-authenticate','proxy-authorization','te','trailer','transfer-encoding','upgrade']);
const allowed = ['accept','accept-language','content-type','content-length','cookie','range','if-range','if-none-match','if-modified-since','user-agent'];
const maxBody = 2 * 1024 * 1024;
function target(req) {
  if (req.headers.host?.toLowerCase() !== publicOrigin.host || !req.url?.startsWith('/') || req.url.startsWith('//') || req.url.length > 8192) return null;
  const url = new URL(req.url, origin);
  return url.origin === origin.origin ? url : null;
}
function headers(req, ws = false) {
  const result = {};
  for (const key of allowed) if (req.headers[key] !== undefined) result[key] = req.headers[key];
  if (req.headers.origin) result.origin = origin.origin;
  if (ws) {
    for (const key of ['sec-websocket-key','sec-websocket-version','sec-websocket-protocol']) if (req.headers[key]) result[key] = req.headers[key];
    result.connection = 'Upgrade'; result.upgrade = 'websocket';
  }
  return result;
}
function browserHeaders(input) {
  const result = {...input};
  for (const key of (result.connection || '').split(',')) delete result[key.trim().toLowerCase()];
  for (const key of hop) delete result[key];
  if (result.location?.startsWith(origin.origin + '/')) result.location = publicOrigin.origin + result.location.slice(origin.origin.length);
  if (typeof result['content-security-policy'] === 'string') result['content-security-policy'] = result['content-security-policy'].replaceAll('wss://' + origin.host, 'wss://' + publicOrigin.host).replaceAll(origin.origin, publicOrigin.origin);
  if (Array.isArray(result['set-cookie'])) result['set-cookie'] = result['set-cookie'].map(cookie => cookie.replace(/;\s*Domain=\.?larpietheater\.alrybfj47\.workers\.dev/ig, ''));
  delete result['alt-svc'];
  return result;
}
function fail(res, status, message) {
  if (res.destroyed || res.writableEnded) return;
  if (res.headersSent) return res.destroy();
  res.writeHead(status, {'content-type':'application/json', 'cache-control':'no-store'});
  res.end(JSON.stringify({error:message}));
}
const server = createServer({requestTimeout:30000,headersTimeout:15000}, (req,res) => {
  const url = target(req);
  if (!url) return fail(res,400,'Invalid site address.');
  if (!['GET','HEAD','POST'].includes(req.method)) return fail(res,405,'Method unavailable.');
  if (req.method === 'POST' && req.headers.origin !== publicOrigin.origin) return fail(res,403,'Invalid request origin.');
  if (Number(req.headers['content-length'] || 0) > maxBody) return fail(res,413,'Request too large.');
  const outgoing = httpsRequest(url, {method:req.method,headers:headers(req)}, incoming => {
    res.writeHead(incoming.statusCode, browserHeaders(incoming.headers));
    pipeline(incoming,res,()=>{});
  });
  outgoing.setTimeout(25000,()=>outgoing.destroy());
  outgoing.on('error',()=>fail(res,502,'Larpie is temporarily unavailable.'));
  res.on('close',()=>{if (!res.writableFinished) outgoing.destroy();});
  let bytes=0;
  const limit = new Transform({transform(chunk,encoding,done) {
    bytes += chunk.length;
    if (bytes > maxBody) {fail(res,413,'Request too large.');done(new Error('Body limit'));} else done(null,chunk);
  }});
  limit.on('error',()=>{req.unpipe(limit);req.resume();outgoing.destroy();});
  req.on('error',()=>outgoing.destroy());
  req.pipe(limit).pipe(outgoing);
});
function end(socket,status) { socket.end('HTTP/1.1 '+status+' '+STATUS_CODES[status]+'\r\nConnection: close\r\nContent-Length: 0\r\n\r\n'); }
server.on('upgrade',(req,client,head)=>{
  const url=target(req);
  if (!url || !/^\/api\/room\/[a-f0-9]{32}$/.test(url.pathname) || req.headers.origin !== publicOrigin.origin || req.headers.upgrade?.toLowerCase() !== 'websocket') return end(client,403);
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
server.listen(Number(process.env.PORT || 8080),'0.0.0.0');
process.once('SIGTERM',()=>{server.close();setTimeout(()=>process.exit(),1000).unref();});
