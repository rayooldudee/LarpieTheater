import test from 'node:test';
import assert from 'node:assert/strict';
import {rankSpotlight} from '../spotlight-ranking.mjs';
import {spotlightDwell} from '../public/ui/spotlight-timing.js';
const today='2026-12-13';
const item=(id,type,extra={})=>({id,media_type:type,title:'Title '+id,release_date:today,backdrop_path:'/x.jpg',vote_average:7,vote_count:500,popularity:50,...extra});
test('popular overlapping titles rank ahead of weak recent titles; preserve mix and eligibility',()=>{
 const movie=Array.from({length:14},(_,i)=>item(i+1,'movie'));
 const tv=Array.from({length:9},(_,i)=>item(i+101,'tv'));
 const weekly=[item(9,'movie',{popularity:450,vote_count:3000}),item(105,'tv'),item(999,'movie',{release_date:'2027-01-01'}),item(998,'movie',{adult:true}),item(997,'movie',{backdrop_path:null})];
 const picks=rankSpotlight({movie,tv,weekly},today);
 assert.equal(picks.length,10);assert.equal(picks[0].entry.id,9);
 assert.equal(new Set(picks.map(x=>x.key)).size,10);
 assert.ok(picks.filter(x=>x.type==='movie').length>=3);
 assert.ok(picks.filter(x=>x.type==='tv').length>=3);
 assert.ok(picks.every(x=>x.entry.id<997));
});
test('no invented titles when only one feed is available',()=>assert.equal(rankSpotlight({weekly:[item(1,'movie')]},today).length,1));
test('dwell grows with synopsis but stays bounded',()=>{
 assert.equal(spotlightDwell({overview:''}),9500);
 assert.ok(spotlightDwell({overview:'word '.repeat(40)})>9500);
 assert.equal(spotlightDwell({overview:'word '.repeat(100)}),18000);
});
