import test from 'node:test';
import assert from 'node:assert/strict';
import {libraryCounts,bingeEstimate,runtimeLabel,releaseRows,parseCaptions} from '../public/viewing-math.mjs';
import {traceMatches,traceSearch} from '../discovery-tools.mjs';
test('library counts report titles not minutes or episodes',()=>{
 assert.deepEqual(libraryCounts([{state:'watched',item:{type:'movie'},rating:8},{state:'watched',item:{type:'tv'}},{state:'want',item:{type:'tv'}}]),{films:1,series:1,watching:0,want:1,rated:1});
});
test('planner excludes specials, keeps unknown runtimes unknown',()=>{
 const show={type:'tv',runtime:40,seasonList:[{number:0,count:5},{number:1,count:10},{number:2,count:4}]};
 assert.deepEqual(bingeEstimate(show,600,[2,2]),{total:560,remaining:110,episodes:14});
 assert.equal(bingeEstimate({...show,runtime:null}).total,null);
 assert.equal(runtimeLabel(1501),'1d 1h 1m');
});
test('calendar ignores past and missing dates',()=>{
 const items=[{title:'A',type:'movie',releaseDate:'2026-12-10'},{title:'B',type:'tv',nextEpisode:{date:'2026-12-15',season:2,number:1}},{title:'C',type:'movie',releaseDate:'2026-12-14'}];
 assert.deepEqual(releaseRows(items,'2026-12-14').map(x=>x.item.title),['C','B']);
});
test('SRT and VTT timestamps parse; invalid intervals are rejected',()=>{
 assert.deepEqual(parseCaptions('1\r\n00:00:01,000 --> 00:00:03,250\r\nHello'),[{start:1,end:3.25,text:'Hello'}]);
 assert.equal(parseCaptions('WEBVTT\n\n00:01.500 --> 00:03.000\nHi')[0].start,1.5);
 assert.throws(()=>parseCaptions('00:05.000 --> 00:04.000\nNo'));
});
test('trace results are deduplicated and adult or unknown safety metadata is excluded',()=>{
 const entry={anilist:{id:12,isAdult:false,title:{english:'Example'}},episode:1,from:60,similarity:.9};
 assert.equal(traceMatches({result:[entry,{...entry,similarity:.95},{...entry,anilist:{...entry.anilist,isAdult:true}}]})[0].similarity,.95);
 assert.equal(traceMatches({result:[{...entry,anilist:{...entry.anilist,isAdult:undefined}}]}).length,0);
});
test('trace forwards only image bytes to fixed endpoint; invalid image stays local',async()=>{
 const image=new Uint8Array([255,216,255,0]);
 const req=body=>new Request('https://example.test/api/tools/scene',{method:'POST',headers:{'Content-Type':'image/jpeg'},body});
 const response=await traceSearch(req(image),async(url,options)=>{
  assert.equal(url,'https://api.trace.moe/search?anilistInfo&cutBorders');
  assert.deepEqual(options.body,image);assert.equal(options.redirect,'error');
  return Response.json({result:[]});
 });
 assert.equal(response.status,200);assert.equal(response.headers.get('Cache-Control'),'private, no-store');
 assert.equal((await traceSearch(req(new Uint8Array([0])),()=>{throw Error('must not send')})).status,400);
});
