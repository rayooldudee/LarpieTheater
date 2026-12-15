// Official SubDL v2, personal keys only. No key or subtitle content is persisted.
// This intentionally supports only exact, single-file SRT/VTT results.
import { parseCaptions } from './public/viewing-math.mjs';
const LIMIT=2*1024*1024, API='https://api.subdl.com/api/v2';
const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
const keyPattern=/^[A-Za-z0-9._~-]{8,256}$/;
const idPattern=/^[A-Za-z0-9_-]{1,120}$/;
async function bounded(response,max=LIMIT){
 const reader=response.body?.getReader(); if(!reader)throw Error('Empty body');
 const chunks=[];let size=0;
 if(Number(response.headers.get('Content-Length'))>max){await reader.cancel();throw Error('Body too large');}
 for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max){await reader.cancel();throw Error('Body too large');}chunks.push(value)}
 const data=new Uint8Array(size);let offset=0;for(const v of chunks){data.set(v,offset);offset+=v.length}return new TextDecoder().decode(data);
}
export async function subtitleRequest(request,fetcher=fetch){
 let input;
 try{input=JSON.parse(await bounded(request,4096))}catch{return reply({error:'Invalid subtitle request.'},400)}
 const key=input?.key;
 if(typeof key!=='string'||!keyPattern.test(key))return reply({error:'Enter your own SubDL API key.'},400);
 const headers={Authorization:'Bearer '+key,Accept:'application/json'};
 const run=path=>fetcher(API+path,{headers,redirect:'error',signal:AbortSignal.timeout(12000)});
 try{
  if(input.action==='search'){
   const {type,tmdb,imdb,language,season,episode}=input;
   if(!['movie','tv'].includes(type)||!(/^[1-9]\d{0,11}$/.test(String(tmdb||''))||/^tt\d{1,12}$/.test(imdb||''))||!/^[a-z]{2,3}(?:-[a-z]{2})?$/.test(language||'')||type==='tv'&&(!Number.isInteger(season)||season<0||season>1000||!Number.isInteger(episode)||episode<1||episode>10000))return reply({error:'Choose a valid film or specific episode and language.'},400);
   const params=new URLSearchParams({type,languages:language,unpack:'1',full_season:'0'});
   if(/^[1-9]\d{0,11}$/.test(String(tmdb||'')))params.set('tmdb_id',String(tmdb));else params.set('imdb_id',imdb);
   if(type==='tv'){params.set('season',String(season));params.set('episode',String(episode))}
   const res=await run('/subtitles/search?'+params);
   if(!res.ok)return upstreamError(res);
   const data=JSON.parse(await bounded(res));
   if(data.status===false)return reply({error:'SubDL could not complete that search.'},502);
   const matched=(Array.isArray(data.results)?data.results:[]).some(r=>r.type===type&&(params.has('tmdb_id')?String(r.tmdb_id)===params.get('tmdb_id'):r.imdb_id===imdb));
   if(!matched)return reply({items:[]});
   const items=[];
   for(const sub of Array.isArray(data.subtitles)?data.subtitles:[]){
    const f=Array.isArray(sub.unpack_files)&&sub.unpack_files.length===1?sub.unpack_files[0]:null;
    if(!f||!idPattern.test(sub.n_id||'')||!['srt','vtt'].includes(String(f.format).toLowerCase())||String(f.language||sub.language).toLowerCase()!==language||type==='tv'&&(Number(f.season)!==season||Number(f.episode)!==episode))continue;
    items.push({id:sub.n_id,label:String(f.release_name||f.name||sub.release_name||'Subtitle').slice(0,160),language,hi:f.hi===true||sub.hi===true,fps:typeof sub.fps==='string'?sub.fps.slice(0,12):null});
    if(items.length>=20)break;
   }
   return reply({items:[...new Map(items.map(i=>[i.id,i])).values()]});
  }
  if(input.action==='download'){
   if(!idPattern.test(input.id||''))return reply({error:'Choose a subtitle from the results.'},400);
   const res=await run('/subtitles/'+encodeURIComponent(input.id)+'/download?format=file');
   if(!res.ok)return upstreamError(res);
   const value=await bounded(res);
   parseCaptions(value); // reject archives, HTML, ASS and invalid caption data
   return reply({subtitle:value});
  }
  return reply({error:'Unknown subtitle action.'},400);
 }catch{return reply({error:'Subtitle service is temporarily unavailable or returned an unsupported file.'},502)}
}
function upstreamError(res){
 if(res.status===429)return reply({error:'SubDL quota reached. Try again after your account limit resets.'},429);
 if([401,403].includes(res.status))return reply({error:'SubDL rejected your key or access. Check your account.'},403);
 return reply({error:'SubDL could not complete the request.'},502)
}
