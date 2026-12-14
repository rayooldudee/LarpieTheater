// Freshness is an eligibility requirement, not a bonus an older viral title can outweigh.
export const spotlightWindows=Object.freeze({film:7,premiere:7,episode:7});
const DAY=86400000;
export function daysSince(date,today){
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date||''))return Infinity;
 const value=Date.parse(date+'T00:00:00Z'),end=Date.parse(today+'T00:00:00Z');
 if(!Number.isFinite(value)||new Date(value).toISOString().slice(0,10)!==date)return Infinity;
 const age=(end-value)/DAY;
 return age>=0?age:Infinity;
}
export function rankSpotlight(sources,today,limit=10){
 const candidates=new Map();
 for(const [source,entries] of Object.entries(sources)){
  for(const [index,entry] of (entries||[]).entries()){
   const type=['daily','weekly'].includes(source)?entry?.media_type:source;
   const date=entry?.release_date||entry?.first_air_date;
   if(!entry||entry.adult||!['movie','tv'].includes(type)||!Number.isSafeInteger(entry.id)||!entry.backdrop_path||!(entry.title||entry.name)||daysSince(date,today)===Infinity)continue;
   const key=type+':'+entry.id;
   const row=candidates.get(key)||{entry,type,signals:{},key};
   row.signals[source]=Math.max(row.signals[source]||0,1/(1+index/6));
   if(source===type)row.entry=entry;
   candidates.set(key,row);
  }
 }
 const number=x=>Number.isFinite(x)?Math.max(0,x):0;
 return [...candidates.values()].flatMap(row=>{
  const {entry,signals,type}=row;
  const premiere=daysSince(entry.release_date||entry.first_air_date,today);
  // Older TV series may qualify only through a confirmed recently aired episode.
  const episode=type==='tv'?daysSince(entry.last_episode_to_air?.air_date,today):Infinity;
  const age=type==='movie'?premiere:Math.min(premiere<=spotlightWindows.premiere?premiere:Infinity,episode<=spotlightWindows.episode?episode:Infinity);
  if(age>(type==='movie'?spotlightWindows.film:spotlightWindows.premiere))return [];
  const daily=signals.daily||0,weekly=signals.weekly||0,discovery=signals[type]||0;
  const popularity=Math.min(1,Math.log1p(number(entry.popularity))/Math.log(501));
  const momentum=6*daily+2.5*weekly;
  const freshness=2.8*Math.exp(-age/3)+(age<=3?1.2:0);
  // No lifetime vote-count or all-time acclaim advantage.
  const feature=type==='movie'?'Recent film':episode<=spotlightWindows.episode&&premiere>spotlightWindows.premiere?'New episodes':'Recent TV';
  return [{...row,feature,trendTier:daily?2:weekly?1:0,score:momentum+1.5*discovery+1.5*popularity+freshness,age}];
 }).sort((a,b)=>b.trendTier-a.trendTier||b.score-a.score||a.age-b.age||a.key.localeCompare(b.key)).slice(0,limit);
}
