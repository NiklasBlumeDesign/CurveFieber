// Background music: the chosen song is decoded once and then only played back, which
// costs a phone next to nothing. A song starts with its intro; from its end it jumps
// back to where its loop begins. The files were cut for this, see songs.js.

import { LOBBY_SONG } from './songs.js';

const RATE = 32000;             // decoded at less than the usual 48000 to save memory

const MARK_RATE = 4000;         // values per second in a song's mark

const JUMP = .05;               // seconds: further off than this, start anew
const FINE = .002;              // seconds: closer than this is good enough

// Where the song is in the file after so many seconds of playing.
const inFile = ({ loopStart, length }, time) => (time < loopStart + length ? time : loopStart + (time - loopStart) % length);

export class Music {
  // `startedAt` tells when the song began, on the clock of performance.now(), or null
  // if that is not known yet. Every phone in a room gets the same moment and works out
  // for itself where the song must be, also after joining late.
  constructor(audio, startedAt) {
    this.audio = audio;
    this.startedAt = startedAt;
    this.song = LOBBY_SONG;
    this.files = new Map(); // downloaded songs, not decoded
    this.wanted = false;
    this.delays = [];
  }

  // Changes the song. Only one is kept decoded, because a decoded song takes a lot of memory.
  choose(song) {
    if (song === this.song) return;
    this.song = song;
    this.loading = null;
    this.buffer = null;
    this.halt(.15);
    if (this.wanted) this.play(true);
  }

  load() {
    if (!this.loading) {
      const loading = this.decode(this.song);
      this.loading = loading;
      loading.catch(() => { // the game goes on without music
        if (this.loading === loading) this.loading = null;
      });
    }
    return this.loading;
  }

  async decode(song) {
    const file = await this.download(song);
    return new OfflineAudioContext(2, 1, RATE).decodeAudioData(file.slice(0)); // decoding uses it up
  }

  // Fetches a song that is needed soon. The lobby's and one more are kept.
  download(song) {
    if (!this.files.has(song)) {
      for (const other of this.files.keys()) if (other !== LOBBY_SONG) this.files.delete(other);
      const file = fetch(song.file).then(response => {
        if (!response.ok) throw new Error('no music');
        return response.arrayBuffer();
      });
      this.files.set(song, file);
      file.catch(() => { if (this.files.get(song) === file) this.files.delete(song); });
    }
    return this.files.get(song);
  }

  // How many seconds later than usual the song begins in this buffer.
  findMark(buffer, song) {
    const mark = Uint8Array.from(atob(song.mark), c => c.charCodeAt(0));
    const step = buffer.sampleRate / MARK_RATE;
    const reach = MARK_RATE / 10;
    const [left, right] = [buffer.getChannelData(0), buffer.getChannelData(1)];
    const sound = new Float32Array(mark.length + 2 * reach);
    for (let i = 0; i < sound.length; i++) {
      const from = Math.round(song.markAt * buffer.sampleRate + (i - reach) * step);
      for (let j = 0; j < step; j++) sound[i] += left[from + j] + right[from + j];
    }
    let best = 0;
    let shift = 0;
    for (let by = 0; by <= 2 * reach; by++) {
      let product = 0;
      let power = 0;
      for (let i = 0; i < mark.length; i++) {
        product += (mark[i] - 128) * sound[by + i];
        power += sound[by + i] ** 2;
      }
      const likeness = product / Math.sqrt(power || 1);
      if (likeness > best) {
        best = likeness;
        shift = (by - reach) / MARK_RATE;
      }
    }
    return shift;
  }

  async play(on) {
    this.wanted = on;
    if (!on) {
      this.halt(.12);
      return;
    }
    if (this.timer) return;
    try {
      this.audio.ensure();
      const { song } = this;
      const buffer = await this.load();
      if (!this.wanted || this.timer || song !== this.song) return;
      if (buffer !== this.buffer) this.shift = this.findMark(buffer, song);
      this.buffer = buffer;
      this.timer = setInterval(() => this.follow(), 250);
      this.follow();
    } catch { /* no music */ }
  }

  halt(seconds) {
    clearInterval(this.timer);
    this.timer = null;
    this.fadeOut(seconds);
  }

  // Milliseconds between the audio clock and the moment when its sound can be heard.
  // Single readings jump a little, so the middle one of the latest counts.
  delay() {
    const { ctx } = this.audio;
    const now = performance.now();
    let delay = now - ctx.currentTime * 1000 + (ctx.outputLatency || ctx.baseLatency || 0) * 1000;
    const stamp = ctx.getOutputTimestamp?.();
    // Safari's answers have been wrong for years, so only plausible ones count.
    if (stamp?.performanceTime > 0 && Math.abs(stamp.performanceTime - now) < 1000 && Math.abs(stamp.contextTime - ctx.currentTime) < 1) {
      delay = stamp.performanceTime - stamp.contextTime * 1000;
    }
    const middle = list => [...list].sort((a, b) => a - b)[list.length >> 1];
    // The sound was interrupted, or goes to other speakers now.
    if (this.delays.length && Math.abs(delay - middle(this.delays)) > 60) {
      this.odd = (this.odd || 0) + 1;
      if (this.odd < 3) return middle(this.delays);
      this.delays = [];
    }
    this.odd = 0;
    this.delays.push(delay);
    if (this.delays.length > 15) this.delays.shift();
    return middle(this.delays);
  }

  // Keeps the song where it should be. Small differences are made up by playing
  // slightly faster or slower, too little to be heard.
  follow() {
    const { ctx } = this.audio;
    const startedAt = this.startedAt();
    if (this.source && this.source.context !== ctx) { // the sound had to be set up anew
      this.source = null;
      this.delays = [];
    }
    if (startedAt === null) this.fadeOut(.06); // about to begin again
    if (startedAt === null || ctx.state !== 'running') return;
    const delay = this.delay();
    const songAt = time => (time * 1000 + delay - startedAt) / 1000;
    const now = ctx.currentTime;
    if (this.source) {
      if (now < this.from.time) return;
      const position = this.from.position + (now - this.from.time) * this.from.rate;
      const behind = songAt(now) - position;
      if (Math.abs(behind) < JUMP) {
        const rate = Math.abs(behind) < FINE ? 1 : 1 + Math.max(-.005, Math.min(.005, behind / 2));
        if (rate === this.from.rate) return;
        this.source.playbackRate.setValueAtTime(rate, now);
        this.from = { time: now, position, rate };
        return;
      }
    }
    const again = !!this.source;
    this.fadeOut(.04);
    let time = now + .1;
    let position = songAt(time);
    if (position < 0) {
      time -= position;
      position = 0;
    }
    this.gain = ctx.createGain();
    this.gain.gain.setValueAtTime(0, time);
    this.gain.gain.linearRampToValueAtTime(this.song.volume, time + (again ? .1 : 1.5));
    this.source = ctx.createBufferSource();
    this.source.buffer = this.buffer;
    this.source.loop = true;
    this.source.loopStart = this.song.loopStart + this.shift;
    this.source.loopEnd = this.song.loopStart + this.song.length + this.shift;
    this.source.connect(this.gain).connect(ctx.destination);
    this.source.start(time, Math.max(0, inFile(this.song, position) + this.shift));
    this.from = { time, position, rate: 1 };
  }

  fadeOut(seconds) {
    if (!this.source) return;
    if (this.source.context !== this.audio.ctx) {
      this.source = null;
      return;
    }
    const { currentTime } = this.audio.ctx;
    this.gain.gain.cancelScheduledValues(currentTime);
    this.gain.gain.setTargetAtTime(0, currentTime, seconds);
    this.source.stop(currentTime + seconds * 7);
    this.source = null;
  }
}
