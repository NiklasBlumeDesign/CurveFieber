// A round on ice: curves slide through every turn, and the line they have just drawn has
// not come to rest either. In a turn it keeps sliding outwards for a moment, further the
// faster the curve was. Where a piece of line ends up is known when it is drawn, so
// guests get told once and move it by themselves.

const SETTLE = 1500;     // ms until a new piece of line lies still, at any speed
const SWEEP = .095;      // px it slides per px/s of speed and radian/s of turning
const FURTHEST = 60;     // px
export const NONE = { x: 0, y: 0 };

const ease = age => {
  const t = Math.max(0, Math.min(1, age / SETTLE));
  return t * t * (3 - 2 * t);
};

// How far the line below a curve is going to slide, to the outside of its turn.
export function skidOf(player) {
  const way = Math.max(-FURTHEST, Math.min(FURTHEST, player.swing * player.speed() * SWEEP));
  return { x: Math.sin(player.angle) * way, y: -Math.cos(player.angle) * way };
}

// Puts a line { ax, ay, bx, by, skid } where it is at a moment. `skid` holds where it was
// drawn and how far each end slides. False once it lies still.
export function slideLine(line, now, startAt, endAt) {
  const { skid } = line;
  const a = ease(now - startAt);
  const b = ease(now - endAt);
  line.ax = skid.ax + skid.dax * a;
  line.ay = skid.ay + skid.day * a;
  line.bx = skid.bx + skid.dbx * b;
  line.by = skid.by + skid.dby * b;
  return a < 1 || b < 1;
}

// The host's lines that are still sliding. They hurt where they are, not where they were.
export class SlidingLines {
  constructor(game) {
    this.game = game;
    this.lines = [];
  }

  clear() { this.lines = []; }

  // Before a piece of line goes into the world. Straight pieces stay where they are.
  add(segment, from, to) {
    if (Math.hypot(from.x, from.y) < .5 && Math.hypot(to.x, to.y) < .5) return;
    const { ax, ay, bx, by, radius } = segment;
    const [adx, ady] = this.within(ax, ay, from, radius);
    const [bdx, bdy] = this.within(bx, by, to, radius);
    segment.skid = { ax, ay, bx, by, dax: adx, day: ady, dbx: bdx, dby: bdy };
    this.lines.push(segment);
  }

  // Lines stop at the walls.
  within(x, y, way, radius) {
    const lo = Math.min(this.game.wallInner + radius, x, y, this.game.width - x, this.game.height - y);
    return [Math.max(lo, Math.min(this.game.width - lo, x + way.x)) - x, Math.max(lo, Math.min(this.game.height - lo, y + way.y)) - y];
  }

  // Once per picture. Lines that something else moved, or that a black hole draws in, no
  // longer slide.
  move(now) {
    if (!this.lines.length) return;
    const { world, holes, undrawn } = this.game;
    const still = holes.list.length > 0;
    this.lines = this.lines.filter(line => {
      if (line.erased) return false;
      if (still && line.skid) {
        line.skid = null;
        world.touch(line);
      }
      if (line.skid) {
        const slides = slideLine(line, now, line.drawn - 1000 / 120, line.drawn);
        world.follow(line);
        if (slides) return true;
        line.skid = null;
      }
      undrawn.push(line);
      return false;
    });
  }
}
