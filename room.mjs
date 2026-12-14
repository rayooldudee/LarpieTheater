import { partyOptions, partyHash, verifyPartyPassword } from './party-directory.mjs';
const capacity = 8;
const reactionEmoji = new Set(['👍','❤️','😂','🔥']);
const sessionCheckInterval = 30000;
const defaultState = { media: null, position: 0, playing: false, at: 0 };
const randomCode = () => crypto.randomUUID().replaceAll('-', '');

function send(socket, message) {
  try { socket.send(JSON.stringify(message)); } catch {}
}

function validMedia(value) {
  if (!value || !['movie', 'tv'].includes(value.type) || typeof value.id !== 'string' ||
      !/^(tt)?\d{1,12}$/.test(value.id) || typeof value.title !== 'string' ||
      !Array.isArray(value.episode) || ![0, 2].includes(value.episode.length) ||
      (value.type === 'movie' && value.episode.length) ||
      value.episode.some(n => !Number.isInteger(n) || n < 0 || n > 10000)) return null;
  return {
    type: value.type, id: value.id, title: value.title.slice(0, 160), episode: value.episode, officialOnly: value.officialOnly === true,
    tmdb: typeof value.tmdb === 'string' && /^\d{1,12}$/.test(value.tmdb) ? value.tmdb : null
  };
}

function validSignal(signal) {
  if (!signal || typeof signal !== 'object') return null;
  if (signal.description) {
    const { type, sdp } = signal.description;
    if (['offer', 'answer'].includes(type) && typeof sdp === 'string' && sdp.length <= 12000) {
      return { description: { type, sdp } };
    }
  }
  if (signal.candidate) {
    const { candidate, sdpMid, sdpMLineIndex, usernameFragment } = signal.candidate;
    if (typeof candidate === 'string' && candidate.length <= 1000 &&
        (sdpMid == null || (typeof sdpMid === 'string' && sdpMid.length < 32)) &&
        (sdpMLineIndex == null || (Number.isInteger(sdpMLineIndex) && sdpMLineIndex >= 0 && sdpMLineIndex < 16)) &&
        (usernameFragment == null || (typeof usernameFragment === 'string' && usernameFragment.length < 256))) {
      return { candidate: { candidate, sdpMid, sdpMLineIndex, usernameFragment } };
    }
  }
  return null;
}

export class Room {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
    this.sql = ctx.storage.sql;
    this.sql.exec(`
      CREATE TABLE IF NOT EXISTS room (id INTEGER PRIMARY KEY, state TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS room_access (id INTEGER PRIMARY KEY, owner TEXT NOT NULL, invite TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS bans (name TEXT PRIMARY KEY);
      CREATE TABLE IF NOT EXISTS party_settings (id INTEGER PRIMARY KEY, visibility TEXT NOT NULL, name TEXT NOT NULL, salt TEXT NOT NULL, hash TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS messages (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, text TEXT NOT NULL, at INTEGER NOT NULL);
      CREATE TABLE IF NOT EXISTS message_reactions (message_id INTEGER NOT NULL, name TEXT NOT NULL, emoji TEXT NOT NULL, PRIMARY KEY (message_id, name, emoji));
    `);
  }

  access() {
    return this.sql.exec('SELECT owner, invite FROM room_access WHERE id = 1').toArray()[0];
  }

  members(exclude) {
    const now = Date.now();
    return this.ctx.getWebSockets().filter(socket => socket !== exclude && socket.readyState === 1)
      .map(socket => ({ socket, ...socket.deserializeAttachment() }))
      .filter(member => member.session && !member.revoked && member.expires > now)
      .sort((a, b) => a.joined - b.joined || a.id.localeCompare(b.id));
  }

  broadcast(message, members = this.members()) {
    for (const { socket } of members) send(socket, message);
  }

  host(members = this.members()) {
    return members.find(member => member.playbackHost) || members[0];
  }

  reactions(id, name) {
    return this.sql.exec('SELECT emoji, count(*) AS count, max(CASE WHEN name = ? THEN 1 ELSE 0 END) AS mine FROM message_reactions WHERE message_id = ? GROUP BY emoji', name, id).toArray();
  }

  presence(members = this.members()) {
    this.broadcast({
      type: 'presence', host: this.host(members)?.id, owner: this.access()?.owner,
      members: members.map(({ id, name, voice, muted, deaf }) => ({ id, name, voice, muted, deaf: Boolean(deaf) }))
    }, members);
  }

  state() {
    const row = this.sql.exec('SELECT state FROM room WHERE id = 1').toArray()[0];
    return row ? JSON.parse(row.state) : null;
  }

  afterDisconnect(socket) {
    const members = this.members(socket);
    if (members.length) {
      this.presence(members);
      return;
    }
    const state = this.state();
    if (!state?.playing) return;
    const now = Date.now();
    const position = Math.min(86400, state.position + Math.max(0, now - state.at) / 1000);
    this.sql.exec('UPDATE room SET state = ? WHERE id = 1', JSON.stringify({
      ...state, position, playing: false, at: now
    }));
  }

  async activeSessions(ids) {
    const response = await this.env.ACCOUNTS.getByName('accounts').fetch('https://accounts/active', {
      method: 'POST', body: JSON.stringify(ids)
    });
    if (!response.ok) throw new Error('Session verification unavailable.');
    return new Set(await response.json());
  }

  endSession(socket) {
    const member = socket.deserializeAttachment();
    if (!member || member.revoked || socket.readyState !== 1) return;
    socket.serializeAttachment({ ...member, revoked: true });
    send(socket, { type: 'session-ended' });
    socket.close(4001, 'Session expired');
  }

  async alarm() {
    const sockets = this.ctx.getWebSockets();
    const members = this.members();
    if (!sockets.length) return;
    let active;
    try { active = members.length ? await this.activeSessions([...new Set(members.map(member => member.session))]) : new Set(); }
    catch { active = new Set(); } // Without session verification, require members to reconnect.
    const keep = new Set(members.filter(member => active.has(member.session)).map(member => member.socket));
    for (const socket of sockets) {
      if (!keep.has(socket)) this.endSession(socket);
    }
    if (this.members().length) await this.ctx.storage.setAlarm(Date.now() + sessionCheckInterval);
    if (sockets.length !== keep.size) this.afterDisconnect();
  }

  async fetch(request) {
    const path = new URL(request.url).pathname;
    const user = request.headers.get('X-Larpie-User');
    const session = request.headers.get('X-Larpie-Session');
    if (path === '/create' && request.method === 'POST') {
      const options=partyOptions(await request.json().catch(()=>({})));
      if(!options)return Response.json({error:'Invalid party settings.'},{status:400});
      const salt=options.visibility==='private'?randomCode():'';
      const hash=salt?await partyHash(options.password,salt):'';
      const invite = randomCode();
      this.ctx.storage.transactionSync(() => {
        this.sql.exec('INSERT INTO room VALUES (1, ?)', JSON.stringify(defaultState));
        this.sql.exec('INSERT INTO room_access VALUES (1, ?, ?)', user, invite);
        this.sql.exec('INSERT INTO party_settings VALUES (1, ?, ?, ?, ?)',options.visibility,options.name,salt,hash);
      });
      return Response.json({ invite });
    }
    if (path === '/directory' && request.method === 'GET') {
      const settings=this.sql.exec('SELECT visibility, name FROM party_settings WHERE id=1').toArray()[0];
      const members=this.members(),count=members.length;
      if(!settings||settings.visibility==='invite'||!count)return new Response(null,{status:404});
      return Response.json({name:settings.name,visibility:settings.visibility,count,capacity,host:this.host(members)?.name,owner:this.access()?.owner});
    }
    if (path === '/directory-join' && request.method === 'POST') {
      const settings=this.sql.exec('SELECT * FROM party_settings WHERE id=1').toArray()[0];
      const access=this.access();
      if(!user||!session||Number(request.headers.get('X-Larpie-Expires'))<=Date.now())return Response.json({error:'Sign in again.'},{status:401});
      if(!settings||settings.visibility==='invite'||!access||!this.members().length)return Response.json({error:'Party is no longer available.'},{status:404});
      if(this.sql.exec('SELECT 1 FROM bans WHERE name=?',user).toArray().length)return Response.json({error:'Room access denied.'},{status:403});
      if(this.members().length>=capacity)return Response.json({error:'Party is full.'},{status:409});
      if(settings.visibility==='private'){
        const data=await request.json().catch(()=>null);
        if(!await verifyPartyPassword(data?.password,settings.salt,settings.hash))return Response.json({error:'Incorrect party password.'},{status:403});
      }
      // The existing random invitation is returned only after admission checks.
      return Response.json({invite:access.invite});
    }
    if (path === '/revoke' && request.method === 'POST') {
      for (const socket of this.ctx.getWebSockets()) {
        if (socket.readyState === 1 && socket.deserializeAttachment()?.session === session) {
          this.endSession(socket);
        }
      }
      this.afterDisconnect();
      return new Response(null, { status: 204 });
    }
    if (path === '/voice' && request.method === 'GET') {
      const joined = this.members().some(member => member.name === user && member.session === session);
      return new Response(null, { status: joined ? 204 : 403 });
    }
    if (path !== '/connect' || request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response(null, { status: 426 });
    }

    return this.ctx.blockConcurrencyWhile(() => this.join(request, user, session));
  }

  async join(request, user, session) {
    const state = this.state();
    const access = this.access();
    if (!state || !access || request.headers.get('X-Larpie-Invite') !== access.invite) {
      return new Response('This invite is unavailable.', { status: 404 });
    }
    if (this.sql.exec('SELECT 1 FROM bans WHERE name = ?', user).toArray().length) {
      return new Response('Room access denied.', { status: 403 });
    }
    if (!session || Number(request.headers.get('X-Larpie-Expires')) <= Date.now()) {
      return new Response('Sign in again.', { status: 401 });
    }
    const members = this.members();
    if (members.length >= capacity) return new Response('Room is full.', { status: 409 });
    const registered = await this.env.ACCOUNTS.getByName('accounts').fetch('https://accounts/register-room', {
      method: 'POST', body: JSON.stringify({ session, room: request.headers.get('X-Larpie-Room') })
    });
    if (!registered.ok) return new Response('Room session unavailable.', { status: registered.status });

    const [client, server] = Object.values(new WebSocketPair());
    const member = {
      id: crypto.randomUUID(), name: user, session, expires: Number(request.headers.get('X-Larpie-Expires')),
      joined: Math.max(Date.now(), (members.at(-1)?.joined || 0) + 1), voice: false, muted: false, deaf: false, chatAt: 0, controlAt: 0, windowAt: 0, frames: 0
    };
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(member);
    const history = this.sql.exec('SELECT id, name, text, at FROM messages ORDER BY id DESC LIMIT 50').toArray().reverse().map(line => ({ ...line, reactions: this.reactions(line.id, user) }));
    send(server, { type: 'welcome', you: member.id, state, history, now: Date.now(), invite: access.invite });
    this.presence();
    if (await this.ctx.storage.getAlarm() === null) {
      await this.ctx.storage.setAlarm(Date.now() + sessionCheckInterval);
    }
    return new Response(null, { status: 101, webSocket: client, headers: { 'Sec-WebSocket-Protocol': 'larpie-v2' } });
  }

  async webSocketMessage(socket, raw) {
    const member = socket.deserializeAttachment();
    const now = Date.now();
    if (!member?.session || member.revoked || member.expires <= now) {
      this.endSession(socket);
      return;
    }
    if (typeof raw !== 'string' || raw.length > 16000) {
      socket.close(1009, 'Invalid message size');
      return;
    }
    if (now - member.windowAt >= 10000) {
      member.windowAt = now;
      member.frames = 0;
    }
    if (++member.frames > 90) {
      socket.close(1008, 'Room message limit');
      return;
    }
    socket.serializeAttachment(member);
    let message;
    try { message = JSON.parse(raw); } catch { return; }
    if (!message || typeof message !== 'object') return;
    if (!['chat', 'voice', 'signal', 'playback', 'kick', 'rotate', 'heartbeat', 'reaction', 'host-transfer'].includes(message.type)) return;

    const connected = this.members();
    let active;
    try { active = await this.activeSessions([...new Set(connected.map(peer => peer.session))]); } catch {
      socket.close(1011, 'Session verification unavailable');
      return;
    }
    const revoked = connected.filter(peer => !active.has(peer.session));
    for (const peer of revoked) {
      this.endSession(peer.socket);
    }
    if (!active.has(member.session)) return;
    if (socket.readyState !== 1) return;
    const latest = socket.deserializeAttachment();
    const members = this.members().filter(peer => active.has(peer.session));
    if (message.type === 'chat') {
      const text = typeof message.text === 'string' ? message.text.trim().slice(0, 500) : '';
      if (!text || now - latest.chatAt < 450) return;
      socket.serializeAttachment({ ...latest, chatAt: now });
      const created = this.sql.exec('INSERT INTO messages (name, text, at) VALUES (?, ?, ?) RETURNING id', latest.name, text, now).toArray()[0];
      this.sql.exec('DELETE FROM messages WHERE id <= (SELECT max(id) - 50 FROM messages)');
      this.sql.exec('DELETE FROM message_reactions WHERE message_id NOT IN (SELECT id FROM messages)');
      this.broadcast({ type: 'chat', id: created.id, name: latest.name, text, at: now, reactions: [] }, members);
    } else if (message.type === 'reaction') {
      const id = message.id, emoji = message.emoji;
      if (!Number.isSafeInteger(id) || id < 1 || !reactionEmoji.has(emoji) || now - (latest.reactionAt || 0) < 250) return;
      if (!this.sql.exec('SELECT 1 FROM messages WHERE id = ?', id).toArray().length) return;
      socket.serializeAttachment({ ...latest, reactionAt: now });
      const exists = this.sql.exec('SELECT 1 FROM message_reactions WHERE message_id = ? AND name = ? AND emoji = ?', id, latest.name, emoji).toArray().length;
      if (exists) this.sql.exec('DELETE FROM message_reactions WHERE message_id = ? AND name = ? AND emoji = ?', id, latest.name, emoji);
      else this.sql.exec('INSERT INTO message_reactions VALUES (?, ?, ?)', id, latest.name, emoji);
      // Individualized counts preserve each user's toggle state.
      for (const peer of members) send(peer.socket, { type: 'reaction', id, reactions: this.reactions(id, peer.name) });
    } else if (message.type === 'heartbeat') {
      if (typeof message.nonce === 'number' && Number.isFinite(message.nonce)) send(socket, { type: 'pong', nonce: message.nonce });
    } else if (message.type === 'host-transfer' && this.host(members)?.id === latest.id) {
      const target = members.find(peer => peer.id === message.target);
      if (!target) return;
      for (const peer of members) {
        const attachment = peer.socket.deserializeAttachment();
        peer.socket.serializeAttachment({ ...attachment, playbackHost: peer.id === target.id });
      }
      this.presence();
    } else if (message.type === 'voice') {
      const voice = message.active === true;
      const deaf = voice && message.deaf === true;
      const muted = voice && (deaf || message.muted === true);
      if (voice === latest.voice && muted === latest.muted && deaf === Boolean(latest.deaf)) return;
      socket.serializeAttachment({ ...latest, voice, muted, deaf });
      this.presence();
    } else if (message.type === 'signal' && latest.voice) {
      const target = members.find(peer => peer.id === message.to && peer.voice && peer.id !== latest.id);
      const signal = validSignal(message.signal);
      if (target && signal) send(target.socket, { type: 'signal', from: latest.id, signal });
    } else if (message.type === 'playback' && this.host(members)?.id === latest.id) {
      if (now - latest.controlAt < 180) return;
      const media = validMedia(message.media);
      if (!media || !Number.isFinite(message.position)) return;
      socket.serializeAttachment({ ...latest, controlAt: now });
      const state = { media, position: Math.min(86400, Math.max(0, message.position)), playing: message.playing === true, at: now };
      this.sql.exec('UPDATE room SET state = ? WHERE id = 1', JSON.stringify(state));
      this.broadcast({ type: 'state', state, now }, members);
    } else if (['kick', 'rotate'].includes(message.type) && this.access()?.owner === latest.name) {
      if (message.type === 'kick') {
        const target = members.find(peer => peer.id === message.target && peer.name !== latest.name);
        if (!target) return;
        this.sql.exec('INSERT OR IGNORE INTO bans VALUES (?)', target.name);
        for (const peer of members) {
          if (peer.name === target.name) peer.socket.close(4003, 'Removed from room');
        }
      }
      const invite = randomCode();
      this.sql.exec('UPDATE room_access SET invite = ? WHERE id = 1', invite);
      this.broadcast({ type: 'invite', invite }, this.members().filter(peer => peer.socket.readyState === 1));
    }
  }

  webSocketClose(socket, code) {
    try { socket.close(code === 1005 || code === 1006 ? 1000 : code); } catch {}
    this.afterDisconnect(socket);
  }

  webSocketError(socket) {
    try { socket.close(1011, 'Room connection error'); } catch {}
    this.afterDisconnect(socket);
  }
}
