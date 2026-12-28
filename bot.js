import { slide } from './player.js';
import { areFoes } from './teams.js';

// Bots look for a route the way a good player does: try many steering sequences
// against the real trails, drop those that crash, and among the rest prefer the
// one that keeps the most room to itself. Personality only shifts the taste
// between routes that survive.

const BLAST = 130 + 14;        // px to keep away from an exploding bomb
const FINE = 4;                 // px per cell of the clearance map
const COARSE = 16;              // px per cell of the territory map
const REPLAN = .15;             // seconds
const SIM_STEP = .05;
const HOLDS = [.15, .2, .3, .4, .5, .6, .8, 1]; // seconds per steering decision, nearest first
const HORIZON = HOLDS.reduce((a, b) => a + b, 0);
const WIDTH = 12;               // routes kept after each decision
const TO_LAND = 220;            // what a second of way to the next island costs in a flood
const FINALISTS = 6;            // routes whose territory is worked out, the costly part

// How much each power-up is worth collecting.
const ITEM_VALUE = {
  'speed-self': .3, 'slow-self': .8, skinny: .8, erase: 1, ghost: 1.1, 'sharp-self': .4, 'diagonal-self': .4, 'eraser-self': 1.2,
  'magnet-self': 1.2, 'attract-self': 1, 'wall-self': .8, 'speed-enemies': .8, 'slow-enemies': .5, 'fat-enemies': 1, 'reverse-enemies': 1,
  'sharp-enemies': .8, 'diagonal-enemies': .8, 'no-steer-enemies': 1.4, 'spawn-more': .6, 'wall-pass': .4, switch: .3, 'time-travel': .7, portals: .5, bomb: .5, 'black-hole': .4, earthquake: .3, shrink: .3, carousel: .3, blackout: .3, bounty: .4, random: .6
};

const wrapAngle = angle => Math.atan2(Math.sin(angle), Math.cos(angle));

export class BotBrain {
  constructor(game) {
    this.game = game;
    this.states = new Map();
    this.fineSize = Math.ceil(game.width / FINE);
    this.fineStride = this.fineSize + 2;
    this.seeds = new Float32Array(this.fineStride ** 2);              // only the cells that lines run through
    this.clearance = new Float32Array(this.fineStride ** 2).fill(999); // distance of every cell to the nearest line
    this.mapAt = -Infinity;
    this.allAt = -Infinity;     // when it last looked at every line
    this.size = Math.ceil(game.width / COARSE);
    this.stride = this.size + 2; // a closed cell all around saves checks at the borders
    this.open = new Uint8Array(this.stride ** 2);
    this.seenOpen = new Uint8Array(this.stride ** 2); // the same as far as a bot can see in the dark
    this.view = this.open;      // the one that counts for the bot that is planning
    this.enemyTime = new Float32Array(this.stride ** 2);
    this.ownTime = new Float32Array(this.stride ** 2);
    this.passTime = new Float32Array(this.stride ** 2);
    this.queue = new Int32Array(this.stride ** 2);
    this.plannedAt = 0;         // frame of the latest plan
  }

  // Sets leftPressed / rightPressed of a bot for one physics step.
  steer(player, dt) {
    const now = this.game.simNow;
    let state = this.states.get(player.id);
    if (!state || state.round !== player.resetTick) {
      state = { round: player.resetTick, replanIn: 0, plan: null, time: 0 };
      this.states.set(player.id, state);
    }
    state.replanIn -= dt;
    state.time += dt;
    // One plan per frame at most: on a phone, several would make the picture stutter.
    if (state.replanIn <= 0 && this.plannedAt !== this.game.now) {
      this.plannedAt = this.game.now;
      state.replanIn = this.game.frameTime > 21 || this.game.forward > 1 ? REPLAN * 1.7 : REPLAN; // spare a phone that cannot keep up
      state.replanIn *= 1 + 1.5 * this.game.special.trouble; // what makes a round hard troubles bots as well
      this.refreshMap(now);
      state.plan = this.plan(player, state, now);
      state.time = 0;
    }
    let turn = state.plan ? this.actionAt(state.plan, state.time - .1 * this.game.special.trouble) : 0;
    if (state.plan && player.cornerAngle()) {
      // Every press turns by the whole corner at once, so press once per decision.
      const decision = this.decisionAt(state.plan, state.time);
      if (decision.index === 0 && state.plan.sharpDone) turn = 0;
      if (decision.index === 0 && turn) state.plan.sharpDone = state.time > dt * 2;
    }
    if (player.has('reverse')) turn = -turn;
    player.leftPressed = turn < 0;
    player.rightPressed = turn > 0;
  }

  decisionAt(plan, time) {
    let end = 0;
    for (let index = 0; index < plan.turns.length; index++) {
      end += plan.holds[index];
      if (time < end) return { index, turn: plan.turns[index] };
    }
    return { index: plan.turns.length, turn: 0 };
  }

  actionAt(plan, time) { return this.decisionAt(plan, time).turn; }

  // Distance from every map cell to the nearest trail, shared by all bots.
  refreshMap(now) {
    if (now - this.mapAt < 45 && now >= this.mapAt) return;
    this.mapAt = now;
    const { world } = this.game;
    // While a black hole moves all lines, or some slide on ice, looking at all of them every time would be too
    // much work. They hardly get anywhere in between.
    if (world.changed && (!(this.game.holes.list.length || this.game.sliding.lines.length) || now - this.allAt > 150 || now < this.allAt)) {
      this.allAt = now;
      this.seeds.fill(999);
      for (const bucket of world.grid.values()) this.sow(bucket);
      world.changed = false;
    } else {
      this.sow(world.added);
    }
    world.added = [];

    // Spread the distances from cell to cell, once down and once up. The map has a
    // rim of far away cells, so that nothing has to be checked at its edges.
    const map = this.clearance;
    map.set(this.seeds);
    const { fineSize: n, fineStride: stride } = this;
    const { fround } = Math;
    const diagonal = FINE * Math.SQRT2;
    for (let y = 1; y <= n; y++) {
      let at = y * stride + 1;
      let before = map[at - 1];
      let a = map[at - stride - 1];
      let b = map[at - stride];
      for (const end = at + n; at < end; at++) {
        const c = map[at - stride + 1];
        let d = map[at];
        if (before + FINE < d) d = before + FINE;
        if (b + FINE < d) d = b + FINE;
        if (a + diagonal < d) d = a + diagonal;
        if (c + diagonal < d) d = c + diagonal;
        map[at] = before = fround(d);
        a = b;
        b = c;
      }
    }
    for (let y = n; y >= 1; y--) {
      let at = y * stride + n;
      let before = map[at + 1];
      let a = map[at + stride + 1];
      let b = map[at + stride];
      for (const end = at - n; at > end; at--) {
        const c = map[at + stride - 1];
        let d = map[at];
        if (before + FINE < d) d = before + FINE;
        if (b + FINE < d) d = b + FINE;
        if (a + diagonal < d) d = a + diagonal;
        if (c + diagonal < d) d = c + diagonal;
        map[at] = before = fround(d);
        a = b;
        b = c;
      }
    }
    // Cells of the territory map that a head fits through.
    const wall = this.game.wallInner;
    for (let y = 0; y < this.size; y++) {
      for (let x = 0, at = (y + 1) * this.stride + 1; x < this.size; x++, at++) {
        const px = (x + .5) * COARSE;
        const py = (y + .5) * COARSE;
        const edge = Math.min(px, py, this.game.width - px, this.game.height - py) - wall;
        this.open[at] = edge > 5 && this.clearanceAt(px, py) > 6 ? 1 : 0;
      }
    }
  }

  // Notes how close lines are to the middle of their own cell.
  sow(segments) {
    const { seeds, fineSize: n, fineStride: stride } = this;
    for (const s of segments) {
      const cx = (s.ax + s.bx) / 2;
      const cy = (s.ay + s.by) / 2;
      const gx = cx / FINE | 0;
      const gy = cy / FINE | 0;
      if (gx < 0 || gy < 0 || gx >= n || gy >= n) continue;
      const dx = cx - (gx + .5) * FINE;
      const dy = cy - (gy + .5) * FINE;
      const d = Math.sqrt(dx * dx + dy * dy) - s.radius;
      const at = (gy + 1) * stride + gx + 1;
      if (d < seeds[at]) seeds[at] = d;
    }
  }

  // In the dark a bot knows only the lines within its own light, like everyone else.
  // What lies beyond counts as free; the walls stay visible, as they do on the screen.
  lookAround(self) {
    this.view = this.open;
    if (self.sight === Infinity) return;
    this.view = this.seenOpen;
    const wall = this.game.wallInner;
    for (let y = 0; y < this.size; y++) {
      for (let x = 0, at = (y + 1) * this.stride + 1; x < this.size; x++, at++) {
        const px = (x + .5) * COARSE;
        const py = (y + .5) * COARSE;
        const edge = Math.min(px, py, this.game.width - px, this.game.height - py) - wall;
        this.view[at] = self.sees(px, py) ? this.open[at] : edge > 5 ? 1 : 0;
      }
    }
  }

  clearanceAt(x, y) {
    const gx = Math.max(0, Math.min(this.fineSize - 1, x / FINE | 0));
    const gy = Math.max(0, Math.min(this.fineSize - 1, y / FINE | 0));
    return this.clearance[(gy + 1) * this.fineStride + gx + 1];
  }

  plan(player, state, now) {
    const { game } = this;
    const traits = player.personality || {};
    const left = key => Math.max(0, ((player.status[key] || 0) - now) / 1000); // seconds an effect still lasts
    const sight = game.special.sight;
    const eyes = { x: player.x, y: player.y };
    const self = {
      player, now, sight,
      sees: (x, y) => sight === Infinity || Math.hypot(x - eyes.x, y - eyes.y) < sight,
      noSteer: left('nosteer'), sharp: Math.max(left('sharp'), left('diagonal')), corner: player.cornerAngle(), fast: left('speedMult'), slow: left('slowMult'),
      fat: left('thicknessMult'), slim: left('slim'),
      // Effects that make trails or walls harmless; stop relying on them a little early.
      throughTrails: Math.max(left('ghost'), left('eraser'), left('magnet')) - .15,
      throughWalls: Math.max(left('ghost'), left('wallpass'), (game.wallPassUntil - now) / 1000) - .15
    };
    self.throughTrails = Math.max(self.throughTrails, left('ghost') - .05);
    // While someone's line is magnetic, keep well away from lines.
    self.lured = game.players.some(p => areFoes(p, player) && p.alive && p.has('attract'));
    const { flood } = game.special;
    const threats = new Map(); // the same for every route
    self.threatsAt = t => {
      const step = Math.round(t / SIM_STEP);
      if (!threats.has(step)) threats.set(step, self.kraken.threats(t).filter(threat => self.sees(threat.x, threat.y)));
      return threats.get(step);
    };
    self.flood = flood.active && flood.wave ? flood : null;
    self.kraken = game.special.kraken.active && game.special.kraken.tentacles.length ? game.special.kraken : null;
    this.lookAround(self);
    self.holes = game.holes.list.filter(hole => self.sees(hole.x, hole.y));
    self.gripped = self.holes.length > 0 && game.holes.grips(player);
    self.bombs = game.bombs.filter(bomb => self.sees(bomb.x, bomb.y)).map(bomb => ({ x: bomb.x, y: bomb.y, t: (bomb.at - now) / 1000 }));
    const others = game.players.filter(p => p !== player && p.alive && self.sees(p.x, p.y));
    const enemies = others.map(p => this.predictEnemy(p)); // whom I must not hit
    const rivals = enemies.filter((_, i) => areFoes(others[i], player)); // whose room I want
    const items = this.wantedItems(player, traits.powerups ?? .5).filter(item => self.sees(item.x, item.y));

    const start = {
      x: player.x, y: player.y, angle: player.angle, slip: player.slip, air: game.special.flood.airOf(player), sea: 0, t: 0, turns: [], holds: [], path: [],
      clear: 0, steps: 0, item: 0, taken: null, tight: 0, safeUntil: (player.switchImmuneUntil - now) / 1000
    };
    const carried = this.continuePlan(state, start, self, enemies, items);
    let routes = [start];
    let longest = start;
    for (let depth = 0; depth < HOLDS.length; depth++) {
      const next = [];
      for (const route of routes) {
        for (const turn of depth === 0 && self.noSteer > HOLDS[0] ? [0] : [0, -1, 1]) {
          const child = this.extend(route, turn, HOLDS[depth], self, enemies, items);
          if (child.dead) {
            if (child.t > longest.t) longest = child;
          } else {
            next.push(child);
          }
        }
      }
      if (!next.length) break;
      routes = this.select(next, state);
      longest = routes[0];
    }
    // The rest of the previous plan is always worth a look: decisions there do not
    // line up with the ones tried above, which matters in narrow places.
    if (longest.t < HORIZON - .01) {
      const safe = carried.filter(route => !route.dead);
      if (!safe.length) return this.asPlan(carried.reduce((a, b) => (b.t > a.t + .1 ? b : a), longest));
      routes = safe;
    } else {
      routes.push(...carried.filter(route => !route.dead));
    }

    // Territory: how much of the arena can I reach before anyone else?
    const aggression = traits.aggression ?? .5;
    const baseEnemy = rivals.length ? this.spread(this.enemyTime, rivals, null) : null;
    let best = null;
    for (const route of routes) {
      route.score = this.preference(route, state) + route.item * 260;
      // Taste, only strong enough to decide between similar routes: loops or straight lines.
      const curved = route.turns.reduce((sum, turn, i) => sum + (turn ? route.holds[i] : 0), 0) / HORIZON;
      route.score += curved * ((traits.creativity ?? .5) - (traits.unpredictability ?? .5)) * 25;
    }
    for (const route of this.finalists(routes)) {
      let { score } = route;
      for (const at of route.cells = this.cellsOf(route)) this.passTime[at.cell] = Math.min(this.passTime[at.cell] || Infinity, at.t);
      let enemyRoom = 0;
      if (baseEnemy) {
        // My new trail stands in the others' way as well.
        enemyRoom = this.spread(this.enemyTime, rivals, this.passTime).room;
      }
      const own = this.spread(this.ownTime, [{ x: route.x, y: route.y, speed: this.speedAt(self, route.t), t: route.t }], this.passTime, true, baseEnemy && this.enemyTime);
      for (const at of route.cells) this.passTime[at.cell] = 0;
      score += Math.min(own.room, 900) * .5 + Math.sqrt(own.room) * 14;
      if (baseEnemy) score += own.first * (.35 + aggression * .3) - enemyRoom * (.05 + aggression * .25);
      if (own.room < 40 && self.throughTrails < route.t) score -= (40 - own.room) * 25; // dead end
      score += this.itemPull(route, items);
      if (!best || score > best.score) best = { route, score };
    }
    return this.asPlan(best.route);
  }

  // The best route for every way to begin, then the best of the rest.
  finalists(routes) {
    routes.sort((a, b) => b.score - a.score);
    const chosen = [-1, 0, 1].map(turn => routes.find(route => route.turns[0] === turn)).filter(Boolean);
    for (const route of routes) {
      if (chosen.length >= FINALISTS) break;
      if (!chosen.includes(route)) chosen.push(route);
    }
    return chosen;
  }

  continuePlan(state, start, self, enemies, items) {
    if (!state.plan) return [];
    let route = start;
    let end = 0;
    for (let i = 0; i < state.plan.turns.length && !route.dead; i++) {
      end += state.plan.holds[i];
      const hold = Math.round((end - Math.max(state.time, end - state.plan.holds[i])) / SIM_STEP) * SIM_STEP;
      if (hold > 0) route = this.extend(route, state.plan.turns[i], hold, self, enemies, items);
    }
    const rest = Math.round((HORIZON - route.t) / SIM_STEP) * SIM_STEP;
    if (route.dead || rest <= 0) return [route];
    return [0, -1, 1].map(turn => this.extend(route, turn, rest, self, enemies, items));
  }

  asPlan(route) {
    return { turns: route.turns.length ? route.turns : [0], holds: route.holds.length ? route.holds : [1], sharpDone: false };
  }

  speedAt(self, t) {
    let speed = self.player.baseSpeed;
    if (self.fast > t) speed *= 2;
    if (self.slow > t) speed *= .5;
    speed *= self.player.pace;
    return speed;
  }

  // Drives one more decision. Uses the same rules as the game itself.
  extend(route, turn, hold, self, enemies, items) {
    const { game } = this;
    const { ice } = self.player;
    const child = {
      x: route.x, y: route.y, angle: route.angle, slip: route.slip, air: route.air, sea: 0, t: route.t, turns: [...route.turns, turn], holds: [...route.holds, hold],
      path: route.path.slice(), clear: route.clear, steps: route.steps, item: route.item, taken: route.taken, tight: route.tight, safeUntil: route.safeUntil, dead: false
    };
    if (turn && self.sharp > route.t && self.noSteer <= route.t) child.angle += turn * self.corner;
    const immune = game.world.immuneMs / 1000;
    const bendRate = self.player.baseTurn * Math.sqrt(self.player.pace) * SIM_STEP / 2;
    // The longest way between two points of a path, or 0 when it can jump.
    const stride = self.throughWalls > 0 || game.portals ? 0 : self.player.baseSpeed * self.player.pace * 2 * SIM_STEP + .1;
    const steps = Math.round(hold / SIM_STEP);
    const threats = self.kraken && Array.from({ length: steps }, (_, i) => self.threatsAt(route.t + (i + 1) * SIM_STEP));
    for (let i = 0; i < steps; i++) {
      const t = child.t += SIM_STEP;
      const speed = this.speedAt(self, t);
      // Half of the turn before and half after moving follows the real arc closely.
      const bend = self.sharp <= t && self.noSteer <= t ? turn * bendRate * (self.fast > t && !ice ? 1.2 : 1) : 0;
      if (ice) slide(child, bend, SIM_STEP / 2, ice);
      else child.angle += bend;
      if (self.gripped) for (const hole of self.holes) child.angle += game.holes.turn(hole, child.x, child.y, child.angle, self.now + t * 1000) * bendRate * 2;
      let x = child.x + Math.cos(child.angle) * speed * SIM_STEP;
      let y = child.y + Math.sin(child.angle) * speed * SIM_STEP;
      if (ice) slide(child, bend, SIM_STEP / 2, ice);
      else child.angle += bend;
      const seen = self.sees(x, y);
      const exit = seen && game.portalExit(x, y, child.angle, self.now + t * 1000);
      if (exit) {
        child.x = exit.x;
        child.y = exit.y;
        child.safeUntil = t + .2;
        child.path.push({ ...exit, t });
        child.steps++;
        continue;
      }
      let radius = self.player.baseRadius;
      if (self.fat > t) radius *= 2;
      if (self.slim > t) radius *= .5;
      const edge = Math.min(x, y, game.width - x, game.height - y) - game.wallInner - radius - game.special.wallSpeed * t; // walls that close in
      if (self.throughWalls > t) {
        x = game.wrap(x);
        y = game.wrap(y);
      } else if (edge < 1) {
        child.dead = true;
        return child;
      }
      let gap = Math.min(60, self.throughWalls > t ? 60 : edge);
      if (self.throughTrails <= t && child.safeUntil <= t) {
        const clear = seen ? this.clearanceAt(x, y) - radius : 60;
        if (clear < 9 && game.world.collides(self.player, x, y, radius + 1, self.now + t * 1000)) child.dead = true;
        if (clear < gap) gap = Math.max(0, clear);
        // My own line from this very route.
        if (this.meets(child.path, x, y, radius * 2 + 1, t - immune, stride)) child.dead = true;
        for (const enemy of enemies) {
          if (child.dead) break;
          child.dead = this.meets(enemy.path, x, y, radius + enemy.radius + 3, t + .1, enemy.speed * SIM_STEP + .1);
        }
        if (child.dead) return child;
      }
      for (const bomb of self.bombs) {
        if (Math.abs(bomb.t - t) <= SIM_STEP && Math.hypot(bomb.x - x, bomb.y - y) < BLAST) {
          child.dead = true;
          return child;
        }
      }
      for (const hole of self.holes) {
        const core = game.holes.core(hole, self.now + t * 1000);
        if (!core) continue;
        const distance = Math.hypot(hole.x - x, hole.y - y) - core - radius;
        if (distance < 8 + t * 4) { // it may still grow
          child.dead = true;
          return child;
        }
        if (distance < 70) child.tight += (70 - distance) / 35 / (1 + t);
      }
      if (self.kraken) {
        for (const { x: hx, y: hy, tx, ty, reach } of threats[i]) {
          if (Math.hypot(hx - x, hy - y) > 230) continue;
          const near = Math.hypot(tx - x, ty - y);
          if (near < reach) child.tight += (1 - near / reach) * 5 / (1 + t);
        }
      }
      if (self.flood) {
        child.air = self.flood.breathe(child.air, x, y, self.now + t * 1000, SIM_STEP);
        if (child.air < .08) {
          child.dead = true;
          return child;
        }
      }
      child.x = x;
      child.y = y;
      child.path.push({ x, y, t });
      child.clear += Math.min(gap, 40);
      if (gap < 7) child.tight += (7 - gap) / (1 + t);
      if (self.lured && gap < 55) child.tight += (55 - gap) / 55 / (1 + t);
      child.steps++;
      for (const item of items) {
        if (child.taken?.includes(item)) continue;
        if (Math.hypot(item.x - x, item.y - y) < radius + 22) {
          child.taken = [...(child.taken || []), item];
          child.item += item.value * (1 - t * .15);
        }
      }
    }
    if (self.flood) child.sea = self.flood.wayToLand(child.x, child.y, self.now + child.t * 1000);
    return child;
  }

  // Whether a path came closer than `reach` to (x, y) up to a moment. Its points are at
  // most `stride` apart, so far away ones allow to skip those that cannot be close yet.
  meets(path, x, y, reach, until, stride) {
    for (let i = 0; i < path.length && path[i].t <= until;) {
      const dx = path[i].x - x;
      const dy = path[i].y - y;
      const square = dx * dx + dy * dy;
      if (square < reach * reach) return true;
      i += stride ? Math.max(1, Math.floor((Math.sqrt(square) - reach) / stride)) : 1;
    }
    return false;
  }

  preference(route, state) {
    let score = route.clear / Math.max(1, route.steps) * 6 - route.tight * 9 - route.sea * TO_LAND;
    // Stay with the current decision unless something better comes up: no wobbling.
    if (state.plan && this.actionAt(state.plan, state.time) === route.turns[0]) score += 14;
    let changes = 0;
    for (let i = 1; i < route.turns.length; i++) if (route.turns[i] !== route.turns[i - 1]) changes++;
    return score - changes * 3;
  }

  // Keeps the best routes, but not several that end up in the same place.
  select(routes, state) {
    for (const route of routes) route.rank = this.preference(route, state) + route.item * 120;
    routes.sort((a, b) => b.rank - a.rank);
    const seen = new Set();
    const kept = [];
    for (const route of routes) {
      const key = `${route.x / 28 | 0},${route.y / 28 | 0},${Math.round(wrapAngle(route.angle) * 1.6)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      kept.push(route);
      if (kept.length >= WIDTH) break;
    }
    return kept;
  }

  // An opponent most likely finishes the turn it is in and then drives on.
  predictEnemy(enemy) {
    const { game } = this;
    const turn = (enemy.rightPressed ? 1 : 0) - (enemy.leftPressed ? 1 : 0);
    const steering = enemy.has('nosteer') || enemy.cornerAngle() ? 0 : enemy.has('reverse') ? -turn : turn;
    let { x, y } = enemy;
    const way = { angle: enemy.angle, slip: enemy.slip };
    const path = [{ x, y, t: 0 }];
    for (let t = SIM_STEP; t <= .9; t += SIM_STEP) {
      const bend = t < .3 ? steering * enemy.turnRate() * SIM_STEP : 0;
      if (enemy.ice) slide(way, bend, SIM_STEP, enemy.ice);
      else way.angle += bend;
      x += Math.cos(way.angle) * enemy.speed() * SIM_STEP;
      y += Math.sin(way.angle) * enemy.speed() * SIM_STEP;
      if (!game.pointInsideArena(x, y)) break;
      path.push({ x, y, t });
    }
    return { x: enemy.x, y: enemy.y, t: 0, speed: enemy.speed(), radius: enemy.thickness() / 2, path };
  }

  wantedItems(player, greed) {
    return this.game.powerups.items
      .map(item => ({ x: item.x, y: item.y, value: (ITEM_VALUE[item.type.id] ?? .5) * (.45 + greed * .8) }))
      .filter(item => Math.hypot(item.x - player.x, item.y - player.y) < 650);
  }

  // Draws routes towards items that I would reach before the others.
  itemPull(route, items) {
    let pull = 0;
    for (const item of items) {
      if (route.taken?.includes(item)) continue;
      const at = this.cellOf(item.x, item.y);
      const own = this.ownTime[at];
      if (own === Infinity || own > this.enemyTime[at] + .3) continue;
      const facing = Math.cos(wrapAngle(Math.atan2(item.y - route.y, item.x - route.x) - route.angle));
      pull = Math.max(pull, item.value * 130 * (1 + facing * .35) / (1 + (own - route.t) * .7));
    }
    return pull;
  }

  cellOf(x, y) {
    const cx = Math.max(0, Math.min(this.size - 1, x / COARSE | 0));
    const cy = Math.max(0, Math.min(this.size - 1, y / COARSE | 0));
    return (cy + 1) * this.stride + cx + 1;
  }

  cellsOf(route) {
    const cells = [];
    const end = this.cellOf(route.x, route.y);
    for (const point of route.path) {
      const cell = this.cellOf(point.x, point.y);
      if (cell !== end && cells[cells.length - 1]?.cell !== cell) cells.push({ cell, t: point.t });
    }
    return cells;
  }

  // Flood fill: fills `times` with the arrival time per cell. Cells in `passed`
  // are closed from that time on. Returns the reachable room and, compared with
  // `rivals`, how many cells are reached first.
  spread(times, sources, passed, mine = false, rivals = null) {
    const { stride, view: open, queue } = this;
    const sides = [-1, 1, -stride, stride];
    times.fill(Infinity);
    let head = 0;
    let tail = 0;
    let room = 0;
    let first = 0;
    let pace = 0;
    for (const source of sources) {
      const cell = this.cellOf(source.x, source.y);
      pace += COARSE / source.speed / sources.length;
      if (times[cell] === Infinity) queue[tail++] = cell;
      times[cell] = Math.min(times[cell], source.t);
    }
    while (head < tail) {
      const cell = queue[head++];
      const t = times[cell] + pace;
      room++;
      if (rivals && times[cell] < rivals[cell]) first++;
      for (let side = 0; side < 4; side++) {
        const next = cell + sides[side];
        if (!open[next] || times[next] !== Infinity) continue;
        if (passed && passed[next] && (mine || t > passed[next])) continue;
        times[next] = t;
        queue[tail++] = next;
      }
    }
    return { room, first };
  }
}
