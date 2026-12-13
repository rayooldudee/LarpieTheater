import test from 'node:test';
import assert from 'node:assert/strict';
import { VoiceGate } from '../public/voice-gate.js';
import { Voice } from '../public/voice.js';

test('render thread gate suppresses noise, passes speech, closes after 180ms and resets immediately',()=>{
  const gate = new VoiceGate();
  const output = new Float32Array(128);
  function block(x) {
    const input = new Float32Array(128).fill(x);
    gate.render(input, output, 48000);
    return output[0];
  }
  gate.configure();
  assert.equal(block(.9),0);
  gate.configure({enabled:true,sensitivity:.05});
  assert.equal(block(.04),0);
  assert.ok(block(.06) > .05);
  assert.ok(block(.01)>0);
  for(let i=0;i<70;i++) block(.001);
  assert.equal(block(.01),0);
  gate.configure({enabled:true,auto:true});
  for(let i=0;i<200;i++) assert.equal(block(.005),0);
  assert.ok(block(.1)>0);
  gate.configure({enabled:true,auto:true});
  for(let i=0;i<3750;i++) assert.equal(block(.020),0);
  assert.ok(block(.1)>0);
  gate.configure({enabled:true,ptt:true});
  assert.ok(block(.001)>0);
  gate.configure({enabled:false,ptt:true});
  assert.equal(block(.9),0);
});
test('listen-only never requests input, including when selecting a preference', async t=>{
  t.mock.method(globalThis,'fetch',async()=>({ok:true,json:async()=>({iceServers:[]})}));
  let calls=0;
  Object.defineProperty(navigator,'mediaDevices',{configurable:true,value:{getUserMedia(){calls++;throw Error()}}});
  t.after(()=>delete navigator.mediaDevices);
  const voice=new Voice(()=>true,()=>{});
  await voice.join('test',true);
  try {
    await voice.changeInput('device');
    assert.equal(calls,0);
    assert.equal(voice.active,true);
    assert.equal(voice.transmitting(),false);
  } finally {voice.leave()}
});

test('late permission after leaving stops capture before creating an audio graph', async t => {
  let release, stopped = false;
  const track = { enabled: true, stop() { stopped = true; } };
  const permission = new Promise(resolve => { release = resolve; });
  Object.defineProperty(navigator, 'mediaDevices', {configurable:true, value:{getUserMedia:()=>permission}});
  t.after(()=>delete navigator.mediaDevices);
  const voice = new Voice(()=>true, ()=>{});
  const pending = voice.capture(voice.generation, '');
  voice.leave();
  release({getAudioTracks:()=>[track], getTracks:()=>[track]});
  await pending;
  assert.equal(stopped,true);
  assert.equal(track.enabled,false);
  assert.equal(voice.stream,null);
});

test('suspend silences capture and destination and reconnect requires explicit unmute', () => {
  const voice = new Voice(()=>true, ()=>{});
  const raw = {enabled:false}, out = {enabled:false};
  let config;
  voice.raw = {getAudioTracks:()=>[raw]};
  voice.stream = {getAudioTracks:()=>[out]};
  voice.gate = {port:{postMessage:message=>{config=message;}}};
  voice.active = true;
  voice.applyControls();
  assert.ok(raw.enabled && out.enabled && config.enabled);
  voice.suspend();
  assert.deepEqual([raw.enabled,out.enabled,config.enabled],[false,false,false]);
  voice.resume();
  assert.deepEqual([raw.enabled,out.enabled,config.enabled],[false,false,false]);
  voice.mute();
  assert.ok(raw.enabled && out.enabled && config.enabled);
});

test('denied microphone cannot fall back to an unprocessed sender', async t => {
  t.mock.method(globalThis,'fetch',async()=>Response.json({iceServers:[]}));
  Object.defineProperty(navigator, 'mediaDevices', {configurable:true, value:{
    getUserMedia:async()=>{throw new Error('permission denied')}
  }});
  t.after(()=>delete navigator.mediaDevices);
  const voice = new Voice(()=>true, ()=>{});
  await voice.join('test');
  try {
    voice.mute();
    assert.equal(voice.transmitting(),false);
    assert.equal(voice.stream,null);
    assert.equal(voice.muted,true);
  } finally {voice.leave()}
});
