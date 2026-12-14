// Local Worker browser integration. Uses disposable accounts and a synthetic
// microphone file; verifies real browser-to-browser WebRTC/RTP, not physical mic or TURN.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mkdtemp,writeFile,rm,mkdir} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const {chromium}=await import(process.env.LARPIE_PLAYWRIGHT || 'playwright');
const origin=process.env.LARPIE_TEST_ORIGIN || 'http://localhost:8786';
if(!/^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(origin)) throw Error('Local disposable Worker only');
const temp=await mkdtemp(join(tmpdir(),'larpie-rtc-'));
const rate=48000, length=rate*8;
const wave=Buffer.alloc(44+length*2);
wave.write('RIFF');wave.writeUInt32LE(wave.length-8,4);wave.write('WAVEfmt ',8);
wave.writeUInt32LE(16,16);wave.writeUInt16LE(1,20);wave.writeUInt16LE(1,22);wave.writeUInt32LE(rate,24);wave.writeUInt32LE(rate*2,28);wave.writeUInt16LE(2,32);wave.writeUInt16LE(16,34);wave.write('data',36);wave.writeUInt32LE(length*2,40);
for(let i=0;i<length;i++)wave.writeInt16LE(Math.round(15000*Math.sin(2*Math.PI*440*i/rate)*(0.75+0.25*Math.sin(2*Math.PI*i/rate))),44+i*2);
const wav=join(temp,'tone.wav');await writeFile(wav,wave);
const browser=await chromium.launch({headless:true,executablePath:process.env.LARPIE_CHROMIUM||undefined,args:['--no-sandbox','--disable-dev-shm-usage','--use-fake-device-for-media-stream','--use-fake-ui-for-media-stream','--use-file-for-fake-audio-capture='+wav,'--autoplay-policy=no-user-gesture-required','--allow-loopback-in-peer-connection']});
const shotDir=process.env.LARPIE_SCREENSHOTS;
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
async function eventually(fn,message,ms=10000){const end=Date.now()+ms;let observed;do{observed=await fn();if(observed)return observed;await sleep(180)}while(Date.now()<end);throw Error(message)}
const errors=[];
const tag=randomBytes(4).toString('hex'),password='local-'+randomBytes(16).toString('hex');
async function client(name,viewport){
 const context=await browser.newContext({viewport,permissions:['microphone']});
 await context.addInitScript(()=>{
  const PC=RTCPeerConnection;window.testPeers=[];
  window.RTCPeerConnection=class extends PC {constructor(...args){super(...args);window.testPeers.push(this)}};
 });
 const page=await context.newPage();page.setDefaultTimeout(10000);
 page.on('pageerror',e=>errors.push(e.message));
 await page.goto(origin,{waitUntil:'domcontentloaded'});
 await page.locator('#account').click();await page.locator('#auth-mode').click();await page.locator('#username').fill(name);
 await page.locator('#password').fill(password);await page.locator('#auth-submit').click();await page.locator('#account-name').waitFor({state:'visible'});
 return page;
}
const stats=p=>p.evaluate(async()=>{
 const pc=window.testPeers.findLast(p=>p.connectionState==='connected');
 if(!pc)return null;
 const report=await pc.getStats();let sent=0,received=0,energy=0;
 for(const s of report.values()){
  if(s.type==='outbound-rtp'&&s.kind==='audio')sent+=s.bytesSent||0;
  if(s.type==='inbound-rtp'&&s.kind==='audio'){received+=s.bytesReceived||0;energy+=s.totalAudioEnergy||0;}
 }
 return {sent,received,energy,enabled:pc.getSenders().some(s=>s.track?.enabled)};
});
try{
 const a=await client('qa_a_'+tag,{width:1440,height:900}),b=await client('qa_b_'+tag,{width:390,height:844});
 await a.locator('#party-nav').click();await a.locator('#create-room').click();if(await a.locator('#create-party-dialog').isVisible())await a.locator('#create-party-form .primary').click();await a.locator('#party-workspace').waitFor({state:'visible'});
 await a.waitForFunction(()=>/^#room=/.test(location.hash));
 // Same-document navigation from the existing home page must join as well.
 const invite=a.url();await b.goto(invite,{waitUntil:'domcontentloaded'});await b.locator('#party-workspace').waitFor({state:'visible'});
 await a.waitForFunction(()=>document.querySelectorAll('#members li').length===2);
 await a.locator('#chat').fill('Local two-browser acceptance');await a.locator('#chat').press('Enter');
 if(!(await b.locator('#chat').isVisible()))await b.locator('#toggle-chat').click();
 await b.getByText('Local two-browser acceptance',{exact:true}).waitFor();
 for(const p of [a,b]){await p.locator('#voice-join').click();await p.locator('#mute').waitFor({state:'visible'});}
 await eventually(async()=> (await stats(a)) && (await stats(b)), 'No connected audio peers',25000);
 assert.equal((await stats(a)).enabled,false);assert.equal((await stats(b)).enabled,false);
 for(const p of [a,b])await p.locator('#mute').click();
 await eventually(async()=>{const x=await stats(a),y=await stats(b);return x?.received>0&&y?.received>0&&x?.energy>0.001&&y?.energy>0.001},'No measurable received audio energy',15000);
 const activeA=await stats(a),activeB=await stats(b);console.log('PASS bidirectional decoded synthetic microphone audio',JSON.stringify({a:activeA,b:activeB}));
 await a.locator('#mute').click();await sleep(500);const quiet=await stats(b);await sleep(800);const after=await stats(b);
 assert.equal((await stats(a)).enabled,false);assert.ok(after.energy-quiet.energy<0.003,'Receiver still decoded substantial audio while muted');
 console.log('PASS receiver-side mute (audio energy delta '+(after.energy-quiet.energy).toFixed(6)+')');
 await a.locator('#audio-settings').click();await a.locator('#voice-mode').selectOption('ptt');
 await a.locator('[data-close=voice-settings-dialog]').click();await a.locator('#mute').click();
 assert.equal((await stats(a)).enabled,false);
 const beforePTT=await stats(b);await a.locator('#push-to-talk').focus();await a.keyboard.down('Space');await sleep(1000);
 const during=await stats(b);assert.ok((await stats(a)).enabled);assert.ok(during.energy-beforePTT.energy>0.001);
 await a.keyboard.up('Space');await sleep(500);assert.equal((await stats(a)).enabled,false);
 console.log('PASS push-to-talk sender and receiver');
 await a.locator('#minimize-room').click();await a.locator('[data-page=movies]').click();assert.ok(await a.locator('#party-dock').isVisible());assert.ok(await stats(a));
 await a.locator('#dock-return').click();assert.ok(await a.locator('#party-workspace').isVisible());
 console.log('PASS voice remains connected while browsing and returning');
 if(shotDir){await mkdir(shotDir,{recursive:true});await a.screenshot({path:join(shotDir,'phase6-party-desktop.jpg'),type:'jpeg'});await b.screenshot({path:join(shotDir,'phase6-party-mobile.jpg'),type:'jpeg'});}
 assert.deepEqual(errors,[]);
}finally{await browser.close();await rm(temp,{recursive:true,force:true})}
