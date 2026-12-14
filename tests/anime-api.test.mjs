import test from 'node:test';
import assert from 'node:assert/strict';
import {selectAnimeMapping,resolveAnimeEpisode} from '../anime.mjs';
import {providerSources,providerAudioModes,createProviderRegistry} from '../public/provider-sources.js';
const input=(id,season,episode,seasons=[])=>({type:'tv',id:String(id),season,episode,seasons});
test('Jujutsu Kaisen second season resolves without hardcoded first-season limit',()=>{
 const m=selectAnimeMapping(input(95479,2,2));assert.equal(m.anilistId,145064);assert.equal(m.episode,2);
});
test('split cours subtract the correct offset',()=>{
 const m=selectAnimeMapping(input(209867,1,29));assert.equal(m.anilistId,182255);assert.equal(m.episode,1);
 const k=selectAnimeMapping(input(207468,1,13));assert.equal(k.anilistId,178754);assert.equal(k.episode,1);
});
test('continuous anime uses cumulative TMDB season counts',()=>{
 const m=selectAnimeMapping(input(37854,2,1,[{season_number:1,episode_count:61}]));
 assert.equal(m.anilistId,21);assert.equal(m.episode,62);
 assert.equal(selectAnimeMapping(input(37854,3,1,[{season_number:1,episode_count:61}])),null);
});
test('anime films map to one AniList entry',()=>{
 const m=selectAnimeMapping({type:'movie',id:'128',season:1,episode:1});assert.equal(m.anilistId,164);
});
test('invalid or absent mappings fail without guessing',()=>{
 assert.equal(selectAnimeMapping(input(99999999,1,1)),null);
 assert.equal(selectAnimeMapping(input(95479,2,-1)),null);
});
test('MAL metadata fallback resolves identity without granting playback rights',async()=>{
 const original=globalThis.fetch;
 globalThis.fetch=async url=>{
   if(String(url).startsWith('https://api.jikan.moe/v4/anime/51009'))return Response.json({data:{mal_id:51009,title:'Jujutsu Kaisen Season 2',episodes:23}});
   throw new Error('upstream offline');
 };
 try {
   const result=await resolveAnimeEpisode(input(95479,2,2,[{season_number:2,episode_count:23}]));
   assert.deepEqual(result.metadata.sources,['MyAnimeList (Jikan)']);
   const item={id:'95479',type:'tv',episode:[2,2],language:'ja',genres:[16],animePlayback:result.mapping};
   assert.equal(result.mapping.anilistId,145064);
   const unapproved=createProviderRegistry();
   assert.deepEqual(unapproved.providerAudioModes(item),[]);
   assert.deepEqual(unapproved.providerSources(item,'dub'),[]);
   assert.deepEqual(providerAudioModes(item),['sub','dub','hsub']);
   assert.equal(providerSources(item,'dub').length,5);
   assert.equal(providerAudioModes({...item,episode:[2,3]}).length,0);
 } finally {globalThis.fetch=original;}
});
