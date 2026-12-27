export class AudioManager {
  constructor() { this.ctx = null; }
  ensure() {
    if (!this.ctx) this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    if (this.ctx.state === 'suspended') this.ctx.resume();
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
    oscillator.connect(gain).connect(this.ctx.destination);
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
    gain.gain.setValueAtTime(.3, start);
    gain.gain.exponentialRampToValueAtTime(.0001, start + duration);
    noise.connect(filter).connect(gain);
    thump.connect(gain);
    gain.connect(ctx.destination);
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
    noise.connect(filter).connect(gain).connect(this.rushing).connect(ctx.destination);
    noise.start(start);
    noise.stop(start + 7);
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
    noise.connect(filter).connect(gain).connect(ctx.destination);
    noise.start(start);
  }
  win() {
    [440, 554, 659, 880].forEach((f, i) => this.tone(f, .25, 'triangle', .045, i * .13));
  }
}
