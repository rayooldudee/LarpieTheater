import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {combineCaptionCues,episodeRuntimeSummary,releaseRows,validCalendarDate} from '../public/viewing-math.mjs';
import {plotTerms} from '../discovery-tools.mjs';
import {subtitleRequest} from '../subtitle-tools.mjs';
import {profileSchema,profiles} from '../profile.mjs';
const request=(body)=>new Request('https://local.test/api/tools/subtitles',{method:'POST',body:JSON.stringify(body)});
test('dual-language captions preserve each offset, overlap and cue boundaries',()=>{
 assert.deepEqual(combineCaptionCues([{cues:[{start:1,end:4,text:'One'}],offset:-1},{cues:[{start:1,end:3,text:'Dos'}],offset:0}]),[
 {start:0,end:1,text:'One'},{start:1,end:3,text:'One\nDos'}]);
});
test('overlapping malformed cues are rejected rather than freezing playback',()=>{assert.throws(()=>combineCaptionCues([{offset:0,cues:Array.from({length:25},()=>({start:0,end:2,text:'x'}))}]),/overlapping/)});
test('episode runtime calculation excludes unaired entries and flags unknown runtime',()=>{
 const data=[{number:1,episodes:[{number:1,runtime:30,aired:true},{number:2,runtime:45,aired:true},{number:3,aired:true},{number:4,runtime:60,aired:false,date:'2027-01-01'}]}];
 assert.deepEqual(episodeRuntimeSummary(data,{item:{episode:[1,2]},position:300}),{aired:3,totalMinutes:75,unknown:1,remainingMinutes:40,remainingUnknown:1,upcoming:1});
 assert.equal(validCalendarDate('2026-02-30'),false);
 assert.equal(releaseRows([{title:'Series',type:'tv',tmdb:'2',seasonList:[{number:2,date:'2027-01-01'}]}],'2026-12-14')[0].season,2);
 assert.ok(plotTerms('a detective trapped in a time loop').includes('time loop'));
});
test('SubDL requests only fixed official endpoints with personal key in auth header, exact single file',async()=>{
 const key='mock-private-key';let calls=0;
 const search=await subtitleRequest(request({action:'search',key,type:'tv',tmdb:'42',language:'en',season:1,episode:3}),async(url,opts)=>{
   calls++;assert.match(url,/^https:\/\/api.subdl.com\/api\/v2\/subtitles\/search\?/);assert.equal(new URL(url).searchParams.get('episode'),'3');assert.equal(opts.headers.Authorization,'Bearer '+key);assert.equal(opts.redirect,'error');assert.ok(!url.includes(key));
   return Response.json({status:true,results:[{type:'tv',tmdb_id:42}],subtitles:[
    {n_id:'correct',fps:'23.976',unpack_files:[{format:'srt',season:1,episode:3,language:'en',name:'Episode 3'}]},
    {n_id:'wrong',unpack_files:[{format:'srt',season:1,episode:2,language:'en'}]},
    {n_id:'pack',unpack_files:[{format:'srt'},{format:'srt'}]}]});
 });
 assert.equal(calls,1);assert.equal(search.status,200);assert.deepEqual((await search.json()).items.map(i=>i.id),['correct']);assert.equal(search.headers.get('Cache-Control'),'private, no-store');
 const download=await subtitleRequest(request({action:'download',key,id:'correct'}),async(url)=>{assert.equal(url,'https://api.subdl.com/api/v2/subtitles/correct/download?format=file');return new Response('1\n00:00:01,000 --> 00:00:03,000\nHi')});
 assert.equal(download.status,200);assert.match((await download.json()).subtitle,/Hi/);
 assert.equal((await subtitleRequest(request({action:'download',key,id:'https://other.test/'}),()=>{throw Error('must not fetch')})).status,400);
 assert.equal((await subtitleRequest(request({action:'download',key,id:'correct'}),()=>new Response('',{status:429}))).status,429);
 assert.equal((await subtitleRequest(request({action:'download',key,id:'correct'}),()=>new Response('<html>no captions</html>'))).status,502);
});
test('journal notes, collections and provenance are private and separate from actual playback',async()=>{
 const db=new DatabaseSync(':memory:');try{
 db.exec("CREATE TABLE users(name TEXT PRIMARY KEY); INSERT INTO users VALUES ('alice'),('bob');");db.exec(profileSchema);
 const sql={exec(q,...args){const st=db.prepare(q);const rows=st.columns().length?st.all(...args):(st.run(...args),[]);return{toArray:()=>rows}}};
 const post=(route,body,user='alice')=>profiles(sql,new Request('https://accounts/profile/'+route,{method:'POST',body:JSON.stringify(body)}),user);
 const item={type:'movie',id:'42',tmdb:'42',title:'Example'};
 assert.equal((await post('library-import',{entries:[{item,state:'watched',rating:null}]})).status,200);
 assert.equal((await post('viewing-journal',{action:'note',titleKey:'movie:42',date:'2020-01-01',note:'Personal review'})).status,200);
 let a=await (await post('viewing-journal',{action:'collection',label:'My list',keys:['movie:42','movie:99','movie:42']})).json();
 assert.equal(a.notes[0].note,'Personal review');assert.deepEqual(a.lists[0].keys,['movie:42']);assert.equal(a.history.length,0);assert.equal(a.imports[0].source,'Letterboxd');
 const b=await (await post('viewing-journal',{action:'read'},'bob')).json();assert.deepEqual(b,{notes:[],lists:[],history:[],imports:[]});
 assert.equal((await post('viewing-journal',{action:'collection',id:a.lists[0].id,label:'Stolen',keys:[]},'bob')).status,404);
 assert.equal((await post('viewing-journal',{action:'read'},null)).status,401);
 assert.equal((await post('viewing-journal',{action:'note',titleKey:'movie:42',date:'2020-02-31',note:'bad'})).status,400);
 assert.equal(db.prepare('SELECT count(*) AS n FROM larp_playback').get().n,0);
 await post('entry',{item,remove:true});
 assert.equal((await post('viewing-journal',{action:'delete-note',titleKey:'movie:42'})).status,200);
 assert.equal((await (await post('viewing-journal',{action:'read'})).json()).notes.length,0);
 const profile=await (await profiles(sql,new Request('https://accounts/profile/view/alice'),'bob')).json();assert.equal(profile.notes,undefined);assert.equal(profile.history,undefined);
 }finally{db.close()}
});
