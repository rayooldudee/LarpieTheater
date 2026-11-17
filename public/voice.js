export class Voice {
  constructor(send, status) {
    this.send = send;
    this.status = status;
    this.peers = new Map();
    this.stream = null;
    this.active = false;
    this.suspended = false;
    this.muted = false;
    this.deaf = false;
    this.generation = 0;
  }

  async join(roomId) {
    const generation = ++this.generation;
    let ice;
    try {
      const response = await fetch('/api/ice/' + roomId, { method: 'POST', cache: 'no-store' });
      ice = await response.json();
      if (!response.ok) throw new Error(ice.error || 'Voice setup failed.');
    } catch (error) {
      if (this.generation === generation) throw error;
      return;
    }
    if (this.generation !== generation) return;
    let stream = null;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true }, video: false
      });
    } catch {}
    if (this.generation !== generation) {
      stream?.getTracks().forEach(track => track.stop());
      return;
    }
    this.ice = ice;
    this.stream = stream;
    this.active = true;
    this.muted = !stream;
    this.announce();
    this.status(stream ? (ice.relay ? 'Mic on · relay available' : 'Mic on · direct connection') : 'Listening only · microphone unavailable');
  }

  mute() {
    if (!this.stream) return;
    this.muted = !this.muted;
    this.applyControls();
  }

  announce() {
    this.send({ type: 'voice', active: this.active, muted: this.muted || this.deaf, deaf: this.deaf });
  }

  deafen() {
    if (!this.active) return;
    this.deaf = !this.deaf;
    for (const { audio } of this.peers.values()) audio.muted = this.deaf;
    this.applyControls();
  }

  applyControls() {
    for (const track of this.stream?.getAudioTracks() || []) track.enabled = !this.suspended && !this.muted && !this.deaf;
    if (this.suspended) return;
    this.announce();
    const microphone = this.stream
      ? (this.muted ? 'Microphone muted' : 'Microphone on')
      : 'Listening only · microphone unavailable';
    this.status(this.deaf ? 'Deafened' : microphone);
  }

  suspend() {
    this.generation++;
    if (!this.active) return;
    this.suspended = true;
    for (const id of this.peers.keys()) this.drop(id);
    this.applyControls();
    this.status('Reconnecting voice…');
  }

  resume() {
    if (!this.suspended) return;
    this.suspended = false;
    this.applyControls();
  }

  drop(id) {
    const peer = this.peers.get(id);
    if (!peer) return;
    this.peers.delete(id);
    peer.pc.close();
    peer.audio.srcObject = null;
    peer.audio.remove();
  }

  leave(announce = true) {
    this.generation++;
    for (const id of this.peers.keys()) this.drop(id);
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = null;
    this.active = false;
    this.suspended = false;
    this.muted = false;
    this.deaf = false;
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
    if (track) pc.addTransceiver(track, { direction: 'sendrecv', streams: [this.stream] });
    else pc.addTransceiver('audio', { direction: 'recvonly' });
    pc.ontrack = event => {
      if (!isCurrent()) return;
      audio.srcObject = event.streams[0] || new MediaStream([event.track]);
      audio.play().catch(() => {
        if (isCurrent()) this.status('Click Enable audio to hear the room.');
      });
    };
    pc.onicecandidate = event => {
      if (event.candidate && isCurrent()) this.send({ type: 'signal', to: id, signal: { candidate: event.candidate.toJSON() } });
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' && isCurrent()) this.status('Voice connection failed. Rejoin voice or check the network.');
    };
    return peer;
  }

  update(members, ownId) {
    if (!this.active || this.suspended || !members.some(member => member.id === ownId && member.voice)) return;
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

  enableAudio() {
    for (const { audio } of this.peers.values()) audio.play().catch(() => {});
  }
}
