import test from 'node:test';
import assert from 'node:assert/strict';
import {providerSources,providerAudioModes,providerUrl} from '../public/provider-sources.js';
const item={id:'30991',type:'tv',episode:[1,2],language:'ja',genres:[16]};
test('anime defaults to the five anime sources',()=>{
 const sources=providerSources(item);
 assert.deepEqual(sources.map(s=>s.id),['mega-tcdn','tryembed','mega','novus-hd','mega-bcdn']);
 assert.ok(sources.every(s=>providerUrl(s).pathname.endsWith('/1/2/sub')));
});
test('sub, dub and hardcoded subs use correct episode and mode',()=>{
 assert.deepEqual(providerAudioModes(item),['sub','dub','hsub']);
 for(const mode of providerAudioModes(item)) {
 const sources=providerSources(item,mode);
 assert.ok(sources.length);
 assert.ok(sources.every(s=>providerUrl(s).pathname.endsWith('/1/2/'+mode)));
 }
});
test('unmapped anime never falls back to movie or TV providers',()=>{
 assert.deepEqual(providerSources({...item,id:'999999'}),[]);
 assert.deepEqual(providerSources({...item,episode:[2,1]}),[]);
 assert.deepEqual(providerSources({...item,episode:[1,27]}),[]);
 assert.deepEqual(providerSources({id:'999999',type:'movie',officialOnly:true}),[]);
});
test('ordinary movie and television sources stay available',()=>{
 assert.equal(providerSources({id:'299534',type:'movie'}).length,13);
 assert.equal(providerSources({id:'259909',type:'tv',episode:[2,2]}).length,13);
 assert.deepEqual(providerSources({id:'259909',type:'tv'},'dub'),[]);
});
test('known anime mapping is recognized even without browse metadata',()=>{
 assert.ok(providerSources({id:'30991',type:'tv',episode:[1,1]}).every(s=>!s.id.startsWith('vid')));
});
