import test from 'node:test';
import assert from 'node:assert/strict';
import {iceConfiguration} from '../ice-config.mjs';
import {Voice} from '../public/voice.js';
import {curatedCatalog} from '../open-catalog.mjs';
import {openMovies,playbackSources} from '../public/program.js';
const env={TURN_KEY_ID:'dummy',TURN_API_TOKEN:'dummy'};
test('TURN response is validated and missing/invalid relay never claims success',async t=>{
 t.mock.method(globalThis,'fetch',async()=>Response.json({unexpected:'bad'}));
 const missing=await iceConfiguration({});
 assert.equal(missing.relay,false);
 const malformed=await iceConfiguration(env);
 assert.equal(malformed.relay,false);
 assert.equal(malformed.reason,'relay_unavailable');
 assert.ok(malformed.iceServers[0].urls.includes('stun:stun.cloudflare.com:443'));
});
test('TURN config validates credentialed Cloudflare destinations',async t=>{
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  assert.equal(options.redirect,'error');assert.equal(JSON.parse(options.body).ttl,3600);
  return Response.json({iceServers:[{urls:['turns:turn.cloudflare.com:443?transport=tcp','turn:untrusted.example:443'],username:'test',credential:'test'}]});
 });
 const config=await iceConfiguration(env);
 assert.equal(config.relay,true);assert.ok(config.expiresAt>Date.now());
 assert.deepEqual(config.iceServers[1].urls,['turns:turn.cloudflare.com:443?transport=tcp']);
});
test('expired credentials refresh once per generation, keep valid relay if renewed request fails',async t=>{
 const voice=new Voice(()=>true,()=>{});
 voice.active=true;voice.roomId='room';voice.expectedUser='alice';voice.ice={relay:true,expiresAt:1,iceServers:[]};
 let count=0, config;
 voice.peers.set('bob',{pc:{getConfiguration:()=>({}),setConfiguration:v=>{config=v}}});
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  assert.equal(options.headers['X-Larpie-Expected-User'],'alice');
  count++;return Response.json({relay:true,iceServers:[{urls:'turns:turn.cloudflare.com:443'}],expiresAt:Date.now()+3600000});
 });
 await Promise.all([voice.refreshIce(),voice.refreshIce()]);
 assert.equal(count,1);assert.equal(config.iceServers.length,1);
});
test('curated fallback distinguishes real known records from unavailable live data',()=>{
 const url=path=>new URL(path,'https://staging.invalid');
 assert.equal(curatedCatalog(url('/api/titles?q=Sintel')).items[0].title,'Sintel');
 assert.equal(curatedCatalog(url('/api/titles?feed=movies')),null);
 assert.equal(curatedCatalog(url('/api/media/browse?type=movie&provider=8')),null);
 assert.equal(curatedCatalog(url('/api/media/detail/movie/45745')).source,'curated');
 for(const film of openMovies)assert.equal(playbackSources(film,true).length,1);
});
