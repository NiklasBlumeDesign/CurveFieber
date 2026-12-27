const GAP_OPENING = 17.5; // px between the two ends of a line at a gap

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
    this.wanted = false; // has a bounty: the others score when this curve crashes
    this.resetTick = 0; // bumped on every spawn — lets bots freshen per-round state
  }

  reset(x, y, angle) {
    this.x = x;
    this.y = y;
    this.angle = angle;
    this.alive = true;
    this.leftPressed = false;
    this.rightPressed = false;
    this.switchImmuneUntil = 0;
    this.status = {};
    this.stopRewind();
    this.drift = 0;
    this.lure = null;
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
    if (this.has('speedMult')) rate *= 1.2;
    rate *= Math.sqrt(this.pace);
    return rate;
  }
  has(name) {
    return (this.status[name] || 0) > 0;
  }
}
