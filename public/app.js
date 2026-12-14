import { initIntro } from './intro.js';
import { initSeasonalDecor } from './seasonal-decor.js?v=holiday2';
import { filterParties } from './ui/party-search.js';
import { icon } from './icons.js';
import { avatar, paintAvatar, friendsDialog } from './social-ui.js?v=holiday2';
import { Voice } from './voice.js?v=51';
import { theater } from './theater.js?v=cinema1';
import { openFilmCredit, openFilmSources as downloadableSources, playbackSources, officialAnimeEpisode, isAnimeTitle } from './program.js?v=cinema1';
import { nextUntriedSource, resumeForSource } from './source-recovery.js';
import {setManagedSources,providerWebsites} from './authorized-sources.js';
import {initSourceManager} from './source-manager.js';
import { mountNativeControls } from './player-controls.js?v=cinema1';
import { initAccountSecurity } from './account-security.js?v=51';

import { providerAudioModes, providerSources, providerUrl, parseProviderEvent } from './provider-sources.js?v=51';
import { parseWatchPath, watchPath } from './watch-route.js?v=51';

const get = id => document.getElementById(id);
const screen = get('screen');
import { partyWorkspace } from './party-ui.js';
const workspace = partyWorkspace();
const watchPage = get('watch-page');
const watch = get('watch');
const localPositionKey = 'larpie:watch-positions';
let watchRequest = 0;
let accountReady;
let browseScroll;
let roomEpisodeHost = false;
let advanceEpisode;
let lastPlayed;
let user;
let authMode = 'login';
let afterAuth;
let roomId;
let roomMinimized = false;
const roomPeople = new Map();
const roomPeopleFetched = new Map();
let identityRevision=0;
document.addEventListener('larpie:identity',event=>{const person=event.detail;if(person?.name===user&&roomId){identityRevision++;roomPeople.set(person.name,person);roomPeopleFetched.set(person.name,Date.now());paintRoomPeople()}});
let roomInvite;
const invitePattern = /^[a-f0-9]{32}\.[a-f0-9]{32}$/;
let socket;
let reconnectTimer;
let retryCount = 0;
let ownId;
let hostId;
let shared;
let clockOffset = 0;
let current;
let frame;
let receivedPosition;
let observedAt = 0;
let observedPlaying = false;
let suppressUntil = 0;
let lastHostUpdate = 0;
let initialMedia;
let nativeSource = 0;
let selectedProvider = 0;
let providerAudio = 'standard';
let providerChoices = [];
let providerLifetime;
let youtubeAPI;
let releaseYouTube;
let youtubeSyncPlayer;
let releaseNativeControls;
let playbackSnapshot;
let failedSources=new Set(), sourceTimer, sourceHealth='idle';
const autoSource=get('auto-source');
try{autoSource.checked=localStorage.getItem('larpie:auto-source')!=='0'}catch{}
autoSource.onchange=()=>{try{localStorage.setItem('larpie:auto-source',autoSource.checked?'1':'0')}catch{}};
get('source-open').onclick=()=>{const settings=get('watch-settings');settings.open=!settings.open;if(settings.open)settings.scrollIntoView({block:'nearest',behavior:'instant'})};
get('watch-settings').addEventListener('toggle',()=>get('source-open').setAttribute('aria-expanded',String(get('watch-settings').open)));
get('quick-next-source').onclick=()=>get('next-source').click();
function setSourceHealth(state,message){
 sourceHealth=state;
 const console=get('source-console');console.dataset.health=state;get('source-health').textContent=message;
}
function resetSourceRecovery(){failedSources.clear();clearTimeout(sourceTimer)}
for (const id of ['autoplay', 'auto-next', 'spoiler-mode']) {
  const checkbox = get(id);
  try { checkbox.checked = localStorage.getItem('larpie:' + id) === '1'; } catch {}
  checkbox.onchange = () => {
    try { localStorage.setItem('larpie:' + id, checkbox.checked ? '1' : '0'); } catch {}
    if (id === 'spoiler-mode') get('watch').classList.toggle('hide-spoilers', checkbox.checked);
  };
}
get('watch').classList.toggle('hide-spoilers', get('spoiler-mode').checked);
get('theater-mode').onclick = () => {
  const enabled = get('watch').classList.toggle('theater-mode');
  get('theater-mode').setAttribute('aria-pressed', String(enabled));
};

function loadYouTubeAPI() {
  if (window.YT?.Player) return Promise.resolve(window.YT);
  if (!youtubeAPI) youtubeAPI = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://www.youtube.com/iframe_api';
    const fail = () => {
      clearTimeout(timeout);
      script.remove();
      reject(new Error('YouTube controls could not load.'));
    };
    const timeout = setTimeout(fail, 8000);
    script.onerror = fail;
    window.onYouTubeIframeAPIReady = () => { clearTimeout(timeout); resolve(window.YT); };
    document.head.append(script);
  }).catch(error => {
    youtubeAPI = undefined;
    throw error;
  });
  return youtubeAPI;
}

function watchYouTube(element) {
  loadYouTubeAPI().then(YT => {
    if (frame !== element) return;
    let timer;
    let started = false;
    let ended = false;
    const emit = (target, status) => {
      if (frame !== element || !started) return;
      recordPlayback(status, target.getCurrentTime(), target.getDuration());
    };
    const player = new YT.Player(element, { events: {
      onReady({ target }) {
        if (frame !== element) return;
        youtubeSyncPlayer = target;
        setSourceHealth('ready','Official player connected');
        refreshPlayerControls();
        if (roomId) {
          playbackMessage('Synchronizing the official upload. If playback is blocked, use Sync to host.');
          syncPlayer(true);
        }
      },
      onAutoplayBlocked() {
        if (frame === element && roomId) playbackMessage('Your browser blocked autoplay. Use Sync to host when ready.');
      },
      onStateChange({ data, target }) {
        clearInterval(timer);
        if (data === YT.PlayerState.PLAYING) {
          if (!started && !roomId) playbackMessage('');
          started = true;
          ended = false;
          emit(target, 'playing');
          timer = setInterval(() => emit(target, 'playing'), roomId ? 1500 : 5000);
        } else if (data === YT.PlayerState.PAUSED) emit(target, 'paused');
        else if (data === YT.PlayerState.ENDED) {
          ended = true;
          emit(target, 'completed');
        }
      },
      onError() {
        if (frame === element) {
          youtubeSyncPlayer = null;
          refreshPlayerControls();
          setSourceHealth('error','Official player unavailable');
          playbackMessage('The official upload couldn’t play here. Retry or open it on the provider’s site.', true);
        }
      }
    } });
    playbackSnapshot = () => started && !ended
      ? { position: player.getCurrentTime(), duration: player.getDuration() }
      : null;
    releaseYouTube = () => { clearInterval(timer); player.destroy(); };
  }).catch(() => {
    if (frame === element) playbackMessage('The video’s playback controls could not connect. Retry or open the official upload below.', true);
  });
}
const openFilmSources = item => playbackSources(item, Boolean(roomId));
const syncAvailable = () => Boolean(openFilmSources(current).length || youtubeSyncPlayer);
let catalog;

function send(message) {
  if (socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(message));
    return true;
  }
  return false;
}

const speaking = new Set();
const voice = new Voice(send, message => {
  get('voice-status').textContent = message;
  get('enable-audio').hidden = !voice.blocked;
  updateVoiceButtons();
}, (id, active, level) => {
  if (id === 'test') { get('mic-meter').value = level; return; }
  const member = id === 'self' ? ownId : id;
  if (!member) return;
  if (active) speaking.add(member); else speaking.delete(member);
  for (const node of document.querySelectorAll('[data-member]')) {
    if (node.dataset.member === member) {
      node.classList.toggle('speaking', active);
      const indicator = node.querySelector('.speaking-state');
      if (indicator) indicator.textContent = active ? 'Speaking' : '';
    }
  }
}, message => {
  get('voice-connection').textContent = message;
  get('party-members').classList.toggle('voice-on', voice.active && !voice.suspended && !message.startsWith('0/'));
  get('dock-connection').textContent = message;
});
const isHost = () => Boolean(ownId && ownId === hostId);
const positionAt = () => shared ? shared.position + (shared.playing ? Math.max(0, Date.now() + clockOffset - shared.at) / 1000 : 0) : 0;
const sameMedia = (a, b) => a?.type === b?.type && a?.id === b?.id &&
  a?.episode?.join('/') === b?.episode?.join('/');

async function api(path, body) {
  const expected = user || '';
  const guarded = /^\/api\/(profile\/me|profile-actions\/|discussion\/|friends|people|rooms|source-manager|auth\/(?:logout|password))/.test(path);
  const headers = { ...(guarded ? { 'X-Larpie-Expected-User': expected } : {}), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) };
  const response = await fetch(path, body === undefined ? {headers} : {
    method: 'POST', headers, body: JSON.stringify(body)
  });
  const data = await response.json();
  if (data.code === 'account_changed') refreshSession();
  if (!response.ok) throw new Error(data.error || 'Request failed.');
  return data;
}

initAccountSecurity(api, name => {
  if (roomId) leaveRoom();
  accountReady = updateAccount(name);
});

function updateAccount(name) {
  if (user && name !== user) {
    if (roomId) leaveRoom();
    dismissWatchPage();
    for (const id of ['profile-dialog','cosmetics-dialog','friends-dialog','title-dialog','party-lobby','create-party-dialog','join-dialog','source-manager-dialog']) if (get(id)?.open) get(id).close();
  }
  user = name;
  sourceManager.accountChanged(name);
  get('account-name').title = name ? 'Profile · ' + name : 'Your profile';
  get('account-name').hidden = !name;
  get('account').hidden = Boolean(name);
  get('sign-out').hidden = !name;
  get('account-security').hidden = !name;
  return catalog.onAccount(name);
}

function setAuthMode(mode) {
  authMode = mode;
  get('auth-title').textContent = get('auth-submit').textContent = mode === 'login' ? 'Sign in' : 'Create account';
  get('auth-mode').textContent = mode === 'login' ? 'Create an account' : 'Back to sign in';
  get('password').autocomplete = mode === 'login' ? 'current-password' : 'new-password';
  get('auth-status').textContent = '';
}

function requireAccount(action) {
  if (user) return action?.();
  afterAuth = action;
  setAuthMode('login');
  if (!get('auth-dialog').open) get('auth-dialog').showModal();
}

let checkingSession = false;
async function refreshSession() {
  if (checkingSession) return;
  checkingSession = true;
  const before = user;
  try {
    const result = await api('/api/auth/session');
    if (user === before && result.user !== before) {
      accountReady = updateAccount(result.user);
      get('home-status').textContent = 'Your account changed in another tab.';
    }
  } catch {} finally { checkingSession = false; }
}
window.addEventListener('focus', refreshSession);
document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshSession(); });
get('account').onclick = () => requireAccount();
get('auth-mode').onclick = () => setAuthMode(authMode === 'login' ? 'signup' : 'login');
get('auth-form').onsubmit = async event => {
  event.preventDefault();
  get('auth-submit').disabled = true;
  try {
    const result = await api('/api/auth/' + authMode, {
      username: get('username').value, password: get('password').value
    });
    accountReady = updateAccount(result.user);
    get('auth-dialog').close();
    get('password').value = '';
    const action = afterAuth;
    afterAuth = null;
    await action?.();
  } catch (error) {
    get('auth-status').textContent = error.message;
  } finally {
    get('auth-submit').disabled = false;
  }
};
get('sign-out').onclick = async () => {
  try {
    saveCurrentPlayback();
    await api('/api/auth/logout', {});
    if (roomId) leaveRoom();
    accountReady = updateAccount(null);
  } catch (error) {
    get('home-status').textContent = error.message;
  }
};
document.querySelectorAll('[data-close]').forEach(button => {
  button.onclick = () => get(button.dataset.close).close();
});

function syncCommand(action) {
  if (youtubeSyncPlayer) {
    try {
      if (action === 'play') youtubeSyncPlayer.playVideo();
      else if (action === 'pause') youtubeSyncPlayer.pauseVideo();
      else if (action.startsWith('seek')) youtubeSyncPlayer.seekTo(Number(action.slice(4)), true);
    } catch { playbackMessage('Synchronization could not reach the official player. Retry or use provider controls.', true); }
    return;
  }
  if (!(frame instanceof HTMLVideoElement)) return;
  if (action === 'play') frame.play().catch(() => playbackMessage('Press play to join synchronized playback.'));
  else if (action === 'pause') frame.pause();
  else if (action.startsWith('seek') && frame.readyState > 0) frame.currentTime = Number(action.slice(4));
}

function syncPlayer(force = false) {
  if (!roomId || !shared?.media || !syncAvailable()) return;
  const position = positionAt();
  const observed = (receivedPosition ?? 0) + (observedPlaying ? (Date.now() - observedAt) / 1000 : 0);
  if (force || Math.abs(position - observed) > 3) {
    suppressUntil = Date.now() + 900;
    syncCommand('seek' + Math.round(position));
  }
  if (force || observedPlaying !== shared.playing) {
    suppressUntil = Date.now() + 900;
    syncCommand(shared.playing ? 'play' : 'pause');
  }
}

function refreshPlayerControls() {
  const host = isHost();
  const sync = syncAvailable();
  get('sync').hidden = !roomId || !sync;
  for (const id of ['play-toggle', 'rewind', 'forward']) get(id).hidden = !roomId || !host || !sync;
  get('play-toggle').textContent = shared?.playing ? 'Pause together' : 'Play together';
  get('stop-room-playback').hidden = !roomId || !host || !sync || !current;
  get('playback-options').hidden = current?.type !== 'tv' || Boolean(roomId);
  get('watch-settings').hidden = !current || (!sync && !officialAnimeEpisode(current) && !providerChoices.length);
  get('source-console').hidden=get('watch-settings').hidden;
}

function showWatchPage() {
  if (watch.parentElement !== watchPage) watchPage.append(watch);
  document.body.classList.add('watch-view');
  watchPage.hidden = watch.hidden = false;
}

function dismissWatchPage() {
  watchRequest++;
  if (watchPage.hidden) return;
  saveCurrentPlayback(true);
  detachFrame();
  current = null;
  receivedPosition = undefined;
  screen.replaceChildren();
  for (const id of ['player-episodes', 'anime-sources']) {
    get(id).hidden = true;
    get(id).replaceChildren();
  }
  watchPage.hidden = watch.hidden = true;
  document.body.classList.remove('watch-view');
  document.title = 'Larpie';
}

function showPlayer(item, options = {}) {
  saveCurrentPlayback(true);
  resetSourceRecovery();
  current = { ...item, episode: item.episode || [] };
  item = current;
  watch.hidden = false;
  get('close-player').hidden = !roomId;
  get('room-label').hidden = !roomId;
  get('player-party').hidden = Boolean(roomId);
  get('theater-mode').hidden = false;
  if (roomId && !workspace.open && !roomMinimized) workspace.show();
  get('watch-settings').open = false;
  get('source-row').hidden = false;
  get('watch-title').textContent = item.title;
  const official = providerAudioModes(item).length ? null : officialAnimeEpisode(item);
  get('watch-episode-label').textContent = item.episode.length
    ? ['Season ' + item.episode[0], 'Episode ' + item.episode[1], official?.title].filter(Boolean).join(' · ')
    : [item.year, 'Movie'].filter(Boolean).join(' · ');
  if (!roomId) document.title = [item.title, item.episode.length ? 'S' + item.episode[0] + ' E' + item.episode[1] : '', 'Larpie'].filter(Boolean).join(' · ');
  const sources = openFilmSources(item);
  const select = get('server');
  if (!options.keepSource || nativeSource >= sources.length) nativeSource = 0;
  const download = get('player-download');
  download.hidden = true;
  download.removeAttribute('href');
  const audio = get('provider-audio');
  const modes = sources.length || official ? [] : providerAudioModes(item);
  audio.hidden = document.querySelector('[for="provider-audio"]').hidden = !modes.length;
  audio.replaceChildren(...modes.map(mode => new Option({ sub: 'Sub', dub: 'Dub', hsub: 'Hardcoded subs' }[mode], mode)));
  if (!options.keepSource || (modes.length ? !modes.includes(providerAudio) : providerAudio !== 'standard')) {
    providerAudio = modes[0] || 'standard';
  }
  audio.value = providerAudio;
  const oldProvider = options.keepSource ? providerChoices[selectedProvider]?.id : null;
  providerChoices = sources.length || official ? [] : providerSources(item, providerAudio);
  selectedProvider = Math.max(0, providerChoices.findIndex(source => source.id === oldProvider));
  select.hidden = document.querySelector('[for="server"]').hidden = !sources.length && !providerChoices.length;
  select.replaceChildren(...(sources.length ? sources : providerChoices).map((source, index) => new Option(source.label, index)));
  select.value = String(sources.length ? nativeSource : selectedProvider);
  const officialLabel = get('official-source');
  officialLabel.hidden = !official;
  officialLabel.textContent = official ? [official.provider, official.audio === 'Dub' ? 'Dubbed' : 'Subtitled'].join(' · ') : '';
  renderEpisodeControls(item);
  mountFrame(options);
}

function renderEpisodeControls(item) {
  const canChoose = !roomId || isHost();
  const nextButton = get('next-episode');
  const previous = get('previous-episode');
  nextButton.hidden = previous.hidden = true;
  advanceEpisode = nextButton.onclick = previous.onclick = null;
  catalog.renderPlayerEpisodes(item, entry => choose(entry, lastPlayed), canChoose);
  catalog.prepareEpisode(item)?.then(details => {
    if (current !== item || (roomId && !isHost())) return;
    for (const [control, episode] of [[previous, details.previous], [nextButton, details.next]]) {
      if (!episode) continue;
      control.hidden = false;
      const open = (startPlaying = false) => choose({ ...item, episode, episodeInfo: undefined, start: undefined }, lastPlayed, startPlaying);
      control.onclick = () => open();
      if (control === nextButton) advanceEpisode = () => open(true);
    }
  });
}

function detachFrame() {
  const previous = frame;
  frame = null;
  clearTimeout(sourceTimer);
  get('source-console').hidden=true;
  providerLifetime?.abort();
  providerLifetime = undefined;
  youtubeSyncPlayer = null;
  releaseYouTube?.();
  releaseYouTube = null;
  releaseNativeControls?.();
  releaseNativeControls = null;
  playbackSnapshot = null;
  if (previous instanceof HTMLVideoElement) {
    previous.pause();
    previous.removeAttribute('src');
    previous.load();
  }
}

function playbackMessage(message, error = false) {
  const status = get('play-status');
  status.textContent = message;
  status.dataset.state = error ? 'error' : '';
}

function mountFrame({ startPlaying = false, fallback = false } = {}) {
  detachFrame();
  const item = current;
  const chosen = openFilmSources(item)[nativeSource];
  const embed=chosen?.kind==='embed'?chosen:null;
  const source=embed?null:chosen;
  const downloadIndex=downloadableSources(item).indexOf(source);
  const download=get('player-download');
  download.hidden=downloadIndex<0;
  if(downloadIndex>=0)download.href='/api/download/'+item.id+'/'+downloadIndex;
  else download.removeAttribute('href');
  const official = providerAudioModes(item).length ? null : officialAnimeEpisode(item);
  get('native-speed').hidden = !source || Boolean(roomId);
  const provider = providerChoices[selectedProvider];
  get('player-help').hidden = !official && !provider && !embed;
  get('next-source').hidden = chosen ? openFilmSources(item).length < 2 : providerChoices.length < 2;
  get('retry-player').hidden = !chosen && !official && !provider;
  get('quick-next-source').hidden=get('next-source').hidden;
  get('source-name').textContent=chosen?.label||official?.provider||provider?.label||'No configured source';
  setSourceHealth('checking',fallback?'Trying another source…':'Checking playback…');
  catalog.renderAnimeSources(item);
  const resume = roomId && shared?.media ? positionAt() : item.start || 0;
  playbackMessage(provider
    ? [fallback ? 'Trying ' + provider.label + '…' : 'Opening ' + provider.label + '…',
      roomId ? 'Each viewer controls playback in their own player.' : 'If playback doesn’t start, try another source.'].join(' ')
    : roomId && official ? 'Waiting for the official player to connect. Availability may differ by region.' : '');
  let next;
  if (source) {
    next = document.createElement('video');
    next.src = source.url;
    if (!roomId) next.playbackRate = Number(get('speed').value);
    next.controls = true;
    next.playsInline = true;
    next.tabIndex = 0;
    next.preload = 'metadata';
    next.autoplay = !roomId && startPlaying;
    next.setAttribute('aria-label', item.title + ' video');
    let started = false;
    playbackSnapshot = () => started && !next.ended
      ? { position: next.currentTime, duration: next.duration }
      : null;
    next.addEventListener('loadedmetadata', () => {
      if (frame !== next) return;
      clearTimeout(sourceTimer);
      setSourceHealth('ready','Media loaded');
      if (roomId) syncPlayer(true);
      else if (resume > 0 && next.duration > 0) next.currentTime = Math.min(resume, Math.max(0, next.duration - 1));
    });
    for (const [event, status] of [['playing','playing'], ['pause','paused'], ['seeked','seeked'], ['ended','completed'], ['timeupdate','playing']]) {
      next.addEventListener(event, () => {
        if (frame !== next || (event === 'timeupdate' && next.paused)) return;
        if (event === 'playing') {
          if (!started) playbackMessage('');
          clearTimeout(sourceTimer);
          setSourceHealth('ready','Playing');
          started = true;
        }
        if (!started) return;
        recordPlayback(status, next.currentTime, next.duration);
      });
    }
    const fail=()=>{
      if(frame!==next)return;
      clearTimeout(sourceTimer);
      failedSources.add(nativeSource);
      const sources=openFilmSources(item);
      const candidate=nextUntriedSource(sources.length,nativeSource,failedSources);
      if(autoSource.checked&&candidate>=0){
        const wasPlaying=started?!next.paused&&!next.ended:startPlaying;
        switchNative(candidate,{startPlaying:wasPlaying,fallback:true});
      }else{
        setSourceHealth('error','Source unavailable');
        playbackMessage(candidate<0?'No remaining configured source could load. Retry or choose a source manually.':'This source couldn’t load. Choose another source or retry.',true);
      }
    };
    const arm=()=>{if(frame!==next)return;clearTimeout(sourceTimer);sourceTimer=setTimeout(()=>{if(frame!==next)return;if(document.hidden){arm();return}if((!started||!next.paused)&&next.readyState<3)fail()},18000)};
    next.addEventListener('error',fail);
    next.addEventListener('waiting',()=>{if(frame===next&&!next.paused){setSourceHealth('checking','Buffering…');arm()}});
    next.addEventListener('stalled',()=>{if(!started||!next.paused)arm()});
    next.addEventListener('canplay',()=>{if(frame===next){clearTimeout(sourceTimer);setSourceHealth('ready',next.paused?'Media loaded':'Ready to play')}});
    next.addEventListener('pause',()=>{if(frame===next&&started)clearTimeout(sourceTimer)});
    const startup=()=>{if(frame!==next)return;if(document.hidden){sourceTimer=setTimeout(startup,18000);return}if(next.readyState===0)fail()};
    sourceTimer=setTimeout(startup,18000);
  } else if(embed){
    next=document.createElement('iframe');
    next.src=embed.url;
    next.title=item.title+' · '+embed.label;
    next.allow='autoplay; encrypted-media; fullscreen; picture-in-picture';
    next.allowFullscreen=true;
    next.referrerPolicy='no-referrer';
    next.setAttribute('sandbox','allow-scripts allow-same-origin allow-presentation');
    // An iframe load event cannot prove cross-origin video playback.
    setSourceHealth('idle','Embed · playback unverified');
    playbackMessage('Use the provider controls. If it cannot play, switch sources or open the provider link below.');
    next.addEventListener('error',()=>{
      if(frame!==next)return;
      failedSources.add(nativeSource);
      const index=nextUntriedSource(openFilmSources(item).length,nativeSource,failedSources);
      if(autoSource.checked&&index>=0)switchNative(index,{fallback:true,startPlaying});
      else{setSourceHealth('error','Embed unavailable');playbackMessage('This embed could not load. Switch sources or open the provider website.',true)}
    });
  } else if (official) {
    next = document.createElement('iframe');
    const url = new URL('https://www.youtube-nocookie.com/embed/' + official.id);
    url.searchParams.set('enablejsapi', '1');
    url.searchParams.set('origin', location.origin);
    if (resume > 0) url.searchParams.set('start', Math.floor(resume));
    if (!roomId && startPlaying) url.searchParams.set('autoplay', '1');
    next.src = url.href;
    next.title = official.title + ' · ' + official.provider;
    next.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
    next.referrerPolicy = 'strict-origin-when-cross-origin';
  } else if (provider) {
    next = document.createElement('iframe');
    next.src = providerUrl(provider, { resume, startPlaying: startPlaying && !roomId }).href;
    next.title = item.title + ' · ' + provider.label;
    next.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
    next.allowFullscreen = true;
    next.referrerPolicy = 'strict-origin-when-cross-origin';
    // Cross-origin providers may reject sandboxed embeds.
    // Keep sensitive device permissions disabled for the player only.
    next.allow += "; camera 'none'; microphone 'none'; geolocation 'none'; payment 'none'; clipboard-read 'none'";
  } else {
    next = document.createElement('p');
    next.textContent = 'This title has no authorized in-app playback source. Explore its provider listings from title details.';
  }
  frame = next;
  observedAt = Date.now();
  observedPlaying = false;
  receivedPosition = undefined;
  screen.replaceChildren(next);
  refreshPlayerControls();
  if (source) {
    releaseNativeControls = mountNativeControls(next, screen, watch, {
      party: Boolean(roomId),
      settings: get('watch-settings'),
      preferredLanguage: catalog.subtitles,
      credit: openFilmCredit(item),
      sourceAction:async()=>{if(document.fullscreenElement===screen)await document.exitFullscreen().catch(()=>{});get('watch-settings').open=true;get('watch-settings').scrollIntoView({block:'nearest',behavior:'instant'})},
      report: message => playbackMessage(message, true)
    });
    if (startPlaying) next.play().catch(() => {});
  } else if (official&&!embed) watchYouTube(next);
  else if (provider&&!embed) watchProvider(next, provider, resume, startPlaying);
}

function watchProvider(element, provider, resume, startPlaying) {
  accountReady?.then(() => { if (frame === element) catalog.opened(current); });
  providerLifetime = new AbortController();
  const { signal } = providerLifetime;
  let started = false;
  let playing = false;
  let resumeSent = false;
  let latest;
  playbackSnapshot = () => latest;
  const unavailable = () => {
    if (frame !== element) return;
    failedSources.add(selectedProvider);
    const candidate=nextUntriedSource(providerChoices.length,selectedProvider,failedSources);
    if (autoSource.checked && candidate>=0) {
      switchProvider(candidate, { startPlaying:playing||startPlaying, fallback:true });
    } else {
      setSourceHealth('error','Source unavailable');
      playbackMessage(provider.label + ' couldn’t play this title. Try another source or retry.', true);
    }
  };
  element.addEventListener('error', unavailable, { signal });
  element.addEventListener('load', () => {
    if (frame === element && !started) playbackMessage(roomId
      ? 'Each viewer controls playback in their own player.'
      : 'Use the player to start watching. If it doesn’t play, try another source.');
  }, { signal, once: true });
  window.addEventListener('message', event => {
    if (frame !== element || event.source !== element.contentWindow || event.origin !== provider.origin) return;
    const report = parseProviderEvent(provider, event.data);
    if (!report) return;
    const { status, position, duration } = report;
    if (status === 'error') return unavailable();
    if (status === 'ready') {
      setSourceHealth('ready','Provider confirmed ready');
      if (resume > 0 && !resumeSent && provider.events === 'xpass') {
        resumeSent = true;
        element.contentWindow.postMessage({ type: 'player.action', action: 'seek', position: resume }, provider.origin);
      }
      return;
    }
    if (!started && (status === 'playing' || position > 0)) {
      started = true;
      setSourceHealth('ready','Playing');
      playbackMessage(roomId ? 'Each viewer controls playback in their own player.' : '');
    }
    if (status === 'playing') playing = true;
    if (status === 'paused' || status === 'completed') playing = false;
    element.dataset.playing = String(playing);
    if (!started) return;
    latest = status === 'completed' ? undefined : { position, duration };
    recordPlayback(status, position, duration);
  }, { signal });
}

function switchProvider(index, options = {}) {
  if (!providerChoices[index]) return;
  if(!options.fallback)resetSourceRecovery();
  current.start = saveCurrentPlayback(true) ?? current.start;
  const startPlaying = options.startPlaying ?? (frame?.dataset.playing === 'true' || get('autoplay').checked);
  selectedProvider = index;
  get('server').value = String(index);
  mountFrame({ ...options, startPlaying });
}

async function choose(item, button, startPlaying = false) {
  const path = watchPath(item);
  const route = path && parseWatchPath(path);
  if (!route) return;
  if (roomId && !isHost()) {
    get(roomMinimized ? 'home-status' : 'play-status').textContent = 'The room host chooses what plays.';
    return;
  }
  const request = ++watchRequest;
  const activeRoom = roomId;
  const autoplay = Boolean(startPlaying || navigator.userActivation?.isActive || get('autoplay').checked);
  let playable;
  try {
    const candidate = catalog.resolveWatch(route, item);
    playable = candidate instanceof Promise ? await candidate : candidate;
  } catch { /* Availability stays unknown until the catalog responds. */ }
  if (request !== watchRequest || roomId !== activeRoom) return;
  if (!playable) {
    const message = 'Couldn’t open this title or episode. Try again from its details.';
    if (watchPage.hidden) get('home-status').textContent = message;
    else playbackMessage(message, true);
    return;
  }
  lastPlayed = button;
  const media = { ...item, ...playable, episode: route.episode };
  if (roomId) {
    if (!send({ type: 'playback', media, position: 0, playing: false })) {
      get(roomMinimized ? 'home-status' : 'play-status').textContent = 'Wait for the party to reconnect.';
      return;
    }
    returnToParty();
    return;
  }
  const canonical = watchPath(media);
  const onWatch = !watchPage.hidden;
  if (!onWatch) browseScroll = window.scrollY;
  if (canonical !== location.pathname) {
    if (onWatch) history.replaceState(history.state, '', canonical);
    else history.pushState({ watchReturn: location.pathname + location.search + location.hash }, '', canonical);
  }
  watchRequest++;
  const keepSource = onWatch && current?.type === media.type && current?.id === media.id;
  media.start = rememberedPosition(media) ?? item.start ?? catalog.watchPosition(media);
  showWatchPage();
  get('copy-watch').hidden = false;
  setWatchBack();
  showPlayer(media, { keepSource, startPlaying: autoplay });
  window.scrollTo(0, 0);
  get('watch-title').focus({ preventScroll: true });
}

function setWatchBack() {
  const path = history.state?.watchReturn;
  get('watch-back').href = typeof path === 'string' && /^\/(?![\/\\])/.test(path) ? path : '/';
}

async function openWatchRoute(route) {
  const request = ++watchRequest;
  showWatchPage();
  setWatchBack();
  const lookup = catalog.resolveWatch(route);
  let item;
  if (lookup instanceof Promise) {
    if (current) {
      saveCurrentPlayback(true);
      detachFrame();
      current = null;
      receivedPosition = undefined;
    }
    get('watch-title').textContent = 'Loading title…';
    get('watch-episode-label').textContent = '';
    for (const id of ['source-row', 'watch-settings', 'player-episodes', 'anime-sources', 'copy-watch']) get(id).hidden = true;
    playbackMessage('');
    screen.textContent = 'Loading player…';
    try { item = await lookup; } catch { /* The unavailable page offers a retry. */ }
  } else item = lookup;
  if (request !== watchRequest || roomId) return;
  if (!item) {
    saveCurrentPlayback(true);
    detachFrame();
    current = null;
    receivedPosition = undefined;
    for (const id of ['source-row', 'watch-settings', 'player-episodes', 'anime-sources', 'copy-watch', 'player-party', 'theater-mode', 'close-player', 'room-label']) get(id).hidden = true;
    get('watch-title').textContent = 'Playback unavailable';
    get('watch-episode-label').textContent = '';
    playbackMessage('');
    const message = document.createElement('p');
    message.textContent = 'No authorized in-app source for this title or episode.';
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.textContent = 'Retry';
    retry.onclick = () => openWatchRoute(route);
    const unavailable = document.createElement('div');
    unavailable.className = 'watch-empty';
    unavailable.append(message, retry);
    screen.replaceChildren(unavailable);
    document.title = 'Playback unavailable · Larpie';
    return;
  }
  const path = watchPath(item);
  if (path !== location.pathname) history.replaceState(history.state, '', path + location.search + location.hash);
  get('copy-watch').hidden = false;
  if (current && sameMedia(current, item)) return;
  if (!current) {
    get('watch-title').textContent = item.title;
    const loading = document.createElement('p');
    loading.textContent = 'Loading player…';
    screen.replaceChildren(loading);
  }
  await accountReady;
  if (request !== watchRequest || roomId) return;
  showPlayer({ ...item, start: rememberedPosition(item) ?? catalog.watchPosition(item) },
    { startPlaying: get('autoplay').checked });
}

get('watch-back').onclick = event => {
  if (!history.state?.watchReturn || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  event.preventDefault();
  history.back();
};
get('copy-watch').onclick = async () => {
  try {
    await navigator.clipboard.writeText(location.origin + location.pathname);
    playbackMessage('Watch link copied.');
  } catch { playbackMessage('Copy the watch link from your address bar.'); }
};

function control(position, playing) {
  if (current && isHost()) send({ type: 'playback', media: current, position, playing });
}

function switchNative(index,options={}){
  const sources=openFilmSources(current);
  if(!current||!sources[index])return;
  const startPlaying=options.startPlaying??Boolean(frame instanceof HTMLVideoElement&&!frame.paused&&!frame.ended);
  const localPosition=frame instanceof HTMLVideoElement&&frame.readyState>0&&Number.isFinite(frame.currentTime)?frame.currentTime:undefined;
  const saved=saveCurrentPlayback(true);
  const position=localPosition??saved??current.start;
  current.start=resumeForSource(sources[nativeSource],sources[index],position);
  if(!options.fallback)resetSourceRecovery();
  nativeSource=index;get('server').value=String(index);
  mountFrame({...options,startPlaying});
}
get('server').onchange=()=>{
  if(!current)return;
  if(providerChoices.length)return switchProvider(Number(get('server').value));
  switchNative(Number(get('server').value));
};
get('provider-audio').onchange = () => {
  if (!current) return;
  const choices = providerSources(current, get('provider-audio').value);
  if (!choices.length) return;
  const previousId = providerChoices[selectedProvider]?.id;
  providerAudio = get('provider-audio').value;
  providerChoices = choices;
  get('server').replaceChildren(...choices.map((source, index) => new Option(source.label, index)));
  switchProvider(Math.max(0, choices.findIndex(source => source.id === previousId)));
};
get('next-source').onclick = () => {
  if (!current) return;
  const sources = openFilmSources(current);
  if (sources.length > 1) {
    switchNative((nativeSource+1)%sources.length);
  } else if (providerChoices.length > 1) {
    switchProvider((selectedProvider + 1) % providerChoices.length, { startPlaying: true });
  }
};
get('retry-player').onclick = () => {
  if (!current) return;
  resetSourceRecovery();
  current.start = saveCurrentPlayback(true) ?? current.start;
  mountFrame({ startPlaying: true });
};
get('check-source').onclick=()=>{
  if(!current)return;
  if(frame instanceof HTMLVideoElement && frame.readyState>=2&&!frame.error){
    setSourceHealth('ready','Media verified in this player');return;
  }
  if(openFilmSources(current)[nativeSource]?.kind==='embed'){setSourceHealth('idle','Playback must be confirmed in the embed');playbackMessage('This provider does not expose playback status to Larpie. Switch manually if it fails.');return}
  if(youtubeSyncPlayer&&sourceHealth!=='error'){setSourceHealth('ready','Official player connected');return}
  if(sourceHealth==='ready'&&providerChoices.length)return;
  resetSourceRecovery();
  current.start=saveCurrentPlayback(true)??current.start;
  mountFrame({startPlaying:Boolean(frame instanceof HTMLVideoElement&&!frame.paused)});
};
get('speed').onchange = () => {
  if (frame instanceof HTMLVideoElement && !roomId) frame.playbackRate = Number(get('speed').value);
};
get('sync').onclick = () => syncPlayer(true);
get('play-toggle').onclick = () => control(positionAt(), !shared?.playing);
get('rewind').onclick = () => control(Math.max(0, positionAt() - 10), shared?.playing);
get('forward').onclick = () => control(positionAt() + 10, shared?.playing);

const recentPositions = new Map();
function positionKey(item) {
  return (user || 'guest') + ':' + watchPath(item);
}
function rememberedPosition(item) {
  const key = positionKey(item);
  let saved = recentPositions.get(key);
  if (!saved) {
    try { saved = JSON.parse(localStorage.getItem(localPositionKey) || '{}')[key]; } catch {}
  }
  if (Number.isFinite(saved?.position) && saved.stamp >= catalog.watchPosition(item, true)) return saved.position;
}
function rememberPosition(item, position, status) {
  if (!watchPath(item) || position < 0) return;
  const key = positionKey(item);
  const value = status === 'completed' ? 0 : Math.floor(position);
  if (recentPositions.get(key)?.position === value && status !== 'completed') return;
  const saved = { position: value, stamp: Date.now() };
  recentPositions.set(key, saved);
  try {
    const positions = JSON.parse(localStorage.getItem(localPositionKey) || '{}');
    delete positions[key];
    positions[key] = saved;
    localStorage.setItem(localPositionKey, JSON.stringify(Object.fromEntries(Object.entries(positions).slice(-50))));
  } catch {}
}

function saveCurrentPlayback(keepalive = false) {
  const snapshot = playbackSnapshot?.();
  if (snapshot && Number.isFinite(snapshot.position)) {
    const duration = Number.isFinite(snapshot.duration) ? snapshot.duration : 0;
    rememberPosition(current, snapshot.position, 'snapshot');
    catalog.progress(current, snapshot.position, duration, 'snapshot');
  }
  catalog.flushPlayback(keepalive);
  return Number.isFinite(snapshot?.position) ? snapshot.position : receivedPosition;
}

function recordPlayback(status, position, duration) {
  if (!current || !Number.isFinite(position)) return;
  if (['playing', 'paused', 'seeked', 'completed'].includes(status)) {
    rememberPosition(current, position, status);
    catalog.progress(current, position, Number.isFinite(duration) ? duration : 0, status);
  }
  if (status === 'completed' && !roomId && get('auto-next').checked && advanceEpisode) {
    advanceEpisode();
    return;
  }
  if (!syncAvailable()) {
    receivedPosition = status === 'completed' ? 0 : position;
    return;
  }
  const previous = observedPlaying;
  const previousAt = observedAt;
  observedAt = Date.now();
  receivedPosition = position;
  if (status === 'playing') observedPlaying = true;
  if (['paused', 'completed'].includes(status)) observedPlaying = false;
  if (!roomId || Date.now() < suppressUntil) return;
  if (isHost()) {
    const moved = Math.abs(positionAt() - receivedPosition) > 3;
    if (observedPlaying !== previous || status === 'seeked' || (moved && Date.now() - lastHostUpdate > 2200)) {
      lastHostUpdate = Date.now();
      control(receivedPosition, observedPlaying);
    }
  } else if (shared?.media && previousAt && (observedPlaying !== shared.playing || Math.abs(positionAt() - receivedPosition) > 4)) {
    syncPlayer();
  }
}

function roomIdentityNodes() {
  return [...watch.querySelectorAll('.person-avatar[data-user], .person-label[data-user]')];
}
function paintRoomPeople() {
  for (const node of roomIdentityNodes()) {
    const person = roomPeople.get(node.dataset.user);
    if (node.classList.contains('person-avatar')) paintAvatar(node, person?.avatar, person);
    else node.textContent = person?.display || node.dataset.user;
  }
}
function loadRoomPeople() {
  const room = roomId;
  const names = [...new Set(roomIdentityNodes().map(node => node.dataset.user))]
    .filter(name => /^[a-z0-9_]{3,24}$/.test(name) && (!roomPeopleFetched.has(name)||Date.now()-roomPeopleFetched.get(name)>45000));
  for (let i = 0; i < names.length; i += 20) {
    const batch = names.slice(i, i + 20);
    const revision=identityRevision;
    for (const name of batch) roomPeopleFetched.set(name,Date.now());
    api('/api/people?' + new URLSearchParams({ names: batch.join(',') })).then(data => {
      if (roomId !== room) return;
      for (const person of data.people) if(person.name!==user||revision===identityRevision) roomPeople.set(person.name, person);
      paintRoomPeople();
    }).catch(() => {});
  }
}
function personName(name) {
  const label = document.createElement('strong');
  label.className = 'person-label';
  label.dataset.user = name;
  label.textContent = roomPeople.get(name)?.display || name;
  return label;
}
function appendMessage(message) {
  const line = document.createElement('article');
  line.className = 'party-message';
  if (Number.isSafeInteger(message.id)) line.dataset.messageId = String(message.id);
  const body = document.createElement('div');
  const meta = document.createElement('div');
  const time = document.createElement('time');
  if (Number.isFinite(message.at)) {
    const date = new Date(message.at);
    time.dateTime = date.toISOString();
    time.textContent = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }).format(date);
  }
  meta.append(personName(message.name), time);
  const text = document.createElement('p');
  text.textContent = message.text;
  body.append(meta, text);
  if (line.dataset.messageId) body.append(reactionControls(message.id, message.reactions || []));
  line.append(avatar(message.name, roomPeople.get(message.name)?.avatar, roomPeople.get(message.name)), body);
  const log = get('messages');
  const prev = log.lastElementChild;
  line.dataset.author = message.name;
  line.dataset.time = message.at;
  if (prev?.dataset.author === message.name && message.at - Number(prev.dataset.time) < 300000) {
    line.classList.add('continuation');
    line.title = time.textContent;
  }
  const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 50;
  log.append(line);
  while (log.childElementCount > 50) log.firstElementChild.remove();
  if (atBottom) log.scrollTop = log.scrollHeight;
}

function reactionControls(id, reactions) {
  const row = document.createElement('div');
  row.className = 'message-reactions';
  for (const [emoji, name] of [['👍','Like'],['❤️','Love'],['😂','Laugh'],['🔥','Fire']]) {
    const reaction = reactions.find(entry => entry.emoji === emoji);
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', name + ' reaction' + (reaction?.count ? ', ' + reaction.count : ''));
    button.setAttribute('aria-pressed', String(Boolean(reaction?.mine)));
    if (!reaction?.count) button.classList.add('add-reaction');
    button.textContent = emoji + (reaction?.count ? ' ' + reaction.count : '');
    button.onclick = () => send({ type: 'reaction', id, emoji });
    row.append(button);
  }
  return row;
}

function iconButton(control, glyph, label) {
  control.replaceChildren(icon(glyph));
  control.title = label;
  control.setAttribute('aria-label', label);
}
function updateVoiceButtons() {
  get('listen-only').hidden = voice.active;
  const join = get('voice-join');
  if (voice.active) iconButton(join,'phone','Disconnect voice');
  else {
    join.textContent = 'Join voice';
    join.removeAttribute('aria-label');
    join.title = 'Join muted with microphone';
  }
  get('mute').hidden = !voice.stream;
  iconButton(get('mute'), voice.muted || voice.deaf ? 'mute' : 'mic', voice.muted ? 'Unmute microphone' : 'Mute microphone');
  get('mute').setAttribute('aria-pressed', String(voice.muted || voice.deaf));
  get('mute').disabled = voice.deaf || voice.suspended || voice.testing;
  get('deafen').hidden = !voice.active;
  iconButton(get('deafen'), voice.deaf ? 'deaf' : 'headphones', voice.deaf ? 'Undeafen' : 'Deafen');
  get('deafen').setAttribute('aria-pressed', String(voice.deaf));
  get('enable-audio').hidden = !voice.active || !voice.blocked;
  get('push-to-talk').hidden = !voice.active || !voice.stream || !voice.settings.ptt;
  get('push-to-talk').disabled = voice.muted || voice.deaf || !voice.stream;
  for (const [id, source] of [['dock-mute','mute'],['dock-deafen','deafen']]) {
    const target = get(id), main = get(source);
    target.hidden = main.hidden;
    target.disabled = main.disabled;
    target.setAttribute('aria-pressed', main.getAttribute('aria-pressed'));
    target.setAttribute('aria-label', main.getAttribute('aria-label'));
    target.title = main.title;
    target.replaceChildren(...Array.from(main.childNodes).map(node => node.cloneNode(true)));
  }
  get('dock-voice').textContent = voice.active ? 'Leave voice' : 'Join voice';
  get('dock-ptt').hidden = get('push-to-talk').hidden;
  get('dock-ptt').disabled = get('push-to-talk').disabled;
}

async function applyRoomState(message) {
  clockOffset = message.now - Date.now();
  shared = message.state;
  if (!shared.media) return;
  if (!sameMedia(current, shared.media)) {
    const path = watchPath(shared.media);
    const route = path && parseWatchPath(path);
    const room = roomId;
    const pending = shared.media;
    let item;
    try {
      const candidate = route && catalog.resolveWatch(route, pending);
      item = candidate instanceof Promise ? await candidate : candidate;
    } catch { /* Keep the room connected if title details fail. */ }
    if (roomId !== room || !sameMedia(shared?.media, pending)) return;
    if (sameMedia(current, item) && item) { syncPlayer(); return; }
    if (!item) {
      saveCurrentPlayback(true);
      detachFrame();
      current = null;
      for (const id of ['source-row', 'watch-settings', 'player-episodes', 'anime-sources']) get(id).hidden = true;
      get('watch-title').textContent = shared.media.title;
      get('watch-episode-label').textContent = '';
      const unavailable = document.createElement('p');
      unavailable.textContent = 'This room’s title has no playback source on Larpie.';
      screen.replaceChildren(unavailable);
      playbackMessage('');
      return;
    }
    showPlayer(item);
    if (isHost() && workspace.open) get('watch-title').focus();
  } else syncPlayer();
  refreshPlayerControls();
}

function updateInvite(invite) {
  roomInvite = invite;
  const url = new URL('/', location.origin);
  url.searchParams.delete('room');
  url.hash = 'room=' + roomId + '.' + roomInvite;
  history.replaceState(null, '', url);
}

async function endRoomSession() {
  const previousUser = user;
  leaveRoom();
  const status = get('home-status');
  status.textContent = 'Room session ended. Checking your sign-in…';
  try {
    let session = await api('/api/auth/session');
    if (!session.user) {
      // The room can receive the revocation before the password response sets its new cookie.
      await new Promise(resolve => setTimeout(resolve, 500));
      session = await api('/api/auth/session');
    }
    if (user !== previousUser || roomId) return;
    if (session.user !== user) updateAccount(session.user);
    status.textContent = session.user ? 'Room session ended. Rejoin the party to continue.' : 'Your session expired. Sign in again.';
  } catch {
    if (user === previousUser && !roomId) status.textContent = 'Room session ended. Refresh to check your sign-in.';
  }
}

function receive(event) {
  const message = JSON.parse(event.data);
  if (message.type === 'welcome') {
    ownId = message.you;
    updateInvite(message.invite);
    retryCount = 0;
    voice.resume(ownId);
    updateVoiceButtons();
    get('room-status').textContent = 'Connected';
    send({ type: 'heartbeat', nonce: performance.now() });
    get('messages').replaceChildren();
    for (const line of message.history) appendMessage(line);
    loadRoomPeople();
    applyRoomState(message);
  } else if (message.type === 'presence') {
    hostId = message.host;
    const hostChanged = roomEpisodeHost !== isHost();
    roomEpisodeHost = isHost();
    if (hostChanged && current?.type === 'tv') renderEpisodeControls(current);
    const owner = message.owner === user;
    get('rotate-invite').hidden = !owner;
    get('room-status').textContent = message.members.length + ' online';
    for (const member of message.members) voice.memberNames.set(member.id, member.name);
    const previousOpen = get('members').querySelector('details[open]')?.closest('[data-member]')?.dataset.member;
    const focused = document.activeElement?.closest('#members [data-member]')?.dataset.member;
    const focusRole = document.activeElement?.dataset.control;
    const memberRows = new Map();
    get('members').replaceChildren(...message.members.map(member => {
      const line = document.createElement('li');
      line.dataset.member = member.id;
      memberRows.set(member.id, line);
      line.classList.toggle('speaking', speaking.has(member.id));
      const identity = document.createElement('div');
      identity.append(personName(member.name));
      const state = document.createElement('small');
      state.textContent = member.id === hostId ? 'Host' : member.id === ownId ? 'You' : '';
      if (state.textContent) identity.append(state);
      const speakingState = document.createElement('small');
      speakingState.className = 'speaking-state';
      speakingState.textContent = speaking.has(member.id) ? 'Speaking' : '';
      identity.append(speakingState);
      const voiceBadge = document.createElement('span');
      voiceBadge.className = member.muted || member.deaf ? 'member-voice muted' : 'member-voice';
      const status = member.deaf ? 'Deafened' : member.muted ? 'Muted' : member.voice ? 'Voice connected' : 'Voice off';
      voiceBadge.title = status;
      voiceBadge.setAttribute('role', 'img');
      voiceBadge.setAttribute('aria-label', status);
      if (member.voice) voiceBadge.append(icon(member.deaf ? 'deaf' : member.muted ? 'mute' : 'mic'));
      if (member.deaf) voiceBadge.append(icon('mute'));
      line.append(avatar(member.name, roomPeople.get(member.name)?.avatar, roomPeople.get(member.name)), identity, voiceBadge);
      if (member.id !== ownId) {
        const menu = document.createElement('details');
        menu.className = 'member-menu';
        menu.open = previousOpen === member.id;
        const summary = document.createElement('summary');
        summary.setAttribute('aria-label', 'Options for ' + member.name);
        summary.dataset.control = 'options';
        summary.textContent = '⋯';
        const panel = document.createElement('div');
        const preference = voice.peerPreference(member.id);
        const label = document.createElement('label');
        label.textContent = 'Volume ' + preference.volume + '%';
        const slider = document.createElement('input');
        slider.type = 'range'; slider.min = '0'; slider.max = '100'; slider.value = preference.volume; slider.dataset.control = 'volume';
        slider.setAttribute('aria-label', member.name + ' volume');
        slider.oninput = () => { voice.setPeerVolume(member.id, Number(slider.value)); label.firstChild.textContent = 'Volume ' + slider.value + '%'; };
        label.append(slider);
        const localMute = document.createElement('button');
        localMute.type = 'button'; localMute.dataset.control = 'local-mute';
        localMute.textContent = preference.muted ? 'Unmute locally' : 'Mute locally';
        localMute.onclick = () => { voice.setPeerMuted(member.id, !preference.muted); localMute.textContent = preference.muted ? 'Unmute locally' : 'Mute locally'; };
        panel.append(label, localMute);
        if (isHost()) {
          const transfer = document.createElement('button');
          transfer.type = 'button'; transfer.textContent = 'Transfer playback host';
          transfer.onclick = () => send({ type: 'host-transfer', target: member.id });
          panel.append(transfer);
        }
        if (owner && member.name !== user) {
          const kick = document.createElement('button');
          kick.type = 'button'; kick.className = 'remove-member'; kick.textContent = 'Remove from party';
          kick.onclick = () => { if (confirm('Remove ' + member.name + ' and reset the invite?')) send({ type: 'kick', target: member.id }); };
          panel.append(kick);
        }
        menu.append(summary, panel); line.append(menu);
      }
      return line;
    }));
    if (focused && focusRole) [...get('members').querySelectorAll('[data-member]')].find(node => node.dataset.member === focused)?.querySelector('[data-control="' + focusRole + '"]')?.focus({ preventScroll: true });
    get('party-participants').replaceChildren(...message.members.map(member => {
      const tile = document.createElement('div');
      tile.className = 'participant-tile';
      tile.dataset.member = member.id;
      tile.classList.toggle('speaking', speaking.has(member.id));
      const label = document.createElement('small');
      label.textContent = member.id === hostId ? 'Playback host' : member.voice ? (member.muted ? 'Muted' : 'In voice') : 'Voice off';
      const activity = document.createElement('small'); activity.className = 'speaking-state';
      activity.textContent = speaking.has(member.id) ? 'Speaking' : '';
      tile.append(avatar(member.name, roomPeople.get(member.name)?.avatar, roomPeople.get(member.name)), personName(member.name), label, activity);
      const row = memberRows.get(member.id);
      const menu = row.querySelector('details');
      if (menu) workspace.memberMenu(row, tile, menu);
      return tile;
    }));
    loadRoomPeople();
    if (isHost() && initialMedia && !shared?.media) {
      const media = initialMedia;
      initialMedia = null;
      choose(media, lastPlayed);
    }
    voice.update(message.members, ownId);
    refreshPlayerControls();
  } else if (message.type === 'session-ended') {
    endRoomSession();
  } else if (message.type === 'invite') {
    updateInvite(message.invite);
    get('room-status').textContent = 'Invite updated';
  } else if (message.type === 'chat') { appendMessage(message); loadRoomPeople(); }
  else if (message.type === 'reaction' && Number.isSafeInteger(message.id)) {
    const row = [...get('messages').children].find(line => line.dataset.messageId === String(message.id));
    const old = row?.querySelector('.message-reactions');
    if (old) {
      const focused = [...old.children].indexOf(document.activeElement);
      const next = reactionControls(message.id, message.reactions);
      old.replaceWith(next);
      if (focused >= 0) next.children[focused]?.focus({ preventScroll: true });
    }
  } else if (message.type === 'pong' && Number.isFinite(message.nonce)) {
    const rtt = Math.round(performance.now() - message.nonce);
    if (rtt >= 0 && rtt < 60000) {
      get('room-status').title = 'Room signaling round trip: ' + rtt + ' ms';
      get('room-status').dataset.latency = rtt + ' ms';
    }
  }
  else if (message.type === 'signal') voice.signal(message.from, message.signal);
  else if (message.type === 'state') applyRoomState(message);
}

function connect(id) {
  const url = new URL('/api/room/' + id, location.href);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const connection = new WebSocket(url, ['larpie-v2', 'invite.' + roomInvite, 'account.' + user]);
  socket = connection;
  delete get('room-status').dataset.latency;
  get('room-status').removeAttribute('title');
  get('room-status').textContent = 'Connecting…';
  connection.onmessage = event => { if (connection === socket) receive(event); };
  connection.onclose = event => {
    if (connection !== socket) return;
    speaking.clear();
    delete get('room-status').dataset.latency;
    get('room-status').removeAttribute('title');
    ownId = hostId = null;
    if (event.code === 4001) {
      endRoomSession();
      return;
    }
    if (event.code === 4003 || event.code === 1008) {
      const reason = event.code === 4003 ? 'You were removed from this room.' : 'Room connection exceeded its message limit.';
      leaveRoom();
      get('home-status').textContent = reason;
      return;
    }
    if (++retryCount > 3) {
      voice.leave(false);
      updateVoiceButtons();
      get('room-status').textContent = 'Could not join. Check the invite or room capacity.';
      return;
    }
    voice.suspend();
    updateVoiceButtons();
    get('room-status').textContent = 'Reconnecting…';
    reconnectTimer = setTimeout(() => { if (roomId === id) connect(id); }, 1600 * retryCount);
  };
}

function enterRoom(id, invite, media) {
  if (roomId) leaveRoom();
  if (!watchPage.hidden || parseWatchPath(location.pathname)) {
    dismissWatchPage();
    const back = new URL(get('watch-back').href);
    history.replaceState(null, '', back.pathname + back.search + back.hash);
    dispatchEvent(new PopStateEvent('popstate'));
  }
  get('party-workspace').append(watch);
  workspace.reset();
  initialMedia = media;
  roomId = id;
  retryCount = 0;
  updateInvite(invite);
  get('watch').hidden = false;
  if (!workspace.open && !roomMinimized) workspace.show();
  get('social').hidden = false;
  get('party-members').hidden = false;
  get('room-fullscreen').hidden = !document.fullscreenEnabled;
  get('party-dock').hidden = true;
  get('voice-connection').textContent = 'Voice off';
  get('watch').classList.add('party-view');
  get('minimize-room').hidden = false;
  get('party-nav').classList.add('party-active');
  const pick = document.createElement('button');
  pick.type = 'button';
  pick.className = 'primary';
  pick.textContent = 'Browse titles';
  pick.onclick = () => get('minimize-room').click();
  const empty = document.createElement('div');
  empty.className = 'empty-screen';
  const heading = document.createElement('h2'); heading.textContent = 'Choose what to watch';
  const explanation = document.createElement('p'); explanation.textContent = 'Browse the catalog while your party stays connected. The playback host can select an authorized title.';
  empty.append(heading, explanation, pick);
  screen.replaceChildren(empty);
  get('player-party').hidden = true;
  get('copy-room').hidden = false;
  get('room-label').textContent = 'WATCH PARTY';
  get('room-label').hidden = false;
  get('close-player').hidden = false;
  get('theater-mode').hidden = false;
  get('watch-title').focus();
  connect(id);
}

function leaveRoom() {
  if (!roomId) return;
  saveCurrentPlayback(true);
  detachFrame();
  for (const id of ['player-episodes', 'anime-sources']) {
    get(id).hidden = true;
    get(id).replaceChildren();
  }
  get('watch').classList.remove('theater-mode');
  get('theater-mode').setAttribute('aria-pressed', 'false');
  voice.leave();
  if (get('voice-settings-dialog').open) get('voice-settings-dialog').close();
  get('party-dock').hidden = true;
  get('room-fullscreen').hidden = true;
  get('stop-room-playback').hidden = true;
  get('party-participants').hidden = true;
  get('people-grid').setAttribute('aria-pressed', 'false');
  get('watch').classList.remove('party-view','channels-hidden','chat-hidden');
  speaking.clear();
  updateVoiceButtons();
  clearTimeout(reconnectTimer);
  const previous = socket;
  socket = null;
  previous?.close();
  if (roomId) {
    const url = new URL(location.href);
    url.searchParams.delete('room');
    if (url.hash.startsWith('#room=')) url.hash = '';
    history.replaceState(null, '', url);
  }
  roomMinimized = false;
  roomEpisodeHost = false;
  roomPeople.clear(); roomPeopleFetched.clear();
  get('party-nav').classList.remove('party-active');
  get('party-members').hidden = true;
  get('minimize-room').hidden = true;
  roomId = roomInvite = ownId = hostId = shared = current = initialMedia = null;
  receivedPosition = undefined;
  get('watch').hidden = true;
  if (workspace.open) workspace.close();
  get('source-row').hidden = true;
  get('watch-settings').hidden = true;
  get('social').hidden = true;
  get('copy-room').hidden = true;
  get('rotate-invite').hidden = true;
  get('close-player').hidden = true;
  get('watch-episode-label').textContent = '';
  playbackMessage('');
  get('room-label').textContent = 'PLAYER';
  get('watch-title').textContent = 'Pick a title';
  get('members').replaceChildren();
  get('messages').replaceChildren();
  const prompt = document.createElement('p');
  prompt.textContent = 'Pick a title below to get started.';
  screen.replaceChildren(prompt);
}

function returnToParty() {
  if (!roomId) return;
  roomMinimized = false;
  get('party-dock').hidden = true;
  if (!workspace.open) workspace.show();
  get('watch-title').focus();
}
get('minimize-room').onclick = () => {
  if (!roomId) return;
  roomMinimized = true;
  voice.press(false);
  if (document.fullscreenElement) document.exitFullscreen().catch(()=>{});
  workspace.close();
  get('party-dock').hidden = false;
  get('party-nav').focus();
};
get('party-nav').prepend(icon('users'));
let selectedParty=null, directoryGeneration=0, partyMedia=null, listedParties=[], joiningParty=false;
function clearPartyPassword(){
  selectedParty=null;get('party-password-form').hidden=true;get('party-join-password').value='';
}
function renderParties(){
  const status=get('party-directory-status'),list=get('party-directory-list');
  const rooms=filterParties(listedParties,get('party-search').value);
  list.replaceChildren();
  for(const party of rooms){
    const row=document.createElement('button');row.type='button';row.className='party-directory-row';
    const info=document.createElement('span');info.className='party-directory-info';
    const name=document.createElement('strong');name.textContent=party.name;
    const detail=document.createElement('small');detail.textContent=[party.host?'@'+party.host:null,party.visibility==='private'?'Private':'Public',party.count+'/'+party.capacity+' members'].filter(Boolean).join(' · ');
    info.append(name,detail);
    const action=document.createElement('span');action.className='party-directory-action';
    action.textContent=party.count>=party.capacity?'Full':party.visibility==='private'?'Unlock →':'Join →';
    row.disabled=party.count>=party.capacity;
    row.onclick=()=>{
      if(joiningParty)return;
      clearPartyPassword();
      if(party.visibility==='private'){
        selectedParty=party.id;get('party-password-title').textContent='Join '+party.name;
        get('party-password-form').hidden=false;get('party-join-password').focus();
      }else joinListedParty(party.id,'',row);
    };
    row.append(info,action);list.append(row);
  }
  status.textContent=rooms.length?'':listedParties.length?'No parties match that search.':'No active parties. Start one!';
}
async function refreshParties(){
  const generation=++directoryGeneration;
  const status=get('party-directory-status'), list=get('party-directory-list');
  listedParties=[];list.replaceChildren();
  get('party-search').disabled=!user;
  if(!user){
    status.textContent='Sign in to browse and join parties.';
    const sign=document.createElement('button');sign.type='button';sign.textContent='Sign in';
    sign.onclick=()=>{get('party-lobby').close();requireAccount(()=>{get('party-lobby').showModal();refreshParties()})};
    list.append(sign);return;
  }
  status.textContent='Loading parties…';
  try{
    const {rooms}=await api('/api/rooms');
    if(generation!==directoryGeneration||!get('party-lobby').open)return;
    listedParties=Array.isArray(rooms)?rooms:[];renderParties();
  }catch(error){if(generation===directoryGeneration)status.textContent=error.message}
}
get('party-search').addEventListener('input',()=>{clearPartyPassword();renderParties()});
async function joinListedParty(id,password,control){
  if(joiningParty)return;
  joiningParty=true;
  if(control)control.disabled=true;
  try{
    const expected=user;
    const {invite}=await api('/api/rooms/'+id+'/join',{password});
    if(user!==expected||!get('party-lobby').open)return;
    clearPartyPassword();get('party-lobby').close();enterRoom(id,invite);
  }catch(error){get('party-directory-status').textContent=error.message}
  finally{joiningParty=false;if(control)control.disabled=false}
}
get('party-nav').onclick=()=>{if(roomId)returnToParty();else{clearPartyPassword();get('party-lobby').showModal();refreshParties()}};
get('refresh-parties').onclick=()=>{clearPartyPassword();refreshParties()};
get('cancel-party-password').onclick=clearPartyPassword;
get('party-password-form').onsubmit=event=>{event.preventDefault();if(selectedParty)joinListedParty(selectedParty,get('party-join-password').value,event.currentTarget.querySelector('.primary'))};
get('party-lobby').addEventListener('close',()=>{directoryGeneration++;listedParties=[];get('party-search').value='';get('party-directory-list').replaceChildren();clearPartyPassword()});
function partyVisibility(){
  const locked=get('party-visibility').value==='private';
  get('party-password-fields').hidden=!locked;get('party-password').required=locked;
  if(!locked)get('party-password').value='';
}
get('party-visibility').onchange=partyVisibility;
get('player-party').onclick=get('create-room').onclick=()=>{
  get('site-menu').open=false;partyMedia=current;
  if(get('party-lobby').open)get('party-lobby').close();
  requireAccount(()=>{
    get('create-party-form').reset();partyVisibility();
    get('party-name').value=user+"'s party";get('create-party-status').textContent='';
    get('create-party-dialog').showModal();
  });
};
get('create-party-form').onsubmit=async event=>{
  event.preventDefault();const submit=event.currentTarget.querySelector('.primary');submit.disabled=true;
  try{
    const expected=user;
    const {id,invite}=await api('/api/rooms',{name:get('party-name').value,visibility:get('party-visibility').value,password:get('party-password').value});
    if(user!==expected||!get('create-party-dialog').open)return;
    get('create-party-dialog').close();enterRoom(id,invite,partyMedia);
  }catch(error){get('create-party-status').textContent=error.message}
  finally{submit.disabled=false;get('party-password').value=''}
};
get('create-party-dialog').addEventListener('close',()=>{get('party-password').value=''});
get('open-join').onclick = () => {
  get('site-menu').open = false;
  if (get('party-lobby').open) get('party-lobby').close();
  get('join-status').textContent = '';
  get('join-dialog').showModal();
};
get('join-form').onsubmit = event => {
  event.preventDefault();
  let code = get('invite').value.trim();
  try { code = new URL(code).hash.replace(/^#room=/, ''); } catch {}
  if (!invitePattern.test(code)) {
    get('join-status').textContent = 'Enter a current room invite link or code.';
    return;
  }
  get('join-dialog').close();
  const [id, invite] = code.split('.');
  requireAccount(() => enterRoom(id, invite));
};
get('rotate-invite').onclick = () => {
  if (confirm('Reset this invite? Existing links will stop working.')) send({ type: 'rotate' });
};
get('copy-room').onclick = async () => {
  try {
    const url = new URL('/', location.origin);
    url.hash = 'room=' + roomId + '.' + roomInvite;
    await navigator.clipboard.writeText(url.href);
    get('room-status').textContent = 'Invite copied';
  } catch {
    get('room-status').textContent = 'Copy the invite from your address bar.';
  }
};
get('close-player').onclick = () => {
  leaveRoom();
  if (lastPlayed?.isConnected) lastPlayed.focus();
  else get('party-nav').focus();
};
get('chat-form').onsubmit = event => {
  event.preventDefault();
  const input = get('chat');
  if (input.value.trim() && send({ type: 'chat', text: input.value })) input.value = '';
};
get('listen-only').onclick = () => toggleVoice(true);
get('voice-join').onclick = () => toggleVoice(false);
async function toggleVoice(listenOnly) {
  const button = get('voice-join');
  if (button.disabled) return;
  if (!voice.active && socket?.readyState !== WebSocket.OPEN) return;
  button.disabled = true;
  try {
    if (voice.active) voice.leave();
    else await voice.join(roomId, listenOnly, user);
  } catch (error) { get('voice-status').textContent = error.message; }
  finally { button.disabled = false; updateVoiceButtons(); }
};
get('mute').onclick = () => { voice.mute(); updateVoiceButtons(); };
get('deafen').onclick = () => { voice.deafen(); updateVoiceButtons(); };
get('enable-audio').onclick = () => voice.enableAudio();
get('dock-return').onclick = returnToParty;
get('dock-mute').onclick = () => get('mute').click();
get('dock-deafen').onclick = () => get('deafen').click();
get('dock-voice').onclick = () => get('voice-join').click();
get('dock-leave').onclick = () => { if (confirm('Leave the party? Voice and playback will disconnect on this device.')) leaveRoom(); };
get('people-grid').onclick = () => {
  const grid = get('party-participants'); grid.hidden = !grid.hidden;
  get('people-grid').setAttribute('aria-pressed', String(!grid.hidden));
};
get('room-fullscreen').onclick = async () => {
  try { if (document.fullscreenElement) await document.exitFullscreen(); else await get("watch").requestFullscreen(); }
  catch { get('room-status').textContent = 'Fullscreen unavailable.'; }
};
get('stop-room-playback').onclick = () => {
  if (!isHost() || !syncAvailable()) return;
  suppressUntil = Date.now() + 1200;
  syncCommand('pause');
  syncCommand('seek0');
  control(0, false);
};
const audioDialog = get('voice-settings-dialog');
async function populateDevices() {
  const status = get('device-status');
  try {
    const devices = await voice.devices();
    for (const [id, kind, selected] of [['voice-input','audioinput',voice.settings.input],['voice-output','audiooutput',voice.settings.output]]) {
      const select = get(id);
      select.replaceChildren(new Option('System default', ''));
      let index = 0;
      for (const device of devices.filter(d => d.kind === kind && d.deviceId && d.deviceId !== 'default')) select.append(new Option(device.label || (kind === 'audioinput' ? 'Microphone ' : 'Speaker ') + ++index, device.deviceId));
      select.value = selected;
    }
    get('voice-output').disabled = typeof HTMLMediaElement.prototype.setSinkId !== 'function';
    status.textContent = get('voice-output').disabled ? 'This browser uses the system output device.' : 'Device names become available after microphone permission.';
  } catch (error) { status.textContent = error.message; }
}
function refreshInputSettings() {
  for (const key of ['auto','echo','noise']) get('voice-' + key).checked = voice.settings[key];
  get('voice-sensitivity').disabled = voice.settings.auto || voice.settings.ptt;
  get('voice-auto').disabled = voice.settings.ptt;
  get('threshold-value').textContent = voice.settings.ptt ? '· hold to talk' : voice.settings.auto ? '· auto' :
    Math.round(20 * Math.log10(voice.settings.sensitivity)) + ' dBFS';
}
get('audio-settings').onclick = () => {
  refreshInputSettings();
  get('voice-mode').value = voice.settings.ptt ? 'ptt' : 'activity';
  get('voice-sensitivity').value = Math.round(voice.settings.sensitivity * 1000);
  audioDialog.showModal(); populateDevices();
};
get('voice-input').onchange = async event => {
  const selected = event.target.value;
  event.target.disabled = true;
  try { voice.stopTest(); get('mic-test').textContent = 'Test microphone'; await voice.changeInput(selected); updateVoiceButtons(); }
  catch (error) { get('device-status').textContent = error.message; event.target.value = voice.settings.input; }
  finally { event.target.disabled = false; }
};
get('voice-output').onchange = event => voice.prefer('output', event.target.value);
get('voice-mode').onchange = event => { voice.prefer('ptt', event.target.value === 'ptt'); refreshInputSettings(); updateVoiceButtons(); };
get('voice-sensitivity').oninput = event => {
  voice.prefer('sensitivity', Number(event.target.value) / 1000);
  refreshInputSettings();
};
for (const key of ['auto','noise','echo']) get('voice-' + key).onchange = async event => {
  const previous = voice.settings[key];
  voice.prefer(key, event.target.checked);
  if (key !== 'auto') {
    try {
      voice.stopTest();
      get('mic-test').textContent = 'Test microphone';
      await voice.changeInput(voice.settings.input);
    } catch (error) { voice.prefer(key, previous); get('device-status').textContent = error.message; }
  }
  refreshInputSettings();
  updateVoiceButtons();
};
get('mic-test').onclick = async () => {
  const button = get('mic-test');
  if (voice.testing) { voice.stopTest(); button.textContent = 'Test microphone'; return; }
  button.disabled = true;
  try { await voice.startTest(); if (voice.testing) { button.textContent = 'Stop test'; populateDevices(); } }
  catch (error) { get('device-status').textContent = error.message; }
  finally { button.disabled = false; }
};
audioDialog.addEventListener('close', () => { voice.stopTest(); get('mic-test').textContent = 'Test microphone'; });
for (const ptt of [get('push-to-talk'),get('dock-ptt')]) {
  ptt.addEventListener('keydown', event => {
    if (event.code !== 'Space' && event.code !== 'Enter') return;
    event.preventDefault();
    if (!event.repeat) voice.press(true);
  });
  ptt.addEventListener('keyup', event => {
    if (event.code === 'Space' || event.code === 'Enter') voice.press(false);
  });
  ptt.addEventListener('blur', () => voice.press(false));
  ptt.addEventListener('pointerdown', event => { if (event.button === 0 && !ptt.disabled) { ptt.setPointerCapture(event.pointerId); voice.press(true); } });
  for (const type of ['pointerup','pointercancel','lostpointercapture']) ptt.addEventListener(type, () => voice.press(false));
}
document.addEventListener('keydown', event => {
  if (event.code !== 'KeyV' || event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.target?.closest?.('input,textarea,select,[contenteditable],dialog#voice-settings-dialog')) return;
  if (voice.active && voice.settings.ptt) { event.preventDefault(); voice.press(true); }
});
document.addEventListener('keyup', event => { if (event.code === 'KeyV') voice.press(false); });
window.addEventListener('blur', () => voice.press(false));
document.addEventListener('visibilitychange', () => { if (document.hidden) voice.press(false); });


document.addEventListener('dragstart', event => {
  if (event.target instanceof HTMLImageElement) event.preventDefault();
});
initIntro();
const sourceManager=initSourceManager(api);
try{
 const response=await fetch('/api/sources',{signal:AbortSignal.timeout(3500)});
 if(response.ok)setManagedSources((await response.json()).sources);
}catch{/* existing sources remain usable */}
sourceManager.showWebsites(providerWebsites());
const openFriends = friendsDialog(api, requireAccount, name => catalog.showProfile(name));
get('friends-nav').onclick = () => openFriends();
catalog = theater({ api, play: choose, requireAccount, inRoom: () => Boolean(roomId), openFriends,
  onBrowse: dismissWatchPage });
initSeasonalDecor();
addEventListener('popstate', () => {
  if (roomId) return;
  const route = parseWatchPath(location.pathname);
  if (route) {
    if (get('title-dialog').open) get('title-dialog').close();
    openWatchRoute(route);
    return;
  }
  const wasWatching = !watchPage.hidden;
  dismissWatchPage();
  if (!wasWatching) return;
  if (typeof browseScroll === 'number') window.scrollTo(0, browseScroll);
  if (lastPlayed?.isConnected) lastPlayed.focus({ preventScroll: true });
});
addEventListener('pagehide', () => saveCurrentPlayback(true));
document.addEventListener('visibilitychange', () => { if (document.hidden) saveCurrentPlayback(true); });
get('mobile-search').onclick = () => {
  const expanded = get('search-form').classList.toggle('expanded');
  get('mobile-search').setAttribute('aria-expanded', String(expanded));
  if (expanded) get('query').focus();
};
api('/api/oauth/providers').then(enabled => {
  const names = { google: 'Google', apple: 'Apple', microsoft: 'Microsoft' };
  for (const [id, linking] of [['provider-signin', false], ['linked-signin', true]]) {
    const target = get(id);
    for (const provider of enabled) {
      if (!Object.hasOwn(names, provider)) continue;
      const anchor = document.createElement('a');
      anchor.className = 'button';
      anchor.href = '/api/oauth/' + provider + '/start' + (linking ? '?link=1' : '');
      if (linking) anchor.addEventListener('click', event => {
        if (!user) { event.preventDefault(); requireAccount(); return; }
        anchor.href = '/api/oauth/' + provider + '/start?' + new URLSearchParams({link:'1',expected:user});
      });
      anchor.textContent = (linking ? 'Link ' : 'Continue with ') + names[provider];
      target.append(anchor);
    }
    target.hidden = !target.childElementCount;
  }
}).catch(() => {});
const loginNotice = new URL(location.href).searchParams.get('signin');
if (loginNotice) {
  get('home-status').textContent = loginNotice === 'linked' ? 'That sign-in is already linked to another Larpie account.'
    : loginNotice === 'unavailable' ? 'That sign-in provider is being set up.' : 'Sign-in didn’t finish. Please try again.';
  const clean = new URL(location.href);
  clean.searchParams.delete('signin');
  history.replaceState(null, '', clean);
}
setInterval(() => { if (roomId) send({ type: 'heartbeat', nonce: performance.now() }); }, 20000);
const initialUrl = new URL(location.href);
const initialRoute = parseWatchPath(initialUrl.pathname);
const inviteCode = initialUrl.hash.replace(/^#room=/, '');
function joinInviteFromLocation() {
  const code = location.hash.replace(/^#room=/, '');
  if (!invitePattern.test(code)) return;
  const [id, invite] = code.split('.');
  if (roomId === id && roomInvite === invite && [WebSocket.OPEN, WebSocket.CONNECTING].includes(socket?.readyState)) { returnToParty(); return; }
  requireAccount(() => {
    // An invite may have been changed while the sign-in dialog was open.
    if (location.hash === '#room=' + code) enterRoom(id, invite);
  });
}
accountReady = api('/api/auth/session').then(async result => {
  await updateAccount(result.user);
  joinInviteFromLocation();
  if (initialUrl.searchParams.has('room') && !roomId) {
    get('home-status').textContent = 'This invite predates the security update. Ask your friend to create a new room.';
  }
}).catch(() => {
  get('home-status').textContent = 'Account service unavailable. Refresh to retry.';
});
window.addEventListener('hashchange', () => {
  if (invitePattern.test(location.hash.replace(/^#room=/, ''))) {
    Promise.resolve(accountReady).then(joinInviteFromLocation);
  }
});
if (initialRoute && !invitePattern.test(inviteCode)) openWatchRoute(initialRoute);


setInterval(()=>{if(roomId&&!document.hidden)loadRoomPeople()},45000);
