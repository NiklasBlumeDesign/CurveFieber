// Two ways to reach the other phones, with the same small interface:
//   open({ host, code }) -> resolves with the room code
//   publish(object)      -> my complete current message; newer replaces older
//   onData(id, object), onLeave(id), onEnd(reason)
// The host hears every guest, guests hear the host.
// `reliable` says whether every published message arrives in order.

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

class SocketTransport {
  constructor() {
    this.reliable = true;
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
        } else if (text[0] === 'E') {
          this.closed = true;
          reject(new Error(body));
          if (ready || this.lostSince) this.onEnd?.(body);
        } else if (text[0] === 'D') {
          const split = body.indexOf('|');
          let data;
          try { data = JSON.parse(body.slice(split + 1)); } catch { return; }
          this.onData?.(body.slice(0, split), data);
        } else if (text[0] === 'X') {
          this.onLeave?.(body);
        }
      };
      socket.onclose = () => {
        clearTimeout(timeout);
        reject(new Error('unreachable'));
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

  // False while the line is congested: the caller keeps its data for later.
  publish(data) {
    if (this.socket?.readyState !== WebSocket.OPEN || this.lostSince || this.socket.bufferedAmount > 16000) return false;
    this.socket.send(`P${JSON.stringify(data)}`);
    return true;
  }

  close() {
    this.closed = true;
    this.socket?.close(1000); // tells the server that this was on purpose
  }
}

class ArtifactTransport {
  constructor() {
    this.reliable = false; // only the newest message is guaranteed to arrive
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
    return true;
  }

  close() {
    this.room?.leave().catch(() => {});
    this.room = null;
  }
}
