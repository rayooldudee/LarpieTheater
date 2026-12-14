import test from 'node:test';
import assert from 'node:assert/strict';
import {rankSpotlight} from '../spotlight-ranking.mjs';
import {spotlightDwell} from '../public/ui/spotlight-timing.js';
const today='2026-12-13';
const item=(id,type,extra={})=>({id,media_type:type,title:'Title '+id,...(type==='movie'?{release_date:today}:{first_air_date:today}),backdrop_path:'/x.jpg',vote_average:7,vote_count:500,popularity:50,...extra});
test('daily and weekly momentum rank eligible releases; older viral films never qualify',()=>{
 const movie=Array.from({length:14},(_,i)=>item(i+1,'movie'));
 const tv=Array.from({length:9},(_,i)=>item(i+101,'tv'));
 const old=item(999,'movie',{release_date:'2026-07-17',popularity:999999,vote_count:999999});
 const weekly=[old,item(9,'movie',{popularity:450}),item(105,'tv'),item(998,'movie',{release_date:'2027-01-01'}),item(997,'movie',{adult:true}),item(996,'movie',{backdrop_path:null})];
 const picks=rankSpotlight({movie,tv,weekly,daily:[old,item(9,'movie')]},today);
 assert.equal(picks.length,10);assert.equal(picks[0].entry.id,9);
 assert.equal(new Set(picks.map(x=>x.key)).size,10);
 assert.ok(picks.every(x=>x.entry.id<996));
});
test('an older series needs a verified episode in the past seven days',()=>{
 const old=item(1,'tv',{first_air_date:'2022-01-01'});
 assert.equal(rankSpotlight({weekly:[old]},today).length,0);
 assert.equal(rankSpotlight({tv:[{...old,last_episode_to_air:{air_date:'2026-11-15'}}]},today).length,0);
 const picks=rankSpotlight({tv:[{...old,last_episode_to_air:{air_date:'2026-12-08'}}]},today);
 assert.equal(picks[0].feature,'New episodes');
});
test('no invented titles or relaxing date limits to fill slots',()=>{
 assert.equal(rankSpotlight({weekly:[item(1,'movie')]},today).length,1);
 assert.equal(rankSpotlight({weekly:[item(2,'movie',{release_date:'2026-09-01'})]},today).length,0);
});
test('dwell grows with synopsis but stays bounded',()=>{
 assert.equal(spotlightDwell({overview:''}),5000);
 assert.ok(spotlightDwell({overview:'word '.repeat(20)})>5000);
 assert.equal(spotlightDwell({overview:'word '.repeat(100)}),7000);
});

test('seven-day hard limit applies to films, premieres and returning episodes',()=>{
 const titles=[item(1,'movie',{release_date:'2026-12-06'}),item(2,'movie',{release_date:'2026-12-05',popularity:99999}),item(3,'tv',{first_air_date:'2026-12-05'}),item(4,'tv',{first_air_date:'2020-01-01',last_episode_to_air:{air_date:'2026-12-06'}}),item(5,'tv',{first_air_date:'2020-01-01',last_episode_to_air:{air_date:'2026-12-05'}})];
 assert.deepEqual(new Set(rankSpotlight({daily:titles},today).map(x=>x.entry.id)),new Set([1,4]));
});
test('daily trending outranks weekly and discovery-only candidates',()=>{
 const picks=rankSpotlight({movie:[item(3,'movie',{popularity:99999})],weekly:[item(2,'movie')],daily:[item(1,'movie')]},today);
 assert.deepEqual(picks.map(x=>x.entry.id),[1,2,3]);
});
