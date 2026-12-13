import test from 'node:test';
import assert from 'node:assert/strict';
import { playbackStatus } from '../public/availability.js';
import { playbackSources } from '../public/program.js';

test('a title ID and lookup URL alone convey no playback rights', () => {
  const item = { type:'tv', id:'95396', watchLink:'https://www.themoviedb.org/tv/95396/watch' };
  assert.equal(playbackStatus(item).kind,'catalog');
  assert.equal(playbackStatus({...item, providers:[{name:'Service'}]}).kind,'provider');
  assert.equal(playbackStatus({...item, releaseDate:'2099-01-01'}).kind,'upcoming');
  assert.equal(playbackStatus({...item, id:'60572', episode:[1,2]}).kind,'direct');
  assert.notEqual(playbackStatus({...item, id:'60572', episode:[2,2]}).kind,'direct');
});
test('only the same cut of Big Buck Bunny is offered during synchronized playback',()=>{
  const film = {type:'movie',id:'tt1254207'};
  assert.equal(playbackStatus(film).kind,'direct');
  assert.equal(playbackSources(film,false).length,3);
  assert.deepEqual(playbackSources(film,true),playbackSources(film,false).slice(0,1));
});
