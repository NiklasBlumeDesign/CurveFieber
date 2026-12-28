// The flood: water comes in waves. Islands light up as a warning, then the water rises, and
// whoever is not on an island can only hold their breath for a moment. Then it falls, and
// for the next wave there are other, smaller islands. The host chooses where they are and
// who drowns; guests learn it with `state()`.

const FIRST = 3000;       // ms into the round until the first warning
const WARNING = 4500;     // ms from the warning until the water begins to rise
const RISING = 900;       // ms it takes to rise, and to fall
const HIGH = 4000;        // ms it stays, a little longer every time
const LONGER = 500;
const LONGEST = 6500;
const CALM = 3000;        // ms between two waves
const BREATH = 2.2;       // seconds one can hold out in the water
const RECOVERY = 1.6;     // seconds to get all of it back
const LARGEST = 160;      // px radius of the first islands
const SMALLER = 14;       // px less every time
const SMALLEST = 100;
const DEEP = .6;          // from this level on, one is under water
const SPEED = 140;        // px per second of a normal curve

export class Flood {
  constructor(game) {
    this.game = game;
    this.reset();
  }

  reset() {
    this.wave = null;       // { at, high, islands: [{ x, y, r }] }
    this.count = 0;
    this.nextAt = null;
    this.heard = 0;         // what this device already played: 1 the warning, 2 the water
    this.air = new Map();   // share of breath left, by player; missing means all of it
  }

  get active() { return !!this.game.special.type?.flood; }

  // 0 is dry, 1 is flooded.
  level(at) {
    if (!this.wave) return 0;
    const t = at - this.wave.at - WARNING;
    return Math.max(0, Math.min(1, t / RISING, (RISING * 2 + this.wave.high - t) / RISING));
  }

  onLand(x, y) { return this.wave.islands.some(island => Math.hypot(x - island.x, y - island.y) < island.r); }

  // How much breath is left `dt` seconds later, for bots' plans as well.
  breathe(air, x, y, at, dt) {
    return this.level(at) >= DEEP && !this.onLand(x, y) ? air - dt / BREATH : Math.min(1, air + dt / RECOVERY);
  }

  // Seconds to well inside the nearest island, 0 when there is no need to go there.
  wayToLand(x, y, at) {
    if (at > this.wave.at + WARNING + RISING + this.wave.high - BREATH * 500) return 0;
    return Math.max(0, Math.min(...this.wave.islands.map(island => Math.hypot(x - island.x, y - island.y) - island.r * .55))) / SPEED;
  }

  airOf(player) { return this.air.get(player.id) ?? 1; }

  // One physics step on the host.
  update(dt) {
    const { game } = this;
    if (!this.active || game.special.phase !== 'on') return;
    const { now } = game;
    this.nextAt ??= game.startAt + FIRST;
    if (now >= this.nextAt) {
      const high = Math.min(LONGEST, HIGH + this.count * LONGER);
      this.wave = { at: now, high, islands: this.placeIslands() };
      this.nextAt = now + WARNING + RISING * 2 + high + CALM;
      this.count++;
      this.heard = 0;
    }
    if (!this.wave) return;
    for (const player of game.players) {
      if (!player.alive || player.rewind) continue;
      const air = this.breathe(this.airOf(player), player.x, player.y, now, dt);
      this.air.set(player.id, air);
      if (air > 0) continue;
      game.flash(player.x, player.y, '#66ccff', 70);
      game.kill(player);
    }
  }

  delay(ms) {
    if (this.wave) this.wave.at += ms;
    if (this.nextAt !== null) this.nextAt += ms;
  }

  // Apart from each other, with as few lines on them as possible, and within everyone's
  // reach. One island less than players from the second wave on.
  placeIslands() {
    const { game } = this;
    const alive = game.players.filter(player => player.alive);
    const count = Math.max(1, Math.min(4, alive.length) - (this.count ? 1 : 0));
    const r = Math.max(SMALLEST, LARGEST - this.count * SMALLER);
    const lo = Math.min(game.width / 2, game.wallInner + r + 12);
    const reach = (WARNING + RISING * DEEP) / 1000 * SPEED * .75;
    let best = null;
    for (let attempt = 0; attempt < 60; attempt++) {
      const islands = [];
      let cost = 0;
      for (let i = 0; i < count; i++) {
        const island = { x: Math.round(lo + Math.random() * (game.width - lo * 2)), y: Math.round(lo + Math.random() * (game.height - lo * 2)), r };
        for (const other of islands) cost += Math.max(0, r * 2 + 70 - Math.hypot(other.x - island.x, other.y - island.y)) * 12;
        cost += [...game.world.segmentsWithin(island.x, island.y, r)].length * 2;
        islands.push(island);
      }
      for (const player of alive) {
        const way = Math.min(...islands.map(island => Math.hypot(island.x - player.x, island.y - player.y) - r));
        cost += Math.max(0, way - reach) * 5 + Math.max(0, way) * .1;
      }
      if (!best || cost < best.cost) best = { islands, cost };
    }
    return best.islands;
  }

  // [ms since the warning, ms it stays high, how much breath everyone has in percent,
  // then x, y and radius of each island]
  state() {
    if (!this.active || !this.wave) return 0;
    return [Math.round(this.game.now - this.wave.at), this.wave.high, this.game.players.map(player => Math.max(0, Math.round(this.airOf(player) * 100))),
      ...this.wave.islands.flatMap(({ x, y, r }) => [x, y, r])];
  }

  apply(state, at) {
    if (!Array.isArray(state)) {
      this.reset();
      return;
    }
    const began = at - (Number(state[0]) || 0);
    // Small differences are only the way through the network.
    const same = this.wave && Math.abs(this.wave.at - began) < 250;
    if (this.wave && Math.abs(this.wave.at - began) > 3000) this.heard = 0;
    const islands = [];
    for (let i = 3; i + 2 < state.length; i += 3) islands.push({ x: Number(state[i]) || 0, y: Number(state[i + 1]) || 0, r: Math.max(0, Number(state[i + 2]) || 0) });
    this.wave = { at: same ? this.wave.at : began, high: Number(state[1]) || 0, islands };
    this.game.players.forEach((player, i) => this.air.set(player.id, (Number(state[2]?.[i]) || 0) / 100));
  }

  // Once per picture, on every device.
  frame() {
    if (!this.active || !this.wave) return;
    const { game } = this;
    const t = game.now - this.wave.at;
    const heard = t >= WARNING ? 2 : 1;
    if (heard <= this.heard) return;
    this.heard = heard;
    if (!game.ui.soundEnabled || t > WARNING + RISING + this.wave.high) return;
    if (heard === 1) game.audio.alarm();
    else game.audio.water((RISING * 2 + this.wave.high) / 1000);
  }

  // Below the lines, so that they stay easy to see.
  draw(ctx) {
    if (!this.active || !this.wave) return;
    const { game } = this;
    const t = game.now - this.wave.at;
    const level = this.level(game.now);
    if (t >= WARNING && !level) return;
    const { islands } = this.wave;
    const shape = path => {
      for (const { x, y, r } of islands) {
        path.moveTo(x + r, y);
        path.arc(x, y, r, 0, Math.PI * 2, true);
      }
    };
    ctx.save();
    if (level) {
      this.waves ||= paintWaves();
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, game.width, game.height);
      shape(ctx); // the other way round, so islands are left out
      ctx.clip();
      ctx.globalAlpha = level;
      // Two layers that move against each other look like water.
      const size = this.waves.width;
      const time = game.now / 1000;
      ctx.fillStyle = 'rgba(0, 60, 150, .5)';
      ctx.fillRect(0, 0, game.width, game.height);
      for (const [vx, vy] of [[22, 9], [-15, 12]]) {
        const ox = (time * vx % size + size) % size - size;
        const oy = (time * vy % size + size) % size - size;
        for (let x = ox; x < game.width; x += size) for (let y = oy; y < game.height; y += size) ctx.drawImage(this.waves, x, y);
      }
      ctx.restore();
    }
    // Until the water is there, islands light up faster and faster.
    const warning = t < WARNING;
    const blink = warning ? .55 + .45 * Math.sin((t / 1000) ** 1.6 * 3) : 1;
    ctx.globalAlpha = Math.min(1, t / 250) * (warning ? 1 : level);
    ctx.beginPath();
    shape(ctx);
    ctx.fillStyle = 'rgba(80, 255, 150, .1)';
    ctx.fill();
    ctx.globalAlpha *= blink;
    ctx.strokeStyle = 'rgba(80, 255, 150, .25)';
    ctx.lineWidth = 12;
    ctx.stroke();
    ctx.strokeStyle = '#5dff9b';
    ctx.lineWidth = 3;
    ctx.stroke();
    if (warning) {
      ctx.globalAlpha = .4;
      ctx.fillStyle = '#5dff9b';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `900 ${Math.round(islands[0].r * .8)}px Arial, sans-serif`;
      for (const { x, y } of islands) ctx.fillText(Math.ceil((WARNING - t) / 1000), x, y);
    }
    ctx.restore();
  }

  // Above everything: rings that show how long the breath lasts.
  drawBreath(ctx) {
    if (!this.active || !this.wave) return;
    for (const player of this.game.players) {
      const air = this.airOf(player);
      if (!player.alive || air > .97) continue;
      const radius = player.thickness() / 2 + 13;
      ctx.save();
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.strokeStyle = 'rgba(255, 255, 255, .2)';
      ctx.beginPath();
      ctx.arc(player.x, player.y, radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = air > .4 ? '#aee6ff' : '#ff4040';
      ctx.beginPath();
      ctx.arc(player.x, player.y, radius, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0, air));
      ctx.stroke();
      ctx.restore();
    }
  }

  // In the dark, one still sees faintly where the islands are.
  strokeIslands(ctx) {
    if (!this.active || !this.wave || this.game.now - this.wave.at >= WARNING && !this.level(this.game.now)) return;
    ctx.strokeStyle = '#5dff9b';
    ctx.lineWidth = 3;
    for (const { x, y, r } of this.wave.islands) {
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
}

// A tile of small waves that fits together on all sides.
function paintWaves() {
  const canvas = document.createElement('canvas');
  const size = canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.strokeStyle = 'rgba(110, 200, 255, .3)';
  ctx.lineWidth = 2.5;
  ctx.lineCap = 'round';
  for (const [x, y] of [[20, 40], [150, 24], [84, 104], [200, 120], [24, 176], [128, 200]]) {
    ctx.beginPath();
    for (let i = 0; i <= 40; i += 2) ctx[i ? 'lineTo' : 'moveTo'](x + i, y - Math.sin(i / 40 * Math.PI * 2) * 5);
    ctx.stroke();
  }
  return canvas;
}
