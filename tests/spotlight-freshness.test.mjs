import test from 'node:test';
import assert from 'node:assert/strict';
import { media } from '../media.mjs';

const today = new Date().toISOString().slice(0,10);
const future = '2099-01-01';
const movie = (id, title, release_date=today) => ({id,title,release_date,poster_path:'/poster.jpg',backdrop_path:'/backdrop.jpg',vote_average:8,media_type:'movie',genre_ids:[28]});
const tv = (id, name, first_air_date=today) => ({id,name,first_air_date,poster_path:'/poster.jpg',backdrop_path:'/backdrop.jpg',vote_average:8,media_type:'tv',genre_ids:[18]});

test('spotlight interleaves current film and TV and excludes future and duplicate titles', async t => {
  const calls=[];
  t.mock.method(globalThis,'fetch',async url => {
    const path=new URL(url).pathname;
    calls.push(path);
    if(path.endsWith('/discover/movie')) return Response.json({results:[movie(1,'Current film'),movie(2,'Future film',future)]});
    if(path.endsWith('/discover/tv')) return Response.json({results:[tv(3,'Current series')]});
    if(path.endsWith('/trending/all/week')) return Response.json({results:[movie(1,'Duplicate'),movie(4,'Trending film'),tv(5,'Future show',future)]});
    return Response.json({images:{logos:[],posters:[]}});
  });
  const response=await media(new URL('https://test.invalid/api/media/spotlight'), 'fixture-token');
  assert.deepEqual(new Set(response.items.map(i=>i.id)),new Set(['1','3','4']));
  assert.equal(response.items[0].id,'1');
  assert.equal(response.items.find(i=>i.id==='3').feature,'Recent TV');
  assert.ok(!calls.some(p=>p.endsWith('/tv/259909')));
});
test('spotlight uses weekly catalog when both recent discovery endpoints fail',async t=>{
  t.mock.method(globalThis,'fetch',async url=>{
    const path=new URL(url).pathname;
    if(path.includes('/discover/')) return new Response('',{status:502});
    if(path.endsWith('/trending/all/week')) return Response.json({results:[movie(42,'Weekly film')]});
    return Response.json({images:{logos:[],posters:[]}});
  });
  const data=await media(new URL('https://test.invalid/api/media/spotlight'), 'fixture-token');
  assert.equal(data.items[0].title,'Weekly film');
  assert.equal(data.items[0].feature,'Recent film');
});
test('spotlight reports a catalog failure rather than silently returning a stale title',async t=>{
  t.mock.method(globalThis,'fetch',async()=>new Response('',{status:502}));
  await assert.rejects(media(new URL('https://test.invalid/api/media/spotlight'),'fixture-token'),/Featured catalog unavailable/);
});
test('upcoming feed uses returned release dates without manually fabricated overrides',async t=>{
  const calls=[];
  t.mock.method(globalThis,'fetch',async url=>{
    calls.push(new URL(url).pathname);
    return Response.json({results:[movie(7,'Future film',future),movie(8,'Already released','2000-01-01')],total_pages:1});
  });
  const response=await media(new URL('https://test.invalid/api/media/upcoming'), 'fixture-token');
  assert.equal(response.items.length,1);
  assert.equal(response.items[0].releaseDate,future);
  assert.equal(response.items[0].score,null);
  assert.ok(calls.every(p=>!p.includes('/search/')));
});

test('daily trends do not admit old films and old TV needs an actual recent episode',async t=>{
 const recent=new Date(Date.now()-4*86400000).toISOString().slice(0,10);
 t.mock.method(globalThis,'fetch',async url=>{
  const p=new URL(url).pathname;
  if(p.endsWith('/discover/movie'))return Response.json({results:[movie(81,'Old blockbuster','2020-01-01')]});
  if(p.endsWith('/discover/tv'))return Response.json({results:[tv(82,'Old show','2021-01-01'),tv(83,'Returning series','2022-01-01')]});
  if(p.includes('/trending/'))return Response.json({results:[movie(81,'Old blockbuster','2020-01-01'),movie(84,'New movie',recent)]});
  if(p.endsWith('/tv/82'))return Response.json({last_episode_to_air:{air_date:'2021-02-01'}});
  if(p.endsWith('/tv/83'))return Response.json({last_episode_to_air:{air_date:recent}});
  return Response.json({images:{logos:[],posters:[]}});
 });
 const {items}=await media(new URL('https://test.invalid/api/media/spotlight'),'fixture-token');
 assert.deepEqual(new Set(items.map(x=>x.id)),new Set(['83','84']));
});
