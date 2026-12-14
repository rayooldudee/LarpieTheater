import {DECORATIONS, FRAMES, EFFECTS, normalizeCosmetics} from './holiday-catalog.mjs';

const find=id=>DECORATIONS.find(d=>d.id===id);
export function paintCosmetics(node,source){
 const selection=normalizeCosmetics(source);
 const equipped=selection.holidayDecorEnabled;
 const deco=equipped?find(selection.avatarDecoration):null;
 node.classList.add('cosmetic-avatar');
 node.dataset.frame=equipped?selection.avatarFrame:'none';
 node.dataset.decoration=deco?.id||'none';
 if(deco){
  node.style.setProperty('--cosmetic-x',(deco.index%6)*20+'%');
  node.style.setProperty('--cosmetic-y',Math.floor(deco.index/6)*100/3+'%');
 }else{
  node.style.removeProperty('--cosmetic-x');node.style.removeProperty('--cosmetic-y');
 }
}
export function paintProfileEffect(node,source){
 const c=normalizeCosmetics(source);
 node.dataset.profileEffect=c.holidayDecorEnabled?c.profileEffect:'none';
}
const el=(tag,cls,txt)=>{const n=document.createElement(tag);if(cls)n.className=cls;if(txt)n.textContent=txt;return n};

export function cosmeticsPicker({save,avatar}){
 const dialog=document.getElementById('cosmetics-dialog');
 const cards=document.getElementById('cosmetic-grid'),status=document.getElementById('cosmetics-status');
 const enabled=document.getElementById('cosmetics-enabled'),frame=document.getElementById('cosmetic-frame'),effect=document.getElementById('cosmetic-effect');
 const preview=document.getElementById('cosmetic-preview'),label=document.getElementById('cosmetic-current');
 const submit=document.getElementById('cosmetics-save'),form=document.getElementById('cosmetics-form');
 let owner,selection,category='All',version=0;
 for(const [control,options] of [[frame,FRAMES],[effect,EFFECTS]])for(const {id,name} of options){const option=el('option',null,name);option.value=id;control.append(option)}
 const items=[{id:'none',name:'None',description:'Keep your avatar undecorated',group:'All'},...DECORATIONS];
 function update(){
  enabled.checked=selection.holidayDecorEnabled;frame.value=selection.avatarFrame;effect.value=selection.profileEffect;
  preview.replaceChildren(avatar(owner.name,owner.avatar,selection));
  paintProfileEffect(preview,selection);
  label.textContent=selection.holidayDecorEnabled?(find(selection.avatarDecoration)?.name||'No decoration'):'Decorations off';
  for(const button of cards.querySelectorAll('button'))button.setAttribute('aria-pressed',String(button.dataset.decorationChoice===selection.avatarDecoration));
 }
 function draw(){
  cards.replaceChildren(...items.filter(d=>d.id==='none'||category==='All'||category===d.group).map(d=>{
   const button=el('button','cosmetic-choice');button.type='button';button.dataset.decorationChoice=d.id;
   const look={...selection,avatarDecoration:d.id,avatarFrame:'none',profileEffect:'none',holidayDecorEnabled:true};
   button.append(avatar(owner.name,owner.avatar,look),el('strong',null,d.name),el('small',null,d.description));
   button.onclick=()=>{selection.avatarDecoration=d.id;selection.holidayDecorEnabled=true;update()};
   return button;
  }));update();
 }
 for(const group of ['All','Christmas','Winter','Whimsical','Traditions']){
  const tab=el('button','cosmetic-filter',group);tab.type='button';tab.dataset.category=group;tab.setAttribute('aria-pressed',String(group===category));tab.onclick=()=>{category=group;for(const n of dialog.querySelectorAll('.cosmetic-filter'))n.setAttribute('aria-pressed',String(n.dataset.category===group));draw()};document.getElementById('cosmetic-filters').append(tab)
 }
 enabled.onchange=()=>{selection.holidayDecorEnabled=enabled.checked;update()};
 frame.onchange=()=>{selection.avatarFrame=frame.value;update()};
 effect.onchange=()=>{selection.profileEffect=effect.value;update()};
 form.onsubmit=async e=>{
  e.preventDefault();const attempt=++version;submit.disabled=true;status.textContent='Saving your look…';
  try{await save({...selection});if(attempt===version&&dialog.open)dialog.close()}
  catch(err){if(attempt===version&&dialog.open)status.textContent=err.message||'Unable to save. Please try again.'}
  finally{if(attempt===version)submit.disabled=false}
 };
 dialog.addEventListener('close',()=>{version++;submit.disabled=false});
 return info=>{
  owner=info;selection=normalizeCosmetics(info);category='All';status.textContent='';
  for(const n of dialog.querySelectorAll('.cosmetic-filter'))n.setAttribute('aria-pressed',String(n.dataset.category==='All'));
  draw();if(!dialog.open)dialog.showModal();
 };
}
