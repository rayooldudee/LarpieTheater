import {normalizeSource} from './source-registry.js';
export function initSourceManager(api){
 const get=id=>document.getElementById(id),dialog=get('source-manager-dialog'),form=get('source-manager-form'),nav=get('source-manager-nav'),status=get('managed-status');
 let current=null,rows=[],key=null,generation=0,dirty=false;
 const field=id=>get('managed-'+id);
 function stopPreview(){const v=field('preview');v.pause();v.removeAttribute('src');v.load();v.hidden=true}
 function fields(){
  const type=field('type'),kind=field('kind');
  type.querySelector('option[value=site]').disabled=kind.value!=='link';
  if(kind.value!=='link'&&type.value==='site')type.value='movie';
  get('managed-title-fields').hidden=type.value==='site';field('id').required=type.value!=='site';
  get('managed-episode-fields').hidden=type.value!=='tv';
  get('managed-timeline-fields').hidden=kind.value!=='direct';
 }
 field('type').onchange=field('kind').onchange=fields;
 function edit(row){
  stopPreview();form.reset();key=row?.key||null;
  field('edit-heading').textContent=key?'Edit source':'Add a source';
  if(row){
   for(const name of ['label','kind','url','type','id','rights','priority','timeline'])field(name).value=row[name]??'';
   field('season').value=row.episode?.[0]??1;field('episode').value=row.episode?.[1]??1;field('enabled').checked=row.enabled;
  }
  fields();status.textContent='';
 }
 function input(){
  return {label:field('label').value,kind:field('kind').value,url:field('url').value,type:field('type').value,id:field('id').value,rights:field('rights').value,priority:Number(field('priority').value),timeline:field('timeline').value,episode:[Number(field('season').value),Number(field('episode').value)],enabled:field('enabled').checked};
 }
 function button(text,fn){const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=fn;return b}
 function render(){
  const list=get('managed-source-list');list.replaceChildren();
  if(!rows.length){list.textContent='No custom sources yet.';return}
  for(const row of rows){
   const line=document.createElement('div');line.className='managed-source-row';
   const copy=document.createElement('div'),name=document.createElement('strong'),detail=document.createElement('small');
   name.textContent=row.label;
   detail.textContent=[row.kind,row.type==='site'?'Provider website':row.id+(row.type==='tv'?' · S'+row.episode[0]+' E'+row.episode[1]:''),'Priority '+row.priority,row.enabled?'Enabled':'Disabled'].join(' · ');
   copy.append(name,detail);
   line.append(copy,button('Edit',()=>edit(row)),button(row.enabled?'Disable':'Enable',()=>save({action:'save',key:row.key,source:{...row,enabled:!row.enabled}})),button('Remove',()=>{if(confirm('Remove '+row.label+'?'))save({action:'delete',key:row.key})}));
   list.append(line);
  }
 }
 async function save(body){
  const id=generation;const controls=[...dialog.querySelectorAll('button')].filter(b=>!b.hasAttribute('data-close'));controls.forEach(b=>b.disabled=true);
  try{
   const data=await api('/api/source-manager',body);
   if(id!==generation)return;
   rows=data.sources;dirty=true;render();edit();status.textContent='Saved. Refresh Larpie to apply the new source list and permissions.';field('refresh').hidden=false;
  }catch(e){if(id===generation)status.textContent=e.message}
  finally{controls.forEach(b=>b.disabled=false)}
 }
 nav.onclick=async()=>{
  get('site-menu').open=false;
  const id=generation;
  try{const data=await api('/api/source-manager');if(id!==generation)return;rows=data.sources;render();edit();field('refresh').hidden=!dirty;dialog.showModal()}
  catch(e){get('home-status').textContent=e.message}
 };
 form.onsubmit=e=>{e.preventDefault();const source=normalizeSource(input());if(!source){status.textContent='Check the URL, title fields, priority and permission reference. Public HTTPS links only.';return}save({action:'save',key,source})};
 field('cancel').onclick=()=>edit();
 field('refresh').onclick=()=>location.reload();
 field('check').onclick=()=>{
  stopPreview();
  const source=normalizeSource(input());
  if(!source){status.textContent='Complete the required source fields first.';return}
  if(source.kind!=='direct'){
   window.open(source.url,'_blank','noopener,noreferrer');status.textContent='Opened provider URL. Confirm access manually; this does not verify embedded playback.';return
  }
  if(dirty||!rows.some(row=>row.url===source.url&&row.kind==='direct'&&row.enabled)){status.textContent='Save and refresh first so the media origin is permitted.';return}
  const v=field('preview');v.hidden=false;
  status.textContent='Checking media…';
  v.onloadeddata=()=>{status.textContent='Media loaded in this browser.'};
  v.onerror=()=>{status.textContent='Could not load media in this browser.'};
  v.src=source.url;
 };
 dialog.addEventListener('close',stopPreview);
 return {
  async accountChanged(name){
   current=name;const id=++generation;nav.hidden=true;rows=[];key=null;stopPreview();
   if(dialog.open)dialog.close();
   if(!name)return;
   try{const data=await api('/api/auth/session');if(id===generation&&current===name&&data.user===name&&data.sourceOwner===true)nav.hidden=false}catch{}
  },
  showWebsites(websites){
   const trigger=get('provider-websites-nav'),list=get('provider-websites-list');trigger.hidden=!websites.length;list.replaceChildren();
   for(const site of websites){const a=document.createElement('a');a.className='button';a.href=site.url;a.target='_blank';a.rel='noopener noreferrer';a.textContent=site.label+' ↗';list.append(a)}
   trigger.onclick=()=>{get('site-menu').open=false;get('provider-websites-dialog').showModal()};
  }
 };
}
