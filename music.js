// Background music: decoded once and then only played back, which costs a phone
// next to nothing. The song starts with its intro; from its end it jumps back to
// where the beat sets in. The file was cut for this: the jump is blended in, and
// the beginning of the loop follows its end once more, so that a decoder's padding
// at the start of the file does not matter.

const LOOP_START = 15.56642;    // seconds
const LENGTH = 284 * 60 / 124;  // 71 bars at 124 beats per minute
const RATE = 32000;             // decoded at less than the usual 48000 to save memory
const VOLUME = .085;

export class Music {
  constructor(audio) {
    this.audio = audio;
    this.wanted = false;
  }

  async load() {
    const response = await fetch('./apex-point.mp3');
    if (!response.ok) throw new Error('no music');
    return new OfflineAudioContext(2, 1, RATE).decodeAudioData(await response.arrayBuffer());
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
      this.source.loopStart = LOOP_START;
      this.source.loopEnd = LOOP_START + LENGTH;
      this.source.connect(this.gain).connect(ctx.destination);
      this.source.start();
    } catch { this.loop = null; /* the game goes on without music */ }
  }
}
