import { Voice } from './voice.js';

const get = id => document.getElementById(id);
const shelf = get('shelf');
const tabs = [...document.querySelectorAll('[data-feed]')];
const screen = get('screen');
const providers = [
  { name: 'VidSrc · Primary', origin: 'https://vidsrc.sh', sync: true },
  { name: 'VidSrc · Mirror 1', origin: 'https://vidsrc2.ru', sync: true },
  { name: 'VidSrc · Mirror 2', origin: 'https://vidsrc.ir', sync: true },
  { name: 'VidLink', origin: 'https://vidlink.pro', sync: false }
];
let feed = 'movies';
let query = '';
let page = 1;
let pending;
let lastPlayed;
let user;
let authMode = 'login';
let afterAuth;
let roomId;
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
let receivedPosition = 0;
let observedAt = 0;
let observedPlaying = false;
let suppressUntil = 0;
let lastHostUpdate = 0;
let initialMedia;
let firstTitle;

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
const sameMedia = (a, b) => a?.type === b?.type && a?.id === b?.id && a?.episode.join('/') === b?.episode.join('/');

async function api(path, body) {
  const response = await fetch(path, body === undefined ? {} : {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Request failed.');
  return data;
}

function updateAccount(name) {
  user = name;
  get('account-name').textContent = name || '';
  get('account-name').hidden = !name;
  get('account').hidden = Boolean(name);
  get('sign-out').hidden = !name;
}

function setAuthMode(mode) {
  authMode = mode;
  get('auth-title').textContent = get('auth-submit').textContent = mode === 'login' ? 'Sign in' : 'Create account';
  get('auth-mode').textContent = mode === 'login' ? 'Create an account' : 'Back to sign in';
  get('password').autocomplete = mode === 'login' ? 'current-password' : 'new-password';
  get('auth-status').textContent = '';
}

function requireAccount(action) {
  if (user) return action();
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
  if (!frame || !activeProvider.sync) return;
  frame.contentWindow?.postMessage({ player: true, action }, activeProvider.origin);
}

function syncPlayer(force = false) {
  if (!roomId || !shared?.media || !activeProvider.sync) return;
  const position = positionAt();
  const observed = receivedPosition + (observedPlaying ? (Date.now() - observedAt) / 1000 : 0);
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
  const inRoom = Boolean(roomId);
  const host = isHost();
  get('episode-form').hidden = current?.type !== 'tv' || (inRoom && !host);
  get('sync').hidden = !inRoom || !activeProvider.sync;
  for (const id of ['play-toggle', 'rewind', 'forward']) get(id).hidden = !inRoom || !host || !activeProvider.sync;
  get('play-toggle').textContent = shared?.playing ? 'Pause together' : 'Play together';
  get('play-status').textContent = inRoom
    ? (activeProvider.sync ? 'Start the embedded player once, then use the room controls.' : 'VidLink plays independently. Choose a VidSrc server for room sync.')
    : '';
}

function showPlayer(item) {
  current = item;
  get('watch').hidden = false;
  get('source-row').hidden = false;
  get('watch-title').textContent = item.title +
    (item.episode.length ? ' · S' + item.episode[0] + ' E' + item.episode[1] : '');
  get('season').value = item.episode[0] ?? 1;
  get('episode').value = item.episode[1] ?? 1;
  const select = get('server');
  select.replaceChildren(...providers.map((provider, index) => {
    const option = document.createElement('option');
    option.value = index;
    option.textContent = provider.name;
    option.disabled = !provider.sync && !item.tmdb;
    return option;
  }));
  if (!activeProvider.sync && !item.tmdb) activeProvider = providers[0];
  select.value = providers.indexOf(activeProvider);
  mountFrame();
}

function mountFrame() {
  const item = current;
  const parts = activeProvider.sync
    ? ['embed', item.type, item.id, ...item.episode]
    : [item.type, item.tmdb, ...(item.type === 'tv' ? (item.episode.length ? item.episode : [1, 1]) : [])];
  const next = document.createElement('iframe');
  const url = new URL('/' + parts.join('/'), activeProvider.origin);
  if (activeProvider.sync && roomId && shared?.media) {
    url.searchParams.set('startAt', Math.round(positionAt()));
    url.searchParams.set('autonext', '0');
  }
  next.src = url.href;
  next.title = item.title + ' player';
  next.setAttribute('allow', 'autoplay; fullscreen; picture-in-picture');
  next.referrerPolicy = 'strict-origin-when-cross-origin';
  next.addEventListener('load', () => syncPlayer(true));
  frame = next;
  observedAt = Date.now();
  observedPlaying = false;
  receivedPosition = 0;
  screen.replaceChildren(next);
  refreshPlayerControls();
}

function choose(item, button) {
  if (roomId && !isHost()) {
    get('play-status').textContent = 'The room host chooses what plays.';
    get('watch-title').focus();
    return;
  }
  lastPlayed = button;
  if (roomId) {
    const media = item.type === 'tv' && !item.episode.length ? { ...item, episode: [1, 1] } : item;
    send({ type: 'playback', media, position: 0, playing: false });
  } else showPlayer(item);
  get('watch-title').focus();
}

function control(position, playing) {
  if (current && isHost()) send({ type: 'playback', media: current, position, playing });
}

get('server').onchange = () => {
  activeProvider = providers[Number(get('server').value)];
  mountFrame();
};
get('episode-form').onsubmit = event => {
  event.preventDefault();
  choose({ ...current, episode: [Number(get('season').value), Number(get('episode').value)] }, lastPlayed);
};
get('sync').onclick = () => syncPlayer(true);
get('play-toggle').onclick = () => control(positionAt(), !shared?.playing);
get('rewind').onclick = () => control(Math.max(0, positionAt() - 10), shared?.playing);
get('forward').onclick = () => control(positionAt() + 10, shared?.playing);

window.addEventListener('message', event => {
  if (!frame || !current || event.source !== frame.contentWindow || event.origin !== activeProvider.origin || !activeProvider.sync) return;
  let payload = event.data;
  if (typeof payload === 'string') {
    try { payload = JSON.parse(payload); } catch { return; }
  }
  const data = payload?.type === 'PLAYER_EVENT' ? payload.data : null;
  if (!data || !Number.isFinite(data.player_progress)) return;
  const previous = observedPlaying;
  const previousAt = observedAt;
  observedAt = Date.now();
  receivedPosition = data.player_progress;
  const status = data.player_status;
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
});

function appendMessage(message) {
  const line = document.createElement('p');
  const name = document.createElement('span');
  name.className = 'chat-name';
  name.textContent = message.name;
  line.append(name, document.createTextNode(message.text));
  const log = get('messages');
  const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 50;
  log.append(line);
  while (log.childElementCount > 50) log.firstElementChild.remove();
  if (atBottom) log.scrollTop = log.scrollHeight;
}

function updateVoiceButtons() {
  get('voice-join').textContent = voice.active ? 'Leave voice' : 'Join voice';
  get('mute').hidden = !voice.stream;
  get('mute').textContent = voice.muted ? 'Unmute' : 'Mute';
  get('deafen').hidden = !voice.active;
  get('deafen').textContent = voice.deaf ? 'Undeafen' : 'Deafen';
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

function receive(event) {
  const message = JSON.parse(event.data);
  if (message.type === 'welcome') {
    ownId = message.you;
    updateInvite(message.invite);
    retryCount = 0;
    get('room-status').textContent = 'Connected';
    get('messages').replaceChildren();
    for (const line of message.history) appendMessage(line);
    applyRoomState(message);
  } else if (message.type === 'presence') {
    hostId = message.host;
    const owner = message.owner === user;
    get('rotate-invite').hidden = !owner;
    get('room-status').textContent = message.members.length + ' online';
    get('members').replaceChildren(...message.members.map(member => {
      const line = document.createElement('li');
      line.textContent = member.name + (member.id === hostId ? ' · host' : '') +
        (member.voice ? (member.muted ? ' · muted' : ' · mic on') : '');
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
    if (isHost() && initialMedia && !shared?.media) {
      const media = initialMedia;
      initialMedia = null;
      choose(media, lastPlayed);
    }
    voice.update(message.members, ownId);
    refreshPlayerControls();
  } else if (message.type === 'session-ended') {
    leaveRoom();
    updateAccount(null);
    get('home-status').textContent = 'Your session expired. Sign in again.';
  } else if (message.type === 'invite') {
    updateInvite(message.invite);
    get('room-status').textContent = 'Invite updated';
  } else if (message.type === 'chat') appendMessage(message);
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
    voice.leave(false);
    updateVoiceButtons();
    if (event.code === 4001 || event.code === 4003 || event.code === 1008) {
      const reason = event.code === 4001 ? 'Your session expired. Sign in again.'
        : event.code === 4003 ? 'You were removed from this room.' : 'Room connection exceeded its message limit.';
      leaveRoom();
      get('home-status').textContent = reason;
      if (event.code === 4001) updateAccount(null);
      return;
    }
    if (++retryCount > 3) {
      get('room-status').textContent = 'Could not join. Check the invite or room capacity.';
      return;
    }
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
  get('social').hidden = false;
  get('copy-room').hidden = false;
  get('room-label').textContent = 'WATCH PARTY';
  get('close-player').textContent = 'Leave room';
  get('watch-title').focus();
  connect(id);
}

function leaveRoom() {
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
  roomId = roomInvite = ownId = hostId = shared = current = frame = initialMedia = null;
  get('watch').hidden = true;
  get('source-row').hidden = true;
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

get('create-room').onclick = () => requireAccount(async () => {
  get('create-room').disabled = true;
  try {
    const { id, invite } = await api('/api/rooms', {});
    enterRoom(id, invite, current);
  }
  catch (error) { get('home-status').textContent = error.message; }
  finally { get('create-room').disabled = false; }
});
get('open-join').onclick = () => {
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
get('close-player').onclick = () => {
  leaveRoom();
  if (lastPlayed?.isConnected) lastPlayed.focus();
  else get('create-room').focus();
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

function tile(item) {
  const button = document.createElement('button');
  button.className = 'tile';
  if (/^\/[a-zA-Z0-9_.-]+$/.test(item.poster || '')) {
    const poster = document.createElement('img');
    poster.src = 'https://image.tmdb.org/t/p/w154' + item.poster;
    poster.alt = '';
    poster.loading = 'lazy';
    button.append(poster);
  } else {
    const icon = document.createElement('span');
    icon.className = 'poster-fallback';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = item.type === 'tv' ? 'TV' : '▶';
    button.append(icon);
  }
  const label = document.createElement('span');
  label.textContent = item.title;
  const detail = document.createElement('small');
  const format = item.episode.length ? 'S' + item.episode[0] + ' E' + item.episode[1]
    : item.type === 'tv' ? 'TV show' : 'Movie';
  detail.textContent = [format, item.year, item.quality].filter(Boolean).join(' · ');
  label.append(detail);
  button.append(label);
  button.onclick = () => choose(item, button);
  return button;
}

async function load(reset = true) {
  pending?.abort();
  const controller = new AbortController();
  pending = controller;
  if (reset) { shelf.replaceChildren(); page = 1; }
  const status = get('status');
  const more = get('more');
  more.disabled = true;
  if (reset) more.hidden = true;
  status.textContent = 'Loading…';
  try {
    const params = new URLSearchParams({ feed, q: query, page: String(page) });
    const response = await fetch('/api/titles?' + params, { signal: controller.signal });
    const data = await response.json();
    if (pending !== controller) return;
    if (!response.ok) throw new Error(data.error);
    const buttons = data.items.map(tile);
    if (page === 1) firstTitle = data.items[0];
    shelf.append(...buttons);
    status.textContent = !shelf.childElementCount ? 'No titles found.'
      : data.source === 'tmdb' ? 'Recent releases from TMDB. Playback availability varies by title.' : '';
    more.hidden = !data.more || page === (query ? 500 : 2500);
    page++;
    if (!reset) buttons[0]?.focus();
  } catch (error) {
    if (pending !== controller) return;
    status.textContent = error.message || 'Unable to load titles.';
    more.hidden = false;
    more.textContent = 'Retry';
    return;
  } finally {
    if (pending === controller) more.disabled = false;
  }
  more.textContent = 'Load more';
}

async function checkLatest() {
  if (document.hidden || query || roomId || page !== 2 || shelf.contains(document.activeElement)) return;
  const requestedFeed = feed;
  try {
    const data = await api('/api/titles?' + new URLSearchParams({ feed }));
    if (query || roomId || feed !== requestedFeed || page !== 2 || shelf.contains(document.activeElement)) return;
    const newest = data.items[0];
    if (newest && !sameMedia(newest, firstTitle)) {
      firstTitle = newest;
      shelf.replaceChildren(...data.items.map(tile));
      get('status').textContent = data.source === 'tmdb'
        ? 'Recent releases from TMDB. Playback availability varies by title.' : '';
      get('more').hidden = !data.more;
    }
  } catch {}
}

const tabTitle = tab => 'Latest ' + tab.textContent.toLowerCase();
tabs.forEach(tab => tab.onclick = () => {
  feed = tab.dataset.feed;
  query = '';
  get('query').value = '';
  tabs.forEach(other => other.setAttribute('aria-pressed', String(tab === other)));
  get('shelf-heading').textContent = tabTitle(tab);
  load();
});
get('search-form').onsubmit = event => {
  event.preventDefault();
  query = get('query').value.trim();
  tabs.forEach(tab => tab.setAttribute('aria-pressed', String(!query && feed === tab.dataset.feed)));
  get('shelf-heading').textContent = query ? 'Search results' : tabTitle(tabs.find(tab => tab.dataset.feed === feed));
  load();
};
get('more').onclick = () => load(false);
load();
setInterval(checkLatest, 5 * 60 * 1000);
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
