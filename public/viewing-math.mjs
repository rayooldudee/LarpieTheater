export function libraryCounts(entries) {
  const watched = entries.filter(e=>e.state==='watched');
  return { films:watched.filter(e=>e.item.type==='movie').length,
    series:watched.filter(e=>e.item.type==='tv').length,
    watching:entries.filter(e=>e.state==='watching').length,
    want:entries.filter(e=>e.state==='want').length,
    rated:entries.filter(e=>Number.isFinite(e.rating)&&e.rating>0).length };
}
export function runtimeLabel(minutes) {
  if (!Number.isFinite(minutes)||minutes<0) return 'Unknown';
  const n=Math.round(minutes), d=Math.floor(n/1440), h=Math.floor(n%1440/60), m=n%60;
  return [d&&d+'d',h&&h+'h',(m||!d&&!h)?m+'m':''].filter(Boolean).join(' ');
}
export function bingeEstimate(item, position, episode) {
  if (item.type==='movie') {
    if (!(item.runtime>0)) return null;
    return {total:item.runtime,remaining:Math.max(0,item.runtime-(Number.isFinite(position)?position/60:0)),episodes:null};
  }
  const seasons=(item.seasonList||[]).filter(s=>s.number>0&&Number.isInteger(s.count)&&s.count>0).sort((a,b)=>a.number-b.number);
  const episodes=seasons.reduce((n,s)=>n+s.count,0);
  if (!episodes) return null;
  let before=0;
  const current=seasons.find(s=>s.number===episode?.[0]&&episode[1]>0&&episode[1]<=s.count);
  if(current) before=seasons.filter(s=>s.number<current.number).reduce((n,s)=>n+s.count,0)+episode[1]-1;
  const runtime=item.runtime>0?item.runtime:null;
  return {total:runtime?episodes*runtime:null,remaining:runtime?Math.max(0,(episodes-before)*runtime-(current&&Number.isFinite(position)?position/60:0)):null,episodes};
}
export function releaseRows(items,today) {
  const results=[];
  for(const item of items){
    if(item.type==='tv'){
      for(const ep of [item.nextEpisode,...(item.upcomingEpisodes||[])]){
        if(validCalendarDate(ep?.date)&&ep.date>=today)results.push({item,date:ep.date,episode:ep});
      }
      for(const season of item.seasonList||[]){
        if(season.number>0&&validCalendarDate(season.date)&&season.date>=today&&!results.some(r=>r.item===item&&r.episode?.season===season.number&&r.date===season.date))results.push({item,date:season.date,episode:null,season:season.number});
      }
      if(results.some(r=>r.item===item))continue;
    }
    const date=item.releaseDate||item.date;if(validCalendarDate(date)&&date>=today)results.push({item,date,episode:null});
  }
  return [...new Map(results.map(r=>[r.item.type+':'+(r.item.tmdb||r.item.id||r.item.title)+':'+r.date+':'+(r.episode?r.episode.season+'-'+r.episode.number:r.season||''),r])).values()].sort((a,b)=>a.date.localeCompare(b.date)||a.item.title.localeCompare(b.item.title));
}
export function parseCaptions(input) {
  const blocks=input.replace(/^\uFEFF/,'').replace(/\r\n?/g,'\n').trim().split(/\n[ \t]*\n/);
  const timestamp=s=>{
    const m=s.match(/^(?:(\d{1,3}):)?(\d{2}):(\d{2})[.,](\d{3})$/);
    if(!m||Number(m[2])>=60||Number(m[3])>=60)return NaN;
    return Number(m[1]||0)*3600+Number(m[2])*60+Number(m[3])+Number(m[4])/1000;
  };
  const cues=[];
  for(const block of blocks){
    const lines=block.split('\n');
    if(/^(WEBVTT|NOTE(?:\s|$)|STYLE(?:\s|$)|REGION(?:\s|$))/.test(lines[0]))continue;
    const i=lines.slice(0,2).findIndex(l=>l.includes('-->'));
    if(i<0)continue;
    const match=lines[i].trim().match(/^(\S+)\s+-->\s+(\S+)(?:\s.*)?$/);
    if(!match)continue;
    const start=timestamp(match[1]),end=timestamp(match[2]);
    const text=lines.slice(i+1).join('\n').trim();
    if(Number.isFinite(start)&&end>start&&end<=864000&&text) cues.push({start,end,text:text.slice(0,2000)});
    if(cues.length>10000)throw Error('Too many subtitle cues.');
  }
  if(!cues.length)throw Error('No readable SRT or WebVTT captions found.');
  return cues;
}

// One native track containing both languages, allowing the existing CC selector,
// captions, fullscreen and platform accessibility to work without an overlay.
export function combineCaptionCues(tracks){
 const events=[];
 for(let i=0;i<tracks.length;i++){
  const {cues,offset}=tracks[i];const delay=Math.max(-60,Math.min(60,Number(offset)||0));
  for(const [j,c] of cues.entries()){
   const start=Math.max(0,c.start+delay),end=c.end+delay;
   if(end<=start)continue;
   events.push({at:start,id:i+':'+j,i,j,text:c.text,add:true},{at:end,id:i+':'+j,i,j,add:false});
  }
 }
 events.sort((a,b)=>a.at-b.at);const active=new Map(),out=[];let previous=0;
 for(let i=0;i<events.length;){
  const at=events[i].at;
  if(at>previous&&active.size){const text=[...active.values()].sort((a,b)=>a.i-b.i||a.j-b.j).map(e=>e.text).join('\n').slice(0,4000);const last=out.at(-1);
   if(last?.text===text&&last.end===previous)last.end=at;else out.push({start:previous,end:at,text})}
  while(i<events.length&&events[i].at===at){const e=events[i++];if(e.add)active.set(e.id,e);else active.delete(e.id)}
  if(active.size>24)throw Error('Too many overlapping subtitle cues. Choose a simpler caption file.');
  previous=at;
 }
 return out;
}

export function episodeRuntimeSummary(seasons,entry){
 const eps=seasons.flatMap(s=>(s.episodes||[]).filter(e=>Number.isInteger(e.number)&&e.number>0).map(e=>({...e,season:s.number})));
 const aired=eps.filter(e=>e.aired===true);
 const known=aired.filter(e=>Number.isFinite(e.runtime)&&e.runtime>0);
 const ep=entry?.item?.episode;
 const remaining=ep?.length===2?aired.filter(e=>e.season>ep[0]||e.season===ep[0]&&e.number>=ep[1]):aired;
 const knownRemaining=remaining.filter(e=>Number.isFinite(e.runtime)&&e.runtime>0);
 const current=knownRemaining.find(e=>e.season===ep?.[0]&&e.number===ep?.[1]);
 return {aired:aired.length,totalMinutes:known.reduce((a,e)=>a+e.runtime,0),unknown:aired.length-known.length,
  remainingMinutes:Math.max(0,knownRemaining.reduce((a,e)=>a+e.runtime,0)-Math.min(current?.runtime||0,Math.max(0,Number(entry?.position)||0)/60)),
  remainingUnknown:remaining.length-knownRemaining.length,upcoming:eps.filter(e=>e.aired!==true&&validCalendarDate(e.date)).length};
}
export function validCalendarDate(value){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(value||''))return false;
 const date=new Date(value+'T00:00:00Z');return Number.isFinite(date.getTime())&&date.toISOString().slice(0,10)===value;
}
