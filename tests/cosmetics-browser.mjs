// Actual local Wrangler accounts and room services; only external catalog imagery/data are fixtures.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {randomBytes} from 'node:crypto';
import {join} from 'node:path';
import {DECORATIONS} from '../public/holiday-catalog.mjs';
const {chromium}=await import(process.env.LARPIE_PLAYWRIGHT||'playwright');
const origin=process.env.LARPIE_TEST_ORIGIN||'http://127.0.0.1:8786';
if(!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin))throw Error('Local Worker only');
const dir=process.env.LARPIE_SCREENSHOTS||'test-cosmetics';await mkdir(dir,{recursive:true});
const browser=await chromium.launch({headless:true,executablePath:process.env.LARPIE_CHROMIUM||undefined,args:['--no-sandbox','--disable-dev-shm-usage']});
const run=randomBytes(4).toString('hex'),password='holiday-'+randomBytes(10).toString('hex');
const errors=[];
const sampleNames=['Snow at the Station','Evergreen Express','December Dreams','Winter in the City','A Little Wish','Light the Lantern','The Longest Night','Hearth & Home'];
const records=sampleNames.map((title,i)=>({id:String(80001+i),tmdb:String(80001+i),type:'movie',title,releaseDate:'2026-12-10',year:'2026',backdrop:'/winter-'+i+'.jpg',poster:'/winter-'+i+'.jpg',overview:'Representative sample film artwork and metadata used only in local visual QA.',score:7.6,genres:[10751],episode:[]}));
const palettes=[['#1d5574','#cfbc84'],['#724a5f','#ffd4b5'],['#2f6356','#ffe09b'],['#6b2f3c','#c08764'],['#1f2b4c','#e1a7ce'],['#344c61','#8ed8d0'],['#204642','#d5e4cf'],['#873e37','#efb07a']];
function poster(i){const [a,b]=palettes[i%palettes.length];const title=sampleNames[i%sampleNames.length];return `<svg xmlns="http://www.w3.org/2000/svg" width="342" height="513" viewBox="0 0 342 513"><defs><linearGradient id="g" x2="1" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="#141928"/></linearGradient><radialGradient id="m"><stop stop-color="${b}"/><stop offset="1" stop-color="${b}" stop-opacity="0"/></radialGradient></defs><rect width="342" height="513" fill="url(#g)"/><circle cx="233" cy="150" r="120" fill="url(#m)"/><path d="M0 408L95 255 164 369 252 214 342 408Z" fill="#111e2e"/><path d="M0 420Q80 367 156 421T342 412V513H0Z" fill="${b}" opacity=".36"/><path d="M64 418L64 330 31 367H98L64 330M252 454V348L207 406H297L252 348" fill="#162a2b" stroke="#345256"/><text x="171" y="52" text-anchor="middle" font-family="sans-serif" font-size="13" fill="#fff9df" letter-spacing="3">WINTER FILM · SAMPLE</text><text x="171" y="220" text-anchor="middle" font-family="Georgia" font-size="22" fill="#fff8e2">${title.replace('&','&amp;')}</text><text x="171" y="480" text-anchor="middle" font-family="sans-serif" font-size="15" fill="#fff9df">2026</text></svg>`;}
async function client(name,viewport,reducedMotion='no-preference'){
 const ctx=await browser.newContext({viewport,timezoneId:'America/Chicago',reducedMotion});
 const p=await ctx.newPage();p.setDefaultTimeout(13000);p.on('pageerror',e=>errors.push(e.message));
 await p.addInitScript(()=>{const R=Date,base=new R('2026-12-14T14:00:00Z').getTime(),started=R.now();class HolidayDate extends R{constructor(...args){super(...(args.length?args:[base+R.now()-started]))}static now(){return base+R.now()-started}}window.Date=HolidayDate;});
 await p.route('**/api/media/**',r=>r.fulfill({json:{items:records}}));
 await p.route('**/api/titles?*',r=>r.fulfill({json:{items:records}}));
 await p.route('https://image.tmdb.org/**',r=>r.fulfill({contentType:'image/svg+xml',body:poster(Number(r.request().url().match(/winter-(\d+)/)?.[1]||0))}));
 await p.goto(origin,{waitUntil:'domcontentloaded'});await p.locator('#holiday-feature .holiday-preview').first().waitFor();
 await p.locator('#account').click();await p.locator('#auth-mode').click();await p.locator('#username').fill(name);await p.locator('#password').fill(password);await p.locator('#auth-submit').click();await p.locator('#account-name .cosmetic-avatar[data-decoration]:not([data-decoration=none])').waitFor();
 return p;
}
async function openPicker(p){await p.locator('#account-name').click();await p.getByRole('button',{name:'Holiday cosmetics',exact:true}).click();await p.locator('#cosmetics-dialog[open]').waitFor();await p.waitForTimeout(250);}
async function choose(p,id){await p.locator('[data-decoration-choice='+id+']').click();await p.locator('#cosmetics-save').click();await p.locator('#cosmetics-dialog').waitFor({state:'hidden'});}
async function noOverflow(p){assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);}
try{
 const a=await client('winter_a_'+run,{width:1440,height:900}),b=await client('winter_b_'+run,{width:390,height:844});
 const defaultA=await a.locator('#account-name .cosmetic-avatar').getAttribute('data-decoration');assert.ok(DECORATIONS.some(d=>d.id===defaultA));
 for (const [p,name] of [[a,'desktop'],[b,'mobile']]){
  await p.locator('#holiday-feature .holiday-preview').first().waitFor();
  assert.equal(await p.locator('.navbar-lights-top').count(),1);assert.equal(await p.locator('.navbar-lights-bottom').count(),1);
  await p.locator('.brand').hover();
  await p.screenshot({path:join(dir,name+'-home.jpg'),type:'jpeg'});
  await p.locator('#holiday-feature').scrollIntoViewIfNeeded();await p.locator('.holiday-preview').first().hover();await p.screenshot({path:join(dir,name+'-campaign.jpg'),type:'jpeg'});
  await noOverflow(p);
  await openPicker(p);assert.equal(await p.locator('.cosmetic-choice').count(),25);assert.equal(await p.locator('#seasonal-snow').isVisible(),false);
  await p.screenshot({path:join(dir,name+'-picker.jpg'),type:'jpeg'});await noOverflow(p);
  await p.locator('#cosmetic-frame').selectOption('ice');await p.locator('#cosmetic-effect').selectOption('aurora');await choose(p,name==='desktop'?'globe':'hanukkah');
  await p.locator('#account-name .cosmetic-avatar[data-decoration="'+(name==='desktop'?'globe':'hanukkah')+'"]').waitFor();
  await p.screenshot({path:join(dir,name+'-profile.jpg'),type:'jpeg'});
  await p.reload();await p.locator('#account-name .cosmetic-avatar[data-decoration="'+(name==='desktop'?'globe':'hanukkah')+'"]').waitFor();
 }
 await openPicker(a);await a.locator('#cosmetics-enabled').uncheck();await a.locator('#cosmetics-save').click();await a.locator('#cosmetics-dialog').waitFor({state:'hidden'});
 await a.locator('#account-name .cosmetic-avatar[data-decoration=none]').waitFor();await a.reload();await a.locator('#account-name .cosmetic-avatar[data-decoration=none]').waitFor();
 await openPicker(a);await a.locator('#cosmetics-enabled').check();await choose(a,'lights');await a.locator('#account-name .cosmetic-avatar[data-decoration=lights]').waitFor();
 await a.locator('#party-nav').click();await a.locator('#create-room').click();if(await a.locator('#create-party-dialog').isVisible())await a.locator('#create-party-form .primary').click();
 await a.waitForFunction(()=>/^#room=/.test(location.hash));await a.locator('#party-workspace').waitFor({state:'visible'});
 await b.goto(a.url(),{waitUntil:'domcontentloaded'});await b.locator('#party-workspace').waitFor({state:'visible'});
 for(const p of [a,b]){
  await p.locator('#party-participants [data-decoration=lights]').waitFor();await p.locator('#party-participants [data-decoration=hanukkah]').waitFor();
 }
 await a.locator('#chat').fill('Holiday cosmetics acceptance');await a.locator('#chat').press('Enter');
 if(!(await b.locator('#chat').isVisible()))await b.locator('#toggle-chat').click();
 await b.getByText('Holiday cosmetics acceptance',{exact:true}).waitFor();
 await a.screenshot({path:join(dir,'desktop-party.jpg'),type:'jpeg'});await b.screenshot({path:join(dir,'mobile-party.jpg'),type:'jpeg'});
 await noOverflow(a);await noOverflow(b);
 await b.emulateMedia({reducedMotion:'reduce'});assert.equal(await b.locator('#seasonal-snow').isVisible(),false);
 assert.deepEqual(errors,[]);console.log('PASS real Worker avatar assignment, 24 picker assets, frames/effects, saved changes/reload, disable/re-enable, two actual room peers, chat, mobile bounds, modal snow and reduced motion');
}finally{await browser.close()}
