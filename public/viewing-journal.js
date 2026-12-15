import {el,button} from './ui/elements.js';
export function journalPanel(data,{api,openTitle}){
 const box=el('details',null,'release-calendar'),status=el('p','','quiet');status.setAttribute('role','status');
 const content=el('div',null,'viewing-results');
 let state,loaded=false,busy=false;
 const send=async body=>{if(busy)return;busy=true;status.textContent='Saving…';try{state=await api('/api/profile-actions/viewing-journal',body);loaded=true;if(box.isConnected)render();status.textContent='Saved.'}catch(e){status.textContent=e.message}finally{busy=false}};
 function render(){
  const titles=new Map(data.entries.map(e=>[e.key,e.item]));
  const titlePick=el('select');titlePick.setAttribute('aria-label','Saved title');for(const [k,item] of titles)titlePick.add(new Option(item.title,k));
  const date=el('input');date.type='date';date.setAttribute('aria-label','Date watched (optional)');date.max=new Date().toISOString().slice(0,10);
  const note=el('textarea');note.maxLength=1500;note.rows=3;note.placeholder='Your private review or viewing note';note.setAttribute('aria-label','Review or viewing note');
  const change=()=>{const existing=state.notes.find(r=>r.title_key===titlePick.value);note.value=existing?.note||'';date.value=existing?.watched_date||''};
  titlePick.onchange=change;change();
  const editor=el('section',null,'viewing-journal-editor');
  editor.append(el('h4','Private reviews and diary'),el('p','Add a note or a manually entered viewing date. This does not create playback or change your library status.','quiet'),titlePick,date,note,button('Save note',()=>send({action:'note',titleKey:titlePick.value,note:note.value,date:date.value})));
  if(!titles.size)editor.replaceChildren(el('p','Save a title in your library to write a private review or create a collection.','quiet'));
  const diary=el('div',null,'viewing-results');
  for(const row of state.notes){const item=titles.get(row.title_key),entry=el('article',null,'viewing-match');entry.append(el('strong',item?.title||row.title_key),el('small',row.watched_date?'Manually entered date · '+row.watched_date:'Private note'),el('p',row.note));if(item)entry.append(button('Edit note',()=>{titlePick.value=row.title_key;change();note.focus()}));entry.append(button('Remove note',()=>{if(confirm('Remove this private note and manually entered date?'))send({action:'delete-note',titleKey:row.title_key})}));diary.append(entry)}
  const collections=el('section',null,'viewing-journal-editor');collections.append(el('h4','My collections'));
  const choose=el('select');choose.setAttribute('aria-label','Collection');choose.add(new Option('New collection',''));for(const list of state.lists)choose.add(new Option(list.label,list.id));
  const name=el('input');name.maxLength=60;name.placeholder='Collection name';name.setAttribute('aria-label','Collection name');
  const picks=el('div',null,'journal-picks'),selected=new Map();
  for(const [key,item] of titles){const check=el('input');check.type='checkbox';const label=el('label');label.append(check,' '+item.title);picks.append(label);selected.set(key,check)}
  const deleteBtn=button('Delete collection',()=>{if(choose.value&&confirm('Delete this private collection? The library titles will remain.'))send({action:'delete-collection',id:choose.value})});deleteBtn.hidden=true;
  choose.onchange=()=>{const list=state.lists.find(l=>l.id===choose.value);name.value=list?.label||'';deleteBtn.hidden=!list;for(const [key,check] of selected)check.checked=!!list?.keys.includes(key)};
  collections.append(choose,name,picks,button('Save collection',()=>send({action:'collection',id:choose.value,label:name.value,keys:[...selected].filter(([,c])=>c.checked).map(([k])=>k)})),deleteBtn);
  for(const list of state.lists){const d=el('details');d.append(el('summary',list.label+' · '+list.keys.length+' titles'));for(const key of list.keys){const item=titles.get(key);if(item){const a=button(item.title,()=>openTitle(item,a));d.append(a)}}collections.append(d)}
  const recorded=el('details',null,'release-calendar');recorded.append(el('summary','Recorded playback diary ('+state.history.length+' recent)'));
  for(const row of state.history){const item=row.item||titles.get(row.title_key),label=(item?.title||row.title_key)+(row.episode?' · S'+row.season+' E'+row.episode:'');const line=el('div',null,'viewing-match');line.append(el('strong',label),el('small','Last recorded completion · '+new Date(row.stamp).toLocaleDateString()));recorded.append(line)}
  if(!state.history.length)recorded.append(el('p','No reliably recorded completions yet.','quiet'));
  const imported=el('details',null,'release-calendar');imported.append(el('summary','Imported library records ('+state.imports.length+')'),el('p','These are imports, not playback events or original viewing dates. Earlier imports may not have provenance.','quiet'));
  for(const row of state.imports){imported.append(el('p',(titles.get(row.title_key)?.title||row.title_key)+' · '+row.source+' · '+new Date(row.imported).toLocaleDateString(),'quiet'))}
  const layout=el('div',null,'journal-layout'),left=el('div');left.append(editor,diary);layout.append(left,collections);content.replaceChildren(layout,recorded,imported);
 }
 box.append(el('summary','My viewing journal & collections'),el('p','Only you can see these notes, collections and recorded playback details.','quiet'),status,content);
 box.addEventListener('toggle',async()=>{if(!box.open||busy)return;busy=true;status.textContent='Loading your journal…';try{state=await api('/api/profile-actions/viewing-journal',{action:'read'});loaded=true;if(box.isConnected)render();status.textContent=''}catch(e){status.textContent=e.message}finally{busy=false}});
 return box;
}
