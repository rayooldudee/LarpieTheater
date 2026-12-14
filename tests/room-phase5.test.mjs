import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { Room } from '../room.mjs';

function fixture() {
  const database = new DatabaseSync(':memory:');
  const sql = {
    exec(query,...params) {
      if (query.trim().startsWith('CREATE TABLE')) { database.exec(query); return {toArray:()=>[]}; }
      const statement = database.prepare(query);
      const result = statement.columns().length ? statement.all(...params) : (statement.run(...params),[]);
      return {toArray:()=>result};
    }
  };
  const sockets = [];
  const ctx = {storage:{sql},getWebSockets:()=>sockets};
  let sessions = ['sa','sb','sc'];
  const env = {ACCOUNTS:{getByName:()=>({fetch:async()=>Response.json(sessions)})}};
  const room = new Room(ctx,env);
  sql.exec('INSERT INTO room VALUES (1, ?)', JSON.stringify({media:null, position:0,playing:false,at:0}));
  sql.exec('INSERT INTO room_access VALUES (1, ?, ?)', 'alice','invite');
  for (const [index,name] of ['alice','bob','cara'].entries()) {
    let attachment={id:name,name,session:sessions[index],expires:Date.now()+60000,joined:index,chatAt:0,controlAt:0,frames:0,windowAt:0,voice:false};
    sockets.push({
      readyState:1, frames:[], send(raw){this.frames.push(JSON.parse(raw))},
      deserializeAttachment(){return structuredClone(attachment)},serializeAttachment(next){attachment=structuredClone(next)},
      close(code){this.readyState=3;this.code=code}
    });
  }
  return {room, sql, sockets, revoke:()=>{sessions=['sa','sb']},
    send:(index,message)=>room.webSocketMessage(sockets[index],JSON.stringify(message)) };
}
const media={type:'movie',id:'tt1254207',title:'Big Buck Bunny',episode:[]};
test('only playback host can transfer host or control synchronization; owner remains moderator',async()=>{
  const f=fixture();
  await f.send(1,{type:'playback',media,position:10,playing:true});
  assert.equal(f.room.state().media,null);
  await f.send(0,{type:'playback',media,position:10,playing:true});
  assert.equal(f.room.state().position,10);
  await f.send(1,{type:'host-transfer',target:'bob'});
  assert.equal(f.room.host().id,'alice');
  await f.send(0,{type:'host-transfer',target:'bob'});
  assert.equal(f.room.host().id,'bob');
  assert.equal(f.room.access().owner,'alice');
  await f.send(1,{type:'playback',media,position:0,playing:false});
  assert.equal(f.room.state().playing,false);
  assert.equal(f.room.state().position,0);
  f.sockets[1].close(1000);
  assert.equal(f.room.host().id,'alice');
});
test('chat reaction toggles validated existing message; counts are per-viewer; revoked participant cannot react',async()=>{
  const f=fixture();
  await f.send(0,{type:'chat',text:'Hello, room'});
  const id=f.sockets[1].frames.find(x=>x.type==='chat').id;
  await f.send(1,{type:'reaction',id,emoji:'👍'});
  const one=f.sockets[0].frames.filter(x=>x.type==='reaction').at(-1);
  const two=f.sockets[1].frames.filter(x=>x.type==='reaction').at(-1);
  assert.deepEqual(one.reactions,[{emoji:'👍',count:1,mine:0}]);
  assert.deepEqual(two.reactions,[{emoji:'👍',count:1,mine:1}]);
  await f.send(2,{type:'reaction',id,emoji:'unapproved'});
  assert.equal(f.room.reactions(id,'cara').length,1);
  f.revoke();
  await f.send(2,{type:'reaction',id,emoji:'🔥'});
  assert.equal(f.sockets[2].code,4001);
  assert.equal(f.room.reactions(id,'cara').length,1);
});
test('voice signaling is limited to members in voice; heartbeat echoes only its own sender',async()=>{
  const f=fixture();
  await f.send(0,{type:'voice',active:true,muted:true});
  await f.send(0,{type:'signal',to:'bob',signal:{candidate:{candidate:'candidate:test'}}});
  assert.ok(!f.sockets[1].frames.some(x=>x.type==='signal'));
  await f.send(1,{type:'voice',active:true,muted:true});
  await f.send(0,{type:'signal',to:'bob',signal:{candidate:{candidate:'candidate:test'}}});
  assert.equal(f.sockets[1].frames.find(x=>x.type==='signal').from,'alice');
  await f.send(1,{type:'heartbeat',nonce:123});
  assert.equal(f.sockets[1].frames.find(x=>x.type==='pong').nonce,123);
  assert.ok(!f.sockets[0].frames.some(x=>x.type==='pong'));
});


test('listed party admission checks password, active members, bans and capacity without exposing invite',async()=>{
 const f=fixture();
 const {partyHash}=await import('../party-directory.mjs');
 const headers={'X-Larpie-User':'visitor','X-Larpie-Session':'session','X-Larpie-Expires':String(Date.now()+60000)};
 const list=()=>f.room.fetch(new Request('https://room/directory'));
 const join=password=>f.room.fetch(new Request('https://room/directory-join',{method:'POST',headers,body:JSON.stringify({password})}));
 assert.equal((await list()).status,404);
 f.sql.exec('INSERT INTO party_settings VALUES (1, ?, ?, ?, ?)','private','Movie night','salt',await partyHash('film-night','salt'));
 const item=await (await list()).json();assert.deepEqual(item,{name:'Movie night',visibility:'private',count:3,capacity:8,host:'alice',owner:'alice'});
 assert.equal((await join('wrong-code')).status,403);
 assert.equal((await (await join('film-night')).json()).invite,'invite');
 f.sql.exec("UPDATE party_settings SET visibility='public'");
 assert.equal((await join('')).status,200);
 f.sql.exec("INSERT INTO bans VALUES ('visitor')");assert.equal((await join('')).status,403);
 f.sockets.forEach(s=>s.close(1000));assert.equal((await list()).status,404);assert.equal((await join('')).status,404);
});
