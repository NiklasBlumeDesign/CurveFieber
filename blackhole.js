// The black hole power-up. It announces itself for a second, then draws all curves and
// the lines around it towards its middle. It starts small and grows with every line it
// swallows. Whoever touches it crashes. In the end it collapses and throws everyone near
// it away. The host works all of this out; guests only draw it.

import { gripAt } from './collision.js';

const NOTICE = 1000;          // ms from its announcement until it opens
const OPEN = 6000;            // ms
const COLLAPSE = 300;         // ms at the end in which it shrinks
const BURST = 400;            // ms in which it throws curves away
const CORE = [14, 40];        // px, the deadly middle when it opens and at its largest
const REACH = [135, 230];     // px around the middle in which curves are pulled
const LINE_REACH = 95;        // px beyond the deadly middle in which lines are drawn in fast
const LINE_SPEED = 120;       // px per second, right at its edge
const FAR_SPEED = [14, 44];   // px per second, all over the arena: at the far end and close by
const LINE_STEP = 33;         // ms between two moves of the lines
const FULL = 800;             // px of line that let it grow by about two thirds
const BURST_PUSH = 200;       // ms in which curves are faster because of it
const BURST_REACH = 30;       // px further than it pulled before

// FAR_SPEED by whole px of distance: looked up thousands of times per move.
const FAR = Float32Array.from({ length: 1450 }, (_, px) => FAR_SPEED[0] + (FAR_SPEED[1] - FAR_SPEED[0]) * Math.exp(-px / 250));

const mix = ([from, to], share) => from + (to - from) * share;

export class BlackHoles {
  constructor(game) {
    this.game = game;
    this.list = []; // { x, y, at, growth, eaten }: `at` is when it opens
  }

  clear() {
    if (this.list.length) this.game.audio.endHole();
    this.list = [];
  }

  delay(ms) { for (const hole of this.list) hole.at += ms; }

  // Appears where nobody is close, to give everyone a chance.
  open() {
    const { game } = this;
    const margin = game.wallInner + 130;
    const spot = () => margin + Math.random() * Math.max(0, game.width - margin * 2);
    const busy = [
      ...game.players.filter(p => p.alive).map(p => ({ x: p.x + Math.cos(p.angle) * 70, y: p.y + Math.sin(p.angle) * 70, room: 230 })),
      ...(game.portals?.gates || []).map(gate => ({ ...gate, room: 150 })),
      ...this.list.map(hole => ({ ...hole, room: 300 }))
    ];
    let best = null;
    for (let attempt = 0; attempt < 60; attempt++) {
      const x = spot();
      const y = spot();
      const score = Math.min(1, ...busy.map(thing => Math.hypot(thing.x - x, thing.y - y) / thing.room));
      if (!best || score > best.score) best = { x, y, score };
      if (score >= 1) break;
    }
    this.list.push({ x: best.x, y: best.y, at: game.now + NOTICE, growth: 0, eaten: 0, linesAt: game.simNow });
    game.sfx('hole');
  }

  // Radius of the deadly middle, 0 while there is none.
  core(hole, now) {
    const left = hole.at + OPEN - now;
    if (now < hole.at || left <= 0) return 0;
    return mix(CORE, hole.growth) * Math.min(1, left / COLLAPSE);
  }

  reach(hole) { return mix(REACH, hole.growth); }

  // How fast a hole turns a curve, as a share of its own steering: positive to the
  // right. More than 1 cannot be resisted, which is only the case right at the edge.
  turn(hole, x, y, angle, now) {
    const time = now - hole.at;
    if (time < 0 || time >= OPEN + BURST) return 0;
    const dx = hole.x - x;
    const dy = hole.y - y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    const burst = time >= OPEN;
    const reach = this.reach(hole) + (burst ? BURST_REACH : 0);
    if (distance >= reach) return 0;
    const towards = Math.atan2(dy, dx) - angle + (burst ? Math.PI : 0);
    const delta = Math.atan2(Math.sin(towards), Math.cos(towards));
    if (burst) return Math.sign(delta) * Math.min(Math.abs(delta) * 4, 1.5 * (1 - distance / reach) + .25);
    const core = mix(CORE, hole.growth);
    const near = 1 - Math.max(0, distance - core) / (reach - core);
    const facing = Math.min(1, 1 + Math.cos(delta)); // whoever drives away gets away
    return Math.sign(delta) * Math.min(Math.abs(delta) * 4, 1.15 * near ** 2.2 * facing);
  }

  // One physics step.
  update() {
    const { game } = this;
    if (!this.list.length) return;
    for (const hole of this.list) {
      const time = game.now - hole.at;
      if (time >= OPEN && !hole.over) {
        hole.over = true;
        game.sfx('burst');
        for (const player of game.players) {
          if (this.grips(player) && Math.hypot(player.x - hole.x, player.y - hole.y) < this.reach(hole) + BURST_REACH) {
            game.powerups.setTimed(player, 'speedMult', BURST_PUSH / 1000);
          }
        }
      }
      const core = this.core(hole, game.now);
      if (!core) {
        hole.linesAt = game.simNow;
        continue;
      }
      const target = 1 - Math.exp(-hole.eaten / FULL);
      hole.growth += Math.min(target - hole.growth, .006); // no sudden jumps
      for (const player of game.players) {
        if (!player.alive || player.rewind || player.has('ghost') || player.switchImmuneUntil > game.now) continue;
        if (Math.hypot(player.x - hole.x, player.y - hole.y) < core + player.thickness() / 2) game.kill(player);
      }
      if (game.simNow - hole.linesAt < (game.frameTime > 21 ? LINE_STEP * 2 : LINE_STEP)) continue; // spare a slow phone
      const seconds = (game.simNow - hole.linesAt) / 1000;
      hole.linesAt = game.simNow;
      game.world.pullIn(hole.x, hole.y, core + LINE_REACH, this.linePull(hole, core, seconds), game.simNow);
      game.redrawTrails = true;
      for (const segment of game.world.removeNear(hole.x, hole.y, core - 3)) hole.eaten += segment.naturalLen;
      const { items } = game.powerups;
      game.powerups.items = items.filter(item => Math.hypot(item.x - hole.x, item.y - hole.y) > core + 16);
      hole.eaten += (items.length - game.powerups.items.length) * 150;
    }
    this.list = this.list.filter(hole => game.now < hole.at + OPEN + BURST);
  }

  // How far a point of a line moves in some seconds, by its distance from the hole.
  linePull(hole, core, seconds) {
    const begin = Math.min(1, (this.game.now - hole.at) / 800);
    const edge = core + LINE_REACH;
    return distance => {
      let speed = FAR[distance | 0] || FAR_SPEED[0];
      if (distance < edge) {
        const near = Math.min(1, (edge - distance) / LINE_REACH);
        speed += LINE_SPEED * near * Math.sqrt(near);
      }
      return begin * seconds * speed;
    };
  }

  // Guests move the lines in the same way, which looks smoother and takes far less data
  // than to send all of them again and again. Returns whether anything moved.
  pullPieces(pieces, now) {
    const seconds = Math.min(.1, (now - (this.piecesAt ?? now)) / 1000);
    const holes = this.list.filter(hole => this.core(hole, this.game.now));
    if (!holes.length) {
      this.piecesAt = now;
      return false;
    }
    if (seconds * 1000 < LINE_STEP * (this.game.frameTime > 21 ? 2 : 1) - 4) return false; // spare a slow phone
    this.piecesAt = now;
    for (const hole of holes) {
      const pull = this.linePull(hole, this.core(hole, this.game.now), seconds);
      const share = (x, y, drawn) => {
        const distance = Math.hypot(hole.x - x, hole.y - y);
        return distance > 1 ? Math.min(1, pull(distance) * gripAt(now - drawn) / distance) : 0;
      };
      for (const piece of pieces) {
        const a = share(piece.ax, piece.ay, piece.start);
        const b = share(piece.bx, piece.by, piece.end);
        piece.ax += (hole.x - piece.ax) * a;
        piece.ay += (hole.y - piece.ay) * a;
        piece.bx += (hole.x - piece.bx) * b;
        piece.by += (hole.y - piece.by) * b;
      }
    }
    return true;
  }

  // Without steering or with fixed corners there would be no way to resist.
  grips(player) {
    return player.alive && !player.rewind && !player.has('ghost') && !player.has('nosteer') && !player.cornerAngle();
  }

  pull(dt) {
    if (!this.list.length) return;
    for (const player of this.game.players) {
      if (!this.grips(player)) continue;
      for (const hole of this.list) {
        const rate = this.turn(hole, player.x, player.y, player.angle, this.game.now) * player.turnRate();
        player.angle += rate * dt;
        player.drift += rate;
      }
    }
  }

  // For the guests.
  state() {
    return this.list.map(hole => [Math.round(hole.x), Math.round(hole.y), Math.round(hole.at - this.game.now), Math.round(hole.growth * 1000)]);
  }

  apply(rows) {
    if (!rows?.length) return this.clear();
    this.list = (Array.isArray(rows) ? rows : []).filter(Array.isArray).map(([x, y, at, growth]) => ({
      x: Number(x) || 0, y: Number(y) || 0, at: this.game.now + (Number(at) || 0), growth: Math.max(0, Math.min(1, Number(growth) / 1000 || 0))
    }));
  }

  // Black with a gold ring like the border, because both are deadly. Short pieces of
  // line circle around it and fall in.
  draw(ctx) {
    const { now } = this.game;
    for (const hole of this.list) {
      const time = now - hole.at;
      const reach = this.reach(hole);
      ctx.save();
      ctx.translate(hole.x, hole.y);
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#e5c100';
      const ring = (radius, width, alpha) => {
        ctx.globalAlpha = Math.max(0, alpha);
        ctx.lineWidth = width;
        ctx.beginPath();
        ctx.arc(0, 0, Math.max(0, radius), 0, Math.PI * 2);
        ctx.stroke();
      };
      if (time >= OPEN) {
        const out = 1 - (1 - Math.min(1, (time - OPEN) / BURST)) ** 2;
        for (const lag of [0, .18, .36]) if (out > lag) ring((out - lag) * (reach + BURST_REACH), 5 - lag * 8, (1 - out) * (1 - lag));
        ctx.restore();
        continue;
      }
      if (time < 0) {
        // Rings close in on the spot where it is about to open.
        const progress = 1 + time / NOTICE;
        for (const lag of [0, .33, .66]) {
          const share = (progress * 1.5 + lag) % 1;
          ring(reach - (reach - CORE[0]) * share, 2.5, share * .8);
        }
        ring(CORE[0] * progress, 4, 1);
        ctx.restore();
        continue;
      }
      const core = this.core(hole, now);
      ring(reach, 1.5, .28);
      const glow = ctx.createRadialGradient(0, 0, core, 0, 0, core + 34);
      glow.addColorStop(0, 'rgba(229, 193, 0, .55)');
      glow.addColorStop(1, 'rgba(229, 193, 0, 0)');
      ctx.globalAlpha = 1;
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, core + 34, 0, Math.PI * 2);
      ctx.fill();
      for (let i = 0; i < 16; i++) {
        const fall = (time / 1700 + i * .618) % 1;
        const radius = core + (reach * .75 - core) * (1 - fall) ** 1.6;
        const angle = i * i * 1.7 + fall * fall * 7;
        ctx.globalAlpha = Math.min(1, fall * 2.5) * .85;
        ctx.lineWidth = 2 + fall * 2;
        ctx.beginPath();
        ctx.arc(0, 0, radius, angle, angle + 24 / radius + fall * .4);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
      ctx.fillStyle = '#000';
      ctx.beginPath();
      ctx.arc(0, 0, core, 0, Math.PI * 2);
      ctx.fill();
      ring(core - 2, 4, 1);
      ctx.restore();
    }
  }
}
