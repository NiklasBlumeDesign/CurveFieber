import { isTouchDevice } from './touch.js';

// Special rounds: now and then a round is a little different, for everyone alike.
// To add one, add an entry here. The host picks it and guests learn its number and how
// long it has been running, so whatever it does must follow from that time alone, or
// happen in the host's game (ask `game.special.running('its id')`).
// All of these are optional, and t is the number of seconds into the round:
//   shake(t, seed): { x, y } in shares of the arena, angle in degrees and strength,
//             1 being a strong one; the seed is a random number for the round
//   turn(t):  how far the arena is turned, in degrees
//   inset(t): how far the walls have moved inwards, in px
//   pace(t):  how much faster than usual everyone is
//   light:    radius around one's own head beyond which everything is dark, in px, also for bots
//   trouble:  how much it bothers the bots, 0..1 (a shake does so by itself)
//   fits(game): whether the round can be played at all
export const SPECIAL_ROUNDS = [
  { id: 'earthquake', name: 'EARTHQUAKE', label: 'Earthquake', hint: 'Hold on tight!', icon: './textures/round_earthquake_a.png', shake: earthquake },
  {
    // Only works if nobody else looks at the same screen.
    id: 'blackout', name: 'BLACKOUT', label: 'Blackout', hint: 'You only see what is near you!', icon: './textures/round_blackout_a.png', light: 160,
    fits: game => game.players.filter(player => !player.bot && !player.remote).length < 2 && !game.players.some(player => player.seat)
  },
  { id: 'shrinking', name: 'SHRINKING ARENA', label: 'Shrinking Arena', hint: 'The walls are closing in!', icon: './textures/round_shrinking_a.png', inset: t => Math.min(450, t * 6) },
  { id: 'carousel', name: 'CAROUSEL', label: 'Carousel', hint: 'Round and round we go!', icon: './textures/round_carousel_a.png', turn: t => t < 4 ? 2.75 * t * t : 22 * (t - 2), trouble: .3 },
  { id: 'turbo', name: 'TURBO', label: 'Turbo', hint: 'Faster and faster!', icon: './textures/round_turbo_a.png', pace: t => 1 + Math.min(1.2, Math.max(0, t - 2) * .04) }
];

// All tremors of a round, thrown anew every time. The same seed gives the same
// tremors, so everyone in the room feels the same ones.
let quakes = { seed: null, list: [] };
function tremors(seed) {
  if (quakes.seed === seed) return quakes.list;
  let state = seed;
  const random = (from = 0, to = 1) => { // mulberry32
    state = state + 0x6D2B79F5 | 0;
    let r = Math.imul(state ^ state >>> 15, state | 1);
    r ^= r + Math.imul(r ^ r >>> 7, r | 61);
    return from + ((r ^ r >>> 14) >>> 0) / 4294967296 * (to - from);
  };
  const list = [];
  let start = random(1, 5);
  while (start < 300) {
    // Mostly light or medium, now and then a big one.
    const kind = random();
    const strength = kind < .4 ? random(.2, .5) : kind < .8 ? random(.5, 1) : random(1.1, 1.7);
    const length = random(.6, 2.6) + strength * random(.3, 1.4);
    const direction = random(0, Math.PI);
    list.push({
      start, length, strength,
      pace: random(.6, 1.3),        // from slow rolling to fast rattling
      peak: random(.1, .8),         // when it is strongest: a sudden jolt or a slow build-up
      x: .45 + Math.abs(Math.cos(direction)) * .75, // some go sideways, some up and down
      y: .45 + Math.abs(Math.sin(direction)) * .75,
      turn: random(-1.3, 1.3)
    });
    // Aftershocks follow closely, otherwise it stays quiet for a while.
    start += length + (random() < .3 ? random(.2, .9) : random(1.5, 7));
  }
  quakes = { seed, list };
  return list;
}

function earthquake(t, seed) {
  const list = tremors(seed);
  const burst = list.findIndex(tremor => t > tremor.start && t < tremor.start + tremor.length);
  if (burst < 0) return null;
  const { start, length, strength: most, pace, peak, x, y, turn } = list[burst];
  const progress = (t - start) / length;
  const strength = most * Math.sqrt(Math.sin(Math.PI / 2 * (progress < peak ? progress / peak : (1 - progress) / (1 - peak))));
  const s = t * pace;
  return {
    strength, length, burst, most,
    x: .026 * strength * x * (.6 * Math.sin(s * 41) + .4 * Math.sin(s * 67 + 1)),
    y: .026 * strength * y * (.6 * Math.sin(s * 47 + 2) + .4 * Math.sin(s * 61)),
    angle: strength * turn * Math.sin(s * 37 + 4)
  };
}

export class SpecialRounds {
  constructor(game) {
    this.game = game;
    this.banner = document.querySelector('#round-name');
    this.reset();
  }

  // A new match starts.
  reset() {
    this.type = null;
    this.phase = 'over';      // 'soon' until the start, then 'on', then 'over'
    this.startedAt = 0;
    this.seed = 0;            // the chance of this round, the same for everyone
    this.normalRounds = 0;    // since the last special one
    this.lastType = null;
    this.burst = null;
    this.trouble = 0;         // how much the bots are bothered right now
    this.moveWalls(0);
  }

  // Chooses what the coming round is. Never the first one, never two in a row, unless
  // every round is to be a special one.
  pick() {
    this.type = null;
    this.phase = 'soon';
    this.seed = Math.floor(Math.random() * 1e9);
    this.burst = null;
    this.moveWalls(0);
    const { ui } = this.game;
    const choices = SPECIAL_ROUNDS.filter(type => ui.roundsEnabled && ui.enabledRounds[type.id] && (!type.fits || type.fits(this.game)));
    if (ui.alwaysSpecial && choices.length) this.type = this.lastType = choices[Math.floor(Math.random() * choices.length)];
    else if (choices.length && this.normalRounds >= 1 && (this.normalRounds >= 4 || Math.random() < .4)) {
      const others = choices.filter(type => type !== this.lastType);
      const from = others.length ? others : choices;
      this.type = this.lastType = from[Math.floor(Math.random() * from.length)];
      this.normalRounds = 0;
    } else {
      this.normalRounds++;
    }
  }

  // How far everyone can see, in px.
  get sight() { return this.phase === 'on' && this.type?.light || Infinity; }

  running(id) { return this.phase === 'on' && this.type?.id === id; }

  // For the guests: [number of the round type, ms since the start, -1 before, -2 after, seed].
  state() {
    if (!this.type) return 0;
    return [SPECIAL_ROUNDS.indexOf(this.type), this.phase === 'on' ? Math.max(0, Math.round(this.game.now - this.startedAt)) : this.phase === 'soon' ? -1 : -2, this.seed];
  }

  apply(state, at) {
    this.type = Array.isArray(state) && SPECIAL_ROUNDS[state[0]] || null;
    if (!this.type) return;
    const time = Number(state[1]);
    this.seed = Number(state[2]) || 0;
    const phase = time >= 0 ? 'on' : time === -1 ? 'soon' : 'over';
    if (phase === 'on' && (this.phase !== 'on' || this.game.forward > 1 || Math.abs(at - time - this.startedAt) > 250)) this.startedAt = at - time;
    if (phase === 'soon') this.burst = null;
    this.phase = phase;
  }

  frame() {
    const { game } = this;
    if (game.mode === 'lobby') this.type = null;
    else if (game.mode !== 'client') {
      this.phase = game.mode !== 'playing' ? 'over' : game.now < game.startAt ? 'soon' : 'on';
      this.startedAt = game.startAt;
    }
    this.announce(this.phase === 'soon' ? this.type : null);

    const time = (game.now - this.startedAt) / 1000;
    const on = this.phase === 'on' ? this.type : null;
    const shake = on?.shake?.(time, this.seed);
    this.trouble = Math.min(1.3, shake?.strength || 0) || on?.trouble || 0;
    const pace = on?.pace?.(time) || 1;
    for (const player of game.players) player.pace = pace;
    // Once the round is over, turned arenas and moved walls stay as they were.
    const frozen = this.phase === 'over' && this.type;
    if (!frozen) this.moveWalls(on?.inset?.(time) || 0);
    // Moving the finished picture costs a phone next to nothing.
    let transform = '';
    if (on?.turn) {
      const angle = on.turn(time) % 360;
      const rad = angle * Math.PI / 180;
      // Just small enough for the corners to stay inside.
      transform = `rotate(${angle.toFixed(2)}deg) scale(${(1 / (Math.abs(Math.cos(rad)) + Math.abs(Math.sin(rad)))).toFixed(4)})`;
    } else if (frozen?.turn) transform = this.transform;
    else if (shake) transform = `translate(${(shake.x * 100).toFixed(2)}%, ${(shake.y * 100).toFixed(2)}%) rotate(${shake.angle.toFixed(2)}deg)`;
    if (transform !== this.transform) {
      this.transform = transform;
      game.canvas.style.transform = transform;
    }
    if (shake && shake.burst !== this.burst) {
      this.burst = shake.burst;
      if (game.ui.soundEnabled) game.audio.rumble(shake.length, shake.most);
      if (isTouchDevice()) navigator.vibrate?.(Array.from({ length: Math.round(shake.length * 9) }, (_, i) => i % 2 ? 60 : 30 + 60 * shake.most));
    }
  }

  // Too small for power-ups that need room: a bomb would hit everyone.
  get cramped() { return this.inset > 280; }

  moveWalls(inset) {
    const { game } = this;
    if (inset === this.inset) return;
    this.inset = inset;
    game.wallInner = game.border + 3 + inset;
    if (!inset || game.mode === 'client') return;
    if (this.cramped) {
      game.portals = null;
      game.holes.clear();
      game.powerups.items = game.powerups.items.filter(item => !item.type.roomy);
    }
    // The walls push along what lies in their way.
    const push = (thing, room) => {
      const lo = game.wallInner + room;
      thing.x = Math.max(lo, Math.min(game.width - lo, thing.x));
      thing.y = Math.max(lo, Math.min(game.height - lo, thing.y));
    };
    for (const item of game.powerups.items) push(item, 28);
    for (const gate of game.portals?.gates || []) push(gate, 62);
    for (const hole of game.holes.list) push(hole, 90);
  }

  // Everything beyond the walls is dimmed, or beyond the light in a blackout.
  // Solid areas are plain rectangles: a gradient over the whole arena would be slow.
  drawBeyondWalls(ctx) {
    if (!this.inset) return;
    ctx.fillStyle = 'rgba(0, 0, 0, .78)';
    this.fillAround(ctx, this.inset, this.inset, this.game.width - this.inset * 2);
  }

  // On whole pixels, or lines would shine through where two rectangles meet.
  fillAround(ctx, x, y, size) {
    const { width, height, renderScale } = this.game;
    const snap = value => Math.round(value * renderScale) / renderScale;
    const [left, right, top, bottom] = [x, x + size, y, y + size].map(snap);
    ctx.fillRect(0, 0, width, top);
    ctx.fillRect(0, bottom, width, height - bottom);
    ctx.fillRect(0, top, left, bottom - top);
    ctx.fillRect(right, top, width - right, bottom - top);
  }

  drawDarkness(ctx) {
    const radius = this.phase === 'on' && this.type?.light;
    if (!radius) return;
    const { game } = this;
    const own = game.players.filter(player => !player.bot && !player.remote);
    if (own.length !== 1 || !own[0].alive) return; // whoever is out may watch
    const { x, y } = own[0];
    ctx.save();
    ctx.globalAlpha = Math.min(1, (game.now - this.startedAt) / 1200);
    ctx.fillStyle = '#000';
    this.fillAround(ctx, x - radius + 1, y - radius + 1, radius * 2 - 2); // overlapping, or the seams show
    const light = ctx.createRadialGradient(x, y, radius * .55, x, y, radius);
    light.addColorStop(0, 'rgba(0, 0, 0, 0)');
    light.addColorStop(1, '#000');
    ctx.fillStyle = light;
    ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    // A hint of the walls, to know where one is.
    ctx.globalAlpha *= .3;
    game.strokeWalls(ctx);
    ctx.restore();
  }

  announce(type) {
    if (type === this.announced) return;
    this.announced = type;
    this.banner.innerHTML = type ? `<small>Special round</small><strong>${type.name}</strong><span>${type.hint}</span>` : '';
  }
}
