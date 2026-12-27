// Two ways to reach the other phones, with the same small interface:
//   open({ host, code }) -> resolves with the room code
//   publish(object)      -> my complete current message; newer replaces older
//   onData(id, object), onLeave(id), onEnd(reason)
// The host hears every guest, guests hear the host.
// Messages may get lost or overtake each other; the sessions cope with both.
// `logLimit`: how many characters of unconfirmed trail data fit in one message.

const CODE_LETTERS = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

export function randomText(length, alphabet = CODE_LETTERS) {
  const bytes = crypto.getRandomValues(new Uint8Array(length));
  return Array.from(bytes, b => alphabet[b % alphabet.length]).join('');
}

export async function createTransport() {
  // Published as a Claude artifact, the page may not open its own connections
  // and uses the room that the artifact viewer provides.
  if (window.claude?.use) return new ArtifactTransport();
  return new SocketTransport();
}

const STUN = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] }];
const DIRECT_TIMEOUT = 1500; // ms of silence after which a direct line counts as broken

// A direct line between two phones. It skips the detour over the server, and a
// lost packet does not hold up the ones behind it.
class DirectLine {
  constructor({ offer, signal, onText, onDead }) {
    this.heardAt = 0;
    this.onText = onText;
    this.signal = signal;
    this.early = []; // candidates that arrived before the description
    const pc = this.pc = new RTCPeerConnection({ iceServers: STUN });
    pc.onicecandidate = event => { if (event.candidate) signal({ candidate: event.candidate }); };
    pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') onDead(); };
    if (offer) {
      this.use(pc.createDataChannel('game', { ordered: false, maxRetransmits: 0 }));
      pc.createOffer().then(description => this.describe(description)).catch(onDead);
    } else {
      pc.ondatachannel = event => this.use(event.channel);
    }
  }

  use(channel) {
    this.channel = channel;
    channel.onopen = () => { this.heardAt = performance.now(); };
    channel.onmessage = event => {
      this.heardAt = performance.now();
      this.onText(String(event.data));
    };
  }

  async describe(description) {
    await this.pc.setLocalDescription(description);
    this.signal({ description: this.pc.localDescription });
  }

  async signaled({ description, candidate }) {
    try {
      if (description) {
        await this.pc.setRemoteDescription(description);
        if (description.type === 'offer') await this.describe(await this.pc.createAnswer());
        for (const early of this.early.splice(0)) await this.pc.addIceCandidate(early);
      } else if (candidate) {
        if (this.pc.remoteDescription) await this.pc.addIceCandidate(candidate);
        else this.early.push(candidate);
      }
    } catch { /* without a direct line, everything keeps going over the server */ }
  }

  get works() {
    return this.channel?.readyState === 'open' && performance.now() - this.heardAt < DIRECT_TIMEOUT;
  }

  // Also used while silent, so that both sides notice when the line is back.
  send(text) {
    if (this.channel?.readyState !== 'open' || this.channel.bufferedAmount > 8000) return;
    try { this.channel.send(text); } catch { /* closing */ }
  }

  close() { this.pc.close(); }
}

class SocketTransport {
  constructor() {
    this.logLimit = 6000;
    this.lines = new Map(); // guest id (or 'host') -> DirectLine
    this.lastRelay = 0;
    this.closed = false;
    this.hostKey = randomText(16);
  }

  async open({ host, code }) {
    this.host = host;
    this.code = code;
    await this.connect();
    return this.code;
  }

  connect() {
    return new Promise((resolve, reject) => {
      const url = new URL('ws', location.href);
      url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
      url.search = '';
      let ready = false;
      const socket = new WebSocket(url);
      this.socket = socket;
      const timeout = setTimeout(() => socket.close(), 60000); // free hosting may need a minute to wake up
      socket.onopen = () => {
        socket.send(this.host
          ? `H${JSON.stringify({ code: this.code || '', key: this.hostKey })}`
          : `J${JSON.stringify({ code: this.code })}`);
      };
      socket.onmessage = event => {
        const text = String(event.data);
        const body = text.slice(1);
        if (text[0] === 'O') {
          ready = true;
          this.lostSince = 0;
          clearTimeout(timeout);
          this.code = body;
          resolve();
          if (!this.host) this.callHost();
        } else if (text[0] === 'E') {
          this.closed = true;
          reject(new Error(body));
          if (ready || this.lostSince) this.onEnd?.(body);
        } else if (text[0] === 'D') {
          const split = body.indexOf('|');
          this.deliver(body.slice(0, split), body.slice(split + 1));
        } else if (text[0] === 'S') {
          const split = body.indexOf('|');
          let data;
          try { data = JSON.parse(body.slice(split + 1)); } catch { return; }
          this.signaled(body.slice(0, split), data);
        } else if (text[0] === 'X') {
          this.hangUp(body);
          this.onLeave?.(body);
        }
      };
      socket.onclose = () => {
        clearTimeout(timeout);
        reject(new Error('unreachable'));
        if (!this.host) this.hangUp('host');
        if (this.closed || (!ready && !this.lostSince)) return;
        // Phones drop connections when the screen locks: keep trying for a while.
        this.lostSince ||= Date.now();
        if (Date.now() - this.lostSince > 25000) {
          this.closed = true;
          this.onEnd?.('lost');
        } else {
          setTimeout(() => { if (!this.closed) this.connect().catch(() => {}); }, 700);
        }
      };
    });
  }

  deliver(id, text) {
    let data;
    try { data = JSON.parse(text); } catch { return; }
    this.onData?.(id, data);
  }

  // Guests call the host; the server passes on what both need to find each other.
  callHost(attempt = 0) {
    clearTimeout(this.retry);
    if (this.closed || this.lostSince) return;
    this.openLine('host', true);
    // Networks that block direct lines stay with the server after a few attempts.
    this.retry = setTimeout(() => {
      if (!this.lines.get('host')?.works && attempt < 3) this.callHost(attempt + 1);
    }, 12000);
  }

  openLine(id, offer) {
    this.hangUp(id);
    if (!window.RTCPeerConnection) return;
    try {
      const line = new DirectLine({
        offer,
        signal: data => this.send(`S${this.host ? id : ''}|${JSON.stringify(data)}`),
        onText: text => this.deliver(id, text),
        onDead: () => { if (this.lines.get(id) === line) this.hangUp(id); }
      });
      this.lines.set(id, line);
    } catch { /* not available here */ }
  }

  signaled(id, data) {
    if (!data || typeof data !== 'object') return;
    if (this.host && data.description?.type === 'offer') this.openLine(id, false);
    this.lines.get(id)?.signaled(data);
  }

  hangUp(id) {
    this.lines.get(id)?.close();
    this.lines.delete(id);
  }

  send(text) {
    if (this.socket?.readyState === WebSocket.OPEN && !this.lostSince) this.socket.send(text);
  }

  publish(data) {
    const text = JSON.stringify(data);
    const direct = [];
    for (const [id, line] of this.lines) {
      line.send(text);
      if (line.works) direct.push(id);
    }
    // A line that is already jammed only gets worse with more data.
    if (this.socket?.bufferedAmount > 4000) return;
    if (!direct.length || performance.now() - this.lastRelay > 1000) {
      this.lastRelay = performance.now(); // everyone, and the server for those who join next
      this.send(`P${text}`);
    } else if (this.host) {
      this.send(`Q${direct.join()}|${text}`); // everyone but these
    }
  }

  close() {
    this.closed = true;
    clearTimeout(this.retry);
    for (const id of [...this.lines.keys()]) this.hangUp(id);
    this.socket?.close(1000); // tells the server that this was on purpose
  }
}

class ArtifactTransport {
  constructor() {
    this.logLimit = 1100; // a message may have 4 KiB at most
  }

  async open({ host, code }) {
    const api = await Promise.race([
      window.claude.use('room'),
      new Promise(resolve => setTimeout(resolve, 15000, null))
    ]);
    if (!api) throw new Error('not-signed-in');
    this.code = code || randomText(4);
    this.host = host;
    try {
      this.room = await api.join(`cf-${this.code.toLowerCase()}`);
    } catch {
      throw new Error('not-signed-in');
    }
    let hostSeen;
    const found = new Promise(resolve => { hostSeen = resolve; });
    this.room.onPeers(change => {
      for (const peer of [...change.joined, ...change.updated]) {
        if (peer.sameTab || peer.kind !== 'viewer' || !peer.presence.d) continue;
        const fromHost = peer.presence.role === 'host';
        if (fromHost === host) continue;
        if (fromHost) hostSeen(true);
        this.onData?.(peer.peer, peer.presence.d);
      }
      for (const peer of change.left) if (!peer.sameTab) this.onLeave?.(peer.peer);
    }, () => this.onEnd?.('lost'));
    if (!host) {
      const ok = await Promise.race([found, new Promise(resolve => setTimeout(resolve, 7000, false))]);
      if (!ok) {
        this.close();
        throw new Error('no-room');
      }
    }
    return this.code;
  }

  publish(data) {
    this.room?.presence({ role: this.host ? 'host' : 'guest', d: data }).catch(() => {});
  }

  close() {
    this.room?.leave().catch(() => {});
    this.room = null;
  }
}
