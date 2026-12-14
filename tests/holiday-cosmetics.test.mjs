import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {profiles,profileSchema} from '../profile.mjs';
import {getCosmetics} from '../cosmetics.mjs';
import {DECORATIONS,FRAMES,EFFECTS} from '../public/holiday-catalog.mjs';
import {friends} from '../friends.mjs';
import {readFileSync} from 'node:fs';
function setup(){
 const db=new DatabaseSync(':memory:');db.exec('CREATE TABLE users(name TEXT PRIMARY KEY);'+profileSchema);
 db.exec("INSERT INTO users VALUES ('alice'),('bobby'); INSERT INTO profiles VALUES ('alice','Alice','legacy',0,NULL,NULL,'es',42),('bobby','Bobby','',1,NULL,NULL,'',44)");
 const sql={exec(q,...args){let stmt=db.prepare(q);let rows=stmt.columns().length?stmt.all(...args):(stmt.run(...args),[]);return {toArray:()=>rows}}};
 const request=(action,body,viewer='alice')=>profiles(sql,new Request('https://accounts/profile/'+action,body===undefined?{}:{method:'POST',body:JSON.stringify(body)}),viewer);
 return {db,sql,request};
}
test('24 distinct free original vector atlas designs and known choices',()=>{
 assert.equal(DECORATIONS.length,24);assert.equal(new Set(DECORATIONS.map(d=>d.id)).size,24);
 assert.equal((readFileSync(new URL('../public/brand/holiday-cosmetics.svg',import.meta.url),'utf8').match(/<svg x=/g)||[]).length,24);
 assert.ok(FRAMES.length>1&&EFFECTS.length>1);
});
test('legacy accounts migrate lazily once without replacing profile; selection/off and none persist',async()=>{
 const {db,sql,request}=setup();try{
  let a=getCosmetics(sql,'alice');assert.ok(DECORATIONS.some(d=>d.id===a.avatarDecoration));assert.deepEqual(getCosmetics(sql,'alice'),a);
  assert.equal((await request('cosmetics',{avatarDecoration:'aurora',avatarFrame:'gold',profileEffect:'frost',holidayDecorEnabled:false})).status,200);
  a=(await (await request('view/alice')).json()).profile;
  assert.equal(a.avatarDecoration,'aurora');assert.equal(a.holidayDecorEnabled,false);assert.equal(a.avatarFrame,'gold');assert.equal(a.bio,'legacy');assert.equal(a.public,false);assert.equal(a.subtitles,'es');
  await request('settings',{display:'Alice updated'});assert.equal(getCosmetics(sql,'alice').avatarDecoration,'aurora');
  await request('cosmetics',{avatarDecoration:'none',holidayDecorEnabled:true});assert.equal(getCosmetics(sql,'alice').avatarDecoration,'none');
  assert.equal(getCosmetics(sql,'alice').holidayDecorEnabled,true);
 }finally{db.close()}
});
test('invalid values rejected, private profile stays hidden and authenticated social identity gets only cosmetics',async()=>{
 const {db,sql,request}=setup();try{
  const before=getCosmetics(sql,'alice');
  for(const bad of [{avatarDecoration:'../secret'},{avatarFrame:42},{profileEffect:'<script>'},{holidayDecorEnabled:'false'}]){
   assert.equal((await request('cosmetics',bad)).status,400);assert.deepEqual(getCosmetics(sql,'alice'),before);
  }
  assert.equal((await request('cosmetics',{avatarDecoration:'lights'},null)).status,401);
  assert.equal((await request('view/alice',undefined,'bobby')).status,404);
  const response=await friends({sql},new Request('https://accounts/friends/people?names=alice'),'bobby');
  const person=(await response.json()).people[0];assert.equal(person.avatar,null);assert.equal(person.display,'alice');assert.equal(person.avatarDecoration,before.avatarDecoration);assert.equal(person.bio,undefined);
 }finally{db.close()}
});
