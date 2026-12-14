import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {chromium} from 'playwright';
const origin='http://127.0.0.1:8787';
const shot='test-motion';
await mkdir(shot,{recursive:true});
const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
const items=Array.from({length:10},(_,i)=>({id:String(71000+i),tmdb:String(71000+i),type:i%2?'tv':'movie',title:'Test feature '+(i+1),year:'2026',releaseDate:'2026-01-01',backdrop:'/test'+i+'.jpg',poster:'/test'+i+'.jpg',overview:'A short fictional synopsis for local motion validation.',genres:[],episode:[],score:7.4,feature:'Fixture'}));
async function pageFor(viewport,reducedMotion='no-preference'){
 const context=await browser.newContext({viewport,reducedMotion});
 const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.route('**/api/media/spotlight?*',r=>r.fulfill({json:{items}}));
 await page.route('**/api/media/upcoming?*',r=>r.fulfill({json:{items:[{...items[0],id:'99999',title:'Future fixture',releaseDate:'2099-01-01',score:9.9}]}}));
 await page.route('https://image.tmdb.org/**',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><rect width="1280" height="720" fill="#405267"/></svg>'}));
 await page.goto(origin,{waitUntil:'domcontentloaded'});
 return {context,page,errors};
}
try{
 for(const [name,viewport] of [['desktop',{width:1440,height:900}],['mobile',{width:390,height:844}]]){
  const {context,page,errors}=await pageFor(viewport);
  const intro=page.locator('#theater-intro');
  await intro.waitFor({state:'visible',timeout:5000});
  await page.screenshot({path:shot+'/'+name+'-ident.png'});
  await intro.waitFor({state:'hidden',timeout:3000});
  await page.waitForFunction(()=>document.getElementById('hero-title').textContent==='Test feature 1');
  await page.mouse.move(viewport.width-2,viewport.height-2);
  await page.waitForFunction(()=>document.getElementById('hero-title').textContent==='Test feature 2',null,{timeout:10000});
  await page.screenshot({path:shot+'/'+name+'-transition.png'});
  await page.locator('#feature-pause').click();await page.locator('#feature-pause').evaluate(n=>n.blur());await page.mouse.move(viewport.width-2,viewport.height-2);
  const paused=await page.locator('#hero-title').textContent();
  await page.waitForTimeout(7400);
  assert.equal(await page.locator('#hero-title').textContent(),paused);
  const future=page.locator('.media-tile').filter({hasText:'Future fixture'}).first();
  await future.waitFor({state:'attached'});
  assert.equal(await future.locator('.tile-score').count(),0);
  assert.ok(!(await future.getAttribute('aria-label')).includes('out of 10'));
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await page.screenshot({path:shot+'/'+name+'-rest.png'});
  assert.deepEqual(errors,[]);
  await context.close();
 }
 const {context,page}=await pageFor({width:390,height:844},'reduce');
 await page.waitForFunction(()=>document.getElementById('hero-title').textContent==='Test feature 1');
 assert.equal(await page.locator('#theater-intro').isVisible(),false);
 assert.equal(await page.locator('#feature-pause').isVisible(),false);
 await page.waitForTimeout(7400);
 assert.equal(await page.locator('#hero-title').textContent(),'Test feature 1');
 await context.close();
 console.log('PASS actual Chromium desktop/mobile: automatic ident and rotation, pause, upcoming rating suppression, reduced motion, viewport width, no JS exceptions');
}finally{await browser.close()}
