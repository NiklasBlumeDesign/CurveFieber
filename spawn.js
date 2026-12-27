// Where everyone starts: at random, but so that nobody has to fear for their life in the
// first seconds. Everyone has a free way ahead that no one else's crosses, and is heading
// for open space rather than for a wall.

const BEHIND = 30;      // length of the line that is already there at the start, in px
const AHEAD = 290;      // free way straight on, about two seconds
const LANE = 100;       // between any two of these ways, enough to turn around in
const APART = 230;      // between any two heads
const TO_WALL = 170;    // from a head to any wall
const WALL_AHEAD = 400; // from a head to the wall it is heading for, almost three seconds

const distanceToPath = (x, y, path) => {
  const { x: px, y: py, dx, dy } = path;
  const along = Math.max(-BEHIND, Math.min(path.ahead, (x - px) * dx + (y - py) * dy));
  return Math.hypot(x - px - dx * along, y - py - dy * along);
};

const cross = (a, b) => {
  const det = a.dx * b.dy - a.dy * b.dx;
  if (Math.abs(det) < 1e-9) return false;
  const x = b.x - a.x;
  const y = b.y - a.y;
  const onA = (x * b.dy - y * b.dx) / det;
  const onB = (x * a.dy - y * a.dx) / det;
  return onA > -BEHIND && onA < a.ahead && onB > -BEHIND && onB < b.ahead;
};

export function pathGap(a, b) {
  if (cross(a, b)) return 0;
  const ends = path => [-BEHIND, path.ahead].map(t => [path.x + path.dx * t, path.y + path.dy * t]);
  return Math.min(...ends(a).map(([x, y]) => distanceToPath(x, y, b)), ...ends(b).map(([x, y]) => distanceToPath(x, y, a)));
}

export function wallAhead({ x, y, dx, dy }, size) {
  return Math.min(dx > 0 ? (size - x) / dx : dx < 0 ? -x / dx : Infinity, dy > 0 ? (size - y) / dy : dy < 0 ? -y / dy : Infinity);
}

function tryPlaces(count, size, ease) {
  const places = [];
  for (let tries = 0; places.length < count; tries++) {
    if (tries > 60 * count) return null;
    const angle = Math.random() * Math.PI * 2;
    const place = {
      x: TO_WALL + Math.random() * (size - TO_WALL * 2),
      y: TO_WALL + Math.random() * (size - TO_WALL * 2),
      angle, dx: Math.cos(angle), dy: Math.sin(angle), ahead: AHEAD * ease
    };
    if (wallAhead(place, size) >= WALL_AHEAD && places.every(other =>
      Math.hypot(other.x - place.x, other.y - place.y) >= APART * ease && pathGap(place, other) >= LANE * ease)) places.push(place);
  }
  return places;
}

// Should it ever be too crowded, everyone gets a little less room.
export function startPlaces(count, size) {
  for (let ease = 1; ; ease *= .95) {
    for (let attempt = 0; attempt < 20; attempt++) {
      const places = tryPlaces(count, size, ease);
      if (places) return places;
    }
  }
}
