import test from 'node:test';
import assert from 'node:assert/strict';
import {activeSpotlightEvents,eventSpotlightEntry,combineSpotlight} from '../spotlight-events.mjs';
const movie={id:1,title:'Avengers: Doomsday',release_date:'2026-12-16',backdrop_path:'/still.jpg',vote_average:9};
test('Dunesday is a temporary exception, not a permanent relaxation',()=>{
 assert.equal(activeSpotlightEvents('2026-12-10').length,0);
 assert.equal(activeSpotlightEvents('2026-12-13').length,2);
 assert.equal(activeSpotlightEvents('2026-12-26').length,0);
 const entry=eventSpotlightEntry(movie.title,[movie],'2026-12-13');
 assert.equal(entry.release_date,'2026-12-18');
 assert.equal(entry.feature,'Coming December 18');
 assert.equal(eventSpotlightEntry(movie.title,[movie],'2026-12-18').feature,'Opening week');
 assert.equal(eventSpotlightEntry(movie.title,[movie],'2026-12-26'),null);
 assert.equal(eventSpotlightEntry(movie.title,[{...movie,title:'Different film'}],'2026-12-13'),null);
});
test('two event picks precede regular picks, no duplicates, ten slots maximum',()=>{
 const events=[{type:'movie',id:'1'},{type:'movie',id:'2'}];
 const regular=Array.from({length:12},(_,i)=>({type:'movie',id:String(i+1)}));
 const result=combineSpotlight(events,regular);
 assert.equal(result.length,10);assert.deepEqual(result.slice(0,2),events);
 assert.equal(new Set(result.map(x=>x.id)).size,10);
});
