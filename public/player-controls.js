import { mountLocalCaptions } from './local-captions.js';

const playbackSourceCache = new Map();
const popupHeavy = new Set();
const popupEvents = [];

export function blockedKey(origin) {
  return 'lp:blocked:' + origin;
}
export function rememberBlocked(origin, storage = globalThis.localStorage) {
  try { storage?.setItem(blockedKey(origin), String(Date.now())); } catch {}
}
export function isBlocked(origin, now = Date.now(), storage = globalThis.localStorage) {
  try {
    const timestamp = Number(storage?.getItem(blockedKey(origin)));
    if (!timestamp) return false;
    if (now - timestamp > 7 * 24 * 60 * 60 * 1000) { storage.removeItem(blockedKey(origin)); return false; }
    return true;
  } catch { return false; }
}
export function clearBlocked(origin, storage = globalThis.localStorage) {
  try { storage?.removeItem(blockedKey(origin)); } catch {}
}
export function recordPopup(origin, now = Date.now()) {
  popupEvents.push({ origin, at: now });
  for (let i = popupEvents.length - 1; i >= 0; i--) {
    if (now - popupEvents[i].at > 30 * 1000) popupEvents.splice(i, 1);
  }
  const count = popupEvents.filter(event => event.origin === origin && now - event.at <= 30 * 1000).length;
  if (count > 2) popupHeavy.add(origin);
  return count > 2;
}
export function isPopupHeavy(origin) { return popupHeavy.has(origin); }

export function playbackSourceKey(item, mode) {
  const id = item?.tmdb || item?.id;
  return [item?.type, id, item?.episode?.[0] || '', item?.episode?.[1] || '', mode].join(':');
}

export async function fetchPlaybackSources(item, mode = 'standard', refresh = false) {
  const key = playbackSourceKey(item, mode);
  if (!refresh && playbackSourceCache.has(key)) return playbackSourceCache.get(key);
  const id = item?.tmdb || item?.id;
  const params = new URLSearchParams({ type: item.type, id, mode });
  if (item.type === 'tv') {
    params.set('season', String(item.episode?.[0] || 1));
    params.set('episode', String(item.episode?.[1] || 1));
  }
  const promise = fetch('/api/playback/sources?' + params, { headers: { Accept: 'application/json' }, cache: 'no-store' })
    .then(response => response.ok ? response.json() : null).catch(() => null);
  playbackSourceCache.set(key, promise);
  return promise;
}

export function reportPlayback(providerId, item, outcome, mode) {
  const body = { providerId, type: item.type, id: item.tmdb || item.id,
    season: item.episode?.[0], episode: item.episode?.[1], outcome, mode };
  navigator.sendBeacon('/api/playback/report', new Blob([JSON.stringify(body)], { type: 'application/json' }));
}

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

export function mountNativeControls(video, screen, dialog, { party, preferredLanguage, report, credit, settings, subtitleSearch }) {
  const panel = document.createElement('div');
  panel.className = 'player-controls native-player-controls';
  panel.setAttribute('role', 'group');
  panel.setAttribute('aria-label', 'Playback controls');
  const lifetime = new AbortController();
  const on = (target, event, listener) => {
    target?.addEventListener(event, listener, { signal: lifetime.signal });
  };
  const commands = new Map();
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
    const syncTransport = () => {
      syncAction(play, video.paused ? 'Play' : 'Pause', Boolean(video.error));
      back.disabled = ahead.disabled = !Number.isFinite(video.duration) || video.duration <= 0 || Boolean(video.error);
    };
    for (const event of ['play', 'pause', 'ended', 'durationchange', 'error', 'emptied']) on(video, event, syncTransport);
    syncTransport();
  }

  // Measured native stream properties, never imply ABR or an unavailable resolution selector.
  if(!party){
    const info=document.createElement('span');info.className='native-stream-info quiet';info.setAttribute('role','status');
    const update=(event)=>{const resolution=video.videoHeight?video.videoHeight+'p · ':'';const state=video.error?'Source unavailable':event?.type==='waiting'||event?.type==='stalled'?'Buffering…':video.readyState<1?'Loading metadata…':video.paused?'Paused':'Ready';const next=resolution+state;if(info.textContent!==next)info.textContent=next};
    for(const event of ['loadedmetadata','resize','playing','pause','waiting','stalled','canplay','error','emptied'])on(video,event,update);
    panel.append(info);update();
  }

  const mute = button('Mute', () => { video.muted = !video.muted; }, 'Could not change the volume.');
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

  const canFullscreen = Boolean(document.fullscreenEnabled && video.requestFullscreen);
  if (canFullscreen || video.webkitEnterFullscreen) {
    const full = button('Fullscreen', async () => {
      if (document.fullscreenElement === video) await document.exitFullscreen();
      else if (video.webkitDisplayingFullscreen) video.webkitExitFullscreen();
      else if (canFullscreen) await video.requestFullscreen();
      else video.webkitEnterFullscreen();
    }, 'Fullscreen is unavailable for this video.');
    shortcut(full, ['F'], 'F', 'Enter or exit fullscreen');
    const syncFull = () => syncAction(full,
      document.fullscreenElement === video || video.webkitDisplayingFullscreen ? 'Exit fullscreen' : 'Fullscreen',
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
    if (event.target !== video && (!panel.contains(event.target) || event.target.closest('select, summary, input, textarea, [contenteditable]'))) return;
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
  const releaseLocal = !party ? mountLocalCaptions(video,panel,selectCaption,{subtitleSearch}) : null;
  if (settings) settings.append(panel);
  else screen.after(panel);
  return () => {
    lifetime.abort();
    releaseLocal?.();
    panel.remove();
    attribution?.remove();
  };
}
