import { NONE } from './ice.js';

const GAP_OPENING = 17.5; // px between the two ends of a line at a gap

// On ice a curve is like a car in a slide: it points where it is steered at once, but
// keeps gliding the old way, and the ice pulls it round only slowly. After a turn it
// swings on, unless one steers against it. Works on anything with `angle`, the way it
// glides, and `slip`, how far it points away from that, so for the bots' plans as well.
// `grip` is how fast it can be pulled round, in radians per second. As that is the same
// at any speed, a fast curve takes just as long and needs much wider turns.
const MAX_SLIP = 1.25;
export function slide(curve, turn, dt, grip) {
  const pulled = grip * Math.sin(curve.slip + turn / 2) * dt;
  curve.angle += pulled;
  curve.slip = Math.max(-MAX_SLIP, Math.min(MAX_SLIP, curve.slip + turn - pulled));
  return pulled / dt;
}

export class Player {
  constructor(config, index) {
    this.id = index;
    this.name = config.name;
    this.color = config.color;
    this.keys = { left: config.left, right: config.right };
    this.boundPadIndex = config.padIndex ?? null; // pad used for a lobby controller binding
    this.padIndex = null; // pad currently assigned by the game
    this.kind = config.kind;
    this.bot = config.kind === 'bot';
    // Bot character traits, each 0..1: low aggression avoids others / high cuts
    // them off; unpredictability 0 = wavy random curves / 1 = straight & steady;
    // creativity draws shapes; powerups chases every power-up.
    this.personality = config.personality || { aggression: 0.5, unpredictability: 0.5, creativity: 0.3, powerups: 0.5 };
    this.enabled = config.enabled;
    this.cid = config.cid ?? null; // online: which guest this curve belongs to
    this.seat = config.seat ?? 0;   // which of the people on that device
    this.remote = !!config.remote; // online: steered from another device
    this.alive = true;
    this.score = 0;
    this.roundsWon = 0;
    this.collected = 0; // power-ups in this match
    this.team = config.team ?? null; // 0 or 1 in 2 vs 2
    this.x = 0;
    this.y = 0;
    this.angle = 0;
    this.slip = 0; // on ice: how far it points away from the way it glides, in radians
    this.swing = 0; // on ice: about how fast it is turning, in radians per second
    this.ice = 0;  // grip in a round on ice, otherwise 0
    this.baseSpeed = 140;
    this.baseRadius = 4.5; // ~9px wide trail at the 1024 world scale, like the original
    this.baseTurn = 3.4; // keeps turning radius constant with the higher speed
    this.leftPressed = false;
    this.rightPressed = false;
    this.switchImmuneUntil = 0;
    this.status = {};
    this.history = []; // where the head was during the last seconds, for time travel
    this.rewind = null; // on the way back: { start, duration, cutAt }
    this.drift = 0; // radians per second that power-ups of others turn this curve
    this.held = null; // by a tentacle, see kraken.js
    this.wanted = false; // has a bounty: the others score when this curve crashes
    this.resetTick = 0; // bumped on every spawn — lets bots freshen per-round state
  }

  reset(x, y, angle) {
    this.x = x;
    this.y = y;
    this.angle = angle;
    this.slip = 0;
    this.swing = 0;
    this.ice = 0;
    this.skid = NONE; // how far its line is about to slide
    this.alive = true;
    this.leftPressed = false;
    this.rightPressed = false;
    this.switchImmuneUntil = 0;
    this.status = {};
    this.stopRewind();
    this.drift = 0;
    this.lure = null;
    this.held = null;
    this.wanted = false;
    this.pace = 1; // rises for everyone in a turbo round
    this.wantedSince = null; // when this screen first showed the crosshairs
    this.resetTick++;
  }

  stopRewind() {
    this.rewind = null;
    this.history = [];
    delete this.status.rewind;
  }

  speed() {
    let speed = this.baseSpeed;
    if (this.has('speedMult')) speed *= 2;
    if (this.has('slowMult')) speed *= .5;
    speed *= this.pace;
    return speed;
  }
  thickness() {
    let thickness = this.baseRadius * 2;
    if (this.has('thicknessMult')) thickness *= 2;
    if (this.has('slim')) thickness *= .5;
    return thickness;
  }
  // Way of the head without a line at a gap. The round ends of the line reach into it by
  // half a thickness each, so the opening is the same for thin and fat curves.
  gapLength() {
    return GAP_OPENING + this.thickness();
  }
  // Angle of one turn while a corner power-up is active, otherwise 0.
  cornerAngle() {
    return this.has('sharp') ? Math.PI / 2 : this.has('diagonal') ? Math.PI / 4 : 0;
  }
  turnRate() {
    let rate = this.baseTurn;
    // Fast power-up: sharper cornering so the doubled speed keeps a manageable turn.
    if (this.has('speedMult') && !this.ice) rate *= 1.2;
    rate *= Math.sqrt(this.pace);
    return rate;
  }
  // Turns by an angle within dt seconds.
  turn(angle, dt) {
    // The swing grows and fades gently, or the sliding line would get a corner there.
    if (this.ice) this.swing += (slide(this, angle, dt, this.ice) - this.swing) * Math.min(1, dt / .22);
    else this.angle += angle;
  }
  has(name) {
    return (this.status[name] || 0) > 0;
  }
}
