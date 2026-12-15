const MAX_IMAGE=2*1024*1024;
export function traceMatches(data) {
  const matches=new Map();
  for(const entry of Array.isArray(data?.result)?data.result:[]){
    const id=entry?.anilist?.id;
    if(!Number.isSafeInteger(id)||id<=0||entry.anilist.isAdult!==false||!Number.isFinite(entry.similarity)||entry.similarity<0||entry.similarity>1||!Number.isFinite(entry.from)||entry.from<0)continue;
    const title=entry.anilist.title?.english||entry.anilist.title?.romaji||entry.anilist.title?.native;
    if(typeof title!=='string'||!title.trim())continue;
    const episode=typeof entry.episode==='number'||typeof entry.episode==='string'?String(entry.episode).slice(0,40):'Unknown';
    const key=id+':'+episode;
    const aliases=[entry.anilist.title?.english,entry.anilist.title?.romaji,entry.anilist.title?.native].filter(t=>typeof t==="string"&&t.trim()).map(t=>t.slice(0,200));
    const match={id,title:title.slice(0,200),aliases:[...new Set(aliases)].filter(t=>t!==title).slice(0,2),episode,seconds:Math.round(entry.from),similarity:entry.similarity};
    if(!matches.has(key)||matches.get(key).similarity<match.similarity)matches.set(key,match);
  }
  return [...matches.values()].sort((a,b)=>b.similarity-a.similarity).slice(0,5);
}
export async function traceSearch(request,fetcher=fetch){
  const reply=(data,status=200)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}});
  const type=request.headers.get('Content-Type');
  if(!['image/jpeg','image/png','image/webp'].includes(type))return reply({error:'Choose a JPEG, PNG or WebP screenshot.'},415);
  if(Number(request.headers.get('Content-Length'))>MAX_IMAGE)return reply({error:'Image exceeds 2 MB.'},413);
  const reader=request.body?.getReader();if(!reader)return reply({error:'Choose a screenshot.'},400);
  const chunks=[];let size=0;
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>MAX_IMAGE){await reader.cancel();return reply({error:'Image exceeds 2 MB.'},413)}chunks.push(value);}
    if(!size)return reply({error:'Choose a screenshot.'},400);
    const bytes=new Uint8Array(size);let at=0;for(const chunk of chunks){bytes.set(chunk,at);at+=chunk.length;}
    const valid=type==='image/png'?bytes[0]===137&&bytes[1]===80&&bytes[2]===78&&bytes[3]===71:type==='image/jpeg'?bytes[0]===255&&bytes[1]===216&&bytes[2]===255:bytes[0]===82&&bytes[1]===73&&bytes[2]===70&&bytes[3]===70&&bytes[8]===87&&bytes[9]===69&&bytes[10]===66&&bytes[11]===80;
    if(!valid)return reply({error:'Image format does not match the file.'},400);
    const result=await fetcher('https://api.trace.moe/search?anilistInfo&cutBorders',{method:'POST',headers:{'Content-Type':type},body:bytes,redirect:'error',signal:AbortSignal.timeout(12000)});
    if(!result.ok)return reply({error:result.status===429?'Scene search quota is temporarily exhausted.':'Scene search is temporarily unavailable.'},result.status===429?429:502);
    return reply({matches:traceMatches(await result.json())});
  }catch{return reply({error:'Scene search is temporarily unavailable.'},502);}
}

export function plotTerms(query){
 const words=String(query||'').toLowerCase().match(/[\p{L}\p{N}]+/gu)||[];
 const stop=new Set('a an the movie film show tv about where who that which is are was were in on at of to with and or but as into from by for i remember someone some they he she it their his her'.split(' '));
 const phrases=[];let group=[];
 for(const w of words){if(stop.has(w)){if(group.length)phrases.push(group);group=[]}else group.push(w)}if(group.length)phrases.push(group);
 const terms=phrases.flatMap(p=>[...(p.length>1&&p.length<=4?[p.join(' ')]:[]),...p.slice(0,4).filter(w=>w.length>2)]);
 return [...new Set([query.trim(),...terms].filter(t=>t.length>=2&&t.length<=160))].slice(0,5)
}
