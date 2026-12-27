// The glow around magnetic lines. It is worked out on a small grid and enlarged once:
// that makes it soft, and costs little however long the line is.

const SIZE = 96;            // cells across the arena
const BRIGHT = 170;         // of 255, right at the line
const REBUILD = 250;        // ms between two looks at the whole line, which can bend or shrink
const RECENT = 600;         // ms for which the way of the head counts as line, before the trail is known
const EASE = 90;            // ms in which the light follows the line
const FADE_IN = 600;        // ms
const FADE_OUT = 450;       // ms

export class LineGlow {
  constructor(game, range) {
    this.game = game;
    this.range = range;     // px that the light reaches
    this.lights = new Map(); // by player
    this.time = 0;
  }

  clear() { this.lights.clear(); }

  draw(ctx) {
    const { game } = this;
    const { now } = game;
    const passed = Math.max(0, Math.min(200, now - this.time));
    this.time = now;
    for (const player of game.players) {
      if (player.alive && player.has('attract') && !this.lights.has(player)) {
        this.lights.set(player, {
          fade: 0, rebuiltAt: -Infinity, recent: [],
          line: new Float32Array(SIZE * SIZE), // the light as it should be
          shown: new Float32Array(SIZE * SIZE) // follows it smoothly
        });
      }
    }
    for (const [player, light] of this.lights) {
      const active = player.alive && player.has('attract') && game.players.includes(player);
      light.fade = Math.min(1, light.fade + (active ? passed / FADE_IN : -passed / FADE_OUT));
      if (light.fade < 0) this.lights.delete(player);
      else if (active) this.follow(player, light, now);
      const share = 1 - Math.exp(-passed / EASE);
      for (let i = 0; i < light.shown.length; i++) light.shown[i] += (light.line[i] - light.shown[i]) * share;
    }
    if (!this.lights.size) return;
    this.paint();
    ctx.save();
    ctx.globalAlpha = .86 + .14 * Math.sin(now / 1000 * Math.PI * 2);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.canvas, 0, 0, game.width, game.height);
    ctx.restore();
  }

  // The head adds its light in every picture, so the glow grows as evenly as the line.
  follow(player, light, now) {
    light.recent.push({ x: player.x, y: player.y, at: now });
    while (now - light.recent[0].at > RECENT) light.recent.shift();
    if (now - light.rebuiltAt < REBUILD && now >= light.rebuiltAt) {
      this.shine(light.line, player.x, player.y);
      return;
    }
    const first = light.rebuiltAt === -Infinity;
    light.rebuiltAt = now;
    light.line.fill(0);
    // Points along the line, at most one per 16 x 16 px.
    const points = new Map();
    for (const { ax, ay, bx, by } of this.piecesOf(player)) {
      const steps = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / 8));
      for (let i = 0; i < steps; i++) {
        const x = ax + (bx - ax) * i / steps;
        const y = ay + (by - ay) * i / steps;
        points.set((y >> 4) * 1024 + (x >> 4), [x, y]);
      }
    }
    for (const [x, y] of points.values()) this.shine(light.line, x, y);
    for (const { x, y } of light.recent) this.shine(light.line, x, y);
    if (first) light.shown.set(light.line); // the fade brings it in
  }

  piecesOf(player) {
    const { game } = this;
    if (game.mode === 'client') return game.net.trailOf(player);
    return [...game.world.segments].filter(segment => segment.owner === player.id);
  }

  // Every cell takes the light of the nearest point.
  shine(line, x, y) {
    const cell = this.game.width / SIZE;
    const reach = this.range / cell;
    const px = x / cell - .5;
    const py = y / cell - .5;
    const x0 = Math.max(0, Math.ceil(px - reach)), x1 = Math.min(SIZE - 1, Math.floor(px + reach));
    const y0 = Math.max(0, Math.ceil(py - reach)), y1 = Math.min(SIZE - 1, Math.floor(py + reach));
    for (let cy = y0; cy <= y1; cy++) {
      for (let cx = x0; cx <= x1; cx++) {
        const near = 1 - ((cx - px) ** 2 + (cy - py) ** 2) / (reach * reach);
        const bright = BRIGHT * near ** 4;
        if (near > 0 && bright > line[cy * SIZE + cx]) line[cy * SIZE + cx] = bright;
      }
    }
  }

  paint() {
    if (!this.canvas) {
      this.canvas = document.createElement('canvas');
      this.canvas.width = this.canvas.height = SIZE;
      this.image = new ImageData(SIZE, SIZE);
    }
    const { data } = this.image;
    data.fill(0);
    for (const [player, { shown, fade }] of this.lights) {
      const hex = parseInt(player.color.slice(1), 16);
      const strength = fade * fade * (3 - 2 * fade);
      for (let i = 0, at = 0; i < shown.length; i++, at += 4) {
        const bright = shown[i] * strength;
        if (bright <= data[at + 3]) continue;
        data[at] = hex >> 16;
        data[at + 1] = hex >> 8 & 255;
        data[at + 2] = hex & 255;
        data[at + 3] = bright;
      }
    }
    this.canvas.getContext('2d').putImageData(this.image, 0, 0);
  }
}
