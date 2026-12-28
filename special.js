import { Flood } from './flood.js';
import { Kraken } from './kraken.js';
import { Snow } from './snow.js';
import { isTouchDevice } from './touch.js';

// Special rounds: now and then a round is a little different, for everyone alike.
// To add one, add an entry here. The host picks it and guests learn its number and how
// long it has been running, so whatever it does must follow from that time alone.
// All of these are optional, and t is the number of seconds into the round:
//   inset(t): how far the walls have moved inwards, in px
//   pace(t):  how much faster than usual everyone is
//   ice:      how fast a sliding curve is pulled round, in radians per second
//   kraken:   tentacles come up and grab the curves, see kraken.js
//   flood:    the water rises again and again, see flood.js
//   light:    radius around one's own head beyond which everything is dark, in px, also for bots
const LIGHT = 200;
export const SPECIAL_ROUNDS = [
  { id: 'blackout', name: 'BLACKOUT', label: 'Blackout', icon: './textures/round_blackout_a.png', light: LIGHT },
  { id: 'shrinking', name: 'SHRINKING ARENA', label: 'Shrinking Arena', icon: './textures/round_shrinking_a.png', inset: t => t * 6 },
  { id: 'turbo', name: 'TURBO', label: 'Turbo', icon: './textures/round_turbo_a.png', pace: t => 1 + Math.min(1.2, Math.max(0, t - 2) * .04) },
  { id: 'ice', name: 'ICE', label: 'Ice', icon: './textures/round_ice_a.png', ice: 2.6 },
  { id: 'flood', name: 'FLOOD', label: 'Flood', icon: './textures/round_flood_a.png', flood: true },
  { id: 'kraken', name: 'KRAKEN', label: 'Kraken', icon: './textures/round_kraken_a.png', kraken: true }
];

// What power-ups do to the whole arena, in any round. The host starts them with
// `game.special.start('its id')`; guests learn when that was, and a random number.
const ARENA_EFFECTS = ['earthquake', 'shrink', 'carousel', 'blackout'];
const SHRINK_TIME = 8;    // seconds the walls move after a power-up; then they stay there
const SHRINK_SPEED = 10;  // px per second, on top of what the round does
const MAX_INSET = 450;
const TURN_TIME = 15;     // seconds for the one turn of the arena
const TURN_RAMP = 3;      // of these to get going, and as many to come to a stop
const QUAKE_TIME = 6;     // no new tremor starts after this many seconds
const DARK_TIME = 10;     // seconds until it is bright again
const DUSK = 1.2;         // seconds it takes to get dark, and bright again

// How far the one turn has got after t seconds, in degrees.
function turned(t) {
  const speed = 360 / (TURN_TIME - TURN_RAMP);
  const rampUp = time => speed * time * time / (2 * TURN_RAMP);
  if (t <= 0 || t >= TURN_TIME) return 0;
  if (t < TURN_RAMP) return rampUp(t);
  if (t > TURN_TIME - TURN_RAMP) return 360 - rampUp(TURN_TIME - t);
  return speed * (t - TURN_RAMP / 2);
}

// All tremors of an earthquake, thrown anew every time. The same seed gives the same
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
  let start = 0;
  while (start < QUAKE_TIME) {
    // Mostly light or medium, now and then a big one. Never a feeble one to begin with.
    const kind = random(start ? 0 : .4);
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
    start += length + random(.1, 1);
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
    strength, length, most, id: `${seed} ${burst}`,
    x: .026 * strength * x * (.6 * Math.sin(s * 41) + .4 * Math.sin(s * 67 + 1)),
    y: .026 * strength * y * (.6 * Math.sin(s * 47 + 2) + .4 * Math.sin(s * 61)),
    angle: strength * turn * Math.sin(s * 37 + 4)
  };
}

export class SpecialRounds {
  constructor(game) {
    this.game = game;
    this.flood = new Flood(game);
    this.snow = new Snow(game);
    this.kraken = new Kraken(game);
    this.banner = document.querySelector('#round-name');
    this.reset();
  }

  // A new match starts.
  reset() {
    this.type = null;
    this.phase = 'over';      // 'soon' until the start, then 'on', then 'over'
    this.startedAt = 0;
    this.effects = [];        // started by power-ups in this round: { id, at, seed }
    this.normalRounds = 0;    // since the last special one
    this.lastType = null;
    this.burst = null;        // the tremor that was heard last
    this.trouble = 0;         // how much the bots are bothered right now
    this.dark = 0;            // 0 is bright, 1 is a full blackout
    this.wallSpeed = 0;       // of walls that close in, in px per second
    this.angle = 0;           // of the arena, in degrees
    this.moveWalls(0);
  }

  // Chooses what the coming round is. Never the first one, never two in a row, unless
  // every round is to be a special one.
  pick() {
    this.type = null;
    this.phase = 'soon';
    this.effects = [];
    this.flood.reset();
    this.kraken.reset();
    this.angle = 0;
    this.moveWalls(0);
    const { ui } = this.game;
    const choices = SPECIAL_ROUNDS.filter(type => ui.roundsEnabled && ui.enabledRounds[type.id]);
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
  get sight() { return this.dark > .5 ? LIGHT : Infinity; }

  // A power-up does something to the whole arena.
  start(id) {
    let at = this.game.now;
    // One turn after the other.
    if (id === 'carousel') for (const effect of this.effects) if (effect.id === id) at = Math.max(at, effect.at + TURN_TIME * 1000);
    this.effects.push({ id, at, seed: Math.floor(Math.random() * 1e9) });
  }

  // For the guests: [number of the round type or -1, ms since the start, -1 before, -2 after],
  // then for each effect of a power-up its number, ms since its start and seed.
  state() {
    const { now } = this.game;
    return [
      SPECIAL_ROUNDS.indexOf(this.type), this.phase === 'on' ? Math.max(0, Math.round(now - this.startedAt)) : this.phase === 'soon' ? -1 : -2,
      ...this.effects.flatMap(effect => [ARENA_EFFECTS.indexOf(effect.id), Math.round(now - effect.at), effect.seed])
    ];
  }

  apply(state, at) {
    if (!Array.isArray(state)) state = [-1, -2];
    // Small differences are only the way through the network.
    const settle = (known, start) => known === undefined || this.game.forward > 1 || Math.abs(start - known) > 250 ? start : known;
    this.type = SPECIAL_ROUNDS[state[0]] || null;
    const time = Number(state[1]);
    const phase = time >= 0 ? 'on' : time === -1 ? 'soon' : 'over';
    if (phase === 'on') this.startedAt = settle(this.phase === 'on' ? this.startedAt : undefined, at - time);
    this.phase = phase;
    const effects = [];
    for (let i = 2; i + 2 < state.length; i += 3) {
      const id = ARENA_EFFECTS[state[i]];
      const seed = Number(state[i + 2]) || 0;
      if (id) effects.push({ id, seed, at: settle(this.effects.find(effect => effect.seed === seed)?.at, at - (Number(state[i + 1]) || 0)) });
    }
    this.effects = effects;
  }

  frame() {
    const { game } = this;
    if (game.mode === 'lobby') {
      this.type = null;
      this.effects = [];
    }
    else if (game.mode !== 'client') {
      this.phase = game.mode !== 'playing' ? 'over' : game.now < game.startAt ? 'soon' : 'on';
      this.startedAt = game.startAt;
    }
    this.announce(this.phase === 'soon' ? this.type : null);
    this.flood.frame();
    this.kraken.frame();

    const since = at => (game.now - at) / 1000;
    const on = this.phase === 'on';
    const type = on ? this.type : null;
    const pace = type?.pace?.(since(this.startedAt)) || 1;
    for (const player of game.players) {
      player.pace = pace;
      player.ice = type?.ice || 0;
    }

    let inset = type?.inset?.(since(this.startedAt)) || 0;
    let angle = 0;
    let shake = null;
    let dark = type?.light ? since(this.startedAt) / DUSK : 0;
    this.wallSpeed = inset ? 6 : 0;
    for (const effect of this.effects) {
      const t = since(effect.at);
      if (effect.id === 'shrink') {
        inset += SHRINK_SPEED * Math.max(0, Math.min(SHRINK_TIME, t));
        if (t < SHRINK_TIME) this.wallSpeed += SHRINK_SPEED;
      }
      if (effect.id === 'blackout') dark = Math.max(dark, Math.min(t, DARK_TIME - t) / DUSK);
      if (effect.id === 'carousel') angle += turned(t);
      if (effect.id === 'earthquake') shake = earthquake(t, effect.seed); // the newest one counts
    }
    if (inset >= MAX_INSET) this.wallSpeed = 0;
    this.dark = on ? Math.max(0, Math.min(1, dark)) : 0;
    if (!on) shake = null;
    this.trouble = Math.max(Math.min(1.3, shake?.strength || 0), on && angle ? .3 : 0);
    // Once the round is over, a turned arena and moved walls stay as they were.
    if (this.phase !== 'over' || game.mode === 'lobby') {
      this.angle = angle;
      this.moveWalls(Math.min(MAX_INSET, inset));
    }
    // Moving the finished picture costs a phone next to nothing.
    let transform = '';
    if (shake) transform = `translate(${(shake.x * 100).toFixed(2)}%, ${(shake.y * 100).toFixed(2)}%) rotate(${shake.angle.toFixed(2)}deg)`;
    if (this.angle) {
      const rad = this.angle * Math.PI / 180;
      // Just small enough for the corners to stay inside.
      transform += ` rotate(${this.angle.toFixed(2)}deg) scale(${(1 / (Math.abs(Math.cos(rad)) + Math.abs(Math.sin(rad)))).toFixed(4)})`;
    }
    if (transform !== this.transform) {
      this.transform = transform;
      game.canvas.style.transform = transform;
    }
    if (shake && shake.id !== this.burst) {
      this.burst = shake.id;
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
    for (const tentacle of this.kraken.tentacles) push(tentacle, 45);
  }

  // A round on ice has a frosty floor, faint enough for the lines to stand out.
  drawFloor(ctx) {
    this.flood.draw(ctx);
    this.kraken.drawFloor(ctx);
    if (!this.type?.ice) return;
    this.floor ||= this.paintIce();
    ctx.drawImage(this.floor, 0, 0, this.game.width, this.game.height);
    this.snow.draw(ctx);
  }

  paintIce() {
    const canvas = document.createElement('canvas');
    const size = canvas.width = canvas.height = 1024;
    const ctx = canvas.getContext('2d');
    const frost = ctx.createRadialGradient(size / 2, size / 2, size * .2, size / 2, size / 2, size * .72);
    frost.addColorStop(0, 'rgba(70, 150, 210, .1)');
    frost.addColorStop(1, 'rgba(130, 205, 255, .25)');
    ctx.fillStyle = frost;
    ctx.fillRect(0, 0, size, size);
    // Long shallow arcs, as skates leave them.
    ctx.strokeStyle = 'rgba(190, 230, 255, .1)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 26; i++) {
      const spread = n => (Math.sin(i * n) + 1) / 2; // the same scratches every time
      const from = spread(12.9) * Math.PI * 2;
      ctx.beginPath();
      ctx.arc(spread(78.2) * size, spread(37.7) * size, 180 + spread(5.3) * 420, from, from + .3 + spread(9.1) * .7);
      ctx.stroke();
    }
    return canvas;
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
    if (!this.dark) return;
    const { game } = this;
    const radius = LIGHT;
    // Whoever is out sees what the others at this screen see, or everything.
    const own = game.players.filter(player => !player.bot && !player.remote && player.alive);
    if (!own.length) return;
    ctx.save();
    ctx.globalAlpha = this.dark;
    if (own.length === 1) {
      const { x, y } = own[0];
      ctx.fillStyle = '#000';
      this.fillAround(ctx, x - radius + 1, y - radius + 1, radius * 2 - 2); // overlapping, or the seams show
      const light = ctx.createRadialGradient(x, y, radius * .55, x, y, radius);
      light.addColorStop(0, 'rgba(0, 0, 0, 0)');
      light.addColorStop(1, '#000');
      ctx.fillStyle = light;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    } else {
      ctx.drawImage(this.sharedDarkness(own, radius), 0, 0, game.width, game.height);
    }
    // A hint of the walls, to know where one is.
    ctx.globalAlpha *= .3;
    game.strokeWalls(ctx);
    this.flood.strokeIslands(ctx);
    ctx.restore();
  }

  // Darkness with a light for each of several players. Small, since it is blurry anyway.
  sharedDarkness(own, radius) {
    const { width, height } = this.game;
    this.mask ||= document.createElement('canvas');
    this.mask.width = Math.ceil(width / 4); // this also empties it
    this.mask.height = Math.ceil(height / 4);
    const ctx = this.mask.getContext('2d');
    ctx.scale(this.mask.width / width, this.mask.height / height);
    ctx.fillRect(0, 0, width, height);
    ctx.globalCompositeOperation = 'destination-out';
    for (const { x, y } of own) {
      const light = ctx.createRadialGradient(x, y, radius * .55, x, y, radius);
      light.addColorStop(0, '#000');
      light.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = light;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
    }
    return this.mask;
  }

  announce(type) {
    if (type === this.announced) return;
    this.announced = type;
    this.banner.textContent = type ? type.name : '';
  }
}
