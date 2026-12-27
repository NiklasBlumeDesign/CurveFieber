// Background music: a finished deep house loop (made with tools/compose-music.js),
// decoded once and then only played back, which costs a phone next to nothing.

const LENGTH = 128 * 60 / 122; // seconds: 32 bars at 122 beats per minute
const LEAD = .5;               // the file repeats this much of the loop at both ends, so encoder padding never shows
const VOLUME = .13;

export class Music {
  constructor(audio) {
    this.audio = audio;
    this.wanted = false;
  }

  async load() {
    const response = await fetch('./music.mp3');
    if (!response.ok) throw new Error('no music');
    return this.audio.ctx.decodeAudioData(await response.arrayBuffer());
  }

  async play(on) {
    this.wanted = on;
    if (!on) {
      if (!this.source) return;
      const { source, gain } = this;
      this.source = null;
      gain.gain.setTargetAtTime(0, this.audio.ctx.currentTime, .12);
      source.stop(this.audio.ctx.currentTime + .8);
      return;
    }
    if (this.source) return;
    try {
      this.audio.ensure();
      this.loop ||= this.load();
      const buffer = await this.loop;
      if (!this.wanted || this.source) return;
      const { ctx } = this.audio;
      this.gain = ctx.createGain();
      this.gain.gain.setValueAtTime(0, ctx.currentTime);
      this.gain.gain.linearRampToValueAtTime(VOLUME, ctx.currentTime + 1.5);
      this.source = ctx.createBufferSource();
      this.source.buffer = buffer;
      this.source.loop = true;
      this.source.loopStart = LEAD;
      this.source.loopEnd = LEAD + LENGTH;
      this.source.connect(this.gain).connect(ctx.destination);
      this.source.start(0, LEAD);
    } catch { this.loop = null; /* the game goes on without music */ }
  }
}
