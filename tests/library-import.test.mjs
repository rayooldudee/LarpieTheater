import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {parseLetterboxd,exactMovieMatch,calendarFile} from '../public/library-import.mjs';
import {profiles,profileSchema} from '../profile.mjs';
test('CSV handles quoted commas, escaped quotes, BOM, duplicates and rating conversion',()=>{
 const r=parseLetterboxd('\uFEFFDate,Name,Year,Rating\r\n2026-01-01,"Hello, ""world""",2000,4.5\r\n2026-02-01,"Hello, ""world""",2000,3\r\n2026-01-01,Other,2001,9','ratings');
 assert.deepEqual(r,{items:[{title:'Hello, "world"',year:'2000',state:'watched',rating:9}],skipped:2});
 assert.throws(()=>parseLetterboxd('Name,Year\n"bad,2020','watched'));
});
test('only unique exact movie matches are accepted',()=>{
 const row={title:'Example',year:'2020'},a={type:'movie',title:'Example',year:'2020',tmdb:'1'};
 assert.equal(exactMovieMatch(row,[a,{...a,type:'tv'}]),a);
 assert.equal(exactMovieMatch(row,[a,{...a,tmdb:'2'}]),null);
 assert.equal(exactMovieMatch(row,[{...a,year:'2021'}]),null);
});
test('calendar escapes title and uses all-day dates',()=>{
 const s=calendarFile([{item:{type:'movie',tmdb:'1',title:'Hi,\nworld'},date:'2026-12-18'}],new Date('2026-12-14T00:00Z'));
 assert.match(s,/DTSTART;VALUE=DATE:20261218/);assert.ok(s.includes('SUMMARY:Hi\\,\\nworld'));assert.ok(s.endsWith('END:VCALENDAR\r\n'));
});
test('import is additive, bounded, account-scoped, and creates no playback records',async()=>{
 const db=new DatabaseSync(':memory:');try{
 db.exec("CREATE TABLE users (name TEXT PRIMARY KEY); INSERT INTO users VALUES ('alice'),('bob');");db.exec(profileSchema);
 const sql={exec(query,...args){const s=db.prepare(query);return{toArray:()=>s.columns().length?s.all(...args):(s.run(...args),[])}}};
 // Cloudflare executes immediately; mimic that for writes.
 sql.exec=(query,...args)=>{const s=db.prepare(query);const rows=s.columns().length?s.all(...args):(s.run(...args),[]);return{toArray:()=>rows}};
 const item={type:'movie',id:'1',tmdb:'1',title:'Example',year:'2020'};
 const post=(action,body,viewer='alice')=>profiles(sql,new Request('https://accounts/profile/'+action,{method:'POST',body:JSON.stringify(body)}),viewer);
 const entry={item,state:'watched',rating:8};
 assert.deepEqual(await (await post('library-import',{entries:[entry]})).json(),{imported:1,skipped:0});
 assert.deepEqual(await (await post('library-import',{entries:[{...entry,state:'want',rating:null}]})).json(),{imported:0,skipped:1});
 assert.equal(db.prepare("SELECT state FROM larp_log WHERE name='alice'").get().state,'watched');
 assert.equal((await post('library-import',{entries:[entry]},null)).status,401);
 assert.equal(db.prepare('SELECT count(*) n FROM larp_playback').get().n,0);
 const stats=await (await post('viewing-stats',{})).json();assert.equal(stats.all.completed,0);
 await post('entry',{item,playback:true,complete:true,position:600,duration:600,stamp:Date.now()});
 const done=await (await post('viewing-stats',{})).json();assert.equal(done.all.films,1);assert.equal(done.all.runtime,600);
 assert.equal((await (await post('viewing-stats',{},'bob')).json()).all.completed,0);
 }finally{db.close()}
});
