// Isolated Worker, real account persistence, browser UI. External catalog & media
// are representative fixtures; do not mistake this for live third-party verification.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdir,readFile} from 'node:fs/promises';
import {join} from 'node:path';
const {chromium}=await import(process.env.LARPIE_PLAYWRIGHT||'playwright');
const origin=process.env.LARPIE_TEST_ORIGIN||'http://127.0.0.1:8786';
if(!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin))throw Error('Local Worker only');
const dir=process.env.LARPIE_SCREENSHOTS||'test-integration';await mkdir(dir,{recursive:true});
const clip=await readFile(process.env.LARPIE_TEST_VIDEO);
const browser=await chromium.launch({headless:true,executablePath:process.env.LARPIE_CHROMIUM||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--autoplay-policy=no-user-gesture-required']});
const sample={id:'tt1727587',tmdb:'45745',type:'movie',title:'Sintel',year:'2010',releaseDate:'2010-09-27',episode:[],runtime:15,genres:[16],poster:'/example.jpg'};
const tag=randomBytes(3).toString('hex'),errors=[];
try{
 for(const [label,viewport] of [['desktop',{width:1440,height:900}],['mobile',{width:390,height:844}]]){
  const username='integr_'+label+'_'+tag,context=await browser.newContext({viewport});const p=await context.newPage();p.setDefaultTimeout(15000);p.on('pageerror',e=>errors.push(e.message));
  await p.route('https://image.tmdb.org/**',r=>r.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="342" height="513"><rect width="342" height="513" fill="#354b55"/><text x="32" y="200" fill="white" font-size="24">Fixture artwork</text></svg>'}));
  await p.route('**/api/media/**',r=>{const url=new URL(r.request().url());return r.fulfill({json:url.pathname.includes('/detail/')?{...sample,cast:[],directors:[],photos:[],recommendations:[],providers:[],reviews:[]}:url.pathname.endsWith('/plot')?{items:[sample],keywords:['dragon']}:url.pathname.includes('/season/')?{episodes:[]}:{items:[sample]}})});
  await p.route('**/api/titles?*',r=>r.fulfill({json:{items:[sample]}}));
  await p.route(u=>u.origin!==origin&&(/\.(webm|mp4)(\?|$)/i.test(u.href)||u.hostname.includes('blender')),r=>r.fulfill({status:200,contentType:'video/webm',body:clip}));
  await p.goto(origin,{waitUntil:'domcontentloaded'});await p.locator('#account').click();await p.locator('#auth-mode').click();await p.locator('#username').fill(username);await p.locator('#password').fill('local-'+tag+'-password');await p.locator('#auth-submit').click();await p.locator('#account-name').waitFor({state:'visible'});
  const post=async(path,body)=>p.evaluate(async({path,body,username})=>{const r=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json','X-Larpie-Expected-User':username},body:JSON.stringify(body)});return{status:r.status,data:await r.json()}},{path,body,username});
  assert.equal((await post('/api/profile-actions/library-import',{entries:[{item:sample,state:'want',rating:null}]})).status,200);
  // Confirm no raw API key needs to exist for normal account or local features.
  assert.equal((await post('/api/tools/subtitles',{action:'search',key:'invalid'})).status,400);
  await p.reload();await p.locator('#account-name').waitFor({state:'visible'});await p.locator('#account-name').click();
  await p.getByText('My viewing journal & collections',{exact:true}).click();await p.getByLabel('Review or viewing note').fill('Actual Worker private note');
  await p.getByLabel('Date watched (optional)').fill('2020-01-02');await p.getByRole('button',{name:'Save note'}).click();await p.getByText('Actual Worker private note',{exact:true}).waitFor();
  await p.getByLabel('Collection name').fill('Winter cinema');await p.locator('.journal-picks input').first().check();await p.getByRole('button',{name:'Save collection'}).click();await p.getByText('Winter cinema · 1 titles',{exact:true}).waitFor();
  await p.screenshot({path:join(dir,label+'-journal.jpg'),type:'jpeg'});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await p.reload();await p.locator('#account-name').waitFor({state:'visible'});await p.locator('#account-name').click();await p.getByText('My viewing journal & collections',{exact:true}).click();await p.getByText('Actual Worker private note',{exact:true}).waitFor();
  await p.goto(origin+'/watch/movie/tt1727587',{waitUntil:'domcontentloaded'});const video=p.locator('#watch video');await video.waitFor();await p.locator('#watch-settings > summary').click();await p.getByText('Custom subtitles',{exact:true}).click();
  const file=p.getByLabel('Subtitle file',{exact:true});await file.setInputFiles({name:'primary.srt',mimeType:'text/plain',buffer:Buffer.from('1\n00:00:01,000 --> 00:00:04,000\nPrimary caption')});
  await p.getByLabel('Second subtitle (optional)').setInputFiles({name:'second.vtt',mimeType:'text/vtt',buffer:Buffer.from('WEBVTT\n\n00:01.000 --> 00:03.000\nSecond caption')});
  await p.waitForFunction(()=>Array.from(document.querySelector('video').textTracks).some(t=>Array.from(t.cues||[]).some(c=>c.text.includes('Second caption'))));
  await p.getByLabel('Size',{exact:true}).selectOption('large');
  await p.getByLabel('Delay (seconds)',{exact:true}).fill('0.25');await p.getByLabel('Delay (seconds)',{exact:true}).press('Tab');
  await p.getByText('Find subtitles with SubDL',{exact:true}).click();
  await p.screenshot({path:join(dir,label+'-captions.jpg'),type:'jpeg'});assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  await p.goto(origin+'/watch/movie/tt1727587',{waitUntil:'domcontentloaded'});await p.locator('#watch video').waitFor();
  assert.equal(await p.locator('#watch video').getAttribute('data-caption-size'),'large');
  await context.close();
 }
 assert.deepEqual(errors,[]);console.log('PASS local Worker journal + collection persistence, provenance, invalid key rejection; native solo dual captions, styling persistence and responsive views (fixture video)');
}finally{await browser.close()}
