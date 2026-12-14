import test from 'node:test';
import assert from 'node:assert/strict';
import { createProviderRegistry, providerTitleId } from '../public/provider-sources.js';
const items = [
  {id:'30991',type:'tv',episode:[1,2],language:'ja',genres:[16]},
  {id:'30991',type:'tv',episode:[2,1]}, {id:'299534',type:'movie'}, {id:'259909',type:'tv',episode:[2,2]}
];
test('metadata and anime mappings cannot authorize a playback source without an agreement',()=>{
 const {providerSources,providerAudioModes,providerUrl,embedOrigins,parseProviderEvent}=createProviderRegistry();
 for (const item of items) {
   for (const mode of ['standard','sub','dub','hsub']) assert.deepEqual(providerSources(item, mode), []);
   assert.deepEqual(providerAudioModes(item), []);
 }
 assert.deepEqual(embedOrigins, []);
 assert.throws(() => providerUrl({origin:'https://example.com',path:'/embed'}), /authorized/);
 assert.equal(parseProviderEvent({}, { event: 'play', currentTime: 12 }), null);
});
test('catalog ID normalization stays compatible with existing routes',()=>{
  assert.equal(providerTitleId(items[0]), '30991');
  assert.equal(providerTitleId({id:'tt1254207',tmdb:'10378'}),'10378');
  assert.equal(providerTitleId({id:'javascript:'}),null);
});
