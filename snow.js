// Snowflakes for a round on ice: some fall slowly over the arena, and whoever slides
// through a turn throws some up. Only for the eye, so every device has its own.

const FALLING = 38;
const MOST = 90;        // thrown up at the same time
const LIFE = 650;       // ms
const SLIDING = .3;     // slip from which on flakes fly, in radians

export class Snow {
  constructor(game) {
    this.game = game;
    this.flakes = Array.from({ length: FALLING }, () => ({
      x: Math.random(), y: Math.random(), size: 9 + Math.random() * 15,
      speed: 28 + Math.random() * 40, sway: 8 + Math.random() * 20, turn: (Math.random() - .5) * 1.6, phase: Math.random() * 6
    }));
    this.thrown = [];
    this.at = 0;
  }

  draw(ctx) {
    const { game } = this;
    const { now, width, height } = game;
    this.picture ||= paintFlake();
    const time = now / 1000;
    const span = height + 60;
    for (const { x, y, size, speed, sway, turn, phase } of this.flakes) {
      this.stamp(ctx, x * width + Math.sin(time * .7 + phase) * sway, (y * span + time * speed) % span - 30, size, time * turn + phase, .2 + size / 60);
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

  // To the outside of the turn, like snow from a ski.
  throwUp(elapsed) {
    const { now, players } = this.game;
    this.thrown = this.thrown.filter(flake => now >= flake.at && now - flake.at < LIFE);
    if (elapsed <= 0) return;
    for (const player of players) {
      const { x, y, slip } = player;
      if (!player.alive || Math.abs(slip) < SLIDING || this.thrown.length >= MOST) continue;
      if (Math.random() > elapsed / 1000 * 45 * Math.abs(slip)) continue;
      const angle = player.angle - Math.sign(slip) * (.5 + Math.random() * .9);
      this.thrown.push({ x, y, at: now, dx: Math.cos(angle), dy: Math.sin(angle), speed: 25 + Math.random() * 45, size: 7 + Math.random() * 9, turn: Math.random() * 6 });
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
