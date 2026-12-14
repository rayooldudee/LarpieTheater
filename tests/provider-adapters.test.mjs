import test from 'node:test';
import assert from 'node:assert/strict';
import { createProviderRegistry } from '../public/provider-sources.js';

const item = {type:'tv', id:'123',episode:[1,2]};
const key = 'tv:123:1:2';
const authorization = 'Synthetic test fixture; no real permission or playback claim';
const approval = (providerId,mode='standard') => ({key,providerId,mode,authorization,anilistId:456,animeEpisode:2});

test('standard candidates preserve provider priority and require exact approved episodes', () => {
  const ids = ['viduki','vidy','vidfast','vidlink','vidrock','vidzee','viduki-multi','xpass'];
  const registry = createProviderRegistry(ids.map(id=>approval(id)));
  const sources = registry.providerSources(item);
  assert.deepEqual(sources.map(s=>s.id),ids);
  assert.equal(registry.embedOrigins.length,7);
  assert.deepEqual(registry.providerSources({...item,episode:[1,3]}),[]);
  assert.equal(registry.providerUrl(sources[0]).href,'https://www.viduki.net/1/tv/123/1/2?color=0278fd');
  assert.equal(registry.providerUrl(sources[2],{startPlaying:true}).searchParams.get('autoPlay'),'true');
  assert.equal(registry.providerUrl(sources[5]).pathname,'/embed/tv/123/1/2');
  assert.throws(()=>registry.providerUrl({...sources[0],origin:'https://example.com'}),/authorized/);
  assert.equal(registry.parseProviderEvent(sources[0],{event:'play'}),null);
});
test('anime backends are distinct and audio modes are independently approved',()=>{
  const ids=['megaplay-tcdn','tryembed','megaplay','novus-hd','megaplay-bcdn'];
  const registry=createProviderRegistry([...ids.map(id=>approval(id,'sub')),approval('megaplay','dub'),
    approval('novus-hsub','hsub'),approval('megaplay-hsub','hsub')]);
  assert.deepEqual(registry.providerAudioModes(item),['sub','dub','hsub']);
  const sources=registry.providerSources(item,'sub');
  assert.deepEqual(sources.map(s=>s.id),ids);
  assert.equal(registry.providerUrl(sources[0]).searchParams.get('s'),'tcdn');
  assert.equal(registry.providerUrl(sources[4]).searchParams.get('s'),'bcdn');
  assert.equal(registry.providerUrl(sources[3]).pathname,'/embed/hd-1/ani/456/2/sub');
  assert.deepEqual(registry.providerSources(item,'dub').map(s=>s.id),['megaplay']);
  assert.deepEqual(registry.providerSources(item,'hsub').map(s=>s.id),['novus-hsub','megaplay-hsub']);
  assert.deepEqual(registry.providerSources({...item,animePlayback:{anilistId:999,episode:2}},'sub'),[]);
});
test('missing authorization, unknown providers and invalid modes never enable embeds',()=>{
  const registry=createProviderRegistry([{...approval('viduki'),authorization:''},approval('unknown'),approval('viduki','dub')]);
  assert.deepEqual(registry.embedOrigins,[]);
  assert.deepEqual(registry.providerSources(item),[]);
});
