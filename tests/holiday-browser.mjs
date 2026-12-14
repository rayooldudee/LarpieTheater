import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
const {chromium}=await import(process.env.LARPIE_PLAYWRIGHT||'playwright');
const browser=await chromium.launch({headless:true,executablePath:process.env.LARPIE_CHROMIUM||undefined,args:['--no-sandbox']});
const origin=process.env.LARPIE_TEST_ORIGIN||'http://127.0.0.1:8787';
if(!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin))throw Error('Local Worker only');
const dir='test-holiday';await mkdir(dir,{recursive:true});
const item={id:'80001',tmdb:'80001',type:'movie',title:'Holiday fixture',releaseDate:'2026-12-10',year:'2026',backdrop:'/test.jpg',poster:'/test.jpg',overview:'Local fixture',score:7,genres:[],episode:[]};
const rooms=[{id:'a'.repeat(32),name:'Movie Night',host:'ray',owner:'ray',visibility:'public',count:2,capacity:8},{id:'b'.repeat(32),name:'Snow Party',host:'alice',visibility:'private',count:1,capacity:8}];
try{
 for(const [name,viewport] of [['desktop',{width:1440,height:900}],['mobile',{width:390,height:844}]]){
  const context=await browser.newContext({viewport,timezoneId:'America/Chicago'});
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.addInitScript(()=>{const RealDate=Date;const fixed=new RealDate('2026-12-13T20:00:00Z').getTime();const started=RealDate.now();class HolidayDate extends RealDate{constructor(...args){super(...(args.length?args:[fixed+RealDate.now()-started]))}static now(){return fixed+RealDate.now()-started}}window.Date=HolidayDate;});
  await page.route('**/api/media/**',r=>r.fulfill({json:{items:[item]}}));
  await page.route('**/api/titles?*',r=>r.fulfill({json:{items:[item]}}));
  await page.route('https://image.tmdb.org/**',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="342" height="513"><rect width="342" height="513" fill="#405267"/></svg>'}));
  await page.route('**/api/auth/session',r=>r.fulfill({json:{user:'ray'}}));
  await page.route('**/api/rooms',r=>r.fulfill({json:{rooms}}));
  await page.route('**/api/rooms/*/join',r=>r.fulfill({status:403,json:{error:'Incorrect party password.'}}));
  await page.goto(origin,{waitUntil:'domcontentloaded'});
  await page.locator('#holiday-feature .holiday-preview').first().waitFor();
  assert.ok(await page.locator('.brand-festive').isVisible());
  assert.ok(await page.locator('#seasonal-snow').isVisible());
  assert.ok(await page.evaluate(()=>{const h=document.getElementById('holiday-feature'),genre=document.getElementById('genre-shelf');const recent=[...document.querySelectorAll('#dynamic-sections h2')].find(n=>n.textContent==='Recent movies');return !!recent&&!!(recent.compareDocumentPosition(h)&Node.DOCUMENT_POSITION_FOLLOWING)&&!!(h.compareDocumentPosition(genre)&Node.DOCUMENT_POSITION_FOLLOWING)}));
  await page.locator('#holiday-feature').scrollIntoViewIfNeeded();await page.screenshot({path:dir+'/'+name+'-holiday.png'});
  await page.locator('#party-nav').click();
  await page.locator('#party-directory-list .party-directory-row').first().waitFor();
  await page.locator('#party-search').fill('@ALICE');
  assert.equal(await page.locator('#party-directory-list .party-directory-row').count(),1);
  await page.locator('#party-search').fill('snow');
  await page.locator('#party-directory-list .party-directory-row').click();
  await page.locator('#party-join-password').fill('bad-password');
  await page.locator('#party-password-form button.primary').click();
  await page.getByText('Incorrect party password.',{exact:true}).waitFor();
  assert.equal(await page.locator('#seasonal-snow').isVisible(),false);
  await page.screenshot({path:dir+'/'+name+'-party.png'});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.deepEqual(errors,[]);
  await context.close();
 }
 console.log('PASS seasonal desktop/mobile: logo, snow, shelf order, host/name search, private password rejection, modal snow suspension, no viewport overflow or page exceptions');
}finally{await browser.close()}
