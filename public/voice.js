export class Voice {
  constructor(send, status, activity = () => {}, connection = () => {}) {
    this.send = send;
    this.status = status;
    this.activity = activity;
    this.connection = connection;
    this.settings = { input: '', output: '', ptt: false, auto: false, sensitivity: 0.026, echo: true, noise: true, gain: true };
    try {
      const saved = JSON.parse(localStorage.getItem('larpie:voice-preferences') || '{}');
      for (const key of Object.keys(this.settings)) if (typeof saved[key] === typeof this.settings[key]) this.settings[key] = saved[key];
      this.settings.sensitivity = Math.max(.005, Math.min(.2, this.settings.sensitivity));
    } catch {}
    this.peerPreferences = new Map();
    this.memberNames = new Map();
    this.meters = new Map();
    this.pressed = false;
    this.testing = false;
    this.peers = new Map();
    this.stream = null;
    this.active = false;
    this.suspended = false;
    this.muted = false;
    this.deaf = false;
    this.generation = 0;
  }

  async fetchIce(roomId, expectedUser) {
    const response = await fetch('/api/ice/' + roomId, {
      method:'POST', cache:'no-store',
      headers: expectedUser ? {'X-Larpie-Expected-User':expectedUser} : {}
    });
    const ice = await response.json();
    if (!response.ok || !Array.isArray(ice.iceServers)) throw new Error(ice.error || 'Voice setup failed.');
    return ice;
  }

  async refreshIce(force = false) {
    if (!this.active || this.suspended) return;
    if (!force && (!this.ice?.expiresAt || this.ice.expiresAt > Date.now() + 5 * 60 * 1000)) return;
    if (this.iceRefresh) return this.iceRefresh;
    const generation = this.generation;
    const job = this.fetchIce(this.roomId, this.expectedUser).then(ice => {
      if (!this.active || this.suspended || this.generation !== generation) return;
      if (this.ice?.relay && !ice.relay) throw new Error('Relay credential renewal unavailable');
      this.ice = ice;
      for (const {pc} of this.peers.values()) pc.setConfiguration({...pc.getConfiguration(),iceServers:ice.iceServers});
    });
    this.iceRefresh = job;
    try { await job; } finally { if (this.iceRefresh === job) this.iceRefresh = null; }
  }

  async join(roomId, listenOnly = false, expectedUser) {
    if (this.active) return;
    const generation = ++this.generation;
    let ice;
    try { ice = await this.fetchIce(roomId, expectedUser); }
    catch (error) {
      if (this.generation === generation) throw error;
      return;
    }
    if (this.generation !== generation) return;
    this.roomId = roomId;
    this.expectedUser = expectedUser;
    this.listenOnly = listenOnly;
    if (!listenOnly) {
      try { await this.capture(generation, this.settings.input); }
      catch { /* No raw microphone fallback when processing or consent fails. */ }
    }
    if (this.generation !== generation) return;
    this.ice = ice;
    this.active = true;
    this.muted = true; // Consent to enter voice is not consent to transmit automatically.
    this.pressed = false;
    this.applyControls();
    this.startMeter('self', this.stream);
    this.timer = setInterval(() => this.poll(), 110);
    this.connection('Voice joined · waiting for peers');
    this.status(this.stream ? 'Microphone muted' : listenOnly ? 'Listening only' : 'Listening only · microphone unavailable');
  }

  mute() {
    if (!this.stream || this.switching || this.testing || this.suspended) return;
    this.pressed = false;
    this.muted = !this.muted;
    if (!this.muted) this.context?.resume().catch(()=>{});
    this.applyControls();
  }

  announce(force = false) {
    const payload = { type: 'voice', active: this.active, muted: !this.transmitting(), deaf: this.deaf };
    const state = JSON.stringify(payload);
    if (force || this.lastAnnouncement !== state) {
      if (this.send(payload)) this.lastAnnouncement = state;
    }
  }

  deafen() {
    if (!this.active) return;
    this.pressed = false;
    this.deaf = !this.deaf;
    if (this.deaf) this.muted = true;
    for (const id of this.peers.keys()) this.applyPeer(id);
    this.applyControls();
  }

  applyControls() {
    const enabled = this.transmitting();
    for (const track of this.stream?.getAudioTracks() || []) track.enabled = enabled;
    for (const track of this.raw?.getAudioTracks() || []) track.enabled = enabled;
    this.gate?.port.postMessage({ enabled, ptt: this.settings.ptt,
      sensitivity: this.settings.sensitivity, auto: this.settings.auto });
    if (this.suspended || !this.active) return;
    this.announce();
    const microphone = this.stream
      ? (this.testing ? 'Microphone test · not transmitting' : this.muted ? 'Microphone muted' : this.settings.ptt ? (this.pressed ? 'Transmitting' : 'Hold V to talk') : 'Voice activation on')
      : this.listenOnly ? 'Listening only' : 'Listening only · microphone unavailable';
    this.status(this.deaf ? 'Deafened' : microphone);
  }

  suspend() {
    this.generation++;
    if (!this.active) return;
    this.suspended = true;
    this.iceRefresh = null;
    this.stopTest();
    this.muted = true;
    this.pressed = false;
    this.connection('Reconnecting voice…');
    for (const id of this.peers.keys()) this.drop(id);
    this.applyControls();
    this.status('Reconnecting voice…');
  }

  resume(ownId) {
    if (ownId) this.ownId = ownId;
    if (!this.suspended) return;
    this.suspended = false;
    this.lastAnnouncement = null;
    this.connection("Voice rejoined · waiting for peers");
    this.applyControls();
  }

  drop(id) {
    const peer = this.peers.get(id);
    if (!peer) return;
    this.peers.delete(id);
    this.stopMeter(id);
    clearTimeout(peer.retry);
    clearTimeout(peer.watchdog);
    peer.pc.close();
    peer.audio.srcObject = null;
    peer.audio.remove();
  }

  leave(announce = true) {
    this.generation++;
    for (const id of this.peers.keys()) this.drop(id);
    this.active = false;
    this.iceRefresh = null;
    this.ice = null;
    this.inputSource?.disconnect();
    this.gate?.disconnect();
    this.raw?.getTracks().forEach(track => track.stop());
    this.raw = this.inputSource = this.gate = this.destination = this.gateReady = null;
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = null;
    this.stopTest();
    this.stopMeter('self');
    clearInterval(this.timer);
    this.context?.close().catch(() => {});
    this.context = null;
    this.peerPreferences.clear();
    this.memberNames.clear();
    this.lastAnnouncement = null;
    this.suspended = false;
    this.muted = false;
    this.deaf = false;
    this.pressed = false;
    this.blocked = false;
    this.connection('Voice off');
    if (announce) this.send({ type: 'voice', active: false });
    this.status('Voice off');
  }

  peer(id) {
    if (this.peers.has(id)) return this.peers.get(id);
    const pc = new RTCPeerConnection({ iceServers: this.ice.iceServers });
    const audio = document.createElement('audio');
    audio.autoplay = true;
    audio.muted = this.deaf;
    document.getElementById('voice-audio').append(audio);
    const peer = { pc, audio, candidates: [], signals: Promise.resolve() };
    this.peers.set(id, peer);
    const isCurrent = () => this.peers.get(id) === peer;
    const track = this.stream?.getAudioTracks()[0];
    // addTrack allows the answerer to reuse the incoming audio m-line.
    // Pre-creating a transceiver on both ends can leave the answerer's sender unpaired.
    if (track) pc.addTrack(track, this.stream);
    else if (this.ownId < id) pc.addTransceiver('audio', { direction: 'recvonly' });
    const restart = async () => {
      if (!isCurrent() || pc.connectionState === 'connected') return;
      if ((peer.attempts || 0) >= 3) {
        this.status(this.ice?.relay ? 'Audio route failed. Disconnect and rejoin voice.' : 'Audio route failed. This network may require a TURN relay.');
        return;
      }
      peer.attempts = (peer.attempts || 0) + 1;
      try {
        // Roll back an unanswered local offer, then generate a fresh ICE offer.
        // Serialize it with inbound signaling to avoid overlapping SDP operations.
        peer.signals = peer.signals.catch(()=>{}).then(async () => {
          if (!isCurrent() || pc.connectionState === 'connected') return;
          await this.refreshIce(this.ice?.reason === 'relay_unavailable');
          if (!isCurrent() || pc.connectionState === 'connected') return;
          if (pc.signalingState === 'have-local-offer') await pc.setLocalDescription({type:'rollback'});
          if (pc.signalingState !== 'stable') return;
          peer.hasCandidate = false;
          pc.restartIce();
          await pc.setLocalDescription();
          if (isCurrent()) this.send({type:'signal',to:id,signal:{description:pc.localDescription.toJSON()}});
        });
        await peer.signals;
      } catch { /* Bounded retry, without acquiring microphone permission. */ }
      if (isCurrent() && pc.connectionState !== 'connected') peer.retry = setTimeout(restart, 7000 * peer.attempts);
    };
    const scheduleRestart = () => {
      if (this.ownId < id && !peer.retry) peer.retry = setTimeout(() => { peer.retry = null; restart(); }, 2500);
    };
    pc.onicegatheringstatechange = () => {
      if (!isCurrent() || pc.iceGatheringState !== 'complete' || peer.hasCandidate) return;
      this.status('No audio route found. Retrying connection…');
      scheduleRestart();
    };
    peer.watchdog = setTimeout(() => { if (isCurrent() && pc.connectionState !== 'connected') scheduleRestart(); }, 20000);
    this.applyPeer(id);
    this.applyOutput(audio);
    pc.ontrack = event => {
      if (!isCurrent()) return;
      audio.srcObject = event.streams[0] || new MediaStream([event.track]);
      this.startMeter(id, audio.srcObject);
      audio.play().catch(() => {
        if (isCurrent()) { this.blocked = true; this.status('Click Enable audio to hear the room.'); }
      });
    };
    pc.onicecandidate = event => {
      if (event.candidate) peer.hasCandidate = true;
      if (event.candidate && isCurrent()) this.send({ type: 'signal', to: id, signal: { candidate: event.candidate.toJSON() } });
    };
    pc.onconnectionstatechange = () => {
      if (!isCurrent()) return;
      if (pc.connectionState === 'connected') {
        clearTimeout(peer.retry);
        clearTimeout(peer.watchdog);
        peer.retry = null;
        peer.attempts = 0;
        this.applyControls();
      } else if (['disconnected','failed'].includes(pc.connectionState)) {
        this.status('Reconnecting audio…');
        scheduleRestart();
      }
      this.reportConnection();
    };
    return peer;
  }

  update(members, ownId) {
    if (!this.active || this.suspended || !members.some(member => member.id === ownId && member.voice)) return;
    this.ownId = ownId;
    for (const member of members) this.memberNames.set(member.id, member.name);
    const wanted = new Set(members.filter(member => member.voice && member.id !== ownId).map(member => member.id));
    for (const id of this.peers.keys()) if (!wanted.has(id)) this.drop(id);
    for (const id of wanted) {
      if (this.peers.has(id) || ownId > id) continue;
      const peer = this.peer(id);
      peer.pc.setLocalDescription().then(() => {
        if (this.peers.get(id) === peer) {
          this.send({ type: 'signal', to: id, signal: { description: peer.pc.localDescription.toJSON() } });
        }
      }).catch(() => {
        if (this.peers.get(id) === peer) this.status('Could not start a voice connection.');
      });
    }
  }

  signal(id, signal) {
    if (!this.active || this.suspended) return;
    const peer = this.peer(id);
    const { pc } = peer;
    const isCurrent = () => this.peers.get(id) === peer;
    peer.signals = peer.signals.then(async () => {
      if (!isCurrent()) return;
      if (signal.description) {
        if (signal.description.type === 'offer') await this.refreshIce(this.ice?.reason === 'relay_unavailable');
        if (!isCurrent()) return;
        await pc.setRemoteDescription(signal.description);
        if (signal.description.type === 'offer') {
          await pc.setLocalDescription();
          if (isCurrent()) this.send({ type: 'signal', to: id, signal: { description: pc.localDescription.toJSON() } });
        }
        for (const candidate of peer.candidates.splice(0)) {
          if (!isCurrent()) return;
          await pc.addIceCandidate(candidate).catch(() => {});
        }
      } else if (signal.candidate) {
        if (pc.remoteDescription) await pc.addIceCandidate(signal.candidate).catch(() => {});
        else if (peer.candidates.length < 64) peer.candidates.push(signal.candidate);
      }
    }).catch(() => {
      if (isCurrent()) this.status('Could not connect voice with a participant.');
    });
  }

  constraints() {
    return {
      echoCancellation: this.settings.echo, noiseSuppression: this.settings.noise,
      autoGainControl: this.settings.gain,
      ...(this.settings.input ? { deviceId: { exact: this.settings.input } } : {})
    };
  }

  transmitting() {
    return Boolean(this.active && !this.suspended && !this.muted && !this.deaf && !this.testing &&
      this.stream && (!this.settings.ptt || this.pressed));
  }

  prefer(key, value) {
    if (!Object.hasOwn(this.settings, key)) return;
    this.settings[key] = value;
    try { localStorage.setItem('larpie:voice-preferences', JSON.stringify(this.settings)); } catch {}
    if (key === 'ptt') { this.pressed = false; this.muted = true; }
    if (key === 'output') for (const { audio } of this.peers.values()) this.applyOutput(audio);
    if (this.active && key !== 'output') this.applyControls();
  }

  press(down) {
    if (!this.settings.ptt || !this.active || this.pressed === down) return;
    if (down && (this.suspended || this.testing || this.deaf || this.muted)) return;
    this.pressed = down;
    this.applyControls();
  }

  async devices() {
    if (!navigator.mediaDevices?.enumerateDevices) throw new Error('Audio device selection is not supported in this browser.');
    return (await navigator.mediaDevices.enumerateDevices()).filter(d => ['audioinput', 'audiooutput'].includes(d.kind));
  }
  // Only the processed destination is attached to a peer. Keep its track stable
  // across device swaps so a late negotiation cannot bypass the gate.
  async capture(generation, deviceId) {
    const media = await navigator.mediaDevices.getUserMedia({ audio: {
      ...this.constraints(), deviceId: deviceId ? { exact: deviceId } : undefined
    }, video: false });
    const track = media.getAudioTracks()[0];
    track.enabled = false;
    try {
      if (generation !== this.generation) return;
      if (!this.context) this.context = new (window.AudioContext || window.webkitAudioContext)();
      const ctx = this.context;
      this.gateReady ||= ctx.audioWorklet.addModule('/voice-gate.js?v=51').catch(error => {
        if (this.context === ctx) this.gateReady = null;
        throw error;
      });
      await this.gateReady;
      if (generation !== this.generation) return;
      const source = ctx.createMediaStreamSource(media);
      if (!this.gate) {
        const gate = new AudioWorkletNode(ctx, 'larpie-input', {
          channelCount: 1, channelCountMode: 'explicit', outputChannelCount: [1]
        });
        const destination = ctx.createMediaStreamDestination();
        gate.connect(destination);
        destination.stream.getAudioTracks()[0].enabled = false;
        this.gate = gate;
        this.destination = destination;
        this.stream = destination.stream;
        gate.onprocessorerror = () => {
          if (gate !== this.gate) return;
          this.muted = true;
          this.applyControls();
          this.status('Audio processing stopped. Disconnect and rejoin voice.');
        };
      }
      source.connect(this.gate);
      this.inputSource?.disconnect();
      this.raw?.getTracks().forEach(t=>t.stop());
      this.inputSource = source;
      this.raw = media;
      track.onended = () => {
        if (this.raw !== media) return;
        this.muted = true;
        this.applyControls();
        this.status('Microphone disconnected. Select an input in settings.');
      };
    } finally {
      if (media !== this.raw) media.getTracks().forEach(t => t.stop());
    }
  }

  async changeInput(deviceId) {
    if (this.switching) throw new Error('Wait for the microphone switch to finish.');
    if (this.active && this.stream) {
      this.switching = true;
      this.muted = true;
      this.pressed = false;
      this.applyControls();
      const generation = this.generation;
      try { await this.capture(generation, deviceId); }
      catch { throw new Error('Could not switch microphone. Check microphone permission.'); }
      finally { this.switching = false; }
      if (generation !== this.generation) return;
    }
    this.prefer('input', deviceId);
  }

  async applyOutput(audio) {
    if (typeof audio.setSinkId !== 'function') return;
    try { await audio.setSinkId(this.settings.output); }
    catch { this.status('Output device could not be selected; check audio settings.'); }
  }

  peerPreference(id) {
    const key = this.memberNames.get(id) || id;
    if (!this.peerPreferences.has(key)) this.peerPreferences.set(key, { volume: 100, muted: false });
    return this.peerPreferences.get(key);
  }
  setPeerVolume(id, value) {
    if (!Number.isFinite(value)) return;
    this.peerPreference(id).volume = Math.min(100, Math.max(0,value));
    this.applyPeer(id);
  }
  setPeerMuted(id, value) {
    this.peerPreference(id).muted = Boolean(value);
    this.applyPeer(id);
  }
  applyPeer(id) {
    const peer = this.peers.get(id);
    if (!peer) return;
    const preference = this.peerPreference(id);
    peer.audio.volume = preference.volume / 100;
    peer.audio.muted = this.deaf || preference.muted;
  }

  startMeter(id, stream) {
    this.stopMeter(id);
    if (!stream) return;
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    try {
      if (!this.context || this.context.state === 'closed') this.context = new Audio();
      this.context.resume().catch(()=>{});
      const analyser = this.context.createAnalyser();
      analyser.fftSize = 512;
      const source = this.context.createMediaStreamSource(stream);
      source.connect(analyser); // Deliberately not connected to speakers.
      this.meters.set(id, { source, analyser, buffer: new Uint8Array(analyser.fftSize), speaking: false, lastHeard: 0 });
    } catch {}
  }
  stopMeter(id) {
    const meter = this.meters.get(id);
    if (meter) { meter.source.disconnect(); meter.analyser.disconnect(); }
    this.meters.delete(id);
    this.activity(id, false, 0);
  }
  poll() {
    const now = Date.now();
    for (const [id, meter] of this.meters) {
      meter.analyser.getByteTimeDomainData(meter.buffer);
      const level = Math.sqrt(meter.buffer.reduce((sum,x) => sum + ((x - 128) / 128) ** 2, 0) / meter.buffer.length);
      const audible = id === 'self' ? this.transmitting() : id === 'test' ? false : !this.deaf && !this.peerPreference(id).muted;
      if (audible && level > .004) meter.lastHeard = now;
      const speaking = Boolean(audible && now - meter.lastHeard < 350);
      if (id === 'test') this.activity(id, false, level);
      else if (meter.speaking !== speaking) { meter.speaking = speaking; this.activity(id,speaking,level); }
    }
    if (this.active && now - (this.lastStats || 0) > 5000) { this.lastStats = now; this.reportConnection(); }
    if (this.active && this.ice?.relay && this.ice.expiresAt <= now + 5 * 60 * 1000 && now - (this.lastRefreshAttempt || 0) > 120000) {
      this.lastRefreshAttempt = now;
      this.refreshIce().catch(() => this.status('Relay renewal failed. Voice may need reconnecting.'));
    }
  }
  async reportConnection() {
    if (!this.active || this.suspended) return;
    const generation = this.generation;
    const peers = [...this.peers.values()];
    const connected = peers.filter(peer => peer.pc.connectionState === 'connected');
    const rtts = [];
    let relayed = false;
    for (const {pc} of connected) {
      try {
        const stats = await pc.getStats();
        stats.forEach(stat => {
          if (stat.type === 'candidate-pair' && stat.state === 'succeeded' && stat.nominated && (stats.get(stat.localCandidateId)?.candidateType === 'relay' || stats.get(stat.remoteCandidateId)?.candidateType === 'relay')) relayed = true;
          if (stat.type === 'candidate-pair' && stat.state === 'succeeded' && stat.nominated && Number.isFinite(stat.currentRoundTripTime)) rtts.push(stat.currentRoundTripTime * 1000);
        });
      } catch {}
    }
    if (generation !== this.generation || !this.active || this.suspended) return;
    const latency = rtts.length ? ' · ' + Math.round(Math.max(...rtts)) + ' ms' : '';
    this.connection(peers.length ? connected.length + '/' + peers.length + ' peers connected' + latency + (relayed ? ' · Relay' : '') : 'Voice joined · no other voice users');
  }
  async startTest() {
    this.stopTest();
    const token = this.testToken = Symbol();
    this.testing = true;
    this.muted = true;
    this.pressed = false;
    this.applyControls();
    try {
      // Separate capture stream: the test is never added to a peer connection.
      const stream = await navigator.mediaDevices.getUserMedia({ audio: this.constraints(), video: false });
      if (this.testToken !== token) { stream.getTracks().forEach(t=>t.stop()); return; }
      this.testStream = stream;
      this.startMeter('test',stream);
      this.testTimer = setInterval(()=>this.poll(), 110);
    } catch { if (this.testToken !== token) return; this.stopTest(); throw new Error('Microphone test could not access the selected device.'); }
  }
  stopTest() {
    this.testToken = null;
    this.testStream?.getTracks().forEach(t=>t.stop());
    this.testStream = null;
    this.stopMeter('test');
    clearInterval(this.testTimer);
    const wasTesting = this.testing;
    this.testing = false;
    if (wasTesting && this.active) this.applyControls();
  }

  enableAudio() {
    this.blocked = false;
    this.applyControls();
    for (const { audio } of this.peers.values()) audio.play().catch(() => {
      this.blocked = true;
      this.status('Click Enable audio to hear the room.');
    });
  }
}
