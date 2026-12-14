export function initSeasonalDecor(){
 const canvas=document.getElementById('seasonal-snow'),toggle=document.getElementById('snow-toggle');
 if(!canvas||!toggle||document.body.dataset.season!=='christmas')return;
 const ctx=canvas.getContext('2d');if(!ctx)return;
 const reduced=matchMedia('(prefers-reduced-motion: reduce)');
 let enabled=true;
 try{enabled=localStorage.getItem('larpie:snow')!=='off'}catch{}
 let width=0,height=0,particles=[],raf=0,last=0,wind=0,target=0;
 const random=(a,b)=>a+Math.random()*(b-a);
 function resize(){
  width=innerWidth;height=innerHeight;
  const dpr=Math.min(devicePixelRatio||1,1.5);
  canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);
  ctx.setTransform(dpr,0,0,dpr,0,0);
  particles=Array.from({length:Math.max(20,Math.min(95,Math.round(width*height/18000)))},()=>({x:random(0,width),y:random(0,height),r:random(.65,2.4),speed:random(14,39),phase:random(0,Math.PI*2),alpha:random(.25,.72)}));
 }
 function allowed(){
  const watch=document.getElementById('watch-page');
  return enabled&&!reduced.matches&&!document.hidden&&!document.fullscreenElement&&!document.body.classList.contains('in-party')&&(!watch||watch.hidden)&&!document.querySelector('dialog[open]');
 }
 function draw(time){
  raf=0;
  if(!allowed()){sync();return}
  const dt=last?Math.min(.05,(time-last)/1000):.016;last=time;
  wind+=(target-wind)*Math.min(1,dt*2.5);
  ctx.clearRect(0,0,width,height);
  for(const p of particles){
   p.phase+=dt*.7;p.y+=p.speed*dt;p.x+=(Math.sin(p.phase)*8+wind*(.45+p.r*.25))*dt;
   if(p.y>height+5){p.y=-5;p.x=random(0,width)}
   if(p.x<-5)p.x=width+5;if(p.x>width+5)p.x=-5;
   ctx.beginPath();ctx.arc(p.x,p.y,p.r,0,Math.PI*2);ctx.fillStyle='rgba(248,252,255,'+p.alpha+')';ctx.fill();
  }
  raf=requestAnimationFrame(draw);
 }
 function sync(){
  const active=allowed();if(canvas.hidden===active)canvas.hidden=!active;
  if(!active){if(raf)cancelAnimationFrame(raf);raf=0;last=0;return}
  if(!raf){last=0;raf=requestAnimationFrame(draw)}
 }
 function updateToggle(){
  toggle.hidden=false;toggle.disabled=reduced.matches;
  toggle.textContent=reduced.matches?'Snow effects: reduced motion':enabled?'Snow effects: on':'Snow effects: off';
  toggle.setAttribute('aria-pressed',String(enabled&&!reduced.matches));sync();
 }
 toggle.onclick=()=>{enabled=!enabled;try{localStorage.setItem('larpie:snow',enabled?'on':'off')}catch{}updateToggle()};
 window.addEventListener('pointermove',e=>{if(e.pointerType==='mouse')target=(e.clientX/Math.max(1,width)*2-1)*47},{passive:true});
 document.addEventListener('pointerleave',()=>{target=0});
 window.addEventListener('resize',()=>{resize();sync()},{passive:true});
 document.addEventListener('visibilitychange',sync);document.addEventListener('fullscreenchange',sync);
 reduced.addEventListener('change',updateToggle);
 // Observe state transitions without reacting to every catalog/card mutation.
 const observer=new MutationObserver(records=>{if(records.some(r=>r.target===document.body||r.target.id==='watch-page'||r.target.tagName==='DIALOG'))sync()});
 observer.observe(document.body,{attributes:true,subtree:true,attributeFilter:['hidden','open','class']});
 resize();updateToggle();
}
