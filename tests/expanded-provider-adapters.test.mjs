import test from 'node:test';
import assert from 'node:assert/strict';
import { createProviderRegistry, providerSources, embedOrigins } from '../public/provider-sources.js';

const tv = {type:'tv',id:'123',episode:[2,3]};
const movie = {type:'movie',id:'456'};
const ids = ['vidsrc','vidsrc2','vidsrc-ir','superembed','embedwave','2embed','2embed-skin','vidspark'];
const agreements = ids.map(providerId => ({providerId,authorization:'Synthetic fixture only'}));

test('new movie and television adapters construct fixed-origin URLs when authorized', () => {
  const r = createProviderRegistry([],agreements);
  const tvSources = r.providerSources(tv);
  const movieSources = r.providerSources(movie);
  assert.deepEqual(tvSources.map(s=>s.id),ids);
  assert.deepEqual(movieSources.map(s=>s.id),ids);
  const tvUrls = tvSources.map(s=>r.providerUrl(s).href);
  assert.deepEqual(tvUrls,[
    'https://vidsrc.sh/embed/tv/123/2/3',
    'https://vidsrc2.ru/embed/tv/123/2/3',
    'https://vidsrc.ir/embed/tv/123/2/3',
    'https://multiembed.mov/?video_id=123&tmdb=1&s=2&e=3',
    'https://embedwave.cc/embed/tv/123/2/3',
    'https://www.2embed.cc/embedtv/123&s=2&e=3',
    'https://www.2embed.skin/embedtv/123&s=2&e=3',
    'https://vidspark.to/tv/123/2/3?theme=0278fd'
  ]);
  assert.deepEqual(movieSources.map(s=>r.providerUrl(s).href),[
    'https://vidsrc.sh/embed/movie/456',
    'https://vidsrc2.ru/embed/movie/456',
    'https://vidsrc.ir/embed/movie/456',
    'https://multiembed.mov/?video_id=456&tmdb=1',
    'https://embedwave.cc/embed/movie/456',
    'https://www.2embed.cc/embed/456',
    'https://www.2embed.skin/embed/456',
    'https://vidspark.to/movie/456?theme=0278fd'
  ]);
  assert.equal(r.providerUrl(tvSources.at(-1),{resume:23.9}).searchParams.get('startAt'),'23');
  assert.deepEqual(r.providerSources({...tv,id:'https://evil.example'}),[]);
  assert.throws(()=>r.providerUrl({...tvSources[0]}),/authorized/);
});

test('VidLink anime requires a valid matching MAL mapping and agreement', () => {
  const r = createProviderRegistry([],[{providerId:'vidlink-anime',authorization:'Synthetic fixture only'}]);
  const animePlayback={tmdbId:'123',tmdbType:'tv',season:2,sourceEpisode:3,anilistId:789,malId:321,episode:15};
  const item={...tv,animePlayback};
  assert.deepEqual(r.providerAudioModes(item),['sub','dub']);
  for(const mode of ['sub','dub']) {
    const [source]=r.providerSources(item,mode);
    assert.equal(r.providerUrl(source).href,'https://vidlink.pro/anime/321/15/'+mode+'?fallback=true');
  }
  assert.deepEqual(r.providerSources({...item,animePlayback:{...animePlayback,malId:null}},'sub'),[]);
  assert.deepEqual(r.providerSources({...item,episode:[2,4]},'sub'),[]);
  const exact=createProviderRegistry([{key:'tv:123:2:3',providerId:'vidlink-anime',mode:'sub',authorization:'Synthetic fixture only',anilistId:789,malId:321,animeEpisode:15}]);
  assert.equal(exact.providerSources(item,'sub').length,1);
  assert.deepEqual(exact.providerSources({...item,animePlayback:{...animePlayback,malId:999}},'sub'),[]);
});

test('new candidates do not silently expand production permissions', () => {
  assert.deepEqual(providerSources(tv).map(s=>s.id),['viduki','vidy','vidfast','vidlink','vidrock','vidzee','viduki-multi','xpass']);
  for(const origin of ['https://vidsrc.sh','https://vidsrc2.ru','https://vidsrc.ir','https://multiembed.mov','https://embedwave.cc','https://www.2embed.cc','https://www.2embed.skin','https://vidspark.to']) assert.ok(!embedOrigins.includes(origin));
  const r=createProviderRegistry();
  assert.deepEqual(r.providerSources(tv),[]);
});
