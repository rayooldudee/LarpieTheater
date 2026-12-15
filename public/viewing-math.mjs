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
  return items.flatMap(item=>{
    const ep=item.type==='tv'?item.nextEpisode:null;
    const date=ep?.date||item.releaseDate||item.date;
    return /^\d{4}-\d{2}-\d{2}$/.test(date||'')&&date>=today?[{item,date,episode:ep}]:[];
  }).sort((a,b)=>a.date.localeCompare(b.date)||a.item.title.localeCompare(b.item.title));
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
