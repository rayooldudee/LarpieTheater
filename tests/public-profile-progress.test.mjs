import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {profiles,profileSchema} from '../profile.mjs';
function setup() {
 const db=new DatabaseSync(':memory:');
 db.exec('CREATE TABLE users (name TEXT PRIMARY KEY); INSERT INTO users VALUES ("alice"),("bob");'.replaceAll('"',"'"));
 db.exec(profileSchema);
 db.prepare('INSERT INTO profiles VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run('alice','Alice','',1,null,null,'es',0);
 const sql={exec(query,...args) {const stmt=db.prepare(query);const rows=stmt.columns().length?stmt.all(...args):(stmt.run(...args),[]);return {toArray:()=>rows};}};
 const item={id:'213375',tmdb:'213375',type:'tv',title:'VisionQuest',episode:[1,2],year:'2026',genres:[18]};
 const post=async data=>profiles(sql,new Request('https://accounts/profile/entry',{method:'POST',body:JSON.stringify({item,...data})}),'alice');
 const read=async viewer=>(await profiles(sql,new Request('https://accounts/profile/view/alice'),viewer)).json();
 return {db,sql,item,post,read};
}
test('public profile includes saved episode, timestamp and duration but not owner-only settings',async()=>{
 const f=setup();try {
 await f.post({playback:true,position:125,duration:2400,stamp:Date.now()});
 const data=await f.read('bob');
 assert.deepEqual(data.entries[0].item.episode,[1,2]);
 assert.equal(data.entries[0].position,125);assert.equal(data.entries[0].duration,2400);
 assert.equal(data.entries[0].state,'watching');assert.ok(data.entries[0].changed>0);
 assert.equal(data.profile.subtitles,undefined);assert.deepEqual(data.follows,[]);
 } finally{f.db.close();}
});
test('private profiles remain private',async()=>{
 const f=setup();try{
 f.db.exec("UPDATE profiles SET public=0 WHERE name='alice'");
 const res=await profiles(f.sql,new Request('https://accounts/profile/view/alice'),'bob');
 assert.equal(res.status,404);assert.equal((await f.read('alice')).profile.name,'alice');
 } finally{f.db.close();}
});
test('opening an embedded player moves want to watching without inventing playback',async t=>{
 const f=setup();let now=Date.now();t.mock.method(Date,'now',()=>now);try {
 await f.post({state:'want'});now+=10;await f.post({opened:true,stamp:now});
 const e=(await f.read('bob')).entries[0];
 assert.equal(e.state,'watching');assert.deepEqual(e.item.episode,[1,2]);assert.equal(e.position,0);assert.equal(e.duration,0);
 assert.equal(f.db.prepare('SELECT count(*) AS n FROM larp_playback').get().n,0);
 } finally{f.db.close();}
});
test('reopening does not erase an exact saved timestamp or mark completed',async()=>{
 const f=setup();try {
 await f.post({playback:true,position:900,duration:2400,stamp:Date.now()});await f.post({opened:true,stamp:Date.now()+1});
 const e=(await f.read('bob')).entries[0];assert.equal(e.position,900);assert.equal(e.duration,2400);assert.equal(e.state,'watching');
 } finally{f.db.close();}
});
test('completed titles remain in Larped and visible to visitors',async()=>{
 const f=setup();try {
 await f.post({state:'watched'});await f.post({opened:true,stamp:Date.now()+1});
 assert.equal((await f.read('bob')).entries[0].state,'watched');
 } finally{f.db.close();}
});
test('late open events cannot undo a newer explicit library change',async()=>{
 const f=setup();try {
 await f.post({state:'want'});await f.post({opened:true,stamp:Date.now()-60000});
 assert.equal((await f.read('bob')).entries[0].state,'want');
 } finally{f.db.close();}
});
test('unauthenticated writes remain rejected',async()=>{
 const f=setup();try {
 const res=await profiles(f.sql,new Request('https://accounts/profile/entry',{method:'POST',body:JSON.stringify({item:f.item,opened:true})}),null);
 assert.equal(res.status,401);assert.equal((await f.read('bob')).entries.length,0);
 } finally{f.db.close();}
});


test('visibility can be switched off and on without losing profile settings or library',async()=>{
 const f=setup();try{
  await f.post({state:'want'});
  const change=async data=>profiles(f.sql,new Request('https://accounts/profile/settings',{method:'POST',body:JSON.stringify(data)}),'alice');
  assert.equal((await change({public:false})).status,200);
  assert.equal((await profiles(f.sql,new Request('https://accounts/profile/view/alice'),'bob')).status,404);
  const owner=await f.read('alice');
  assert.equal(owner.profile.display,'Alice');assert.equal(owner.profile.subtitles,'es');assert.equal(owner.entries.length,1);
  assert.equal((await change({display:'New name'})).status,200);
  assert.equal((await f.read('alice')).profile.public,false);
  assert.equal((await change({public:'false'})).status,400);
  assert.equal((await change({public:true})).status,200);
  assert.equal((await f.read('bob')).entries.length,1);
 }finally{f.db.close();}
});
