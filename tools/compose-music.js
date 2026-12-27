// The background music: a deep house loop made of oscillators and noise. Rendering
// it takes a phone half a minute, so the game ships the result as music.mp3 and
// does not load this file. To change the music: import renderMusic in a browser,
// save the buffer and encode it with the loop's last and first half second
// repeated in front and behind (see LEAD in music.js).

const RATE = 32000;
const BEAT = 60 / 122;
const STEP = BEAT / 4;
const BAR = BEAT * 4;
const BARS = 32;
const TAIL = 3; // seconds of echo that spill over into the next pass

// Two bars each: Am9, Fmaj9, Dm9, Em7. MIDI note numbers.
const CHORDS = [
  { bass: 33, notes: [55, 60, 64, 71] },
  { bass: 29, notes: [57, 60, 64, 67] },
  { bass: 38, notes: [53, 57, 60, 64] },
  { bass: 40, notes: [55, 59, 62, 66] }
];
const STABS = [[[3, 1], [6, .7], [11, .9], [14, .5]], [[3, 1], [6, .7], [10, .85]]];
const BASS = [[[2, 0, .9], [5, 0, .6], [7, 12, .55], [10, 0, .9], [14, 7, .7]], [[2, 0, .9], [6, 0, .7], [10, 0, .9], [13, 12, .55], [15, 7, .6]]];
const MELODY = [[[4, 76], [7, 79], [10, 74]], [[2, 72], [8, 74]], [[4, 76], [7, 72], [12, 69]], [[6, 67], [10, 69]]];

const frequency = note => 440 * 2 ** ((note - 69) / 12);

function noiseBuffer(ctx, seconds, shape) {
  const buffer = ctx.createBuffer(2, Math.ceil(seconds * RATE), RATE);
  for (let channel = 0; channel < 2; channel++) {
    const data = buffer.getChannelData(channel);
    for (let i = 0; i < data.length; i++) data[i] = (Math.random() * 2 - 1) * shape(i / data.length);
  }
  return buffer;
}

export async function renderMusic() {
  const length = BARS * BAR;
  const ctx = new OfflineAudioContext(2, Math.ceil((length + TAIL) * RATE), RATE);
  const node = (type, settings, target) => {
    const made = ctx[`create${type}`]();
    for (const [key, value] of Object.entries(settings)) {
      if (made[key] instanceof AudioParam) made[key].value = value;
      else made[key] = value;
    }
    if (target) made.connect(target);
    return made;
  };
  const master = node('DynamicsCompressor', { threshold: -12, ratio: 3, attack: .01, release: .15 }, ctx.destination);
  const drums = node('Gain', { gain: .9 }, master);
  const pumped = node('Gain', { gain: 1 }, master); // gives way to every kick
  const wet = node('Gain', { gain: .5 }, pumped);
  const reverb = node('Convolver', { buffer: noiseBuffer(ctx, 1.8, t => (1 - t) ** 3) }, wet);
  const echo = node('Delay', { delayTime: STEP * 3 }, wet);
  echo.connect(node('BiquadFilter', { type: 'lowpass', frequency: 1800 }, node('Gain', { gain: .42 }, echo)));
  const keys = node('BiquadFilter', { type: 'lowpass', frequency: 1200, Q: .8 }, node('Gain', { gain: 2.1 }, pumped));
  keys.connect(node('Gain', { gain: .35 }, reverb));
  keys.connect(node('Gain', { gain: .4 }, echo));
  const noise = noiseBuffer(ctx, .5, () => 1);

  const envelope = (at, peak, attack, decay, target) => {
    const gain = node('Gain', { gain: 0 }, target);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(peak, at + attack);
    gain.gain.exponentialRampToValueAtTime(.0005, at + attack + decay);
    return gain;
  };
  const tone = (type, pitch, at, duration, target, detune = 0) => {
    const oscillator = node('Oscillator', { type, frequency: pitch, detune }, target);
    oscillator.start(at);
    oscillator.stop(at + duration);
    return oscillator;
  };
  const hiss = (at, peak, decay, type, cutoff, target = drums) => {
    const source = node('BufferSource', { buffer: noise }, node('BiquadFilter', { type, frequency: cutoff, Q: .8 }, envelope(at, peak, .002, decay, target)));
    source.start(at, Math.random() * .2, decay + .05);
  };

  const kick = at => {
    const body = tone('sine', 150, at, .4, envelope(at, .75, .002, .3, drums));
    body.frequency.setValueAtTime(150, at);
    body.frequency.exponentialRampToValueAtTime(48, at + .09);
    hiss(at, .12, .02, 'lowpass', 3000);
    pumped.gain.setValueAtTime(.35, at);
    pumped.gain.linearRampToValueAtTime(1, at + BEAT * .7);
  };
  const stab = (at, notes, strength) => {
    for (const note of notes) {
      const pitch = frequency(note);
      const out = envelope(at, .13 * strength, .006, .55, keys);
      tone('triangle', pitch, at, .6, out, -4);
      tone('sine', pitch * 2, at, .6, node('Gain', { gain: .35 }, out), 5);
      tone('sawtooth', pitch, at, .6, node('Gain', { gain: .18 }, out), 6);
    }
  };
  const bass = (at, note, strength) => {
    const out = envelope(at, .3 * strength, .008, .28, pumped);
    tone('sine', frequency(note), at, .32, out);
    // Overtones, because phone speakers do not reach the fundamental.
    tone('sawtooth', frequency(note), at, .32, node('BiquadFilter', { type: 'lowpass', frequency: 420, Q: 2 }, node('Gain', { gain: .55 }, out)));
  };
  const pad = (at, notes, duration, strength) => {
    const out = node('Gain', { gain: 0 }, keys);
    out.gain.setValueAtTime(0, at);
    out.gain.linearRampToValueAtTime(.035 * strength, at + duration * .3);
    out.gain.linearRampToValueAtTime(0, at + duration * 1.05);
    for (const note of notes) for (const detune of [-9, 9]) tone('sawtooth', frequency(note), at, duration * 1.05, out, detune);
  };
  const pluck = (at, note) => {
    const out = envelope(at, .17, .004, .35, pumped);
    out.connect(echo);
    out.connect(reverb);
    tone('sine', frequency(note), at, .4, out);
    tone('triangle', frequency(note), at, .4, node('Gain', { gain: .4 }, out));
  };

  // Four parts of eight bars: groove, with melody, breakdown, everything.
  keys.frequency.setValueAtTime(1700, 0);
  keys.frequency.setValueAtTime(2100, 8 * BAR);
  keys.frequency.setValueAtTime(800, 16 * BAR);
  keys.frequency.linearRampToValueAtTime(3600, 24 * BAR);
  keys.frequency.linearRampToValueAtTime(1700, 32 * BAR);
  for (let bar = 0; bar < BARS; bar++) {
    const part = bar >> 3;
    const start = bar * BAR;
    const chord = CHORDS[(bar >> 1) % 4];
    const quiet = part === 2 && bar < 20; // no drums at the start of the breakdown
    for (let beat = 0; beat < 4; beat++) {
      const at = start + beat * BEAT;
      if (!quiet) kick(at);
      if (!quiet && beat % 2) {
        hiss(at, .5, .13, 'bandpass', 1700);
        hiss(at + .012, .16, .1, 'bandpass', 2300, reverb);
      }
      hiss(at + BEAT / 2, quiet ? .16 : .34, .07, 'highpass', 7500);
    }
    // Every second sixteenth comes a little late: that is the swing.
    for (let step = 0; step < 16; step++) hiss(start + step * STEP + (step % 2 ? STEP * .16 : 0), step % 4 === 2 ? .04 : .1, .035, 'highpass', 9000);
    for (const [step, strength] of STABS[bar % 2]) stab(start + step * STEP + (step % 2 ? STEP * .16 : 0), chord.notes, strength);
    if (!quiet) for (const [step, up, strength] of BASS[bar % 2]) bass(start + step * STEP + (step % 2 ? STEP * .16 : 0), chord.bass + up, strength);
    if (part && bar % 2 === 0) pad(start, chord.notes, BAR * 2, part === 2 ? 1.6 : 1);
    if (part % 2) for (const [step, note] of MELODY[bar % 4]) pluck(start + step * STEP, note);
  }

  const rendered = await ctx.startRendering();
  // Lay the ringing end over the beginning, so that the loop has no seam.
  const size = Math.round(length * RATE);
  const loop = ctx.createBuffer(2, size, RATE);
  for (let channel = 0; channel < 2; channel++) {
    const from = rendered.getChannelData(channel);
    const to = loop.getChannelData(channel);
    to.set(from.subarray(0, size));
    for (let i = size; i < from.length; i++) to[i - size] += from[i];
  }
  return loop;
}

