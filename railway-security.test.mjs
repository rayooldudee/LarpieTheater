import test from 'node:test';
import assert from 'node:assert/strict';
import { request as httpRequest } from 'node:http';
process.env.RAILWAY_PUBLIC_DOMAIN = 'old-larpie-test.up.railway.app';
process.env.LARPIE_PUBLIC_DOMAIN = 'larpie-test.up.railway.app';
const { target, headers, browserHeaders, requestProblem, server } = await import('./railway.mjs');
const host = process.env.LARPIE_PUBLIC_DOMAIN;
const request = (url = '/', method = 'GET', extra = {}) => ({url,method,headers:{host,...extra}});
test('gateway cannot select another upstream or accept another Host',()=>{
  for (const path of ['//attacker.example/x','/\\attacker.example/x','https://attacker.example/']) assert.equal(target(request(path)),null);
  assert.equal(target(request('/', 'GET', {host:'attacker.example'})),null);
  assert.equal(target(request('/api/auth/session')).origin,'https://larpietheater.alrybfj47.workers.dev');
});
test('malformed request target does not crash the server',()=>{
  assert.doesNotThrow(()=>target(request('/\\[invalid')));
  assert.equal(target(request('/\\[invalid')),null);
});
test('cross-origin writes are rejected and same-origin writes accepted',()=>{
  assert.equal(requestProblem(request('/api/auth/login','POST',{origin:'https://attacker.example'}))[0],403);
  assert.equal(requestProblem(request('/api/auth/login','POST',{origin:'https://'+host})),null);
});
test('credential requests have a 4KB bound',()=>{
  assert.equal(requestProblem(request('/api/auth/login','POST',{origin:'https://'+host,'content-length':'4097'}))[0],413);
  assert.equal(requestProblem(request('/api/auth/login','POST',{origin:'https://'+host,'content-length':'4096'})),null);
});
test('unexpected bodies and unsupported methods rejected',()=>{
  assert.equal(requestProblem(request('/','GET',{'transfer-encoding':'chunked'}))[0],400);
  assert.equal(requestProblem(request('/','HEAD',{'content-length':'1'}))[0],400);
  assert.equal(requestProblem(request('/','TRACE'))[0],405);
});
test('browser security metadata survives while spoofed internal headers do not',()=>{
  const h=headers(request('/','GET',{'sec-fetch-site':'cross-site','authorization':'secret','x-larpie-user':'admin','cf-connecting-ip':'spoof','origin':'https://'+host}));
  assert.equal(h['sec-fetch-site'],'cross-site');
  assert.equal(h.origin,'https://larpietheater.alrybfj47.workers.dev');
  for (const key of ['authorization','x-larpie-user','cf-connecting-ip']) assert.equal(h[key],undefined);
});
test('API and cookie responses cannot be publicly cached',()=>{
  const h=browserHeaders({'cache-control':'public,max-age=3600','cdn-cache-control':'public'},true);
  assert.equal(h['cache-control'],'private, no-store');
  assert.equal(h['cdn-cache-control'],undefined);
  assert.equal(browserHeaders({'set-cookie':['__Host-larpie=token; Secure; HttpOnly']})['cache-control'],'private, no-store');
});
test('response headers protect framing and content sniffing and strip hop headers',()=>{
  const h=browserHeaders({connection:'x-private','x-private':'hidden','alt-svc':'h3'});
  assert.equal(h['x-private'],undefined);
  assert.equal(h['alt-svc'],undefined);
  assert.equal(h['x-frame-options'],'DENY');
  assert.equal(h['x-content-type-options'],'nosniff');
});
test('live HTTP handler rejects malformed and cross-origin traffic before upstream',async()=>{
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  try {
    const send = (method, headers) => new Promise((resolve,reject)=>{
      const req=httpRequest({hostname:'127.0.0.1',port:server.address().port,path:'/api/auth/login',method,headers},res=>{res.resume();res.on('end',()=>resolve(res.statusCode));});
      req.on('error',reject);req.end();
    });
    assert.equal(await send('GET',{host:'wrong.example'}),400);
    assert.equal(await send('POST',{host,origin:'https://attacker.example'}),403);
  } finally {await new Promise(resolve=>server.close(resolve));}
});

test('explicit configured domain wins over old Railway-generated hostname',()=>{
  assert.equal(target(request('/'))?.origin,'https://larpietheater.alrybfj47.workers.dev');
  assert.equal(target(request('/', 'GET', {host:process.env.RAILWAY_PUBLIC_DOMAIN})),null);
});
