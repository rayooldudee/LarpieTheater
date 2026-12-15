import { parseCaptions, combineCaptionCues } from './viewing-math.mjs';
const prefsKey='larpie-caption-style-v1';
const languageOptions=[['en','English'],['es','Spanish'],['fr','French'],['de','German'],['it','Italian'],['pt','Portuguese'],['ja','Japanese'],['ko','Korean'],['zh','Chinese'],['ar','Arabic'],['hi','Hindi'],['fa','Persian'],['ru','Russian'],['tr','Turkish']];
function preferences(){try{return JSON.parse(localStorage.getItem(prefsKey)||'{}')||{}}catch{return{}}}
export function mountLocalCaptions(video,panel,selectCaption,{subtitleSearch}={}) {
  const details=document.createElement('details'); details.className='viewing-tools local-caption-tools';
  const summary=document.createElement('summary'); summary.textContent='Custom subtitles';
  const description=document.createElement('p');description.className='quiet';description.textContent='Add SRT or WebVTT files you have permission to use. Files stay on this device. Native player only.';
  const status=document.createElement('p');status.setAttribute('role','status');status.className='quiet';
  const controls=document.createElement('div');controls.className='viewing-tool-actions';
  const label=(name,control,container=controls)=>{const node=document.createElement('label');control.setAttribute('aria-label',name);node.append(name,control);container.append(node);return node};
  const prefs=preferences();
  const save=()=>{try{localStorage.setItem(prefsKey,JSON.stringify(prefs))}catch{}};
  const select=(name,values,change,initial,container=controls)=>{const s=document.createElement('select');for(const [value,title] of values)s.add(new Option(title,value));if(values.some(([v])=>v===initial))s.value=initial;s.onchange=()=>change(s.value);label(name,s,container);return s};
  const settings=(name,key,values,attribute)=>{const s=select(name,values,v=>{video.dataset[attribute]=prefs[key]=v;save()},prefs[key]);video.dataset[attribute]=s.value;return s};
  settings('Size','size',[['normal','Normal'],['small','Small'],['large','Large'],['xlarge','Extra large']],'captionSize');
  settings('Color','color',[['white','White'],['yellow','Yellow'],['cyan','Cyan']],'captionColor');
  settings('Text opacity','opacity',[['full','100%'],['high','85%'],['medium','70%']],'captionOpacity');
  settings('Background','background',[['dark','Dark'],['soft','Soft'],['clear','Transparent']],'captionBackground');
  let track,generation=0,disposed=false;const slots=[{cues:[],seq:0},{cues:[],seq:0}];
  function apply(){
    const cues=combineCaptionCues(slots.map(s=>({cues:s.cues,offset:Number(s.offset.value)||0})));
    if(!track&&!cues.length)return;
    if(!track)track=video.addTextTrack('subtitles','Custom subtitles','');
    track.mode='hidden';for(const cue of Array.from(track.cues||[]))track.removeCue(cue);
    for(const {start,end,text} of cues)track.addCue(new VTTCue(start,end,text));
    if(cues.length)selectCaption(track);else selectCaption(null);
  }
  function setCues(slot,text){
    const previous=slot.cues,delay=slot.offset.value;slot.cues=parseCaptions(text);slot.offset.value='0';try{apply()}catch(e){slot.cues=previous;slot.offset.value=delay;throw e}
    status.textContent=slots.map((s,i)=>s.cues.length?(i?'Secondary: ':'Primary: ')+s.cues.length+' cues':'').filter(Boolean).join(' · ')+'. Use CC to turn them off.';
  }
  for(const [i,slot] of slots.entries()){
    const line=document.createElement('div');line.className='caption-slot';controls.append(line);
    const file=document.createElement('input');file.type='file';file.accept='.srt,.vtt';label(i?'Second subtitle (optional)':'Subtitle file',file,line);
    const offset=document.createElement('input');offset.type='number';offset.min='-60';offset.max='60';offset.step='.25';offset.value='0';label(i?'Second delay (seconds)':'Delay (seconds)',offset,line);slot.offset=offset;
    offset.onchange=()=>{offset.value=String(Math.max(-60,Math.min(60,Number(offset.value)||0)));try{apply()}catch(e){status.textContent=e.message}};
    const remove=document.createElement('button');remove.type='button';remove.textContent=i?'Clear second':'Clear primary';remove.onclick=()=>{slot.seq++;generation++;slot.cues=[];file.value='';apply();status.textContent='Subtitle cleared.'};line.append(remove);
    file.onchange=async()=>{const selected=file.files?.[0],seq=++slot.seq;if(!selected)return;if(selected.size>2*1024*1024){status.textContent='Choose a subtitle file smaller than 2 MB.';return}
      try{const text=await selected.text();if(!disposed&&seq===slot.seq)setCues(slot,text)}catch(error){if(!disposed&&seq===slot.seq)status.textContent=error.message}};
  }
  details.append(summary,description,controls,status);
  if(subtitleSearch){
    const {item,api}=subtitleSearch;
    const remote=document.createElement('details');remote.className='release-calendar';
    const head=document.createElement('summary');head.textContent='Find subtitles with SubDL';
    const note=document.createElement('p');note.className='quiet';note.textContent='Use your own free SubDL API key. It is sent only to Larpie’s server and SubDL for your requested search/download; it is not saved. Community subtitles may require timing adjustment.';
    const signup=document.createElement('a');signup.href='https://subdl.com/developers';signup.textContent='Get your personal API key ↗';signup.target='_blank';signup.rel='noopener noreferrer';
    const form=document.createElement('div');form.className='viewing-tool-actions';
    const key=document.createElement('input');key.type='password';key.autocomplete='off';key.maxLength=256;key.placeholder='Personal API key';label('SubDL API key',key,form);
    const lang=select('Language',languageOptions,()=>{},prefs.language,form);
    const dest=select('Subtitle track',[['0','Primary'],['1','Secondary']],()=>{},'0',form);
    const search=document.createElement('button');search.type='button';search.textContent='Search subtitles';form.append(search);
    const results=document.createElement('div');results.className='viewing-results';
    const cache=new Map();let cacheKey='';
    search.onclick=async()=>{
      const secret=key.value.trim(),sequence=++generation;if(!secret){status.textContent='Enter your own SubDL key first.';return}
      if(cacheKey!==secret){cache.clear();cacheKey=secret}
      const language=lang.value;prefs.language=language;save();search.disabled=true;results.replaceChildren();status.textContent='Searching SubDL…';
      try{
        let data=cache.get(language);if(!data){data=await api('/api/tools/subtitles',{action:'search',key:secret,type:item.type,tmdb:item.tmdb,imdb:/^tt\d+$/.test(item.id)?item.id:undefined,language,season:item.episode?.[0],episode:item.episode?.[1]});cache.set(language,data)}
        if(disposed||sequence!==generation)return;
        for(const result of data.items){
          const choice=document.createElement('button');choice.type='button';choice.textContent=result.label+(result.hi?' · SDH':'')+(result.fps?' · '+result.fps+' fps':'');
          choice.onclick=async()=>{if(key.value.trim()!==secret){status.textContent='Key changed; search again.';return}
            const slot=slots[Number(dest.value)],seq=++slot.seq;choice.disabled=true;status.textContent='Loading selected subtitle…';
            try{const downloaded=await api('/api/tools/subtitles',{action:'download',key:secret,id:result.id});if(!disposed&&seq===slot.seq)setCues(slot,downloaded.subtitle)}
            catch(e){if(!disposed&&seq===slot.seq)status.textContent=e.message}finally{choice.disabled=false}};
          results.append(choice);
        }
        status.textContent=data.items.length?'Choose an exact single-file match.':'No supported single-file matches for this title and language.';
      }catch(e){if(!disposed&&sequence===generation)status.textContent=e.message}finally{search.disabled=false}
    };
    remote.append(head,note,signup,form,results);details.append(remote);
  }
  panel.append(details);
  return ()=>{disposed=true;generation++;if(track)track.mode='disabled';details.remove()};
}
