// Trails for online play. The host cuts every trail into short pieces and sends a
// piece whenever it changes, whatever the reason: drawn, erased, bent by a force
// field or recolored by a switch. Guests only paint what they receive.
//
// One piece is 12 bytes: id (2 + 3 bits), color index and flags (1), radius (1),
// and the two end points (4 x 2).

const REMOVED = 128;
const RESHAPED = 64; // not just longer than before
const SEGMENTS_PER_PIECE = 8;
const MAX_BEND = .08;         // radians; pieces are drawn straight, so curves need short ones
const MAX_OFFSET = .6;        // px between a piece and the true line
const ID_HIGH_BITS = 3;       // position of the upper three id bits in the flags byte
const POSITION_OFFSET = 512; // force fields can push trails past the border
const POSITION_SCALE = 32;
export const PIECES_PER_BATCH = 70;

function encodePosition(value) {
  return Math.max(0, Math.min(65535, Math.round((value + POSITION_OFFSET) * POSITION_SCALE)));
}

export class TrailSender {
  constructor(world) {
    this.world = world;
    world.onChange = (segment, halves, later) => this.changed(segment, halves, later);
    this.clear();
  }

  clear() {
    this.pieces = [];
    this.dirty = new Set();
    this.stale = new Set();   // moved in a way that guests can work out themselves
    this.current = new Map(); // player id -> piece still growing
  }

  add(player, segment) {
    let piece = this.current.get(player.id);
    const angle = Math.atan2(segment.by - segment.ay, segment.bx - segment.ax);
    const last = piece?.segments[piece.segments.length - 1];
    if (!last || piece.count >= SEGMENTS_PER_PIECE || last.erased || last.radius !== segment.radius ||
        last.color !== segment.color || Math.abs(Math.sin((angle - piece.angle) / 2)) * 2 > MAX_BEND || Math.hypot(last.bx - segment.ax, last.by - segment.ay) > .5) {
      piece = { id: this.pieces.length, segments: [], count: 0, angle };
      this.pieces.push(piece);
      this.current.set(player.id, piece);
    }
    piece.segments.push(segment);
    piece.count++;
    segment.piece = piece;
    this.dirty.add(piece);
  }

  changed(segment, halves, later = false) {
    const piece = segment.piece;
    if (!piece) return;
    if (halves) {
      const index = piece.segments.indexOf(segment);
      if (index >= 0) piece.segments.splice(index, 1, ...halves);
      halves.forEach(half => { half.piece = piece; });
    }
    piece.reshaped = true;
    (later ? this.stale : this.dirty).add(piece);
  }

  // Sends some of those pieces after all, to correct what guests worked out.
  correct(count) {
    for (const piece of this.stale) {
      if (count-- <= 0) break;
      this.stale.delete(piece);
      this.dirty.add(piece);
    }
  }

  markAllDirty() {
    for (const piece of this.pieces) {
      piece.reshaped = true;
      this.dirty.add(piece);
    }
  }

  // Guests draw a piece as one straight line. When it no longer is one, because a
  // force field bent it or something was erased from its middle, it becomes several.
  straighten(piece) {
    const alive = piece.segments.filter(segment => !segment.erased);
    const runs = [];
    let run = [];
    for (const segment of alive) {
      const last = run[run.length - 1];
      if (last && (Math.hypot(last.bx - segment.ax, last.by - segment.ay) > .5 || !this.isStraight(run, segment))) {
        runs.push(run);
        run = [];
      }
      run.push(segment);
    }
    runs.push(run);
    piece.segments = runs[0];
    for (const segments of runs.slice(1)) {
      const part = { id: this.pieces.length, segments, count: segments.length, angle: 0, reshaped: true };
      this.pieces.push(part);
      for (const segment of segments) segment.piece = part;
      this.dirty.add(part);
    }
  }

  isStraight(run, next) {
    const { ax, ay } = run[0];
    const dx = next.bx - ax;
    const dy = next.by - ay;
    const length = Math.hypot(dx, dy);
    return run.every(({ bx, by }) => {
      const along = (bx - ax) * dx + (by - ay) * dy;
      if (length < .5 || along < 0 || along > length * length) return Math.hypot(bx - ax, by - ay) < .5;
      return Math.abs((bx - ax) * dy - (by - ay) * dx) / length < MAX_OFFSET;
    });
  }

  // Takes up to one batch of changed pieces as text, or '' when nothing changed.
  take(colors) {
    if (!this.dirty.size) return '';
    const batch = [];
    for (const piece of this.dirty) {
      this.dirty.delete(piece);
      this.stale.delete(piece);
      if (piece.reshaped) this.straighten(piece);
      batch.push(piece);
      if (batch.length >= PIECES_PER_BATCH) break;
    }
    const bytes = new Uint8Array(batch.length * 12);
    const view = new DataView(bytes.buffer);
    batch.forEach((piece, i) => {
      const at = i * 12;
      const alive = piece.segments;
      const idBits = (piece.id >> 16 & 7) << ID_HIGH_BITS;
      view.setUint16(at, piece.id & 65535);
      if (!alive.length) {
        view.setUint8(at + 2, REMOVED | idBits);
        return;
      }
      const first = alive[0];
      const last = alive[alive.length - 1];
      view.setUint8(at + 2, Math.max(0, colors.indexOf(first.color)) | idBits | (piece.reshaped ? RESHAPED : 0));
      piece.reshaped = false;
      view.setUint8(at + 3, Math.round(first.radius * 16));
      view.setUint16(at + 4, encodePosition(first.ax));
      view.setUint16(at + 6, encodePosition(first.ay));
      view.setUint16(at + 8, encodePosition(last.bx));
      view.setUint16(at + 10, encodePosition(last.by));
    });
    return btoa(String.fromCharCode(...bytes));
  }
}

export class TrailReceiver {
  constructor() {
    this.pieces = new Map();
  }

  clear() {
    this.pieces.clear();
  }

  // Applies a batch. Calls paint(piece) for pieces that are new or only grew;
  // returns true when something moved or vanished and all trails need repainting.
  // Corrections of less than `tolerance` px do not count: they would only make lines jagged
  // while a black hole moves them here as well.
  apply(text, paint, now = 0, tolerance = 0) {
    const raw = atob(text);
    const view = new DataView(Uint8Array.from(raw, c => c.charCodeAt(0)).buffer);
    let repaint = false;
    for (let at = 0; at + 12 <= view.byteLength; at += 12) {
      const meta = view.getUint8(at + 2);
      const id = view.getUint16(at) | (meta >> ID_HIGH_BITS & 7) << 16;
      if (meta & REMOVED) {
        if (this.pieces.delete(id)) repaint = true;
        continue;
      }
      const position = offset => view.getUint16(at + offset) / POSITION_SCALE - POSITION_OFFSET;
      const piece = {
        color: meta & 7, radius: view.getUint8(at + 3) / 16,
        ax: position(4), ay: position(6), bx: position(8), by: position(10)
      };
      // When its two ends were drawn, roughly.
      const before = this.pieces.get(id);
      piece.start = before?.start ?? now;
      if (tolerance && before && meta & RESHAPED && ['ax', 'ay', 'bx', 'by'].every(key => Math.abs(piece[key] - before[key]) < tolerance)) {
        for (const key of ['ax', 'ay', 'bx', 'by']) piece[key] = before[key];
      }
      piece.end = before && meta & RESHAPED ? before.end : now;
      this.pieces.set(id, piece);
      if (meta & RESHAPED) repaint = true;
      else paint(piece);
    }
    return repaint;
  }
}
