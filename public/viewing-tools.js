import {el,button,link} from './ui/elements.js';
import {importPanel} from './library-import-ui.js';
import {calendarFile} from './library-import.mjs';
import {libraryCounts,runtimeLabel,bingeEstimate,releaseRows} from './viewing-math.mjs';
function region(title){
  const box=el('section',null,'viewing-tools');
  box.append(el('h3',title));return box;
}
function liveStatus(){const status=el('p','','quiet');status.setAttribute('role','status');return status;}
function info(label,value){const node=el('div',null,'viewing-stat');node.append(el('strong',String(value)),el('small',label));return node;}
export function bingePanel(item,entry){
  const estimate=bingeEstimate(item,entry?.position,entry?.item?.episode);
  if(!estimate)return null;
  const box=region('Binge planner');
  const stats=el('div',null,'viewing-stats');
  if(estimate.episodes!==null)stats.append(info('Listed regular episodes',estimate.episodes));
  if(estimate.total!==null)stats.append(info(item.type==='tv'?'Estimated total':'Runtime',runtimeLabel(estimate.total)));
  if(entry?.state==='watching'&&estimate.remaining!==null)stats.append(info('Estimated from your saved position',runtimeLabel(estimate.remaining)));
  if(entry?.state==='watched')stats.append(info('Library status','Larped'));
  box.append(stats);
  if(estimate.episodes!==null)box.append(el('p',estimate.total===null?'Episode runtimes are unavailable.':'Uses listed regular-season episode counts and typical runtime; remaining time assumes earlier episodes were watched. Counts may include announced episodes.','quiet'));
  return box;
}
export function libraryTools(data,{owner,details,openTitle,api,commit}){
  const box=region('Larping statistics');
  const counts=libraryCounts(data.entries);
  const stats=el('div',null,'viewing-stats');
  for(const [label,key] of [['Films marked Larped','films'],['Series marked Larped','series'],['Currently Larping','watching'],['Wants to Larp','want'],['Rated titles','rated']])stats.append(info(label,counts[key]));
  box.append(stats,el('p','Based on titles in this library, not total viewing hours or individual episode plays.','quiet'));
  if(!owner)return box;
  const history=el('details',null,'release-calendar');history.append(el('summary','Recorded playback & annual recap'));
  const report=liveStatus();
  const refresh=button('Load private playback summary',async()=>{
    refresh.disabled=true;report.textContent='Reading recorded completions…';
    try{
      const data=await api('/api/profile-actions/viewing-stats',{});
      report.textContent='All recorded completions: '+data.all.films+' films, '+data.all.episodes+' episodes; known runtime '+runtimeLabel(data.all.runtime/60)+'. '+data.year+' last-recorded completions: '+data.annual.films+' films, '+data.annual.episodes+' episodes; known runtime '+runtimeLabel(data.annual.runtime/60)+'.';
    }catch(error){report.textContent=error.message;}finally{refresh.disabled=false;}
  });
  history.append(el('p','Private summary of unique completed playback records. Runtime is not measured time spent watching. Imported and manually marked titles without playback records are excluded. Annual attribution uses the most recent recorded timestamp, not a complete viewing diary.','quiet'),refresh,report);
  box.append(history,importPanel({api,commit}));
  const calendar=el('details',null,'release-calendar');calendar.append(el('summary','My release calendar'));
  const status=liveStatus(),list=el('div',null,'viewing-results');
  let upcoming=[];
  const download=button('Export dates to calendar (.ics)',()=>{const url=URL.createObjectURL(new Blob([calendarFile(upcoming)],{type:'text/calendar;charset=utf-8'}));const a=el('a');a.href=url;a.download='larpie-releases.ics';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);});download.hidden=true;
  const load=button('Check upcoming releases',async()=>{
    const saved=data.entries.filter(e=>['want','watching'].includes(e.state)&&/^\d{1,12}$/.test(e.item.tmdb||'')).slice(0,20);
    load.disabled=true;download.hidden=true;upcoming=[];list.replaceChildren();status.textContent='Checking saved titles…';
    const results=[];
    let failures=0;
    for(let i=0;i<saved.length;i+=4){
      if(!box.isConnected)return;
      const batch=await Promise.allSettled(saved.slice(i,i+4).map(e=>details(e.item.type,e.item.tmdb)));
      for(const outcome of batch)if(outcome.status==='fulfilled')results.push(outcome.value);else failures++;
    }
    if(!box.isConnected)return;
    const rows=releaseRows(results,new Date().toISOString().slice(0,10));upcoming=rows;download.hidden=!rows.length;
    for(const row of rows){
      const action=button(row.item.title+' · '+row.date+(row.episode?' · S'+row.episode.season+' E'+row.episode.number:''),()=>openTitle(row.item,action));
      list.append(action);
    }
    status.textContent=(rows.length?rows.length+' upcoming listing(s).':'No upcoming dates found.')+' Checked up to 20 recent saved titles.'+(failures?' '+failures+' could not be checked.':'');
    load.disabled=false;
  });
  calendar.append(el('p','Check upcoming dates from your saved and in-progress titles. Dates are metadata estimates and can change.','quiet'),load,download,status,list);
  box.append(calendar);return box;
}
export function discoveryPanel({api,openTitle,anime=false}){
  const box=el('details',null,'viewing-tools discovery-tools');box.append(el('summary',anime?'Identify an anime scene':'Find a title by a plot keyword'));
  const form=el('form');form.className='viewing-tool-actions';
  const status=liveStatus(),results=el('div',null,'viewing-results');
  if(anime){
    const file=el('input');file.type='file';file.accept='image/jpeg,image/png,image/webp';file.required=true;file.setAttribute('aria-label','Anime screenshot');
    const go=el('button','Identify screenshot');go.type='submit';
    form.append(file,go);
    box.append(el('p','The selected screenshot is sent to trace.moe only when you submit. Use an anime scene, not a personal photo. JPEG, PNG or WebP, up to 2 MB.','quiet'),form);
    form.onsubmit=async event=>{
      event.preventDefault();const image=file.files?.[0];if(!image)return;
      if(image.size>2*1024*1024){status.textContent='Choose an image smaller than 2 MB.';return;}
      go.disabled=true;results.replaceChildren();status.textContent='Searching trace.moe…';
      try{
        const response=await fetch('/api/tools/scene',{method:'POST',headers:{'Content-Type':image.type},body:image});
        const data=await response.json();if(!response.ok)throw Error(data.error||'Scene search failed.');
        for(const match of data.matches){
          const time=Math.floor(match.seconds/60)+':'+String(match.seconds%60).padStart(2,'0');
          const result=el('article',null,'viewing-match');
          result.append(el('strong',match.title),el('small','Episode '+match.episode+' · '+time+' · '+Math.round(match.similarity*100)+'% visual similarity'),link('AniList details ↗','https://anilist.co/anime/'+match.id,'text-link'));
          results.append(result);
        }
        status.textContent=data.matches.length?'Possible matches, not confirmed identifications.':'No matching scenes found.';
      }catch(error){status.textContent=error.message;}finally{go.disabled=false;}
    };
  }else{
    const input=el('input');input.type='search';input.required=true;input.minLength=2;input.maxLength=80;input.placeholder='e.g. time travel';input.setAttribute('aria-label','Plot keyword');
    const go=el('button','Find matches');go.type='submit';form.append(input,go);
    box.append(el('p','Try a short theme, object or plot keyword. Results match TMDB tags, not a full AI plot search.','quiet'),form);
    form.onsubmit=async event=>{
      event.preventDefault();const q=input.value.trim();if(q.length<2)return;
      go.disabled=true;results.replaceChildren();status.textContent='Finding related titles…';
      try{
        const data=await api('/api/media/plot?'+new URLSearchParams({q}));
        for(const item of data.items){
          const action=button(item.title+(item.year?' · '+item.year:''),()=>openTitle(item,action));
          results.append(action);
        }
        status.textContent=data.items.length?'Possible matches for '+data.keywords.join(', ')+'.':'No matches. Try another short keyword.';
      }catch(error){status.textContent=error.message;}finally{go.disabled=false;}
    };
  }
  box.append(status,results);return box;
}
