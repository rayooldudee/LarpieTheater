import assert from 'node:assert/strict';
import {mkdir,readFile,mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {execFileSync} from 'node:child_process';
import {chromium} from 'playwright';
const origin='http://127.0.0.1:8787',tmp=await mkdtemp(join(tmpdir(),'larpie-player-'));
const file=join(tmp,'fixture.webm');
execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','testsrc2=size=320x180:rate=15','-t','20','-c:v','libvpx','-b:v','200k','-pix_fmt','yuv420p','-an',file]);
const data=await readFile(file);
const browser=await chromium.launch({headless:true,args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
await mkdir('test-cinema',{recursive:true});
try{
 for(const [name,viewport] of [['desktop',{width:1440,height:900}],['mobile',{width:390,height:844}]]){
  const context=await browser.newContext({viewport});
  const page=await context.newPage();page.setDefaultTimeout(20000);
  const errors=[];page.on('pageerror',e=>errors.push(e.message));
  let blockAll=false,attempts=0;
  await page.route('https://video.blender.org/**',r=>{attempts++;return r.abort('failed')});
  await page.route('https://upload.wikimedia.org/**',r=>{
    attempts++;if(blockAll)return r.abort('failed');
    const range=r.request().headers().range;
    if(range){const m=/bytes=(\d+)-(\d*)/.exec(range);if(m){const start=Number(m[1]),end=Math.min(data.length-1,m[2]?Number(m[2]):data.length-1);if(start<data.length)return r.fulfill({status:206,headers:{'content-type':'video/webm','accept-ranges':'bytes','content-range':'bytes '+start+'-'+end+'/'+data.length},body:data.subarray(start,end+1)})}}
    return r.fulfill({status:200,contentType:'video/webm',headers:{'accept-ranges':'bytes'},body:data});
  });
  await page.goto(origin+'/watch/movie/tt1254207',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>document.getElementById('server').value==='1'&&document.querySelector('#screen video')?.readyState>=2);
  assert.ok(await page.locator('.cinema-controls').isVisible());
  assert.equal(await page.locator('#server').locator('option').count(),3);
  await page.locator('#check-source').click();
  assert.match(await page.locator('#source-health').innerText(),/verified/);
  await page.locator('#screen video').evaluate(v=>{v.currentTime=7});
  await page.locator('#quick-next-source').click();
  await page.waitForFunction(()=>document.getElementById('server').value==='2'&&document.querySelector('#screen video')?.readyState>=2);
  assert.ok(await page.locator('#screen video').evaluate(v=>v.currentTime>=6));
  await page.locator('#source-open').click();
  await page.locator('#auto-source').uncheck();
  await page.locator('#server').selectOption('0');
  await page.waitForFunction(()=>document.getElementById('source-console').dataset.health==='error');
  assert.equal(await page.locator('#server').inputValue(),'0');
  await page.locator('#auto-source').check();
  blockAll=true;const before=attempts;
  await page.locator('#retry-player').click();
  await page.getByText('No remaining configured source could load. Retry or choose a source manually.').waitFor();
  assert.equal(await page.locator('#server').inputValue(),'2');
  assert.ok(attempts-before>=3);
  await page.waitForTimeout(300);
  const done=attempts;await page.waitForTimeout(300);assert.equal(attempts,done);
  blockAll=false;await page.locator('#server').selectOption('1');
  await page.waitForFunction(()=>document.querySelector('#screen video')?.readyState>=2);
  await page.locator('#watch-settings summary').click();
  await page.locator('#screen').scrollIntoViewIfNeeded();
  await page.screenshot({path:'test-cinema/'+name+'.png'});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
  assert.deepEqual(errors,[]);
  await context.close();
 }
 console.log('PASS desktop/mobile real local WebM playback, automatic failover, manual switch, resume, check source, opt-out, bounded exhaustion, viewport and JS exceptions');
}finally{await browser.close();await rm(tmp,{recursive:true,force:true})}
