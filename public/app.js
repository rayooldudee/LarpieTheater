import { initIntro, initSearchTyping } from './intro.js';
import { icon } from './icons.js';
import { avatar, paintAvatar, friendsDialog } from './social-ui.js';
import { Voice } from './voice.js?v=theater-watch-3';
import { theater } from './theater.js?v=theater-watch-3';
import { openFilmCredit, openFilmSources, officialAnimeEpisode, isAnimeTitle } from './program.js?v=theater-watch-3';
import { mountNativeControls } from './player-controls.js?v=theater-watch-3';
import { initAccountSecurity } from './account-security.js?v=theater-watch-3';

const get = id => document.getElementById(id);
const screen = get('screen');
const watchDialog = get('watch-dialog');
const providers = [
  { name: 'VidSrc · Primary', origin: 'https://vidsrc.sh', sync: true },
  { name: 'VidSrc · Mirror 1', origin: 'https://vidsrc2.ru', sync: true },
  { name: 'VidSrc · Mirror 2', origin: 'https://vidsrc.ir', sync: true },
  { name: 'VidLink', origin: 'https://vidlink.pro', sync: false, tmdb: true, events: 'vidlink' },
  { name: 'VidFast', origin: 'https://vidfast.to', prefix: 'embed', sync: false },
  { name: 'Embed API', origin: 'https://watch.embed-api.stream', prefix: 'embed', sync: false }
];
let lastPlayed;
let user;
let authMode = 'login';
let afterAuth;
let roomId;
let roomMinimized = false;
const roomPeople = new Map();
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
let activeProvider = providers[0];
let receivedPosition;
let observedAt = 0;
let observedPlaying = false;
let suppressUntil = 0;
let lastHostUpdate = 0;
let initialMedia;
let nativeSource = 0;
let youtubeAPI;
let releaseYouTube;
let releaseNativeControls;
let playbackSnapshot;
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
      onStateChange({ data, target }) {
        clearInterval(timer);
        if (data === YT.PlayerState.PLAYING) {
          started = true;
          ended = false;
          emit(target, 'playing');
          timer = setInterval(() => emit(target, 'playing'), 5000);
        } else if (data === YT.PlayerState.PAUSED) emit(target, 'paused');
        else if (data === YT.PlayerState.ENDED) {
          ended = true;
          emit(target, 'completed');
        }
      },
      onError() {
        if (frame === element) get('play-status').textContent = 'This upload is unavailable in the embedded player. Use the official provider link below.';
      }
    } });
    playbackSnapshot = () => started && !ended
      ? { position: player.getCurrentTime(), duration: player.getDuration() }
      : null;
    releaseYouTube = () => { clearInterval(timer); player.destroy(); };
  }).catch(() => {});
}
const syncAvailable = () => Boolean(current && (openFilmSources(current).length || (!isAnimeTitle(current) && !officialAnimeEpisode(current) && activeProvider.sync)));
let catalog;

function send(message) {
  if (socket?.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(message));
    return true;
  }
  return false;
}

const voice = new Voice(send, message => { get('voice-status').textContent = message; });
const isHost = () => Boolean(ownId && ownId === hostId);
const positionAt = () => shared ? shared.position + (shared.playing ? Math.max(0, Date.now() + clockOffset - shared.at) / 1000 : 0) : 0;
const sameMedia = (a, b) => a?.type === b?.type && a?.id === b?.id &&
  a?.episode.join('/') === b?.episode.join('/') && isAnimeTitle(a) === isAnimeTitle(b);

async function api(path, body) {
  const response = await fetch(path, body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed.');
  return data;
}

initAccountSecurity(api, name => {
  if (roomId) leaveRoom();
  updateAccount(name);
});

function updateAccount(name) {
  user = name;
  get('account-name').title = name ? 'Profile · ' + name : 'Your profile';
  get('account-name').hidden = !name;
  get('account').hidden = Boolean(name);
  get('sign-out').hidden = !name;
  get('account-security').hidden = !name;
  catalog.onAccount(name);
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

get('account').onclick = () => requireAccount();
get('auth-mode').onclick = () => setAuthMode(authMode === 'login' ? 'signup' : 'login');
get('auth-form').onsubmit = async event => {
  event.preventDefault();
  get('auth-submit').disabled = true;
  try {
    const result = await api('/api/auth/' + authMode, {
      username: get('username').value, password: get('password').value
    });
    updateAccount(result.user);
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
    await api('/api/auth/logout', {});
    leaveRoom();
    updateAccount(null);
  } catch (error) {
    get('home-status').textContent = error.message;
  }
};
document.querySelectorAll('[data-close]').forEach(button => {
  button.onclick = () => get(button.dataset.close).close();
});

function syncCommand(action) {
  if (!frame || !syncAvailable()) return;
  if (frame instanceof HTMLVideoElement) {
    if (action === 'play') frame.play().catch(() => {});
    else if (action === 'pause') frame.pause();
    else if (action.startsWith('seek') && frame.readyState > 0) frame.currentTime = Number(action.slice(4));
    return;
  }
  frame.contentWindow?.postMessage({ player: true, action }, activeProvider.origin);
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
  get('episode-form').hidden = current?.type !== 'tv' || Boolean(isAnimeTitle(current) || officialAnimeEpisode(current) || (roomId && !host));
  get('sync').hidden = !roomId || !sync;
  for (const id of ['play-toggle', 'rewind', 'forward']) get(id).hidden = !roomId || !host || !sync;
  get('play-toggle').textContent = shared?.playing ? 'Pause together' : 'Play together';
  get('playback-options').hidden = !current || current.type !== 'tv' || Boolean(roomId);
  get('watch-settings').hidden = get('episode-form').hidden && get('playback-options').hidden &&
    get('player-help').hidden && !openFilmSources(current).length;
  get('play-status').textContent = roomId && current
    ? (sync ? 'Start playback once, then use the room controls.' : 'This source plays independently in each browser.')
    : '';
}

function showPlayer(item) {
  saveCurrentPlayback();
  current = { ...item, officialOnly: isAnimeTitle(item),
    episode: item.type === 'tv' && !item.episode.length ? [1, 1] : item.episode };
  item = current;
  get('watch').hidden = false;
  get('room-label').hidden = !roomId;
  get('player-party').hidden = Boolean(roomId);
  if (!watchDialog.open && !roomMinimized) watchDialog.showModal();
  get('watch-settings').open = false;
  get('source-row').hidden = false;
  get('watch-title').textContent = item.title +
    (item.episode.length ? ' · S' + item.episode[0] + ' E' + item.episode[1] : '');
  get('season').value = item.episode[0] ?? 1;
  get('episode').value = item.episode[1] ?? 1;
  const select = get('server');
  nativeSource = 0;
  const sources = openFilmSources(item);
  const download = get('player-download');
  download.hidden = !sources.length;
  if (sources.length) download.href = '/api/download/' + item.id + '/0';
  else download.removeAttribute('href');
  const official = officialAnimeEpisode(item);
  const anime = isAnimeTitle(item) || Boolean(official);
  select.disabled = anime;
  select.hidden = anime;
  document.querySelector('[for="server"]').hidden = anime;
  select.replaceChildren(...(anime ? []
    : sources.length ? sources.map((source, index) => new Option(source.label, index))
    : providers.map((provider, index) => {
    const option = new Option(provider.name, index);
    option.disabled = Boolean(provider.tmdb && !item.tmdb);
    return option;
  })));
  if (activeProvider.tmdb && !item.tmdb) activeProvider = providers[0];
  if (!sources.length && !anime) select.value = providers.indexOf(activeProvider);
  const canChoose = !roomId || isHost();
  const nextButton = get('next-episode');
  const previous = get('previous-episode');
  nextButton.hidden = previous.hidden = true;
  nextButton.onclick = previous.onclick = null;
  catalog.renderPlayerEpisodes(item, entry => choose(entry, lastPlayed), canChoose);
  catalog.prepareEpisode(item)?.then(details => {
    if (current !== item || !canChoose) return;
    for (const [control, episode] of [[previous, details.previous], [nextButton, details.next]]) {
      if (!episode) continue;
      control.hidden = false;
      control.onclick = () => choose({ ...item, episode, start: 0 }, lastPlayed);
    }
  });
  mountFrame({ startPlaying: !roomId && Boolean(navigator.userActivation?.isActive) });
}

function mountFrame({ startPlaying = false } = {}) {
  releaseYouTube?.();
  releaseYouTube = null;
  releaseNativeControls?.();
  releaseNativeControls = null;
  playbackSnapshot = null;
  const item = current;
  const source = openFilmSources(item)[nativeSource];
  if (source) get('player-download').href = '/api/download/' + item.id + '/' + nativeSource;
  const official = officialAnimeEpisode(item);
  get('native-speed').hidden = !source || Boolean(roomId);
  const anime = isAnimeTitle(item) || Boolean(official);
  get('player-help').hidden = Boolean(source || anime);
  get('retry-player').hidden = anime && !official;
  catalog.renderAnimeSources(item);
  const resume = roomId && shared?.media ? positionAt() : item.start || 0;
  let next;
  if (source) {
    next = document.createElement('video');
    next.src = source.url;
    if (!roomId) next.playbackRate = Number(get('speed').value);
    next.controls = true;
    next.playsInline = true;
    next.tabIndex = 0;
    next.preload = 'metadata';
    next.autoplay = !roomId && get('autoplay').checked;
    next.setAttribute('aria-label', item.title + ' video');
    let started = false;
    playbackSnapshot = () => started && !next.ended
      ? { position: next.currentTime, duration: next.duration }
      : null;
    next.addEventListener('loadedmetadata', () => {
      if (frame !== next) return;
      if (roomId) syncPlayer(true);
      else if (resume > 0 && next.duration > 0) next.currentTime = Math.min(resume, next.duration);
    });
    for (const [event, status] of [['playing','playing'], ['pause','paused'], ['seeked','seeked'], ['ended','completed'], ['timeupdate','playing']]) {
      next.addEventListener(event, () => {
        if (frame !== next || (event === 'timeupdate' && next.paused)) return;
        if (event === 'playing') started = true;
        if (!started) return;
        recordPlayback(status, next.currentTime, next.duration);
      });
    }
    next.addEventListener('error', () => {
      if (frame === next) get('play-status').textContent = 'This source could not load. Choose another source or reload the player.';
    });
  } else if (official) {
    next = document.createElement('iframe');
    const url = new URL('https://www.youtube-nocookie.com/embed/' + official.id);
    url.searchParams.set('enablejsapi', '1');
    url.searchParams.set('origin', location.origin);
    if (resume > 0) url.searchParams.set('start', Math.floor(resume));
    if (!roomId && get('autoplay').checked) url.searchParams.set('autoplay', '1');
    next.src = url.href;
    next.title = official.title + ' · ' + official.provider;
    next.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture';
    next.referrerPolicy = 'strict-origin-when-cross-origin';
  } else if (anime) {
    next = document.createElement('div');
    next.className = 'watch-empty';
    const message = document.createElement('p');
    message.textContent = 'This episode opens on its provider’s site.';
    const action = document.createElement('button');
    action.type = 'button';
    action.textContent = 'See viewing options';
    action.onclick = () => get('anime-sources').scrollIntoView({ block: 'start' });
    next.append(message, action);
  } else {
    const parts = [activeProvider.prefix || (activeProvider.sync ? 'embed' : ''), item.type,
      activeProvider.tmdb ? item.tmdb : item.id,
      ...(item.type === 'tv' ? (item.episode.length || activeProvider.sync ? item.episode : [1, 1]) : [])].filter(Boolean);
    const url = new URL('/' + parts.join('/'), activeProvider.origin);
    if (activeProvider.sync) {
      if (resume > 0) url.searchParams.set('startAt', Math.round(resume));
      url.searchParams.set('autonext', '0');
      if (!roomId && get('autoplay').checked) url.searchParams.set('autoplay', '1');
      const language = catalog.subtitles();
      if (language) url.searchParams.set('ds_lang', language);
    }
    next = document.createElement('iframe');
    next.src = url.href;
    next.title = item.title + ' player';
    next.setAttribute('allow', 'autoplay; fullscreen; encrypted-media; picture-in-picture');
    next.referrerPolicy = 'strict-origin-when-cross-origin';
    next.addEventListener('load', () => syncPlayer(true));
  }
  frame = next;
  observedAt = Date.now();
  observedPlaying = false;
  receivedPosition = undefined;
  screen.replaceChildren(next);
  refreshPlayerControls();
  if (source) {
    releaseNativeControls = mountNativeControls(next, screen, watchDialog, {
      party: Boolean(roomId),
      settings: get('watch-settings'),
      preferredLanguage: catalog.subtitles,
      credit: openFilmCredit(item),
      report: message => { get('play-status').textContent = message; }
    });
    if (startPlaying) next.play().catch(() => {});
  } else if (official) watchYouTube(next);
}

function choose(item, button) {
  if (isAnimeTitle(item)) item = { ...item, officialOnly: true };
  if (roomId && !isHost()) {
    if (roomMinimized) get('home-status').textContent = 'The room host chooses what plays.';
    else get('play-status').textContent = 'The room host chooses what plays.';
    get('watch-title').focus();
    return;
  }
  lastPlayed = button;
  if (roomId) {
    const media = item.type === 'tv' && !item.episode.length ? { ...item, episode: [1, 1] } : item;
    if (!send({ type: 'playback', media, position: 0, playing: false })) {
      get(roomMinimized ? 'home-status' : 'play-status').textContent = 'Wait for the party to reconnect.';
      return;
    }
    returnToParty();
  } else showPlayer(item);
  get('watch-title').focus();
}

function control(position, playing) {
  if (current && isHost()) send({ type: 'playback', media: current, position, playing });
}

get('server').onchange = () => {
  if (!current || isAnimeTitle(current) || officialAnimeEpisode(current)) return;
  current.start = saveCurrentPlayback() ?? current.start;
  const selected = Number(get('server').value);
  if (openFilmSources(current).length) nativeSource = selected;
  else activeProvider = providers[selected];
  mountFrame();
};
get('retry-player').onclick = () => {
  if (!current) return;
  current.start = saveCurrentPlayback() ?? current.start;
  mountFrame();
};
get('speed').onchange = () => {
  if (frame instanceof HTMLVideoElement && !roomId) frame.playbackRate = Number(get('speed').value);
};
get('player-help').onclick = () => {
  get('play-status').textContent = 'Open the player’s settings and choose Audio if it offers a dub. Audio tracks vary by title and server.';
};
get('episode-form').onsubmit = event => {
  event.preventDefault();
  choose({ ...current, start: 0, episode: [Number(get('season').value), Number(get('episode').value)] }, lastPlayed);
};
get('sync').onclick = () => syncPlayer(true);
get('play-toggle').onclick = () => control(positionAt(), !shared?.playing);
get('rewind').onclick = () => control(Math.max(0, positionAt() - 10), shared?.playing);
get('forward').onclick = () => control(positionAt() + 10, shared?.playing);

function saveCurrentPlayback(keepalive = false) {
  const snapshot = playbackSnapshot?.();
  if (snapshot && Number.isFinite(snapshot.position)) {
    const duration = Number.isFinite(snapshot.duration) ? snapshot.duration : 0;
    catalog.progress(current, snapshot.position, duration, 'snapshot');
  }
  catalog.flushPlayback(keepalive);
  return Number.isFinite(snapshot?.position) ? snapshot.position : receivedPosition;
}

function recordPlayback(status, position, duration) {
  if (!current || !Number.isFinite(position)) return;
  if (['playing', 'paused', 'seeked', 'completed'].includes(status)) {
    catalog.progress(current, position, Number.isFinite(duration) ? duration : 0, status);
  }
  if (status === 'completed' && !roomId && get('auto-next').checked && !get('next-episode').hidden) {
    const item = current;
    Promise.resolve(catalog.prepareEpisode(item)).then(() => {
      if (current === item) get('next-episode').click();
    });
    return;
  }
  if (!syncAvailable()) {
    receivedPosition = position;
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

window.addEventListener('message', event => {
  if (!frame || !current || isAnimeTitle(current) || officialAnimeEpisode(current) || event.source !== frame.contentWindow || event.origin !== activeProvider.origin) return;
  let payload = event.data;
  if (typeof payload === 'string') {
    try { payload = JSON.parse(payload); } catch { return; }
  }
  const data = payload?.type === 'PLAYER_EVENT' ? payload.data : null;
  if (!data) return;
  if (activeProvider.sync) recordPlayback(data.player_status, data.player_progress, data.player_duration);
  else if (activeProvider.events === 'vidlink') {
    const statuses = { play: 'playing', pause: 'paused', ended: 'completed', seeked: 'seeked', timeupdate: 'playing' };
    if (Object.hasOwn(statuses, data.event)) recordPlayback(statuses[data.event], data.currentTime, data.duration);
  }
});

function roomIdentityNodes() {
  return [...watchDialog.querySelectorAll('.person-avatar[data-user], .person-label[data-user]')];
}
function paintRoomPeople() {
  for (const node of roomIdentityNodes()) {
    const person = roomPeople.get(node.dataset.user);
    if (node.classList.contains('person-avatar')) paintAvatar(node, person?.avatar);
    else node.textContent = person?.display || node.dataset.user;
  }
}
function loadRoomPeople() {
  const room = roomId;
  const names = [...new Set(roomIdentityNodes().map(node => node.dataset.user))]
    .filter(name => /^[a-z0-9_]{3,24}$/.test(name) && !roomPeople.has(name));
  for (let i = 0; i < names.length; i += 20) {
    const batch = names.slice(i, i + 20);
    for (const name of batch) roomPeople.set(name, null);
    api('/api/people?' + new URLSearchParams({ names: batch.join(',') })).then(data => {
      if (roomId !== room) return;
      for (const person of data.people) roomPeople.set(person.name, person);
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
  line.append(avatar(message.name, roomPeople.get(message.name)?.avatar), body);
  const log = get('messages');
  const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 50;
  log.append(line);
  while (log.childElementCount > 50) log.firstElementChild.remove();
  if (atBottom) log.scrollTop = log.scrollHeight;
}

function iconButton(control, glyph, label) {
  control.replaceChildren(icon(glyph));
  control.title = label;
  control.setAttribute('aria-label', label);
}
function updateVoiceButtons() {
  get('voice-join').textContent = voice.active ? 'Disconnect voice' : 'Join voice';
  get('mute').hidden = !voice.stream;
  iconButton(get('mute'), voice.muted || voice.deaf ? 'mute' : 'mic', voice.muted ? 'Unmute microphone' : 'Mute microphone');
  get('mute').setAttribute('aria-pressed', String(voice.muted || voice.deaf));
  get('mute').disabled = voice.deaf;
  get('deafen').hidden = !voice.active;
  iconButton(get('deafen'), voice.deaf ? 'deaf' : 'headphones', voice.deaf ? 'Undeafen' : 'Deafen');
  get('deafen').setAttribute('aria-pressed', String(voice.deaf));
  get('enable-audio').hidden = !voice.active;
}

function applyRoomState(message) {
  clockOffset = message.now - Date.now();
  shared = message.state;
  if (!shared.media) return;
  if (!sameMedia(current, shared.media)) {
    showPlayer(shared.media);
    if (isHost()) get('watch-title').focus();
  } else syncPlayer();
  refreshPlayerControls();
}

function updateInvite(invite) {
  roomInvite = invite;
  const url = new URL(location.href);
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
    voice.resume();
    updateVoiceButtons();
    get('room-status').textContent = 'Connected';
    get('messages').replaceChildren();
    for (const line of message.history) appendMessage(line);
    loadRoomPeople();
    applyRoomState(message);
  } else if (message.type === 'presence') {
    hostId = message.host;
    const owner = message.owner === user;
    get('rotate-invite').hidden = !owner;
    get('room-status').textContent = message.members.length + ' online';
    get('members').replaceChildren(...message.members.map(member => {
      const line = document.createElement('li');
      const identity = document.createElement('div');
      identity.append(personName(member.name));
      const state = document.createElement('small');
      state.textContent = member.id === hostId ? 'Host' : member.id === ownId ? 'You' : '';
      if (state.textContent) identity.append(state);
      const voiceBadge = document.createElement('span');
      voiceBadge.className = member.muted || member.deaf ? 'member-voice muted' : 'member-voice';
      const status = member.deaf ? 'Deafened' : member.muted ? 'Muted' : member.voice ? 'Voice connected' : 'Voice off';
      voiceBadge.title = status;
      voiceBadge.setAttribute('role', 'img');
      voiceBadge.setAttribute('aria-label', status);
      if (member.voice) voiceBadge.append(icon(member.deaf ? 'deaf' : member.muted ? 'mute' : 'mic'));
      if (member.deaf) voiceBadge.append(icon('mute'));
      line.append(avatar(member.name, roomPeople.get(member.name)?.avatar), identity, voiceBadge);
      if (owner && member.name !== user) {
        const kick = document.createElement('button');
        kick.type = 'button';
        kick.className = 'kick';
        kick.textContent = 'Remove';
        kick.setAttribute('aria-label', 'Remove ' + member.name + ' from room');
        kick.onclick = () => {
          if (confirm('Remove ' + member.name + ' and reset the room invite?')) {
            send({ type: 'kick', target: member.id });
          }
        };
        line.append(kick);
      }
      return line;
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
  else if (message.type === 'signal') voice.signal(message.from, message.signal);
  else if (message.type === 'state') applyRoomState(message);
}

function connect(id) {
  const url = new URL('/api/room/' + id, location.href);
  url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const connection = new WebSocket(url, ['larpie-v2', 'invite.' + roomInvite]);
  socket = connection;
  get('room-status').textContent = 'Connecting…';
  connection.onmessage = event => { if (connection === socket) receive(event); };
  connection.onclose = event => {
    if (connection !== socket) return;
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
  leaveRoom();
  initialMedia = media;
  roomId = id;
  retryCount = 0;
  updateInvite(invite);
  get('watch').hidden = false;
  if (!watchDialog.open && !roomMinimized) watchDialog.showModal();
  get('social').hidden = false;
  get('party-members').hidden = false;
  get('minimize-room').hidden = false;
  get('party-nav').classList.add('party-active');
  const pick = document.createElement('button');
  pick.type = 'button';
  pick.className = 'primary';
  pick.textContent = 'Browse titles';
  pick.onclick = () => get('minimize-room').click();
  screen.replaceChildren(pick);
  get('player-party').hidden = true;
  get('copy-room').hidden = false;
  get('room-label').textContent = 'WATCH PARTY';
  get('room-label').hidden = false;
  get('close-player').textContent = 'Leave party';
  get('watch-title').focus();
  connect(id);
}

function leaveRoom() {
  saveCurrentPlayback();
  releaseYouTube?.();
  releaseYouTube = null;
  releaseNativeControls?.();
  releaseNativeControls = null;
  playbackSnapshot = null;
  for (const id of ['player-episodes', 'anime-sources']) {
    get(id).hidden = true;
    get(id).replaceChildren();
  }
  get('watch').classList.remove('theater-mode');
  get('theater-mode').setAttribute('aria-pressed', 'false');
  voice.leave();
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
  roomPeople.clear();
  get('party-nav').classList.remove('party-active');
  get('party-members').hidden = true;
  get('minimize-room').hidden = true;
  roomId = roomInvite = ownId = hostId = shared = current = frame = initialMedia = null;
  get('watch').hidden = true;
  if (watchDialog.open) watchDialog.close();
  get('source-row').hidden = true;
  get('watch-settings').hidden = true;
  get('episode-form').hidden = true;
  get('social').hidden = true;
  get('copy-room').hidden = true;
  get('rotate-invite').hidden = true;
  get('close-player').textContent = 'Close player';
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
  if (!watchDialog.open) watchDialog.showModal();
  get('watch-title').focus();
}
get('minimize-room').onclick = () => {
  if (!roomId) return;
  roomMinimized = true;
  watchDialog.close();
  get('party-nav').focus();
};
get('party-nav').prepend(icon('users'));
get('party-nav').onclick = () => roomId ? returnToParty() : get('party-lobby').showModal();
get('player-party').onclick = get('create-room').onclick = () => {
  get('site-menu').open = false;
  if (get('party-lobby').open) get('party-lobby').close();
  requireAccount(async () => {
  get('create-room').disabled = true;
  try {
    const { id, invite } = await api('/api/rooms', {});
    enterRoom(id, invite, current);
  }
  catch (error) { get('home-status').textContent = error.message; }
  finally { get('create-room').disabled = false; }
  });
};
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
    await navigator.clipboard.writeText(location.href);
    get('room-status').textContent = 'Invite copied';
  } catch {
    get('room-status').textContent = 'Copy the invite from your address bar.';
  }
};
watchDialog.addEventListener('cancel', event => {
  event.preventDefault();
  get('close-player').click();
});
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
get('voice-join').onclick = async () => {
  const button = get('voice-join');
  if (socket?.readyState !== WebSocket.OPEN) return;
  button.disabled = true;
  try {
    if (voice.active) voice.leave();
    else await voice.join(roomId);
  } catch (error) { get('voice-status').textContent = error.message; }
  finally { button.disabled = false; updateVoiceButtons(); }
};
get('mute').onclick = () => { voice.mute(); updateVoiceButtons(); };
get('deafen').onclick = () => { voice.deafen(); updateVoiceButtons(); };
get('enable-audio').onclick = () => voice.enableAudio();

document.addEventListener('dragstart', event => {
  if (event.target instanceof HTMLImageElement) event.preventDefault();
});
initIntro();
initSearchTyping();
const openFriends = friendsDialog(api, requireAccount);
get('friends-nav').onclick = () => openFriends();
catalog = theater({ api, play: choose, requireAccount, inRoom: () => Boolean(roomId), openFriends });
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
setInterval(() => { if (roomId) send({ type: 'heartbeat' }); }, 20000);
api('/api/auth/session').then(result => {
  updateAccount(result.user);
  const url = new URL(location.href);
  const code = url.hash.replace(/^#room=/, '');
  if (invitePattern.test(code)) {
    const [id, invite] = code.split('.');
    requireAccount(() => enterRoom(id, invite));
  } else if (url.searchParams.has('room')) {
    get('home-status').textContent = 'This invite predates the security update. Ask your friend to create a new room.';
  }
}).catch(() => {
  get('home-status').textContent = 'Account service unavailable. Refresh to retry.';
});
