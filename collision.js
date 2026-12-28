// How firmly a black hole grips a piece of line, by its age in ms.
const FRESH = 150;
export const gripAt = age => Math.max(0, Math.min(1, (age - FRESH) / 700));

export class CollisionWorld {
  constructor(cellSize = 24, immuneMs = 900) {
    this.cellSize = cellSize;
    this.immuneMs = immuneMs;
    this.grid = new Map();
    this.segments = new Set(); // all of them, in the order in which they were drawn
    // Active magnet force fields: [{x, y, R, maxPush}]. While any field is armed,
    // bakeMagnetWarps() permanently displaces nearby segments out of the field.
    // The displacement mutates stored geometry (and re-indexes buckets), so pushed
    // lines stay pushed forever — even after the magnet expires or dies.
    this.magnetFields = [];
    // Disks ({x, y, R}) whose pixels must be repainted because segments in them were
    // bent or removed. game.js drains this after each render.
    this.pendingRepaints = [];
    // For the bots' map: segments added since they last looked, and whether anything
    // else changed, so that they have to look at all of them again.
    this.added = [];
    this.changed = true;
    this.search = 0; // number of the latest search, marks the segments it has seen
    // Called with a segment whose shape, color or existence changed (online play).
    this.onChange = null;
  }

  touch(segment) {
    if (this.onChange) this.onChange(segment);
  }

  markFieldPaint(f) {
    // Radius accounts for the maximum a point can be displaced in one bake pass:
    // pixels beyond this disk are guaranteed untouched by the newest geometry.
    this.pendingRepaints.push({ x: f.x, y: f.y, R: f.R + f.maxPush });
  }

  // Outward push for distance d in field f: zero inside a small core radius and
  // zero at the field edge, ramping to maxPush in between (smooth sine hump).
  // Going to zero at BOTH ends is what prevents streaks: points near the centre
  // barely move instead of being flung outward in arbitrary directions.
  fieldPush(f, d) {
    const Rc = f.R * 0.25;
    if (d >= f.R || d <= Rc) return 0;
    const t = (d - Rc) / (f.R - Rc); // 0..1 across the active band
    return f.maxPush * Math.sin(Math.PI * t);
  }

  // Displace a point radially away from every active field centre. Position-only
  // and smooth, so neighbouring segments stay connected after warping.
  warpPoint(px, py) {
    for (const f of this.magnetFields) {
      const dx = px - f.x;
      const dy = py - f.y;
      const d = Math.hypot(dx, dy);
      const push = this.fieldPush(f, d);
      if (push > 0 && d > 0.001) {
        px += (dx / d) * push;
        py += (dy / d) * push;
      }
    }
    return [px, py];
  }

  // Permanently displace every segment stored within the reach of any field:
  // endpoints are moved via warpPoint and the segments' bucket entries are
  // re-indexed at their new positions. Since this mutates stored geometry once,
  // displacement persists indefinitely — pushed lines stay pushed after the
  // magnet expires or dies. Returns true when anything actually moved.
  bakeMagnetWarps(now = 0) {
    if (!this.magnetFields.length) return false;
    let moved = false;
    for (const f of this.magnetFields) {
      this.markFieldPaint(f);
      // reach: a segment's base may sit outside the field yet paint inside it
      // after displacement, and conversely. Include half line width margin.
      const reach = f.R + f.maxPush * 2 + 8; // displacement can shift points ~maxPush outward repeatedly while the field rides along; collect generously
      const segs = this.segmentsWithin(f.x, f.y, Math.ceil(reach));
      for (const s of segs) {
        // Own-owner exemption is TIME-BASED (~1s, stamped when drawn / when a
        // magnet first activates): while the mark is fresh AND the segment sits in
        // the rigid zone behind the head it is left untouched; once the mark fades
        // the segment can be displaced like any other — so turning back onto own
        // trail after ~1s still pushes it aside.
        if (s.noSelfWarpUntil && s.owner === f.ownerId) {
          const midD = Math.hypot((s.ax + s.bx) / 2 - f.x, (s.ay + s.by) / 2 - f.y);
          if (now < s.noSelfWarpUntil && midD < (f.selfExempt || f.R * (3 / 2))) continue; // fresh & behind the head: leave untouched
        }
        const [ax, ay] = this.warpPoint(s.ax, s.ay);
        const [bx, by] = this.warpPoint(s.bx, s.by);
        if (!(Math.abs(ax - s.ax) < 0.01 && Math.abs(ay - s.ay) < 0.01 &&
              Math.abs(bx - s.bx) < 0.01 && Math.abs(by - s.by) < 0.01)) {
          moved = true;
          s.skid = null;
          s.ax = ax; s.ay = ay; s.bx = bx; s.by = by;
          this.rebucketSegment(s); // re-bucket at the NEW coordinates
        }
        // Safety valve: if a segment near the field has been stretched beyond
        // 10x its natural draw length, halve it so it bends again instead of
        // turning into one long straight chord that could spear through thin
        // trails it never touched. Checked for every scanned segment (not only
        // freshly displaced ones). Splitting is stable: children adopt their own
        // half-length as the new baseline, so this fires once per stretch event,
        // not repeatedly — the point count stays bounded by warp activity itself.
        if (s.naturalLen && Math.hypot(s.bx - s.ax, s.by - s.ay) > s.naturalLen * 10) {
          this.splitOverlongSegment(s);
        }
      }
    }
    return moved;
  }

  // Replace an over-stretched segment with two half-length children at its
  // current (warped) geometry. The original leaves the grid, children are
  // re-bucketed where they sit — collision picks this up automatically since
  // collides() scans grid buckets and both halves cover the same chord area.
  // Split stability: each child's own length becomes its new naturalLen baseline,
  // so a split does NOT immediately re-trigger the >10x check on later passes;
  // further splits require an actual new warp stretch. Growth is therefore linear
  // in warp stress (≈ +1 segment per overlong hit) and can never explode.
  splitOverlongSegment(s) {
    this.changed = true;
    this.segments.delete(s);
    for (const key of s._cells || []) {
      const bucket = this.grid.get(key);
      if (!bucket) continue;
      const i = bucket.indexOf(s);
      if (i !== -1) bucket.splice(i, 1);
    }
    const mx = (s.ax + s.bx) / 2;
    const my = (s.ay + s.by) / 2;
    const mk = (ax, ay, bx, by) => {
      const c = { owner: s.owner, ax, ay, bx, by, radius: s.radius, born: s.born, drawn: s.drawn, color: s.color, noSelfWarpUntil: s.noSelfWarpUntil };
      // Each half's own length becomes its new "normal" reference. This keeps the
      // split stable — children won't re-trigger the >10x check on the next bake
      // pass (which would exponentially explode the point count). They only split
      // again if a FUTURE warp stretch pushes them past 10x of their new baseline.
      c.naturalLen = Math.hypot(bx - ax, by - ay);
      return c;
    };
    const halves = [mk(s.ax, s.ay, mx, my), mk(mx, my, s.bx, s.by)];
    halves.forEach(half => this.addSegment(half));
    if (this.onChange) this.onChange(s, halves);
  }

  // Re-index a segment: drop it from the buckets recorded in its _cells membership
  // list, then re-add at its CURRENT coordinates. Called after endpoints are
  // mutated so bucket lookups always match stored (permanently warped) positions.
  rebucketSegment(segment, later = false, silent = false) {
    this.changed = true;
    for (const key of segment._cells || []) {
      const bucket = this.grid.get(key);
      if (!bucket) continue;
      let i = bucket.indexOf(segment);
      while (i !== -1) {
        bucket.splice(i, 1);
        i = bucket.indexOf(segment); // same segment can share a cell twice? no — dedupe defensively
      }
    }
    segment._cells = [];
    this.addSegment(segment, segment.owner);
    if (this.onChange && !silent) this.onChange(segment, null, later);
  }

  // A line that slides on ice has moved. Guests know that by themselves.
  follow(segment) {
    const size = this.cellSize;
    const place = [segment.ax, segment.ay, segment.bx, segment.by].map(value => Math.floor(value / size)).join();
    if (place === segment.place) return;
    segment.place = place;
    this.rebucketSegment(segment, false, true);
  }

  clear() {
    this.pendingRepaints = [];
    this.changed = true;
    this.grid.clear();
    this.segments.clear();
  }

  // Numbers are much faster to look up than text. Force fields can push lines a
  // little outside, so cells may be negative.
  key(cx, cy) { return (cy + 512) * 4096 + cx + 512; }

  // Re-stamp every segment's birth time so each owner gets a fresh immunity
  // window (used when play begins after the "Press Space to start" freeze).
  refreshImmunity(now) {
    for (const bucket of this.grid.values()) {
      for (const segment of bucket) segment.born = now;
    }
  }

  addSegment(segment, ownerId) {
    const minX = Math.min(segment.ax, segment.bx);
    const maxX = Math.max(segment.ax, segment.bx);
    const minY = Math.min(segment.ay, segment.by);
    const maxY = Math.max(segment.ay, segment.by);
    const c0 = Math.floor(minX / this.cellSize);
    const c1 = Math.floor(maxX / this.cellSize);
    const r0 = Math.floor(minY / this.cellSize);
    const r1 = Math.floor(maxY / this.cellSize);
    if (!segment._cells) segment._cells = [];
    this.segments.add(segment);
    this.added.push(segment);
    if (this.added.length > 5000) { // nobody is looking
      this.added = [];
      this.changed = true;
    }
    for (let cy = r0; cy <= r1; cy++) {
      for (let cx = c0; cx <= c1; cx++) {
        const key = this.key(cx, cy);
        const bucket = this.grid.get(key);
        if (bucket) bucket.push(segment);
        else this.grid.set(key, [segment]);
        segment._cells.push(key);
      }
    }
  }

  // A black hole draws all lines towards (x, y). `pull` tells how far a point moves, by
  // its distance. Fresh line follows only gradually, so that it stays connected to its
  // head. Online, guests move far lines by themselves and only need to hear about them
  // now and then; those within `near` change too quickly for that.
  pullIn(x, y, near, pull, now) {
    const step = 1000 / 120; // a segment begins where the one before it ended
    const size = this.cellSize;
    const overlong = [];
    for (const s of this.segments) {
      const age = now - s.drawn;
      if (age < FRESH) continue;
      let dx = x - s.ax;
      let dy = y - s.ay;
      let distance = Math.sqrt(dx * dx + dy * dy);
      let share = distance > 1 ? Math.min(1, pull(distance) * gripAt(age + step) / distance) : 0;
      const ax = s.ax + dx * share;
      const ay = s.ay + dy * share;
      dx = x - s.bx;
      dy = y - s.by;
      distance = Math.sqrt(dx * dx + dy * dy);
      share = distance > 1 ? Math.min(1, pull(distance) * gripAt(age) / distance) : 0;
      const bx = s.bx + dx * share;
      const by = s.by + dy * share;
      const stays = Math.floor(ax / size) === Math.floor(s.ax / size) && Math.floor(ay / size) === Math.floor(s.ay / size) &&
        Math.floor(bx / size) === Math.floor(s.bx / size) && Math.floor(by / size) === Math.floor(s.by / size);
      s.skid = null;
      s.ax = ax;
      s.ay = ay;
      s.bx = bx;
      s.by = by;
      if (!stays) this.rebucketSegment(s, distance > near);
      else if (this.onChange) this.onChange(s, null, distance > near);
      if (distance < near && Math.hypot(bx - ax, by - ay) > Math.max(8, s.naturalLen * 10)) overlong.push(s);
    }
    for (const s of overlong) this.splitOverlongSegment(s);
    this.changed = true;
  }

  // Eraser power-up: delete every segment whose line passes within `radius` of
  // (x, y), returning removed segments so the caller can clear their pixels.
  removeNear(x, y, radius) {
    const reach = Math.ceil((radius + 8) / this.cellSize);
    const cx = Math.floor(x / this.cellSize);
    const cy = Math.floor(y / this.cellSize);
    const touched = new Set();
    for (let oy = -reach; oy <= reach; oy++) {
      for (let ox = -reach; ox <= reach; ox++) {
        const bucket = this.grid.get(this.key(cx + ox, cy + oy));
        if (!bucket) continue;
        for (let i = bucket.length - 1; i >= 0; i--) {
          const segment = bucket[i];
          if (this.segmentDistance(x, y, segment.ax, segment.ay, segment.bx, segment.by) <= radius + segment.radius) {
            bucket.splice(i, 1);
            touched.add(segment);
            segment.erased = true;
          }
        }
      }
    }
    for (const segment of touched) {
      this.segments.delete(segment);
      this.touch(segment);
    }
    if (touched.size) {
      this.changed = true;
      this.pendingRepaints.push({ x, y, R: radius + 20 });
    }
    return touched;
  }

  // Time travel: delete what one owner drew after a moment.
  removeDrawnAfter(ownerId, time) {
    const removed = new Set();
    for (const [key, bucket] of this.grid) {
      if (!bucket.some(s => s.owner === ownerId && s.drawn > time)) continue;
      this.grid.set(key, bucket.filter(s => {
        if (s.owner !== ownerId || !(s.drawn > time)) return true;
        removed.add(s);
        return false;
      }));
    }
    this.changed = true;
    for (const segment of removed) {
      segment.erased = true;
      this.segments.delete(segment);
      this.touch(segment);
      this.pendingRepaints.push({ x: segment.ax, y: segment.ay, R: Math.hypot(segment.bx - segment.ax, segment.by - segment.ay) + 12 });
    }
  }

  segmentDistance(px, py, ax, ay, bx, by) {
    const abx = bx - ax;
    const aby = by - ay;
    const lengthSq = abx * abx + aby * aby;
    const t = lengthSq ? Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / lengthSq)) : 0;
    const dx = px - (ax + t * abx);
    const dy = py - (ay + t * aby);
    return Math.sqrt(dx * dx + dy * dy); // several times faster than Math.hypot
  }

  // Closest point on the trail of one owner within `radius`, or null.
  nearestOf(ownerId, x, y, radius) {
    const reach = Math.ceil(radius / this.cellSize);
    const cx = Math.floor(x / this.cellSize);
    const cy = Math.floor(y / this.cellSize);
    let best = null;
    for (let oy = -reach; oy <= reach; oy++) {
      for (let ox = -reach; ox <= reach; ox++) {
        const bucket = this.grid.get(this.key(cx + ox, cy + oy));
        if (!bucket) continue;
        for (const s of bucket) {
          if (s.owner !== ownerId) continue;
          const px = (s.ax + s.bx) / 2; // segments are short: their middle is close enough
          const py = (s.ay + s.by) / 2;
          const distance = Math.hypot(px - x, py - y);
          if (distance < radius && (!best || distance < best.distance)) best = { x: px, y: py, distance };
        }
      }
    }
    return best;
  }

  // Non-destructive collector: every stored segment whose line passes within
  // `radius` of (x, y). Used to repaint displaced trail pixels around magnets.
  segmentsWithin(x, y, radius) {
    const reach = Math.ceil(radius / this.cellSize) + 1;
    const cx = Math.floor(x / this.cellSize);
    const cy = Math.floor(y / this.cellSize);
    const search = ++this.search;
    const result = [];
    for (let oy = -reach; oy <= reach; oy++) {
      for (let ox = -reach; ox <= reach; ox++) {
        const bucket = this.grid.get(this.key(cx + ox, cy + oy));
        if (!bucket) continue;
        for (const segment of bucket) {
          if (segment.seen === search) continue;
          segment.seen = search;
          if (this.segmentDistance(x, y, segment.ax, segment.ay, segment.bx, segment.by) <= radius + segment.radius) {
            result.push(segment);
          }
        }
      }
    }
    return result;
  }

  collides(player, x, y, radius, now = Infinity, ignore = null, immuneAll = false) {
    if (immuneAll) return false;
    // Segments are stored at their true (already warped) positions and re-bucketed
    // whenever geometry mutates. The thickest line reaches 9 px from its middle.
    const reach = radius + 9;
    const x1 = Math.floor((x + reach) / this.cellSize);
    const y1 = Math.floor((y + reach) / this.cellSize);
    const search = ++this.search;
    for (let cy = Math.floor((y - reach) / this.cellSize); cy <= y1; cy++) {
      for (let cx = Math.floor((x - reach) / this.cellSize); cx <= x1; cx++) {
        const bucket = this.grid.get(this.key(cx, cy));
        if (!bucket) continue;
        for (const segment of bucket) {
          if (segment.seen === search) continue;
          segment.seen = search;
          // Time-based immunity: freshly drawn own-trail segments can't kill their
          // owner (the head only travels ~0.8px per tick, so a spawn-point segment
          // would otherwise self-kill within a few ticks). Older own trail kills
          // normally, e.g. after flying a full circle.
          if (segment.owner === player.id && now - segment.born < this.immuneMs) continue;
          // ignore: segments the caller wants to phase through (e.g. a magnet holder).
          if (ignore && ignore.has(segment)) continue;
          if (this.segmentDistance(x, y, segment.ax, segment.ay, segment.bx, segment.by) <= radius + segment.radius) return true;
        }
      }
    }
    return false;
  }
}
