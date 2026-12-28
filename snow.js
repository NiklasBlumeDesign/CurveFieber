// Snowflakes for a round on ice: now and then one appears, drifts a little and is gone, and whoever slides
// through a turn throws some up. Only for the eye, so every device has its own.

const PAUSE = 700;      // ms between two flakes, on average
const MOST = 30;        // thrown up at the same time
const LIFE = 650;       // ms
const SLIDING = .3;     // slip from which on flakes fly, in radians

export class Snow {
  constructor(game) {
    this.game = game;
    this.drifting = [];
    this.nextAt = 0;
    this.thrown = [];
    this.at = 0;
  }

  draw(ctx) {
    const { now } = this.game;
    this.picture ||= paintFlake();
    this.drift();
    for (const flake of this.drifting) {
      const age = (now - flake.at) / flake.life;
      const way = flake.way * age;
      const sway = Math.sin(age * 5 + flake.turn) * 10; // to both sides of its way
      this.stamp(ctx, flake.x + flake.dx * way - flake.dy * sway, flake.y + flake.dy * way + flake.dx * sway,
        flake.size, flake.turn + flake.spin * age, .6 * Math.min(1, age * 4, (1 - age) * 3));
    }
    this.throwUp(Math.min(50, now - this.at));
    this.at = now;
    for (const flake of this.thrown) {
      const age = (now - flake.at) / LIFE;
      const way = flake.speed * (1 - (1 - age) ** 2); // slows down
      this.stamp(ctx, flake.x + flake.dx * way, flake.y + flake.dy * way, flake.size, flake.turn + age * 3, .9 * (1 - age));
    }
    ctx.globalAlpha = 1;
  }

  // Each one goes its own way, and only a short one.
  drift() {
    const { now, width, height } = this.game;
    this.drifting = this.drifting.filter(flake => now >= flake.at && now - flake.at < flake.life);
    if (now < this.nextAt && this.nextAt - now < PAUSE * 2) return;
    this.nextAt = now + PAUSE * (.4 + Math.random() * 1.2);
    const angle = Math.random() * Math.PI * 2;
    this.drifting.push({
      x: (.08 + Math.random() * .84) * width, y: (.08 + Math.random() * .84) * height, at: now, life: 2200 + Math.random() * 1800,
      dx: Math.cos(angle), dy: Math.sin(angle), way: 60 + Math.random() * 100, size: 26 + Math.random() * 18, turn: Math.random() * 6, spin: (Math.random() - .5) * 3
    });
  }

  // To the outside of the turn, like snow from a ski.
  throwUp(elapsed) {
    const { now, players } = this.game;
    this.thrown = this.thrown.filter(flake => now >= flake.at && now - flake.at < LIFE);
    if (elapsed <= 0) return;
    for (const player of players) {
      const { x, y, slip } = player;
      if (!player.alive || Math.abs(slip) < SLIDING || this.thrown.length >= MOST) continue;
      if (Math.random() > elapsed / 1000 * 13 * Math.abs(slip)) continue;
      const angle = player.angle - Math.sign(slip) * (.5 + Math.random() * .9);
      this.thrown.push({ x, y, at: now, dx: Math.cos(angle), dy: Math.sin(angle), speed: 25 + Math.random() * 45, size: 13 + Math.random() * 9, turn: Math.random() * 6 });
    }
  }

  stamp(ctx, x, y, size, turn, alpha) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(x, y);
    ctx.rotate(turn);
    ctx.drawImage(this.picture, -size / 2, -size / 2, size, size);
    ctx.restore();
  }
}

function paintFlake() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.translate(32, 32);
  ctx.strokeStyle = '#d8f1ff';
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  for (let i = 0; i < 6; i++) {
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, -28);
    ctx.moveTo(-9, -25);
    ctx.lineTo(0, -16);
    ctx.lineTo(9, -25);
    ctx.stroke();
    ctx.rotate(Math.PI / 3);
  }
  return canvas;
}
