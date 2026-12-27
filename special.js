import { isTouchDevice } from './touch.js';

// Special rounds: now and then a round is a little different, for everyone alike.
// To add one, add an entry here. The host picks it and guests learn its number and how
// long it has been running, so whatever it does must follow from that time alone, or
// happen in the host's game (ask `game.special.running('its id')`).
//   shake(t): { x, y } in shares of the arena, angle in degrees and strength 0..1,
//             at t seconds into the round
export const SPECIAL_ROUNDS = [
  { id: 'earthquake', name: 'EARTHQUAKE', label: 'Earthquake', hint: 'Hold on tight!', icon: './textures/round_earthquake_a.png', shake: earthquake }
];

// Tremors with quiet moments in between. They get stronger and longer.
function earthquake(t) {
  const n = Math.floor((t - 2) / 6.5);
  if (n < 0) return null;
  const jitter = Math.abs(Math.sin(n * 12.9898) * 43758.5453) % 1;
  const length = 2.4 + Math.min(1.2, n * .25);
  const progress = (t - 2 - n * 6.5 - jitter * 1.8) / length;
  if (progress <= 0 || progress >= 1) return null;
  const strength = Math.min(1, .55 + n * .15) * Math.sqrt(Math.sin(progress * Math.PI));
  return {
    strength, length, burst: n,
    x: .026 * strength * (.6 * Math.sin(t * 41) + .4 * Math.sin(t * 67 + 1)),
    y: .026 * strength * (.6 * Math.sin(t * 47 + 2) + .4 * Math.sin(t * 61)),
    angle: strength * Math.sin(t * 37 + 4)
  };
}

export class SpecialRounds {
  constructor(game) {
    this.game = game;
    this.banner = document.querySelector('#round-name');
    this.reset();
  }

  // A new match starts.
  reset() {
    this.type = null;
    this.phase = 'over';      // 'soon' until the start, then 'on', then 'over'
    this.startedAt = 0;
    this.normalRounds = 0;    // since the last special one
    this.lastType = null;
    this.burst = null;
    this.strength = 0;
  }

  // Chooses what the coming round is. Never the first one, never two in a row.
  pick() {
    this.type = null;
    this.phase = 'soon';
    this.burst = null;
    const choices = SPECIAL_ROUNDS.filter(type => this.game.ui.enabledRounds[type.id]);
    if (choices.length && this.normalRounds >= 1 && (this.normalRounds >= 4 || Math.random() < .4)) {
      const others = choices.filter(type => type !== this.lastType);
      const from = others.length ? others : choices;
      this.type = this.lastType = from[Math.floor(Math.random() * from.length)];
      this.normalRounds = 0;
    } else {
      this.normalRounds++;
    }
  }

  running(id) { return this.phase === 'on' && this.type?.id === id; }

  // For the guests: [number of the round type, ms since the start, -1 before, -2 after].
  state() {
    if (!this.type) return 0;
    return [SPECIAL_ROUNDS.indexOf(this.type), this.phase === 'on' ? Math.max(0, Math.round(this.game.now - this.startedAt)) : this.phase === 'soon' ? -1 : -2];
  }

  apply(state, at) {
    this.type = Array.isArray(state) && SPECIAL_ROUNDS[state[0]] || null;
    if (!this.type) return;
    const time = Number(state[1]);
    const phase = time >= 0 ? 'on' : time === -1 ? 'soon' : 'over';
    if (phase === 'on' && (this.phase !== 'on' || Math.abs(at - time - this.startedAt) > 250)) this.startedAt = at - time;
    if (phase === 'soon') this.burst = null;
    this.phase = phase;
  }

  frame() {
    const { game } = this;
    if (game.mode === 'lobby') this.type = null;
    else if (game.mode !== 'client') {
      this.phase = game.mode !== 'playing' ? 'over' : game.now < game.startAt ? 'soon' : 'on';
      this.startedAt = game.startAt;
    }
    this.announce(this.phase === 'soon' ? this.type : null);

    const shake = this.phase === 'on' && this.type?.shake ? this.type.shake((game.now - this.startedAt) / 1000) : null;
    this.strength = shake?.strength || 0;
    // Moving the finished picture costs a phone next to nothing.
    const transform = shake ? `translate(${(shake.x * 100).toFixed(2)}%, ${(shake.y * 100).toFixed(2)}%) rotate(${shake.angle.toFixed(2)}deg)` : '';
    if (transform !== this.transform) {
      this.transform = transform;
      game.canvas.style.transform = transform;
    }
    if (shake && shake.burst !== this.burst) {
      this.burst = shake.burst;
      if (game.ui.soundEnabled) game.audio.rumble(shake.length);
      if (isTouchDevice()) navigator.vibrate?.([60, 50, 60, 50, 90, 50, 90, 50, 120, 50, 120, 50, 90, 50, 60]);
    }
  }

  announce(type) {
    if (type === this.announced) return;
    this.announced = type;
    this.banner.innerHTML = type ? `<small>Special round</small><strong>${type.name}</strong><span>${type.hint}</span>` : '';
  }
}
