// Rank eligible releases using real upstream popularity and weekly trend signals.
export function rankSpotlight(sources,today,limit=10){
 const candidates=new Map();
 const labels={movie:'Recent film',tv:'Recent TV',weekly:'Trending this week'};
 for(const [source,entries] of Object.entries(sources)){
  for(const [index,entry] of (entries||[]).entries()){
   const type=source==='weekly'?entry?.media_type:source;
   const date=entry?.release_date||entry?.first_air_date;
   if(!entry||entry.adult||!['movie','tv'].includes(type)||!Number.isSafeInteger(entry.id)||!entry.backdrop_path||!(entry.title||entry.name)||!/^\d{4}-\d{2}-\d{2}$/.test(date||'')||date>today)continue;
   const key=type+':'+entry.id;
   const row=candidates.get(key)||{entry,type,signals:{},key};
   row.signals[source]=Math.max(row.signals[source]||0,1/(1+index/5));
   if(source!=='weekly')row.entry=entry;
   candidates.set(key,row);
  }
 }
 const number=x=>Number.isFinite(x)?Math.max(0,x):0;
 const ranked=[...candidates.values()].map(row=>{
  const {entry,signals}=row;
  const engagement=Math.min(1,Math.log1p(number(entry.vote_count))/Math.log(1001));
  const popularity=Math.min(1,Math.log1p(number(entry.popularity))/Math.log(501));
  const rating=number(entry.vote_average)/10;
  const recent=signals[row.type]||0, trending=signals.weekly||0;
  return {...row,feature:recent?labels[row.type]:labels.weekly,
    score:4*trending+2.5*recent+2*popularity+1.4*engagement+.65*rating*engagement};
 }).sort((a,b)=>b.score-a.score||a.key.localeCompare(b.key));
 const picks=ranked.slice(0,limit);
 // Keep at least three films and three shows when the eligible pool permits it,
 // without forcing an arbitrary eight-slot recent-release quota.
 for(const type of ['movie','tv']){
  const minimum=Math.min(3,Math.floor(limit/2),ranked.filter(x=>x.type===type).length);
  while(picks.filter(x=>x.type===type).length<minimum){
   const extra=ranked.find(x=>x.type===type&&!picks.includes(x));
   const index=picks.findLastIndex(x=>x.type!==type);
   if(!extra||index<0)break;
   picks[index]=extra;
  }
 }
 return picks.sort((a,b)=>b.score-a.score||a.key.localeCompare(b.key));
}
