import { icon } from './icons.js';
const captionKinds = new Set(['captions', 'subtitles']);
const languageNames = Intl.DisplayNames && new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' });

function trackName(track, index, fallback) {
  const language = track.language?.replaceAll('_', '-');
  let name;
  if (language) {
    try { name = languageNames?.of(language); } catch {}
  }
  return track.label || name || language || fallback + ' ' + (index + 1);
}

export function mountNativeControls(video, screen, dialog, { party, preferredLanguage, report, credit, settings, sourceAction }) {
  const panel = document.createElement('div');
  panel.className = 'player-controls native-player-controls';
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', 'Playback controls');
  const lifetime = new AbortController();
  const on = (target, event, listener) => {
    target?.addEventListener(event, listener, { signal: lifetime.signal });
  };
  const commands = new Map();
  const overlay=!party?document.createElement('div'):null;
  let transport,seek,clock,volume,hideTimer;
  const fmt=seconds=>{const n=Math.max(0,Math.floor(Number(seconds)||0));return (n>=3600?Math.floor(n/3600)+':':'')+String(Math.floor(n/60)%60).padStart(n>=3600?2:1,'0')+':'+String(n%60).padStart(2,'0')};
  if(overlay){
    overlay.className='cinema-controls';
    const top=document.createElement('div');top.className='cinema-top';
    const title=document.createElement('span');title.textContent=video.getAttribute('aria-label')?.replace(/ video$/,'')||'Larpie';
    const sources=document.createElement('button');sources.type='button';sources.textContent='Sources';sources.onclick=sourceAction;
    top.append(title,sources);overlay.append(top);
    const bottom=document.createElement('div');bottom.className='cinema-bottom';
    seek=document.createElement('input');seek.type='range';seek.min=0;seek.max=1000;seek.value=0;seek.setAttribute('aria-label','Seek through video');
    clock=document.createElement('span');clock.className='cinema-clock';
    transport=document.createElement('div');transport.className='cinema-transport';
    bottom.append(seek,transport);overlay.append(bottom);
    screen.append(overlay);screen.classList.add('cinema-screen');video.controls=false;
    function reveal(){
      overlay.classList.remove('controls-hidden');clearTimeout(hideTimer);
      if(!video.paused&&!video.ended)hideTimer=setTimeout(()=>{if(!overlay.contains(document.activeElement))overlay.classList.add('controls-hidden')},3200);
    }
    on(screen,'pointermove',reveal);on(screen,'pointerdown',reveal);on(overlay,'focusin',reveal);on(overlay,'focusout',reveal);
    on(video,'play',reveal);on(video,'pause',reveal);on(video,'ended',reveal);on(video,'error',reveal);
    on(video,'click',()=>{if(video.controls)return;video.paused?video.play().catch(()=>report('Playback could not start.')):video.pause()});
    const update=()=>{
      const duration=video.duration,valid=Number.isFinite(duration)&&duration>0;
      seek.disabled=!valid;
      seek.value=valid?Math.round(video.currentTime/duration*1000):0;
      seek.style.setProperty('--played',Number(seek.value)/10+'%');
      clock.textContent=fmt(video.currentTime)+' / '+(valid?fmt(duration):'—');
      seek.setAttribute('aria-valuetext',fmt(video.currentTime)+' of '+(valid?fmt(duration):'unknown duration'));
    };
    seek.oninput=()=>{if(Number.isFinite(video.duration))video.currentTime=Number(seek.value)/1000*video.duration};
    for(const event of ['loadedmetadata','durationchange','timeupdate','seeked','emptied'])on(video,event,update);
    update();reveal();
  }
  const shortcutHelp = new Map();

  function shortcut(control, keys, display, description) {
    control.setAttribute('aria-keyshortcuts', keys.join(' '));
    for (const key of keys) commands.set(key.toLowerCase(), control);
    shortcutHelp.set(control, [display, description]);
  }

  function button(name, action, problem) {
    const control = document.createElement('button');
    control.type = 'button';
    control.textContent = name;
    control.onclick = async () => {
      try { await action(); }
      catch { if (!lifetime.signal.aborted) report(problem); }
    };
    panel.append(control);
    return control;
  }

  function syncAction(control, next, busy) {
    control.textContent = next;
    control.disabled = busy;
  }

  if (!party) {
    const play = button('Play', () => video.paused ? video.play() : video.pause(),
      'Playback could not start. Try reloading the player.');
    const seekTo = delta => {
      video.currentTime = Math.max(0, Math.min(video.duration, video.currentTime + delta));
    };
    const back = button('−10s', () => seekTo(-10), 'Could not rewind this video.');
    const ahead = button('+10s', () => seekTo(10), 'Could not skip ahead in this video.');
    back.setAttribute('aria-label', 'Back 10 seconds');
    ahead.setAttribute('aria-label', 'Forward 10 seconds');
    shortcut(play, ['Space', 'K'], 'Space / K', 'Play or pause');
    shortcut(back, ['ArrowLeft', 'J'], '← / J', 'Back 10 seconds');
    shortcut(ahead, ['ArrowRight', 'L'], '→ / L', 'Forward 10 seconds');
    if(transport)transport.append(play,back,ahead);
    const syncTransport = () => {
      syncAction(play, video.paused ? 'Play' : 'Pause', Boolean(video.error));
      back.disabled = ahead.disabled = !Number.isFinite(video.duration) || video.duration <= 0 || Boolean(video.error);
    };
    for (const event of ['play', 'pause', 'ended', 'durationchange', 'error', 'emptied']) on(video, event, syncTransport);
    syncTransport();
  }

  const mute = button('Mute', () => { video.muted = !video.muted; }, 'Could not change the volume.');
  if(transport){
    transport.append(mute);
    volume=document.createElement('input');volume.type='range';volume.min=0;volume.max=1;volume.step=.05;volume.value=video.volume;volume.setAttribute('aria-label','Video volume');
    volume.oninput=()=>{video.volume=Number(volume.value);video.muted=Number(volume.value)===0};
    on(video,'volumechange',()=>{volume.value=video.muted?0:video.volume});
    transport.append(volume,clock);
  }
  shortcut(mute, ['M'], 'M', 'Mute or unmute video');
  const syncMute = () => { mute.textContent = video.muted ? 'Unmute' : 'Mute'; };
  on(video, 'volumechange', syncMute);
  syncMute();

  function selectTracks(name, action) {
    const label = document.createElement('label');
    label.className = 'native-track-control';
    const select = document.createElement('select');
    label.append(name + ' ', select);
    label.hidden = true;
    panel.append(label);
    select.onchange = () => action(select.value);
    return { label, select };
  }

  const textTracks = () => Array.from(video.textTracks || []).filter(track => captionKinds.has(track.kind));
  const audioTracks = () => Array.from(video.audioTracks || []);
  let lastCaption;
  let preferredApplied = false;
  function selectCaption(selected) {
    if (selected) lastCaption = selected;
    preferredApplied = true;
    for (const track of textTracks()) track.mode = track === selected ? 'showing' : 'disabled';
    syncCaptions();
  }
  const captions = selectTracks('Captions', value => selectCaption(textTracks()[Number(value)]));
  const audio = selectTracks('Audio track', value => {
    const selected = audioTracks()[Number(value)];
    if (!selected) return;
    for (const track of audioTracks()) track.enabled = track === selected;
    syncAudio();
  });
  const captionsToggle = button('CC', () => {
    const tracks = textTracks();
    if (tracks.some(track => track.mode === 'showing')) selectCaption(null);
    else selectCaption(tracks.includes(lastCaption) ? lastCaption : tracks[0]);
  }, 'Could not change captions.');
  if(transport)transport.append(captionsToggle);
  captionsToggle.setAttribute('aria-label', 'Toggle closed captions');
  shortcut(captionsToggle, ['C'], 'C', 'Turn captions on or off');

  function syncCaptions() {
    const tracks = textTracks();
    const active = tracks.findIndex(track => track.mode === 'showing');
    if (active !== -1) lastCaption = tracks[active];
    captions.select.value = String(active);
    captionsToggle.setAttribute('aria-pressed', String(active !== -1));
  }

  function syncAudio() {
    audio.select.value = String(audioTracks().findIndex(track => track.enabled));
  }

  function refreshTracks() {
    const tracks = textTracks();
    const sounds = audioTracks();
    captions.label.hidden = captionsToggle.hidden = !tracks.length;
    audio.label.hidden = sounds.length < 2;
    captions.select.replaceChildren(new Option('Off', '-1'),
      ...tracks.map((track, index) => new Option(trackName(track, index, 'Captions'), String(index))));
    audio.select.replaceChildren(
      ...sounds.map((track, index) => new Option(trackName(track, index, 'Audio'), String(index))));
    const language = preferredLanguage().toLowerCase();
    if (language && !preferredApplied) {
      const preferred = tracks.find(track => track.language?.toLowerCase().split(/[-_]/)[0] === language);
      if (preferred) selectCaption(preferred);
    }
    syncCaptions();
    syncAudio();
    updateHelp();
  }

  const fullscreenTarget=overlay?screen:video;
  const canFullscreen = Boolean(document.fullscreenEnabled && fullscreenTarget.requestFullscreen);
  if (canFullscreen || video.webkitEnterFullscreen) {
    const full = button('Fullscreen', async () => {
      if (document.fullscreenElement === fullscreenTarget) await document.exitFullscreen();
      else if (video.webkitDisplayingFullscreen) video.webkitExitFullscreen();
      else if (canFullscreen) await fullscreenTarget.requestFullscreen();
      else video.webkitEnterFullscreen();
    }, 'Fullscreen is unavailable for this video.');
    if(transport)transport.append(full);
    shortcut(full, ['F'], 'F', 'Enter or exit fullscreen');
    const syncFull = () => syncAction(full,
      document.fullscreenElement === fullscreenTarget || video.webkitDisplayingFullscreen ? 'Exit fullscreen' : 'Fullscreen',
      !video.videoWidth);
    for (const event of ['loadedmetadata', 'emptied', 'webkitbeginfullscreen', 'webkitendfullscreen']) on(video, event, syncFull);
    on(document, 'fullscreenchange', syncFull);
    syncFull();
  }

  const standardPiP = Boolean(document.pictureInPictureEnabled && video.requestPictureInPicture);
  const webkitPiP = !standardPiP && Boolean(video.webkitSetPresentationMode && video.webkitSupportsPresentationMode);
  if (!video.disablePictureInPicture && (standardPiP || webkitPiP)) {
    const inPiP = () => document.pictureInPictureElement === video || video.webkitPresentationMode === 'picture-in-picture';
    const pip = button('Picture in picture', async () => {
      if (standardPiP) {
        if (inPiP()) await document.exitPictureInPicture();
        else await video.requestPictureInPicture();
      } else video.webkitSetPresentationMode(inPiP() ? 'inline' : 'picture-in-picture');
    }, 'Picture in picture is unavailable for this video.');
    if(transport)transport.append(pip);
    const syncPiP = () => {
      pip.hidden = webkitPiP && !video.webkitSupportsPresentationMode('picture-in-picture');
      syncAction(pip, inPiP() ? 'Exit picture in picture' : 'Picture in picture', !video.videoWidth);
    };
    for (const event of ['loadedmetadata', 'emptied', 'enterpictureinpicture', 'leavepictureinpicture',
      'webkitpresentationmodechanged']) on(video, event, syncPiP);
    syncPiP();
  }

  if (video.webkitShowPlaybackTargetPicker && !video.disableRemotePlayback) {
    const airplay = button('AirPlay', () => video.webkitShowPlaybackTargetPicker(),
      'Could not open AirPlay.');
    airplay.hidden = true;
    on(video, 'webkitplaybacktargetavailabilitychanged', event => { airplay.hidden = event.availability !== 'available'; });
  }

  if(overlay){
    const browserControls=button('Use browser controls',()=>{
      video.controls=!video.controls;
      overlay.hidden=video.controls;
      browserControls.textContent=video.controls?'Use Larpie controls':'Use browser controls';
    },'Could not change controls.');
    const gear=document.createElement('button');gear.type='button';gear.className='cinema-gear';gear.setAttribute('aria-label','Playback settings');gear.title='Playback settings';gear.append(icon('settings'));
    gear.onclick=sourceAction;transport.append(gear);
  }
  const help = document.createElement('details');
  help.className = 'native-shortcuts';
  const summary = document.createElement('summary');
  summary.textContent = 'Keyboard shortcuts';
  const list = document.createElement('dl');
  list.className = 'native-shortcut-list';
  const hint = document.createElement('p');
  hint.textContent = 'Focus the video or a playback control to use these keys.';
  help.append(summary, hint, list);
  panel.append(help);

  function updateHelp() {
    list.replaceChildren(...Array.from(shortcutHelp, ([control, [keys, description]]) => {
      if (control.hidden) return [];
      const term = document.createElement('dt');
      term.textContent = keys;
      const detail = document.createElement('dd');
      detail.textContent = description;
      return [term, detail];
    }).flat());
  }

  on(dialog, 'keydown', event => {
    if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    if (event.target !== video && (!(panel.contains(event.target)||overlay?.contains(event.target)) || event.target.closest('select, summary,input'))) return;
    const key = event.key === ' ' ? 'space' : event.key.toLowerCase();
    if (key === 'space' && event.target !== video) return;
    const control = commands.get(key);
    if (!control || control.hidden || control.disabled) return;
    event.preventDefault();
    if (!event.repeat || key === 'arrowleft' || key === 'arrowright') control.click();
  });

  for (const tracks of [video.textTracks, video.audioTracks]) {
    for (const event of ['addtrack', 'removetrack']) on(tracks, event, refreshTracks);
  }
  on(video.textTracks, 'change', syncCaptions);
  on(video.audioTracks, 'change', syncAudio);
  on(video, 'loadedmetadata', refreshTracks);
  refreshTracks();
  let attribution;
  if (credit) {
    attribution = document.createElement('p');
    attribution.className = 'native-player-credit quiet';
    const creator = document.createElement('a');
    creator.href = credit.url;
    creator.textContent = credit.name;
    const license = document.createElement('a');
    license.href = credit.licenseUrl;
    license.textContent = credit.license;
    for (const link of [creator, license]) {
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
    }
    attribution.append(creator, ' · ', license);
    if (settings) settings.after(attribution);
    else screen.after(attribution);
  }
  if (settings) settings.append(panel);
  else screen.after(panel);
  return () => {
    lifetime.abort();
    clearTimeout(hideTimer);
    overlay?.remove();screen.classList.remove('cinema-screen');
    panel.remove();
    attribution?.remove();
  };
}
