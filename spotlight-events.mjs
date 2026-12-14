// Owner-selected US theatrical event, expiring automatically after opening week.
// Official dates: Disney Movies and Reuters, December 10, 2026.
const eventTitles=Object.freeze(['Avengers: Doomsday','Dune: Part Three']);
const eventDate='2026-12-18';
export function activeSpotlightEvents(today){
 return today>='2026-12-11'&&today<='2026-12-25'?eventTitles:[];
}
const normalize=value=>String(value||'').toLowerCase().replace(/[^a-z0-9]/g,'');
export function eventSpotlightEntry(title,results,today){
 if(!activeSpotlightEvents(today).includes(title))return null;
 const entry=(Array.isArray(results)?results:[]).find(item=>item&&!item.adult&&Number.isSafeInteger(item.id)&&item.backdrop_path&&normalize(item.title)===normalize(title)&&item.release_date>='2026-12-11'&&item.release_date<='2026-12-25');
 if(!entry)return null;
 return {...entry,release_date:eventDate,feature:today<eventDate?'Coming December 18':'Opening week',spotlightEvent:true};
}
export function combineSpotlight(events,regular,limit=10){
 const seen=new Set();
 return [...events,...regular].filter(item=>{
  const key=item.type+':'+item.id;
  if(seen.has(key))return false;
  seen.add(key);return true;
 }).slice(0,limit);
}
