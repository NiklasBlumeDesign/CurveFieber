// The sea monster: dark shadows show where its tentacles are about to come up. A tentacle
// reaches for whoever is nearest, so it can be lured to someone else. Whoever it grabs is
// dragged under, unless they tear loose by steering left and right in turn, fast enough.
// The host moves the tentacles; guests learn about them with `state()`.

const FIRST = 3500;       // ms into the round until the first shadow
const PAUSE = 5200;       // ms from one attack to the next, less every time
const FASTER = 350;
const SHORTEST = 3200;
const MOST = 3;           // tentacles in one attack
const SHADOW = 1700;      // ms a shadow is seen before the tentacle comes up
const EMERGE = 350;       // ms until it is fully out and can grab
const STAY = 5500;        // ms it hunts
const LEAVE = 500;        // ms it takes to go down again
const REACH = 205;        // px from where it comes up
const CREEP = 70;         // px per second, most of the time
const LUNGE = 250;        // px per second, for the last part of every beat
const BEAT = 1200;        // ms
const LUNGE_FROM = .7;    // share of a beat
const GRIP = 13;          // px between its tip and the edge of a head to grab it
const DRAG = 2600;        // ms from being grabbed to being gone
const WRIGGLES = 8;       // changes of steering to get loose
const FREE = 700;         // ms nothing can happen to whoever got loose

export class Kraken {
  constructor(game) {
    this.game = game;
    this.reset();
  }

  reset() {
    this.tentacles = [];    // { id, x, y, at, tx, ty, held, left }, see surface()
    this.count = 0;
    this.nextAt = null;
    this.made = 0;
    this.known = new Map(); // what this device already played, by tentacle
    for (const player of this.game.players || []) player.held = null;
  }

  get active() { return !!this.game.special.type?.kraken; }

  // One physics step on the host.
  update(dt) {
    const { game } = this;
    if (!this.active || game.special.phase !== 'on') return;
    const { now } = game;
    this.nextAt ??= game.startAt + FIRST;
    if (now >= this.nextAt) {
      this.attack();
      this.nextAt = now + Math.max(SHORTEST, PAUSE - this.count++ * FASTER);
    }
    for (const tentacle of this.tentacles) {
      if (tentacle.held) this.drag(tentacle);
      else if (!tentacle.left) this.hunt(tentacle, dt);
    }
    this.tentacles = this.tentacles.filter(tentacle => !tentacle.left || now - tentacle.left < LEAVE);
  }

  attack() {
    const { game } = this;
    const alive = game.players.filter(player => player.alive);
    const number = Math.min(MOST, Math.ceil(alive.length / 2) + (this.count > 2 ? 1 : 0));
    const lo = game.wallInner + 45;
    const inside = value => Math.max(lo, Math.min(game.width - lo, value));
    const targets = [...alive].sort(() => Math.random() - .5);
    for (let i = 0; i < number; i++) {
      const target = targets[i % targets.length];
      let best = null;
      // Mostly ahead of someone, but never right below anyone's head.
      for (let attempt = 0; attempt < 24; attempt++) {
        const angle = target.angle + (Math.random() - .5) * 3.6;
        const distance = 210 + Math.random() * 130;
        const place = { x: Math.round(inside(target.x + Math.cos(angle) * distance)), y: Math.round(inside(target.y + Math.sin(angle) * distance)) };
        const room = Math.min(150, ...alive.map(player => Math.hypot(player.x - place.x, player.y - place.y)),
          ...this.tentacles.map(other => Math.hypot(other.x - place.x, other.y - place.y) * .6));
        if (!best || room > best.room + 15) best = { place, room };
      }
      const { x, y } = best.place;
      this.tentacles.push({ id: ++this.made % 1000, x, y, at: game.now, tx: x, ty: y, held: null, left: 0 });
    }
  }

  // The tip follows whoever is nearest, slowly, and again and again with a quick lunge.
  hunt(tentacle, dt) {
    const { game } = this;
    const out = game.now - tentacle.at - SHADOW;
    if (out < 0) return;
    if (out > STAY) {
      tentacle.left = game.now;
      return;
    }
    let prey = null;
    let nearest = REACH + 90;
    for (const player of game.players) {
      if (!player.alive || player.held || player.rewind || player.has('ghost') || player.switchImmuneUntil > game.now) continue;
      if (Math.hypot(player.x - tentacle.x, player.y - tentacle.y) > REACH + 90) continue;
      const distance = Math.hypot(player.x - tentacle.tx, player.y - tentacle.ty);
      if (distance < nearest || !prey) [prey, nearest] = [player, distance];
    }
    // Without prey it feels around near its hole.
    const goal = prey || { x: tentacle.x + Math.cos(out / 600) * 80, y: tentacle.y + Math.sin(out / 600) * 80 };
    const dx = goal.x - tentacle.tx;
    const dy = goal.y - tentacle.ty;
    const way = Math.hypot(dx, dy);
    // It shoots up towards its prey at first, but stops short of it.
    const step = out < EMERGE ? Math.max(0, Math.min(way - 50, LUNGE * 1.3 * dt)) : Math.min(way, (lunging(out) && prey ? LUNGE : CREEP) * dt);
    if (way > .01) {
      tentacle.tx += dx / way * step;
      tentacle.ty += dy / way * step;
    }
    const length = Math.hypot(tentacle.tx - tentacle.x, tentacle.ty - tentacle.y);
    if (length > REACH) {
      tentacle.tx = tentacle.x + (tentacle.tx - tentacle.x) / length * REACH;
      tentacle.ty = tentacle.y + (tentacle.ty - tentacle.y) / length * REACH;
    }
    if (prey && out > EMERGE && Math.hypot(prey.x - tentacle.tx, prey.y - tentacle.ty) < prey.thickness() / 2 + GRIP) this.grab(tentacle, prey);
  }

  grab(tentacle, player) {
    const { now } = this.game;
    tentacle.held = player;
    player.held = {
      tentacle, since: now, x: player.x, y: player.y, wriggles: 0,
      side: (player.rightPressed ? 1 : 0) - (player.leftPressed ? 1 : 0), // what is pressed already does not count
      pace: 2.4 + Math.random() * 2.6, nextAt: now + 250 // how fast a bot wriggles
    };
    player.gapRemaining = 0;
    player.stopRewind();
  }

  // One step under water. No line is drawn, and lines do no harm meanwhile.
  drag(tentacle) {
    const { game } = this;
    const { now } = game;
    const player = tentacle.held;
    const { held } = player;
    if (!player.alive || !held) {
      this.letGo(tentacle);
      return;
    }
    const steer = player.bot ? this.botSteer(player) : player.remote ? game.net.steerFor(player) : game.localSteer(player);
    player.leftPressed = steer.left;
    player.rightPressed = steer.right;
    const side = (steer.right ? 1 : 0) - (steer.left ? 1 : 0);
    if (side && side !== held.side) held.wriggles++;
    if (side) held.side = side;
    player.status.held = now + 150; // tells online guests not to move it on by themselves
    const progress = Math.min(1, (now - held.since) / DRAG);
    player.x = held.x + (tentacle.x - held.x) * progress;
    player.y = held.y + (tentacle.y - held.y) * progress;
    tentacle.tx = player.x;
    tentacle.ty = player.y;
    if (held.wriggles >= WRIGGLES) {
      this.letGo(tentacle);
      player.angle = this.wayOut(player, tentacle);
      player.slip = 0;
      player.switchImmuneUntil = now + FREE;
      game.flash(player.x, player.y, player.color, 60);
    } else if (progress === 1) {
      this.letGo(tentacle);
      game.flash(player.x, player.y, '#b46bff', 80);
      game.kill(player);
    }
  }

  // Lets go, if it holds someone, and goes down.
  letGo(tentacle) {
    if (tentacle.held) {
      delete tentacle.held.status.held;
      tentacle.held.held = null;
      this.game.bots.states.delete(tentacle.held.id); // its plan was for another place
      tentacle.held = null;
    }
    tentacle.left ||= this.game.now;
  }

  letAllGo() { for (const tentacle of this.tentacles) if (tentacle.held) this.letGo(tentacle); }

  // Away from the hole, where most room is.
  wayOut(player, tentacle) {
    const { game } = this;
    const away = Math.atan2(player.y - tentacle.y, player.x - tentacle.x);
    let best = { angle: away, room: -Infinity };
    for (let i = -8; i < 8; i++) {
      const angle = away + i / 8 * Math.PI;
      let free = 0;
      while (free < 260) {
        const x = player.x + Math.cos(angle) * (free + 10);
        const y = player.y + Math.sin(angle) * (free + 10);
        if (!game.pointInsideArena(x, y, 10) || free > 70 && game.world.collides(player, x, y, 8)) break;
        free += 10;
      }
      const room = free + Math.cos(angle - away) * 60;
      if (room > best.room) best = { angle, room };
    }
    return best.angle;
  }

  botSteer(player) {
    const { held } = player;
    const { now } = this.game;
    if (now >= held.nextAt) {
      held.nextAt = now + 1000 / held.pace * (.7 + Math.random() * .6);
      held.press = held.press === 1 ? -1 : 1;
    }
    return { left: held.press === -1, right: held.press === 1 };
  }

  // What bots keep away from: { x, y, reach } at a moment `t` seconds from now.
  threats(t) {
    const at = this.game.now + t * 1000;
    const list = [];
    for (const { x, y, tx, ty, at: since, held, left } of this.tentacles) {
      const out = at - since - SHADOW;
      if (held || left || out < -200 || out > STAY) continue;
      // The tip gets about this far until then, but not beyond its reach.
      list.push({ x, y, tx, ty, reach: Math.min(100, 34 + 95 * Math.min(t, Math.max(0, out / 1000) + .2)) });
    }
    return list;
  }

  delay(ms) {
    if (this.nextAt !== null) this.nextAt += ms;
    for (const tentacle of this.tentacles) tentacle.at += ms;
  }

  // Per tentacle: number, hole, age, tip, whom it holds or -1, how loose that one is and how
  // far under in percent, ms since it began to leave or -1.
  state() {
    if (!this.active || !this.tentacles.length) return 0;
    const { now, players } = this.game;
    return this.tentacles.map(({ id, x, y, at, tx, ty, held, left }) => [id, x, y, Math.round(now - at), Math.round(tx), Math.round(ty),
      held ? players.indexOf(held) : -1, held ? Math.round(held.held.wriggles / WRIGGLES * 100) : 0,
      held ? Math.round((now - held.held.since) / DRAG * 100) : 0, left ? Math.round(now - left) : -1]);
  }

  apply(state, at) {
    const { players } = this.game;
    for (const player of players) player.held = null;
    const before = new Map(this.tentacles.map(tentacle => [tentacle.id, tentacle]));
    this.tentacles = (Array.isArray(state) ? state : []).filter(Array.isArray).slice(0, 12).map(entry => {
      const [id, x, y, age, tx, ty, holds, loose, under, leaving] = entry.map(value => Number(value) || 0);
      const known = before.get(id);
      const held = holds >= 0 ? players[holds] || null : null;
      if (held) held.held = { wriggles: loose / 100 * WRIGGLES, under: under / 100 };
      return { id, x, y, at: known && Math.abs(known.at - (at - age)) < 250 ? known.at : at - age, tx, ty, held, left: leaving >= 0 ? at - leaving : 0,
        sx: known?.sx, sy: known?.sy, seenAt: known?.seenAt };
    });
  }

  // Sounds, once per picture on every device.
  frame() {
    if (!this.active) return;
    const { game } = this;
    const sound = game.ui.soundEnabled;
    for (const { id, at, held } of this.tentacles) {
      const known = this.known.get(id) || { stage: 0, held: null };
      const stage = game.now - at >= SHADOW ? 2 : 1;
      if (stage > known.stage && sound) stage === 1 ? game.audio.rumble(1.2, .25) : game.audio.splash();
      if (held && !known.held) {
        if (sound) game.audio.grab();
        if (!held.bot && !held.remote) game.buzz();
      } else if (!held && known.held?.alive && sound) game.audio.loose();
      this.known.set(id, { stage, held });
    }
  }

  // Its shadow deep below, and the shadows of tentacles about to come up. Under the lines.
  drawFloor(ctx) {
    if (!this.active) return;
    const { game } = this;
    const { now, width, height } = game;
    this.sea ||= paintSea();
    ctx.drawImage(this.sea, 0, 0, width, height);
    const time = now / 1000;
    const x = width * (.5 + .27 * Math.sin(time * .13));
    const y = height * (.5 + .27 * Math.sin(time * .17 + 1));
    this.body ||= paintBody();
    ctx.save();
    ctx.globalAlpha = .5 + .12 * Math.sin(time * .9);
    ctx.drawImage(this.body, x - 190, y - 190, 380, 380);
    // Eyes that blink now and then.
    const lid = Math.min(1, Math.abs(time % 4.3 - .12) * 9);
    ctx.fillStyle = '#b46bff';
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(x + side * 38, y - 12, 13, 8 * lid + .5, side * .25, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
    for (const tentacle of this.tentacles) {
      const { x: hx, y: hy, at } = tentacle;
      const left = leftAt(tentacle, now);
      const age = now - at;
      const size = left ? 1 - Math.min(1, (now - left) / LEAVE) : Math.min(1, age / SHADOW);
      const radius = 14 + 26 * size;
      ctx.save();
      ctx.globalAlpha = Math.min(1, size * 2);
      const dark = ctx.createRadialGradient(hx, hy, 0, hx, hy, radius * 1.5);
      dark.addColorStop(0, '#000');
      dark.addColorStop(.6, 'rgba(10, 0, 25, .9)');
      dark.addColorStop(1, 'rgba(10, 0, 25, 0)');
      ctx.fillStyle = dark;
      ctx.fillRect(hx - radius * 1.5, hy - radius * 1.5, radius * 3, radius * 3);
      ctx.strokeStyle = '#b46bff';
      ctx.lineWidth = 3;
      for (let ring = 0; ring < 2; ring++) {
        const wave = (now / 900 + ring / 2) % 1;
        ctx.globalAlpha = (1 - wave) * Math.min(1, size * 2) * .8;
        ctx.beginPath();
        ctx.arc(hx, hy, radius * (.5 + wave), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // The tentacles themselves, above the lines.
  draw(ctx) {
    if (!this.active) return;
    const { now, mode } = this.game;
    for (const tentacle of this.tentacles) {
      const out = now - tentacle.at - SHADOW;
      const left = leftAt(tentacle, now);
      if (out < 0 || left && now - left > LEAVE) continue;
      let { tx, ty } = tentacle;
      if (tentacle.held) ({ x: tx, y: ty } = tentacle.held);
      else if (mode === 'client') {
        // Messages come less often than pictures.
        const near = 1 - Math.exp(-Math.max(0, now - (tentacle.seenAt ?? 0)) / 60);
        tx = (tentacle.sx ?? tx) + (tx - (tentacle.sx ?? tx)) * near;
        ty = (tentacle.sy ?? ty) + (ty - (tentacle.sy ?? ty)) * near;
      }
      Object.assign(tentacle, { sx: tx, sy: ty, seenAt: now });
      const grown = left ? 1 - Math.min(1, (now - left) / LEAVE) : Math.min(1, out / EMERGE);
      this.drawTentacle(ctx, tentacle.x, tentacle.y, tentacle.x + (tx - tentacle.x) * grown, tentacle.y + (ty - tentacle.y) * grown, grown,
        !tentacle.held && !left && lunging(out + 180), now / 1000 + tentacle.id);
    }
    for (const player of this.game.players) if (player.alive && player.held && this.game.special.phase === 'on') this.drawGrip(ctx, player);
  }

  drawTentacle(ctx, x, y, tx, ty, grown, angry, time) {
    const dx = tx - x;
    const dy = ty - y;
    const length = Math.hypot(dx, dy);
    const angle = length > 1 ? Math.atan2(dy, dx) : time;
    const [ux, uy] = [Math.cos(angle), Math.sin(angle)];
    const swing = Math.min(32, length * .24) * grown;
    const POINTS = 44;
    const points = [];
    for (let i = 0; i <= POINTS; i++) {
      const s = i / POINTS;
      const side = Math.sin(s * 7.5 - time * 4.2) * swing * Math.sin(Math.PI * s);
      points.push([x + ux * length * s - uy * side, y + uy * length * s + ux * side, (17 * (1 - s) ** .8 + 5) * (.35 + .65 * grown)]);
    }
    // Disc by disc, so that it stays round however tightly it winds.
    const layer = (more, color) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      for (const [px, py, r] of points) {
        ctx.moveTo(px + r + more, py);
        ctx.arc(px, py, r + more, 0, Math.PI * 2);
      }
      ctx.fill();
    };
    layer(7, angry ? 'rgba(255, 60, 120, .3)' : 'rgba(180, 107, 255, .2)');
    layer(2.5, angry ? '#ff4d88' : '#b46bff');
    layer(0, '#3b1a66');
    // Suckers along one side.
    ctx.fillStyle = '#e3c4ff';
    ctx.beginPath();
    let gone = 0;
    for (let i = 1; i < POINTS; i++) {
      const [px, py, r] = points[i];
      const [qx, qy] = points[i + 1];
      const long = Math.hypot(qx - px, qy - py) || 1;
      gone += long;
      if (gone < r * .85 + 3) continue;
      gone = 0;
      const sx = px - (qy - py) / long * r * .45;
      const sy = py + (qx - px) / long * r * .45;
      ctx.moveTo(sx + r * .24, sy);
      ctx.arc(sx, sy, r * .24, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  // A ring fills up as one gets loose, and arrows left and right show how to.
  drawGrip(ctx, player) {
    const { x, y, held } = player;
    const share = Math.min(1, held.wriggles / WRIGGLES);
    ctx.save();
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.lineWidth = 5;
    ctx.fillStyle = player.color;
    ctx.beginPath();
    ctx.arc(x, y, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, .25)';
    ctx.beginPath();
    ctx.arc(x, y, 24, 0, Math.PI * 2);
    ctx.stroke();
    if (share) {
      ctx.strokeStyle = '#5dff9b';
      ctx.beginPath();
      ctx.arc(x, y, 24, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * share);
      ctx.stroke();
    }
    const now = Math.floor(this.game.now / 160) % 2 ? 1 : -1;
    ctx.strokeStyle = '#fff';
    for (const side of [-1, 1]) {
      ctx.globalAlpha = side === now ? 1 : .3;
      ctx.beginPath();
      ctx.moveTo(x + side * 36, y - 9);
      ctx.lineTo(x + side * 45, y);
      ctx.lineTo(x + side * 36, y + 9);
      ctx.stroke();
    }
    ctx.restore();
  }
}

// When it went down, or 0. After a round nobody moves it any more, but it still leaves.
const leftAt = ({ at, left, held }, now) => left || (!held && now > at + SHADOW + STAY ? at + SHADOW + STAY : 0);

const lunging = out => out > EMERGE && out % BEAT / BEAT > LUNGE_FROM;

function paintSea() {
  const canvas = document.createElement('canvas');
  const size = canvas.width = canvas.height = 256;
  const ctx = canvas.getContext('2d');
  const deep = ctx.createRadialGradient(size / 2, size / 2, size * .1, size / 2, size / 2, size * .72);
  deep.addColorStop(0, '#04121c');
  deep.addColorStop(1, '#0a2c3a');
  ctx.fillStyle = deep;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

// The monster far below: a head and eight arms, blurred by the water.
function paintBody() {
  const canvas = document.createElement('canvas');
  const size = canvas.width = canvas.height = 192;
  const ctx = canvas.getContext('2d');
  ctx.translate(size / 2, size / 2);
  const glow = (x, y, r) => {
    const dark = ctx.createRadialGradient(x, y, 0, x, y, r);
    dark.addColorStop(0, 'rgba(38, 14, 66, .8)');
    dark.addColorStop(1, 'rgba(38, 14, 66, 0)');
    ctx.fillStyle = dark;
    ctx.fillRect(x - r, y - r, r * 2, r * 2);
  };
  for (let arm = 0; arm < 8; arm++) {
    for (let s = 0; s < 14; s++) {
      const angle = arm / 8 * Math.PI * 2 + Math.sin(s * .5 + arm) * .22;
      glow(Math.cos(angle) * (20 + s * 5), Math.sin(angle) * (20 + s * 5), 13 - s * .6);
    }
  }
  glow(0, -6, 52);
  glow(0, -6, 40);
  return canvas;
}
