import {el,button,link} from './ui/elements.js';
import {parseLetterboxd,exactMovieMatch} from './library-import.mjs';
export function importPanel({api,commit}){
 const panel=el('details',null,'release-calendar');
 panel.append(el('summary','Import from Letterboxd'),el('p','Import your own watched, watchlist or ratings CSV. Review exact title/year matches before saving. Existing Larpie entries are always skipped. Imported dates do not create playback records.','quiet'),link('Export your Letterboxd data ↗','https://letterboxd.com/user/exportdata/','text-link'));
 const form=el('div',null,'viewing-tool-actions'),mode=el('select'),file=el('input'),status=el('p','','quiet'),results=el('div',null,'viewing-results');
 mode.setAttribute('aria-label','Import type');for(const [v,l] of [['watched','Watched films'],['want','Watchlist'],['ratings','Ratings (mark watched)']])mode.add(new Option(l,v));
 file.type='file';file.accept='.csv,text/csv';file.setAttribute('aria-label','Letterboxd CSV');status.setAttribute('role','status');
 let queue=[],offset=0,selected=[],skipped=0,busy=false;
 const next=button('Preview next batch',()=>preview());next.hidden=true;
 const save=button('Import selected films',async()=>{
  if(busy||!selected.length)return;busy=true;save.disabled=next.disabled=read.disabled=true;
  try{const result=await commit(selected.filter(v=>v.check.checked).map(v=>v.entry));status.textContent=result.imported+' added; '+result.skipped+' already existed or exceeded library capacity.';selected=[];results.replaceChildren();save.hidden=true;next.hidden=offset>=queue.length;}
  catch(error){status.textContent=error.message;save.disabled=false;}finally{busy=false;read.disabled=next.disabled=false;}
 });save.hidden=true;
 async function preview(){
  if(busy)return;busy=true;read.disabled=next.disabled=true;save.hidden=true;results.replaceChildren();selected=[];
  const batch=queue.slice(offset,offset+15);let matched=0;
  try{
   for(let i=0;i<batch.length;i+=3){
    if(!panel.isConnected)return;
    await Promise.all(batch.slice(i,i+3).map(async row=>{
     const result=el('div',null,'viewing-match');
     try{const data=await api('/api/titles?'+new URLSearchParams({q:row.title,feed:'movies'}));
      const item=exactMovieMatch(row,data.items||[]);
      if(!item){result.append(el('span',row.title+' ('+row.year+') — no unique exact match','quiet'));}
      else{const check=el('input');check.type='checkbox';check.checked=true;const label=el('label');label.append(check,' '+item.title+' ('+item.year+')');result.append(label);selected.push({check,entry:{item,state:row.state,rating:row.rating}});matched++;}
     }catch{result.append(el('span',row.title+' — lookup unavailable','quiet'));}
     results.append(result);
    }));
   }
   offset+=batch.length;status.textContent=matched+' exact matches in this batch. Processed '+offset+' of '+queue.length+' valid titles; '+skipped+' invalid or duplicate rows skipped. Confirm selected films before moving on.';
   save.hidden=!matched;save.disabled=false;next.hidden=offset>=queue.length;
  }finally{busy=false;read.disabled=next.disabled=false;}
 }
 const read=button('Read CSV and preview',async()=>{
  if(busy)return;const f=file.files?.[0];if(!f){status.textContent='Choose an exported CSV first.';return;}
  if(f.size>2*1024*1024){status.textContent='Choose a CSV under 2 MB.';return;}
  busy=true;read.disabled=true;try{const data=parseLetterboxd(await f.text(),mode.value);queue=data.items;skipped=data.skipped;offset=0;results.replaceChildren();selected=[];save.hidden=next.hidden=true;status.textContent=queue.length?'Preparing matches…':'No valid rows found.';}catch(error){status.textContent=error.message;queue=[];selected=[];results.replaceChildren();save.hidden=next.hidden=true;}finally{busy=false;read.disabled=false;}
  if(queue.length)await preview();
 });
 form.append(mode,file,read);panel.append(form,status,results,save,next);return panel;
}
