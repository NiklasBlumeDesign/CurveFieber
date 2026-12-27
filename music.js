// Background music: decoded once and then only played back, which costs a phone
// next to nothing. The song starts with its intro; from its end it jumps back to
// where the beat sets in. The file was cut for this: the jump is blended in, and
// the beginning of the loop follows its end once more, so that a decoder's padding
// at the start of the file does not matter.

const LOOP_START = 15.56642;    // seconds
const LENGTH = 284 * 60 / 124;  // 71 bars at 124 beats per minute
const RATE = 32000;             // decoded at less than the usual 48000 to save memory
const VOLUME = .085;

// A moment of the song, 4000 values per second. Browsers put a different amount of
// silence before a decoded mp3; finding this moment shows how much.
const MARK_AT = 15.5;           // seconds
const MARK_RATE = 4000;
const MARK = 'gH2Dg39+f4GFfnuCg3+Af4CBgX6AgX6Cgn5/goF/foGBgH9/gYKAf4CAgoF9f4N/gH99gYJ/gIB/goGAf32Cg36Af36DgICAfoGCfoCAgIF/gICAgX6Ag4B+gIB/goB/goGAfoGBgICBfoGBfoCBgH9+hIB9gYB/gYCAgX+AgX6AgoF/gH+BgH+CgICAf4CAgIJ/f4KAf3+BgYCAgH+Bf3+BgYCAgIB/gIGAf4CBgH+AgYB/gYF+gYCAgIB/f3+BgIGAgICAf4CBf3+BgX+AgICAgX9/gIGAgIB/gICBgH+AgYCAf3+AgH+BgICAgH9/foGAgIGBgYGCgIB/gIB/f4B/gIB/f4B/gIGAgYF/gICBgYGAf35/gHx/hIN/gYWFe3uTh2uAj5BbpW6CbGp5m7+pbktEUHKftreunox/alFESVpwiqCxu7aom4t2Xk0/OkhcbHuOorjFzc3Nv7CQemZRQzUqGxskNElkgZu2ydvf6Ovq5NfMuqOMdl5KNi0gFRYYFR4mM0FWa3iLm7HB0+Hp8Pb49PHn39DCrZ2HcV1MOSkeEg0GBwYNFh8pNkNRYXOAkqe0vsrY4+33+vn/+vXu5NzOwKyhkYBzZ1lRRj0yJyQcFRYXFhcbIigzN0FPXWt9h5SgsLrDztTc4Ons8PDz8e3o5N/UzMK1q6KShXptZVpPSD85Mi8rKyQkIyAiIyQkJywyPEJKU2Jpd4WPm6OyvMLL09re5uvp7+ny6+7p6+Ti29nTycW4saWhkot6dmViVVBAPTIuJyUgHRgZGBkWGh0eISUpLjQ3QkdRW2dxeYOQnqmyvMnP2uLp7vL19fv5+/r48/Lw7urj3dnSzcS9tKqjmpCDfG1nXFRLQTgvLyolICAcHBwdHRobHyQkKS4zOD5ETVJYYWlxeH+Kk5ujrbfAxczV2+Po7O/y9fn4+Pfz8+/r6ODZ083GvbGpo5qPh352bmZdVE1HQjkyLCgnJCAcHRobHR8hIyQoLTE0OUBETlVbZGtze4KJkpegp622u7/IzNHX2eDi5ers7uzv7O7s6ebj4NnU0MW+tqyjmI6Cem9oXlRMRUA4MS0pIyAdHRkaGRwdHCEkJSkrMjU6QURNVFxmcXWDiJCZoKSsr7q6w8XKzdHX2tvi3+fm5ujq5+Xm4+Dd2tXSycW6tq6mm5OLgXluZ2FXUkhEOzYyKygmIx8hHx8jJCQpKS8uMTY2PUFETFRdYWt1fIOMkZmfpKmsr7a5vL/CyMvN0tPY3N7e393i4OLd29nW08zGv7qyq6SckoqCfHNtZV5ZVExIQUA8NjQxMTIxMjI0NTU4OTk8PEBDRw==';

const JUMP = .05;               // seconds: further off than this, start anew
const FINE = .002;              // seconds: closer than this is good enough

// Where the song is in the file after so many seconds of playing.
const inFile = time => (time < LOOP_START + LENGTH ? time : LOOP_START + (time - LOOP_START) % LENGTH);

export class Music {
  // `startedAt` tells when the song began, on the clock of performance.now(), or null
  // if that is not known yet. Every phone in a room gets the same moment and works out
  // for itself where the song must be, also after joining late.
  constructor(audio, startedAt) {
    this.audio = audio;
    this.startedAt = startedAt;
    this.wanted = false;
    this.ahead = 0;         // ms that this phone plays early, to make up for slow speakers
    try { this.ahead = Number(localStorage.getItem('curve-fieber-music-ahead')) || 0; } catch { /* private mode */ }
    this.delays = [];
  }

  setAhead(ms) {
    this.ahead = Math.max(-500, Math.min(500, ms));
    try { localStorage.setItem('curve-fieber-music-ahead', this.ahead); } catch { /* private mode */ }
  }

  load() {
    this.loading ||= this.decode().catch(error => {
      this.loading = null; // the game goes on without music
      throw error;
    });
    return this.loading;
  }

  async decode() {
    const response = await fetch('./apex-point.mp3');
    if (!response.ok) throw new Error('no music');
    const buffer = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(await response.arrayBuffer());
    this.shift = this.findMark(buffer);
    return buffer;
  }

  // How many seconds later than usual the song begins in this buffer.
  findMark(buffer) {
    const mark = Uint8Array.from(atob(MARK), c => c.charCodeAt(0)); // 128 is silence
    const step = buffer.sampleRate / MARK_RATE;
    const reach = MARK_RATE / 10;
    const [left, right] = [buffer.getChannelData(0), buffer.getChannelData(1)];
    const sound = new Float32Array(mark.length + 2 * reach);
    for (let i = 0; i < sound.length; i++) {
      const from = Math.round(MARK_AT * buffer.sampleRate + (i - reach) * step);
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
      clearInterval(this.timer);
      this.timer = null;
      this.fadeOut(.12);
      return;
    }
    if (this.timer) return;
    try {
      this.audio.ensure();
      this.buffer = await this.load();
      if (!this.wanted || this.timer) return;
      this.timer = setInterval(() => this.follow(), 250);
      this.follow();
    } catch { /* no music */ }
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
    if (startedAt === null || ctx.state !== 'running') return;
    const delay = this.delay();
    const songAt = time => (time * 1000 + delay - startedAt + this.ahead) / 1000;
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
    this.gain.gain.linearRampToValueAtTime(VOLUME, time + (again ? .1 : 1.5));
    this.source = ctx.createBufferSource();
    this.source.buffer = this.buffer;
    this.source.loop = true;
    this.source.loopStart = LOOP_START + this.shift;
    this.source.loopEnd = LOOP_START + LENGTH + this.shift;
    this.source.connect(this.gain).connect(ctx.destination);
    this.source.start(time, Math.max(0, inFile(position) + this.shift));
    this.from = { time, position, rate: 1 };
  }

  fadeOut(seconds) {
    if (!this.source) return;
    const { currentTime } = this.audio.ctx;
    this.gain.gain.cancelScheduledValues(currentTime);
    this.gain.gain.setTargetAtTime(0, currentTime, seconds);
    this.source.stop(currentTime + seconds * 7);
    this.source = null;
  }
}
