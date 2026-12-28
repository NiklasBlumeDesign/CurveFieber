const LOUDER = 4;       // all sounds, compared with the volumes below
const LOUDEST = .43;
const INPUT = 3;        // the loudest that the curve can round off

export class AudioManager {
  constructor() {
    this.ctx = null;
    // Browsers only allow sound after a tap or key, and iPhones take it away again when
    // another app comes to the front. So every tap asks for it as long as it is missing.
    // These are the events that count for that; the start of a touch does not.
    for (const type of ['pointerup', 'touchend', 'mousedown', 'click', 'keydown']) {
      window.addEventListener(type, () => this.unlock(), { capture: true, passive: true });
    }
  }

  ensure() {
    if (!this.ctx) this.connect(new (window.AudioContext || window.webkitAudioContext)());
    if (this.ctx.state !== 'running') this.ctx.resume().then(() => { this.askedAt = null; }, () => {}); // 'suspended', or 'interrupted' on iPhones
  }

  unlock() {
    if (this.ctx?.state === 'running') return;
    // iPhones sometimes never let an interrupted one go on: take a new one.
    if (this.askedAt && performance.now() - this.askedAt > 2000) {
      this.ctx?.close().catch(() => {});
      this.ctx = this.askedAt = null;
    }
    this.askedAt ??= performance.now();
    this.ensure();
    // Older iPhones only wake up when something is played during the tap.
    const silence = this.ctx.createBufferSource();
    silence.buffer = this.ctx.createBuffer(1, 1, 22050);
    silence.connect(this.ctx.destination);
    silence.start();
  }

  // While another app is in front, its music may play again on an iPhone.
  rest(hidden) {
    clearTimeout(this.resting);
    if (!navigator.audioSession || !this.ctx) return;
    if (hidden) this.resting = setTimeout(() => this.ctx.suspend().catch(() => {}), 1000);
    else this.ensure();
  }

  // Sounds are made much louder, but rounded off below LOUDEST. Together with the music,
  // which stays below .55, they can never be too much for the speaker.
  connect(ctx) {
    this.ctx = ctx;
    const curve = new Float32Array(2049);
    for (let i = 0; i < curve.length; i++) curve[i] = LOUDEST * Math.tanh((i / 1024 - 1) * INPUT / LOUDEST);
    const shaper = ctx.createWaveShaper();
    shaper.curve = curve;
    this.out = ctx.createGain();
    this.out.gain.value = LOUDER / INPUT;
    this.out.connect(shaper).connect(ctx.destination);
  }

  // The silent switch of an iPhone also silences web pages, unless they say that they
  // play music. That pauses music of other apps, so only while there is some here.
  session(music) {
    try { if (navigator.audioSession) navigator.audioSession.type = music ? 'playback' : 'ambient'; } catch { /* not offered */ }
  }

  tone(frequency, duration, type = 'sine', volume = .035, delay = 0) {
    this.ensure();
    const start = this.ctx.currentTime + delay;
    const oscillator = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(frequency, start);
    gain.gain.setValueAtTime(volume, start);
    gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
    oscillator.connect(gain).connect(this.out);
    oscillator.start(start);
    oscillator.stop(start + duration);
  }
  pickup() { this.tone(660, .08, 'sine', .045); this.tone(990, .12, 'sine', .035, .05); }
  crash() { this.tone(90, .28, 'sawtooth', .055); }
  beep() { this.tone(1250, .13, 'square', .05); }
  // A burst of noise that gets duller, with a falling thump underneath. The noise
  // carries it: phone speakers hardly play low tones.
  boom() {
    this.ensure();
    const { ctx } = this;
    const start = ctx.currentTime;
    const duration = .9;
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duration), ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(2600, start);
    filter.frequency.exponentialRampToValueAtTime(120, start + duration);
    const thump = ctx.createOscillator();
    thump.frequency.setValueAtTime(170, start);
    thump.frequency.exponentialRampToValueAtTime(38, start + .5);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(.15, start);
    gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
    noise.connect(filter).connect(gain);
    thump.connect(gain);
    gain.connect(this.out);
    noise.start(start);
    thump.start(start);
    thump.stop(start + duration);
  }
  // A black hole opens: a rushing that swells and sinks for as long as it lasts.
  hole() {
    this.ensure();
    const { ctx } = this;
    const start = ctx.currentTime;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 3;
    filter.frequency.setValueAtTime(1500, start);
    filter.frequency.exponentialRampToValueAtTime(260, start + 7);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.exponentialRampToValueAtTime(.16, start + 1);
    gain.gain.setValueAtTime(.16, start + 6.4);
    gain.gain.exponentialRampToValueAtTime(.0001, start + 7);
    // Its own volume, so that it can be cut short.
    this.rushing = ctx.createGain();
    noise.connect(filter).connect(gain).connect(this.rushing).connect(this.out);
    noise.start(start);
    noise.stop(start + 7);
  }
  // Something comes up through the water.
  splash() { this.tone(210, .22, 'sine', .12); this.tone(420, .12, 'triangle', .05, .04); this.tone(120, .4, 'sine', .12, .06); }
  grab() { this.tone(300, .1, 'sawtooth', .06); this.tone(190, .14, 'sawtooth', .06, .08); this.tone(110, .3, 'sawtooth', .06, .18); }
  loose() { this.tone(330, .08, 'triangle', .08); this.tone(520, .1, 'triangle', .08, .06); this.tone(780, .14, 'triangle', .07, .13); }
  // The water is coming: two tones, twice.
  alarm() { [0, .32].forEach(delay => { this.tone(620, .16, 'triangle', .07, delay); this.tone(830, .2, 'triangle', .07, delay + .14); }); }
  // Water that rushes in, stays for a while and runs off.
  water(duration) {
    this.ensure();
    const { ctx } = this;
    const start = ctx.currentTime;
    const buffer = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(300, start);
    filter.frequency.exponentialRampToValueAtTime(1700, start + .8);
    filter.frequency.exponentialRampToValueAtTime(500, start + 2);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.exponentialRampToValueAtTime(.14, start + .7);
    gain.gain.exponentialRampToValueAtTime(.035, start + 2);
    gain.gain.setValueAtTime(.035, start + duration - .8);
    gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
    noise.connect(filter).connect(gain).connect(this.out);
    noise.start(start);
    noise.stop(start + duration);
  }
  endHole() { this.rushing?.gain.setTargetAtTime(0, this.ctx.currentTime, .1); }
  // It collapses and throws everyone away.
  burst() { this.tone(140, .5, 'triangle', .16); this.tone(520, .25, 'sine', .06); this.tone(1040, .35, 'sine', .035, .06); }
  // The low growl of an earthquake, trembling, for `duration` seconds.
  rumble(duration, strength = 1) {
    this.ensure();
    const { ctx } = this;
    const start = ctx.currentTime;
    const volume = Math.min(.5, .12 + .3 * strength);
    const buffer = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * duration), ctx.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      const t = i / ctx.sampleRate;
      samples[i] = (Math.random() * 2 - 1) * (.65 + .35 * Math.sin(t * 57) * Math.sin(t * 23));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buffer;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 320;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + duration * .3);
    gain.gain.setValueAtTime(volume, start + duration * .7);
    gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
    noise.connect(filter).connect(gain).connect(this.out);
    noise.start(start);
  }
  win() {
    [440, 554, 659, 880].forEach((f, i) => this.tone(f, .25, 'triangle', .045, i * .13));
  }
}
