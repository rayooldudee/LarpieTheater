import { parseCaptions } from './viewing-math.mjs';
export function mountLocalCaptions(video,panel,selectCaption) {
  const details=document.createElement('details'); details.className='viewing-tools local-caption-tools';
  const summary=document.createElement('summary'); summary.textContent='Custom subtitles';
  const description=document.createElement('p');description.className='quiet';description.textContent='Load a subtitle file you have permission to use. It stays on this device. Timing adjustment applies to the uploaded track only.';
  const status=document.createElement('p');status.setAttribute('role','status');status.className='quiet';
  const controls=document.createElement('div');controls.className='viewing-tool-actions';
  const label=(name,control)=>{const node=document.createElement('label');node.append(name,control);controls.append(node);};
  const file=document.createElement('input');file.type='file';file.accept='.srt,.vtt';label('Subtitle file',file);
  const select=(name,values,change)=>{const s=document.createElement('select');for(const [value,title] of values)s.add(new Option(title,value));s.onchange=()=>change(s.value);label(name,s);return s};
  select('Size',[['normal','Normal'],['small','Small'],['large','Large']],v=>video.dataset.captionSize=v);
  select('Color',[['white','White'],['yellow','Yellow']],v=>video.dataset.captionColor=v);
  select('Background',[['dark','Dark'],['clear','Transparent']],v=>video.dataset.captionBackground=v);
  const offset=document.createElement('input');offset.type='number';offset.min='-60';offset.max='60';offset.step='.25';offset.value='0';label('Delay (seconds)',offset);
  let track, cues=[], generation=0, disposed=false;
  function apply(){
    if(!track)return;
    track.mode='hidden';
    const delay=Math.max(-60,Math.min(60,Number(offset.value)||0));
    for(const cue of Array.from(track.cues||[]))track.removeCue(cue);
    for(const {start,end,text} of cues)if(end+delay>0)track.addCue(new VTTCue(Math.max(0,start+delay),end+delay,text));
    selectCaption(track);
  }
  offset.onchange=apply;
  file.onchange=async()=>{
    const selected=file.files?.[0],seq=++generation;
    if(!selected)return;
    if(selected.size>2*1024*1024){status.textContent='Choose a subtitle file smaller than 2 MB.';return;}
    try{
      const next=parseCaptions(await selected.text());
      if(disposed||seq!==generation)return;
      if(!track)track=video.addTextTrack('subtitles','Local subtitles','');
      cues=next;offset.value='0';apply();
      status.textContent=cues.length+' cues loaded. Use CC to turn them off.';
    }catch(error){if(!disposed&&seq===generation)status.textContent=error.message;}
  };
  details.append(summary,description,controls,status);panel.append(details);
  return ()=>{disposed=true;if(track)track.mode='disabled';details.remove();};
}
