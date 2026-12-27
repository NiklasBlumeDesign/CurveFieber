import { Player } from './player.js';
import { CollisionWorld } from './collision.js';
import { PowerUpSystem } from './powerups.js';
import { AudioManager } from './audio.js';
import { UI } from './ui.js';
import { TouchControls, isTouchDevice } from './touch.js';
import { Online } from './online.js';

class Game {
  constructor() {
    this.canvas = document.querySelector('#game-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.width = 1024;
    this.height = 1024;
    // Phones get a canvas matched to their screen: 2048px costs frame rate there
    // without being visible.
    this.renderScale = isTouchDevice()
      ? Math.max(1, Math.min(2, Math.min(screen.width, screen.height) * (window.devicePixelRatio || 1) / this.width))
      : 2;
    this.pixelWidth = Math.round(this.width * this.renderScale);
    this.pixelHeight = Math.round(this.height * this.renderScale);
    this.canvas.width = this.pixelWidth;
    this.canvas.height = this.pixelHeight;
    this.trailCanvas = document.createElement('canvas');
    this.trailCanvas.width = this.pixelWidth;
    this.trailCanvas.height = this.pixelHeight;
    this.trailCanvasDirty = true;
    this.trailCtx = this.trailCanvas.getContext('2d');
    this.worldTransform = { a: this.renderScale, b: 0, c: 0, d: this.renderScale, e: 0, f: 0 };
    this.ctx.setTransform(this.worldTransform.a, this.worldTransform.b, this.worldTransform.c, this.worldTransform.d, this.worldTransform.e, this.worldTransform.f);
    this.trailCtx.setTransform(this.worldTransform.a, this.worldTransform.b, this.worldTransform.c, this.worldTransform.d, this.worldTransform.e, this.worldTransform.f);
    this.border = 3;
    // Inner face of the gold border stroke (drawn at inset 3 with width 6).
    this.wallInner = this.border + 3;
    this.world = new CollisionWorld(24);
    this.audio = new AudioManager();
    this.powerups = new PowerUpSystem(this);
    this.ui = new UI((configs, enabled) => this.startMatch(configs, enabled));
    this.keys = new Set();
    this.enabledPowerups = {};
    this.players = [];
    this.now = performance.now();
    this.lastTime = this.now;
    this.accumulator = 0;
    this.mode = 'lobby';
    this.switchPauseUntil = 0;
    this.roundMessage = document.querySelector('#round-message');
    this.simNow = this.now;   // time of the physics step being computed
    this.net = null;          // HostSession or ClientSession while playing online
    this.sfxCount = { pickup: 0, crash: 0, win: 0 };
    this.touch = new TouchControls(this);
    this.online = new Online(this);

    window.addEventListener('keydown', event => {
      if (event.target instanceof HTMLInputElement && event.target.type !== 'checkbox') return; // typing a name or code
      if (this.ui.handleKeydown(event)) return;
      this.keys.add(event.code);
      if (event.code === 'Space' && this.mode === 'lobby') {
        if (this.ui.screen !== 'lobby') return;
        event.preventDefault();
        document.querySelector('#play-button').click();
        return;
      }
      if (event.code === 'Space') {
        event.preventDefault();
        this.advance();
      }
      if (event.code === 'Escape' && this.mode !== 'lobby') this.leaveMatch();
    });
    window.addEventListener('keyup', event => this.keys.delete(event.code));
    // Hot-plug: re-slot pads to human players whenever a controller connects or leaves.
    for (const evt of ['gamepadconnected', 'gamepaddisconnected']) {
      window.addEventListener(evt, () => this.refreshPadAssignment());
    }
    requestAnimationFrame(time => this.loop(time));
  }

  // Space, a tap or controller A: begin the round / continue after it.
  advance() {
    if (this.net) {
      this.net.advance();
      return;
    }
    if (this.mode === 'playing' && this.now < this.startAt) {
      this.beginRound();
    } else if (this.mode === 'roundover-message') {
      this.advanceAfterWin();
    } else if (this.mode === 'roundover' || this.mode === 'matchover') {
      this.nextRound();
    }
  }

  // Start freeze is over: unfreeze play without touching trails again.
  beginRound() {
    this.startAt = this.now;
    this.world.refreshImmunity(this.now);
    this.roundMessage.textContent = '';
  }

  nextRound() {
    if (this.mode === 'matchover') this.players.forEach(player => { player.score = 0; });
    this.resetRound();
  }

  // Escape, controller B or the exit button.
  leaveMatch() {
    if (this.net) this.net.leaveMatch();
    else this.endMatchToLobby();
  }

  // Counts every sound so online guests can hear them too.
  sfx(name) {
    this.sfxCount[name]++;
    if (this.ui.soundEnabled) this.audio[name]();
  }

  startMatch(configs, enabledPowerups) {
    this.audio.ensure();
    this.enabledPowerups = enabledPowerups;
    
    // Convert lobby bindings (including any gamepad captures) to Player config format
    const playerConfigs = configs.filter(p => p.enabled).map((cfg, i) => ({
      name: cfg.name || `P${i}`, color: cfg.color, left: cfg.left || 'ArrowLeft', right: cfg.right || 'ArrowRight', kind: cfg.kind, personality: cfg.personality, enabled: true, padIndex: cfg.padIndex, cid: cfg.cid, remote: cfg.remote
    }));
    
    this.players = playerConfigs.map((cfg, i) => new Player(cfg, i));
    this.refreshPadAssignment(); // controllers slot to human players in connection order
    if (this.players.length < 2) {
      this.ui.showLobbyError('Enable at least two players.');
      return;
    }
    const humans = this.players.filter(p => !p.bot).length;
    if (!this.net && isTouchDevice() && humans > this.touch.maxPlayers) {
      this.ui.showLobbyError(`Up to ${this.touch.maxPlayers} humans can share one touchscreen.`);
      return;
    }
    this.touch.layout(this.players.filter(p => !p.bot && !p.remote).map(p => ({ id: p.id, color: p.color })));
    this.targetScore = (this.players.length - 1) * 10;
    this.ui.showGame();
    this.mode = 'playing';
    this.resetRound();
  }

  resetRound() {
    this.world.clear();
    this.net?.trailsCleared();
    this.trailCanvasDirty = false;
    this.trailCtx.save();
    this.trailCtx.setTransform(1, 0, 0, 1, 0, 0);
    this.trailCtx.clearRect(0, 0, this.trailCanvas.width, this.trailCanvas.height);
    this.trailCtx.restore();
    this.powerups.reset();
    this.wallPassUntil = 0;
    this.deathOrder = []; // players listed first die first; last survivor/winner wins the round
    this.players.forEach(p => {
      const position = this.findSpawn();
      p.reset(position.x, position.y, position.angle);
      p.gapTimer = 2.5 + Math.random() * 1.5;
      p.gapRemaining = 0;
      p.trailVisualColor = p.color;
      p.trailIdentity = p.id;
    });
    // Simulate that each curve already drew a brief trail behind its spawn point
    // so the stub is part of the persistent trail and survives into play.
    this.players.forEach(p => {
      const length = 30;
      this.drawTrail(
        p,
        p.x - Math.cos(p.angle) * length,
        p.y - Math.sin(p.angle) * length,
        p.x,
        p.y
      );
    });
    this.startAt = Infinity; // wait for spacebar to begin
    this.mode = 'playing';
    this.roundMessage.textContent = isTouchDevice() ? 'Tap to start' : 'Press Space to start';
    this.roundMessage.style.color = '#fff';
    this.roundMessage.style.textShadow = '2px 2px 3px #000';
    document.querySelector('#continue-hint').textContent = '';
    document.querySelector('#continue-hint').classList.add('hidden');
    this.ui.updateScores(this.players);
    this.net?.roundReset();
  }

  findSpawn() {
    let x, y, angle;
    for (let attempt = 0; attempt < 200; attempt++) {
      x = 200 + Math.random() * (this.width - 400);
      y = 200 + Math.random() * (this.height - 400);
      angle = Math.random() * Math.PI * 2;
      if (this.players.every(p => !p.alive || Math.hypot(p.x - x, p.y - y) > 130)) break;
    }
    return { x, y, angle };
  }

  eraseTrails() {
    this.world.clear();
    this.net?.trailsCleared();
    this.trailCanvasDirty = false;
    this.trailCtx.save();
    this.trailCtx.setTransform(1, 0, 0, 1, 0, 0);
    this.trailCtx.clearRect(0, 0, this.trailCanvas.width, this.trailCanvas.height);
    this.trailCtx.restore();
  }

  rebuildTrailCanvas() {
    if (this.mode === 'client') {
      this.net.rebuildTrailCanvas();
      return;
    }
    const identityColors = new Map();
    for (const player of this.players) {
      identityColors.set(
        player.trailIdentity ?? player.id,
        player.trailVisualColor || player.color
      );
    }
    const segments = new Set();
    for (const bucket of this.world.grid.values()) {
      for (const segment of bucket) {
        segments.add(segment);
        const identity = segment.trailIdentity ?? segment.owner;
        if (identityColors.has(identity)) {
          segment.color = identityColors.get(identity);
        }
      }
    }

    // Resetting the backing dimensions is the only way to guarantee that no
    // stale destination pixels from the previous trail color survive in gaps.
    this.trailCanvas.width = this.pixelWidth;
    this.trailCanvas.height = this.pixelHeight;
    this.trailCtx = this.trailCanvas.getContext('2d');
    this.trailCtx.setTransform(this.worldTransform.a, 0, 0, this.worldTransform.d, 0, 0);
    this.trailCtx.globalCompositeOperation = 'source-over';
    this.trailCtx.globalAlpha = 1;
    this.trailCtx.lineCap = 'round';
    for (const segment of segments) {
      this.trailCtx.strokeStyle = segment.color || '#ffffff';
      this.trailCtx.lineWidth = segment.radius * 2;
      this.trailCtx.beginPath();
      this.trailCtx.moveTo(segment.ax, segment.ay);
      this.trailCtx.lineTo(segment.bx, segment.by);
      this.trailCtx.stroke();
    }
    this.trailCanvasDirty = false;
  }

  switchPlayers() {
    const active = this.players.filter(player => player.alive);
    this.switchPauseUntil = this.now + 1000;
    this.roundMessage.textContent = 'SWITCH!';
    this.roundMessage.style.color = '#66aaff';

    if (active.length < 2) {
      this.world.refreshImmunity(this.now);
      return;
    }

    // Randomly rotate the active players by a non-zero amount. Each control
    // takes over the position, heading, trail timers, and timed powerups of
    // the player it rotates to.
    const offset = 1 + Math.floor(Math.random() * (active.length - 1));
    const snapshots = active.map(player => ({
      x: player.x,
      y: player.y,
      angle: player.angle,
      trailIdentity: player.trailIdentity ?? player.id,
      trailVisualColor: player.trailVisualColor || player.color,
      status: { ...player.status },
      gapTimer: player.gapTimer,
      gapRemaining: player.gapRemaining,
      leftPressed: player.leftPressed,
      rightPressed: player.rightPressed,
      lastSharpLeft: player.lastSharpLeft,
      lastSharpRight: player.lastSharpRight
    }));

    active.forEach((player, index) => {
      const source = snapshots[(index + offset) % active.length];
      player.x = source.x;
      player.y = source.y;
      player.angle = source.angle;
      // Only a brief 100 ms grace is needed after the one-second visual pause.
      player.switchImmuneUntil = this.switchPauseUntil + 100;
      player.status = { ...source.status };
      player.gapTimer = source.gapTimer;
      player.gapRemaining = source.gapRemaining;
      player.leftPressed = source.leftPressed;
      player.rightPressed = source.rightPressed;
      player.lastSharpLeft = source.lastSharpLeft;
      player.lastSharpRight = source.lastSharpRight;
    });

    // Reassign whole existing trail groups by the source player they came from.
    // This is deliberately done at segment level, not by segment birth time or
    // switch-boundary position, so old and new halves become one trail.
    const reassignment = new Map();
    active.forEach((player, index) => {
      const source = snapshots[(index + offset) % active.length];
      const oldIdentity = source.trailIdentity;
      reassignment.set(oldIdentity, {
        identity: player.trailIdentity ?? player.id,
        owner: player.id,
        color: player.trailVisualColor || player.color
      });
    });

    for (const bucket of this.world.grid.values()) {
      for (const segment of bucket) {
        const identity = segment.trailIdentity ?? segment.owner;
        const target = reassignment.get(identity);
        if (!target) continue;
        segment.owner = target.owner;
        segment.trailIdentity = target.identity;
        segment.color = target.color;
        this.world.touch(segment);
      }
    }

    // Rebuild the whole offscreen trail in one pass. This removes stale pixels
    // and applies one persistent control color to every segment of that trail,
    // even after repeated switches.
    this.trailCanvasDirty = true;

    this.world.refreshImmunity(this.now);
  }

  loop(timestamp) {
    this.now = timestamp;
    const elapsed = Math.min(50, timestamp - this.lastTime);
    this.lastTime = timestamp;
    this.touch.tick();
    this.pollPadMenu(); // A/Start = Space-like continue, B = Escape (works between rounds too)
    if (this.mode === 'playing') {
      this.accumulator += elapsed;
      while (this.accumulator >= 1000 / 120 && this.mode === 'playing') { // a finished round must keep its result on screen
        this.accumulator -= 1000 / 120;
        this.simNow = this.now - this.accumulator;
        this.fixedUpdate(1000 / 120 / 1000);
      }
    }
    this.net?.frame();
    this.render();
    requestAnimationFrame(time => this.loop(time));
  }

  fixedUpdate(dt) {
    if (this.now < this.switchPauseUntil) return;
    if (this.now < this.startAt) return;
    this.roundMessage.textContent = '';
    this.powerups.update();

    for (const player of this.players) {
      if (!player.alive) continue;
      if (player.status) {
        for (const key of Object.keys(player.status)) {
          if (typeof player.status[key] === 'number' && player.status[key] <= this.now) delete player.status[key];
        }
      }
    }

    // Refresh magnet field state before movement so collision checks against
    // warped trails and the repaint pass both use current field geometry.
    this.buildMagnetFields();

    for (const player of this.players) {
      if (!player.alive) continue;
      this.updatePlayer(player, dt);
      this.powerups.collect(player);
      if (this.now < this.switchPauseUntil) return;
    }

    // The switch can happen during the loop above. Stop the entire fixed tick
    // immediately: no force-field, eraser, or round-finish pass may run until
    // the one-second switch pause has ended.
    if (this.now < this.switchPauseUntil) return;

    // Force fields repel other players' headings with linear falloff. The max
    // push rate stays just under turnRate so a player steering fully into the
    // field can still penetrate it, but is steadily turned outward.
    for (const holder of this.players) {
      if (!holder.alive || !holder.has('magnet')) continue;
      const R = this.magnetRadius(holder);
      for (const p of this.players) {
        if (p === holder || !p.alive) continue;
        const dx = p.x - holder.x;
        const dy = p.y - holder.y;
        const d = Math.hypot(dx, dy);
        if (d >= R || d < 0.001) continue;
        const falloff = 1 - d / R; // linear: strongest at the centre
        const away = Math.atan2(dy, dx);
        let delta = away - p.angle;
        while (delta > Math.PI) delta -= Math.PI * 2;
        while (delta < -Math.PI) delta += Math.PI * 2;
        // Rotate toward the away direction, capped so steering can still win.
        const maxTurn = p.turnRate() * falloff * 1.9 * dt; // doubled strength
        p.angle += Math.max(-maxTurn, Math.min(maxTurn, delta));
      }
    }

    // Eraser: everything inside the white circle around an active eraser's head
    // is removed from collision immediately (the trail pixels are cleaned later,
    // once per frame in render(), to keep the 120 Hz substeps cheap).
    for (const player of this.players) {
      if (player.alive && player.has('eraser')) this.world.removeNear(player.x, player.y, this.eraserRadius(player));
    }

    const alive = this.players.filter(p => p.alive);
    if (alive.length <= 1) this.finishRound(alive);
  }

  updatePlayer(player, dt) {
    let left, right;
    if (player.bot) {
      this.updateBot(player, dt);
      left = player.leftPressed; // read AFTER the bot decided, not the stale previous frame
      right = player.rightPressed;
    } else {
      const steer = player.remote ? this.net.steerFor(player) : this.localSteer(player);
      left = steer.left;
      right = steer.right;
      player.leftPressed = left; // sent to online guests to predict this curve
      player.rightPressed = right;
    }
    if (player.has('reverse')) [left, right] = [right, left];
    // Pimmel debuff: steering fully disabled, the curve only goes straight.
    if (player.has('nosteer')) left = right = false;

    if (player.has('sharp') && !player.has('nosteer')) {
      if (left && !player.lastSharpLeft) player.angle -= Math.PI / 2;
      if (right && !player.lastSharpRight) player.angle += Math.PI / 2;
      player.lastSharpLeft = left;
      player.lastSharpRight = right;
    } else {
      const direction = (right ? 1 : 0) - (left ? 1 : 0);
      player.angle += direction * player.turnRate() * dt;
    }

    const distance = player.speed() * dt;
    const ox = player.x;
    const oy = player.y;
    let nx = ox + Math.cos(player.angle) * distance;
    let ny = oy + Math.sin(player.angle) * distance;

    const wallPass = player.has('ghost') || player.has('wallpass') || this.now < this.wallPassUntil;
    let wrapped = false;
    if (wallPass) {
      if (nx < 0) { nx += this.width; wrapped = true; }
      if (nx > this.width) { nx -= this.width; wrapped = true; }
      if (ny < 0) { ny += this.height; wrapped = true; }
      if (ny > this.height) { ny -= this.height; wrapped = true; }
    }
    // Death as soon as the head circle touches (or clips through) the gold
    // border. Skipped while ghost/wall-pass is active (edges wrap instead).
    const switchGrace = player.switchImmuneUntil > this.now;
    if (!wallPass && !switchGrace && !this.pointInsideArena(nx, ny, player.thickness() / 2)) {
      this.kill(player);
      return;
    }
    // On wrap the old head spot is on the far edge: skip trail drawing so no
    // segment spans the arena.

    // Wall-pass lets you through the border only; trails still kill (ghost phases too).
    // Magnet holders additionally phase through trail segments near their field —
    // the force field keeps them pushed away, so contact can't happen anyway.
    const magnetPhasing = player.has('magnet');
    if (!player.has('ghost')) {
      let ignore = null;
      if (magnetPhasing) {
        ignore = new Set();
        const R = this.magnetRadius(player);
        for (const s of this.world.segmentsWithin(nx, ny, R)) ignore.add(s);
      }
      if (this.world.collides(player, nx, ny, player.thickness() / 2, this.now, ignore, switchGrace)) {
        this.kill(player);
        return;
      }
    }
    // Ghost also phases through trails and stops drawing behind itself.
    if (player.has('ghost')) {
      player.x = nx;
      player.y = ny;
      return;
    }
    const movedDistance = Math.hypot(nx - ox, ny - oy);
    if (player.gapRemaining > 0) {
      // Gaps are measured in distance, not time: the physical hole in a trail is
      // always the same size and independent of speed changes. Length scales with
      // trail thickness so gaps widen/narrow when the curve gets fat/skinny.
      player.gapRemaining -= movedDistance;
      player.x = nx;
      player.y = ny;
      return;
    }
    if (player.gapTimer === undefined) player.gapTimer = 2.5 + Math.random() * 1.5;
    player.gapTimer -= dt;
    if (player.gapTimer <= 0) {
      // Fixed physical size: ~2.5x the current line width, so it always looks the
      // same and widens/narrows when fat/skinny modifies the thickness.
      player.gapRemaining = Math.max(10, player.thickness() * 2.5) * 1.07; // gaps 7% wider
      player.gapTimer = 2.5 + Math.random() * 1.5;
      player.x = nx;
      player.y = ny;
      return;
    }
    if (!wrapped && Math.hypot(nx - ox, ny - oy) < this.width / 2) {
      this.drawTrail(player, ox, oy, nx, ny);
    }
    player.x = nx;
    player.y = ny;
  }

  // Keyboard, controller and touch input of a human at this device.
  localSteer(player) {
    const pad = this.padFor(player);
    const touch = this.touch.steer(player.id);
    return {
      left: this.keys.has(player.keys.left) || (pad ? pad.left : false) || touch.left,
      right: this.keys.has(player.keys.right) || (pad ? pad.right : false) || touch.right
    };
  }

  drawTrail(player, ax, ay, bx, by) {
    const radius = player.thickness() / 2;
    const trailColor = player.trailVisualColor || player.color;
    this.trailCtx.save();
    this.trailCtx.strokeStyle = trailColor;
    this.trailCtx.lineWidth = radius * 2;
    this.trailCtx.lineCap = 'round';
    this.trailCtx.beginPath();
    this.trailCtx.moveTo(ax, ay);
    this.trailCtx.lineTo(bx, by);
    this.trailCtx.stroke();
    this.trailCtx.restore();
    const segment = { owner: player.id, trailIdentity: player.trailIdentity ?? player.id, ax, ay, bx, by, radius, born: this.now, color: trailColor, naturalLen: Math.hypot(bx - ax, by - ay) };
    // If this line is drawn inside the drawer's OWN active force field (which is
    // right around their head), exempt it from warping so the freshly drawn trail
    // doesn't get shoved sideways. The exemption is time-limited (~1s): after that
    // the segment can be displaced normally, so driving back near own old trail
    // still pushes it aside.
    const mx = (ax + bx) / 2;
    const my = (ay + by) / 2;
    for (const f of this.world.magnetFields) {
      // Whole stretch of trail directly behind the head stays rigid up to f.selfExempt.
      if (f.ownerId === player.id && Math.hypot(mx - f.x, my - f.y) < f.selfExempt) {
        segment.noSelfWarpUntil = this.now + 1000;
        break;
      }
    }
    this.world.addSegment(segment);
    this.net?.trackSegment(player, segment);
  }

  // Magnet fields permanently bend nearby trail geometry: bakeMagnetWarps() moves
  // stored segment endpoints outward and re-buckets them, so the deformation is
  // part of the world state — pushed lines stay pushed forever (no restore on
  // expiry or death). The magnetic field follows the holder while active, so new
  // segments entering the band are baked every tick too.
  buildMagnetFields() {
    if (!this.magnetFieldSince) this.magnetFieldSince = new Map();
    const fields = [];
    const holders = new Set();
    for (const player of this.players) {
      if (player.alive && player.has('magnet')) {
        holders.add(player.id);
        // Ramp strength in over ~600 ms so activating the field doesn't snap the
        // surrounding trails away instantly — the bend builds up smoothly instead.
        let since = this.magnetFieldSince.get(player.id);
        const justActivated = since === undefined;
        if (since === undefined) {
          since = this.now;
          this.magnetFieldSince.set(player.id, since);
        }
        const intensity = Math.min(1, (this.now - since) / 600);
        const eased = intensity * (2 - intensity); // ease-out
        const R = this.magnetRadius(player);
        // selfExempt: how far behind the head freshly drawn trail stays rigid
        // (exempt from force-field warping). Single tunable knob used by both
        // drawTrail() and collision.js's lift check.
        const selfExempt = R * (3 / 2); // slightly trimmed from the previous 16/9
        if (justActivated) {
          // Retro-exemption: trail drawn BEFORE the magnet existed has no flag, so
          // the very first bake would yank everything right around the head. Mark
          // the holder's existing segments inside the exemption zone now; the mark
          // expires after ~1s, exactly like freshly drawn segments.
          for (const s of this.world.segmentsWithin(player.x, player.y, selfExempt + 6)) {
            if (s.owner === player.id) s.noSelfWarpUntil = this.now + 1000;
          }
        }
        fields.push({ ownerId: player.id, x: player.x, y: player.y, R, maxPush: R * 0.75 * eased, selfExempt });
      }
    }
    for (const id of this.magnetFieldSince.keys()) if (!holders.has(id)) this.magnetFieldSince.delete(id);
    this.world.magnetFields = fields;
    if (fields.length) this.world.bakeMagnetWarps(this.now); // queues repaint disks
  }

  // Paint pending magnet-bend disks from stored (already displaced) geometry into
  // the persistent trail layer. Only touched once per field-tick that moved
  // segments, then cleared — nothing to do when no magnet warping happened.
  repaintWarpedRegions() {
    const world = this.world;
    const disks = world.pendingRepaints;
    if (!disks.length) return;
    world.pendingRepaints = [];

    for (const d of disks) {
      const margin = 14; // round caps + half line width at the rim
      const clearR = d.R + 8; // d.R already includes maxPush displacement range
      const segs = world.segmentsWithin(d.x, d.y, clearR + margin);
      this.trailCtx.save();
      this.trailCtx.globalCompositeOperation = 'destination-out';
      this.trailCtx.beginPath();
      this.trailCtx.arc(d.x, d.y, clearR, 0, Math.PI * 2);
      this.trailCtx.fill();
      this.trailCtx.globalCompositeOperation = 'source-over';
      this.trailCtx.beginPath();
      this.trailCtx.arc(d.x, d.y, clearR + margin, 0, Math.PI * 2);
      this.trailCtx.clip();
      this.trailCtx.lineCap = 'round';
      for (const s of segs) {
        // geometry already reflects the permanent bend — stroke it as stored; the
        // clip keeps the repaint confined so untouched areas remain byte-identical.
        this.trailCtx.strokeStyle = s.color || '#ffffff';
        this.trailCtx.lineWidth = s.radius * 2;
        this.trailCtx.beginPath();
        this.trailCtx.moveTo(s.ax, s.ay);
        this.trailCtx.lineTo(s.bx, s.by);
        this.trailCtx.stroke();
      }
      this.trailCtx.restore();
    }
  }


  eraserRadius(player) {
    // Circle is 3x the size of the yellow head-tip dot.
    return player.thickness() / 2 * .8 * 3;
  }

  magnetRadius(player) {
    // Force field is 2/3 of the previous size (16x the yellow head-tip dot).
    return player.thickness() / 2 * .8 * 16;
  }

  // Gamepad support: controllers are matched to human players by gamepad.index,
  // which stays fixed while a pad is connected. pad.id is only the model name, so
  // two controllers of the same model share it. Players who bound controller
  // inputs in the lobby steer with exactly those; everyone else gets the default
  // layout: D-pad, bumpers LB/RB, triggers LT/RT, or left stick past the dead
  // zone. A/Start acts as Space for round start / continue; B returns to lobby.
  padFor(player) {
    if (player.bot || player.padIndex == null) return null;
    const pad = this.getPad(player.padIndex);
    if (!pad) return null;
    const btn = i => {
      const b = pad.buttons[i];
      return !!(b && (b.pressed || b.value > .4));
    };
    const stick = pad.axes && pad.axes.length > 0 ? pad.axes[0] : 0;
    if (this.usesPadBinding(player)) {
      const held = (code, stickHeld) => {
        if (code === 'STICK') return stickHeld;
        return this.isPadCode(code) && btn(Number(code.slice(8)));
      };
      return { left: held(player.keys.left, stick < -.35), right: held(player.keys.right, stick > .35) };
    }
    // D-pad, bumpers/triggers, or stick. Some pads report dpad as axes 9/10 when
    // "standard mapping" isn't offered — accept those too.
    let left = btn(14) || btn(4) || btn(6);
    let right = btn(15) || btn(5) || btn(7);
    if (pad.axes && pad.axes.length > 9) { // XInput: 8=dpad-up, 9=down, 10=left, 11=right as signed axes in some drivers
      if (pad.axes[10] < -.5) left = true;
      if (pad.axes[11] > .5) right = true;
    }
    if (stick < -.35) left = true;
    if (stick > .35) right = true;
    return { left, right };
  }

  isPadCode(code) {
    return typeof code === 'string' && (code.startsWith('GAMEPAD_') || code === 'STICK');
  }

  usesPadBinding(player) {
    return this.isPadCode(player.keys.left) || this.isPadCode(player.keys.right);
  }

  // Look up a connected pad by its gamepad.index.
  getPad(index) {
    const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()) : [];
    return pads.find(pad => pad && pad.connected && pad.index === index) || null;
  }

  // Menu actions from any connected pad: A/Start presses like Space, B escapes.
  pollPadMenu() {
    if (!this.padMenuPrev) this.padMenuPrev = new Map();
    const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()) : [];
    // Chrome hides gamepads until the page has been focused/interacted with — or
    // the pad was plugged in before the page loaded. Retry assignments occasionally
    // while any human player still lacks a controller (once per second at 60fps).
    if (this._padRetry === undefined) this._padRetry = 0;
    this._padRetry++;
    if (this._padRetry % 60 === 0) {
      if (!pads.some(p => p && p.connected) || this.players.some(p => !p.bot && p.padIndex == null)) this.refreshPadAssignment();
    }
    const btnDown = (pad, i) => !!(pad.buttons[i] && (pad.buttons[i].pressed || pad.buttons[i].value > .4));
    // Xbox One pads often lack the "standard" mapping hint on Windows; also poll
    // Start/Select by their XInput indices as a fallback.
    for (const pad of pads) {
      if (!pad || !pad.connected) continue;
      // A and B only act as menu buttons while nobody steers with them on this pad.
      const steers = code => this.mode !== 'lobby' && this.players.some(p =>
        !p.bot && p.padIndex === pad.index && (p.keys.left === code || p.keys.right === code));
      const a = (btnDown(pad, 0) && !steers('GAMEPAD_0')) || btnDown(pad, 9);
      const b = btnDown(pad, 1) && !steers('GAMEPAD_1');
      const prev = this.padMenuPrev.get(pad.index) || {};
      this.padMenuPrev.set(pad.index, { a, b });
      // A press that is being captured as a key binding must not reach the menu,
      // not even while the button is still held after the capture finished.
      if (this.ui.binding) continue;
      if (this.ui.capturedPadIndex === pad.index) {
        if (a || b) continue;
        this.ui.capturedPadIndex = null;
      }
      if (a && !prev.a) window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
      if (b && !prev.b && this.mode !== 'lobby') window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape' }));
    }
  }

  // Assign connected controllers to human players. Existing assignments are kept
  // while their pad is connected. Players who bound a controller in the lobby get
  // the pad they pressed (two players may share one pad with different buttons);
  // the remaining humans fill the free pads in roster order. Runs on
  // connect/disconnect and at match start.
  refreshPadAssignment() {
    const pads = navigator.getGamepads ? Array.from(navigator.getGamepads()).filter(p => p && p.connected) : [];
    const connected = index => index != null && pads.some(p => p.index === index);
    const humans = this.players.filter(p => !p.bot && !p.remote);
    const taken = new Set();
    for (const player of humans) {
      if (!connected(player.padIndex)) {
        player.padIndex = this.usesPadBinding(player) && connected(player.boundPadIndex) ? player.boundPadIndex : null;
      }
      if (player.padIndex != null) taken.add(player.padIndex);
    }
    const queue = humans.filter(p => p.padIndex == null)
      .sort((a, b) => this.usesPadBinding(b) - this.usesPadBinding(a));
    const free = pads.filter(p => !taken.has(p.index));
    for (const player of queue) {
      if (!free.length) return;
      player.padIndex = free.shift().index;
    }
  }

  pointInsideArena(x, y, r = 0) {
    const lo = this.wallInner + r;
    return x >= lo && x <= this.width - lo && y >= lo && y <= this.height - lo;
  }

  updateBot(player, dt) {
    // Trajectory-planner bot AI: instead of picking an angle from a probe, the
    // bot SIMULATES its own movement forward for ~2.5s with a handful of held
    // steering patterns (left / gently-left / straight / gently-right / right),
    // checking every simulated step against walls, all trails and predicted
    // enemy heads. The plan that survives longest (with clearance as tiebreaker)
    // wins; the current hold is biased so behavior stays smooth & wave-free.
    // Personality traits only tilt choices *between already-safe plans*:
    //  - aggression: high = mild attraction toward enemies, low = distance
    //  - powerups:   seeks live power-up items when safe
    //  - creativity/unpredictability: small style flavors on safe options
    const pers = player.personality || { aggression: .5, unpredictability: .5, creativity: .3, powerups: .5 };
    if (!this.botStates) this.botStates = new Map();
    let st = this.botStates.get(player.id);
    if (!st) this.botStates.set(player.id, (st = { hold: 0, art: null, artTimer: 2, tick: -1 }));
    if (st.tick !== player.resetTick) {
      st.hold = 0; st.art = null; st.artTimer = 2 + Math.random() * 3; st.tick = player.resetTick;
    }

    const norm = a => Math.atan2(Math.sin(a), Math.cos(a));
    // Traits near the middle (≈.5) are OFF; only clear deviations act.
    const dev = v => { const d = Math.abs(v - .5) * 2; return d < .3 ? 0 : (d - .3) / .7; };

    const r = player.thickness() / 2 + 3;
    const wallPass = player.has('ghost') || player.has('wallpass');
    // Approximate any active global wall-pass so the plan doesn't fear walls the bot phases through.
    const simWallPass = wallPass || this.now < this.wallPassUntil - 300;

    const sharpT = player.has('sharp') ? 5 : (player.statuses ? [...player.statuses.values()].find(s => s.id === 'sharp') : null);
    // If OUR steering is currently the 90°-snap debuff, planned smooth arcs are a lie:
    // every key press rotates instantly. Model it exactly instead — constant-curvature
    // plans become meaningless, so rank by survival under snap turns only.
    const sharpMode = !!player.has('sharp');

    // --- simulate one steering pattern forward -----------------------------
    // turn: constant held angular steer applied during the simulation.
    // Returns how long (seconds) the curve would survive before hitting a wall,
    // trail or predicted enemy head, plus average clearance to nearby trails.
    const LOOKAHEAD = 5.0;                    // ~700px at base speed — deep foresight
    const SIM_DT = 1 / 30;
    // phases: array of [turn, seconds] segments (last one may be shorter than the
    // horizon). Multi-phase plans let a bot "cruise straight, then peel away late"
    // instead of committing to a constant curvature that self-crosses or dies.
    const simulatePattern = (phases, soft) => {
      let x = player.x, y = player.y, ang = player.angle, t = 0;
      let phIdx = 0, phEnd = phases[0][1];
      let minClear = Infinity, clearSum = 0, steps = 0;
      let minWall = Infinity;                 // closest the path gets to a wall
      const ghostSafe = player.has('ghost');
      // Visited-cell history so tight circles don't look "safe" just because the
      // planner only tests existing world geometry. Re-entering a cell after the
      // real immumeMs window has passed means crossing your own fresh trail → die.
      const visited = new Map();
      // Every sampled point of this plan becomes a virtual own-trail segment.
      // Checking "would the head be inside one of those segments' kill zone at
      // time t?" mirrors the real immunity rule exactly (segments younger than
      // immuneMs can't kill their owner) — no cell-key approximations that make
      // plans falsely safe about re-crossing their own line.
      // Bucket for fast O(1) lookup: key = ((gx<<12) + gy). Self-cross uses bucketed point checks.
      const selfPts = new Map();
      const addSelfPt = (x, y, t) => {
        const gx = Math.floor(x / 32); // ~48px spacing → 3 buckets per axis for radius check
        const gy = Math.floor(y / 32);
        const k = ((gx) << 12) + (gy & 0xFFF);   // keep y within low bits so key fits int32
        let b = selfPts.get(k); if (!b) { b = []; selfPts.set(k, b); }
        b.push({ x, y, t });
      };
      // Sharp-corner snap state for the simulation (only meaningful in sharpMode).
      let sharpAng = player.angle, lastL = false, lastR = false;
      while (t < LOOKAHEAD - 1e-9) {
        if (t >= phEnd - 1e-9 && phIdx < phases.length - 1) { phIdx++; phEnd += phases[phIdx][1]; }
        if (sharpMode) {
          // Mirror the executor's bang-bang output for this pattern phase exactly:
          // duty cycling of a held direction; each rising edge snaps ±90° while
          // held, and updatePlayer swaps inputs under 'reverse' (compensated at
          // execution, so here we just use the world-space desire).
          const want = phases[phIdx][0];
          const d = want < 0 ? -1 : want > 0 ? 1 : 0;
          const dutyN = Math.max(1, Math.round((Math.abs(want) / RATE) * 120));
          const on = d !== 0 && (Math.floor(t * 120) % dutyN) < (Math.abs(want) / RATE) * dutyN;
          const L = d < 0, R = d > 0;
          if (L && !lastL) sharpAng -= Math.PI / 2;
          if (R && !lastR) sharpAng += Math.PI / 2;
          lastL = L; lastR = R;
          ang = sharpAng;
        } else {
          // Human steering is binary: held left/right applies the full turn rate,
          // while gentle arcs are produced by tapping/duty-cycling that key.
          // Mirror that behavior in the planner instead of inventing a fractional
          // turn rate that updatePlayer never actually applies.
          const want = phases[phIdx][0];
          const desired = want < 0 ? -1 : want > 0 ? 1 : 0;
          const duty = Math.min(1, Math.abs(want) / player.turnRate());
          const ticks = Math.max(1, Math.round(1 / duty));
          const step = Math.floor(t / SIM_DT);
          const keyOn = desired !== 0 && step % ticks < duty * ticks;
          ang += (keyOn ? desired : 0) * player.turnRate() * SIM_DT;
        }
        const sp = player.speed() * SIM_DT;
        let nxp = x + Math.cos(ang) * sp;
        let nyp = y + Math.sin(ang) * sp;
        if (!simWallPass && !ghostSafe && !this.pointInsideArena(nxp, nyp, r)) {
          return { survived: t + SIM_DT, reason: 'wall', minClear: 60, avgClear: steps ? clearSum / steps : 45, minWall };
        }
        // Wrap simulation matches ghost wrap behavior for planning purposes.
        if (simWallPass || ghostSafe) {
          if (nxp < 0) nxp += this.width; else if (nxp >= this.width) nxp -= this.width;
          if (nyp < 0) nyp += this.height; else if (nyp >= this.height) nyp -= this.height;
        }
        const gk = ((nxp / 8) | 0) * 4096 + ((nyp / 8) | 0);
        // Self-cross check: bucketed point-vs-path test. A planned point drawn at
        // time pt is lethal from pt + immuneSec onward — mirrors real immunity rules.
        const impS = this.world.immuneMs / 1000;
        const lim2s = (() => { const l = player.thickness(); return l * l; })(); // head half-thickness + trail half-thickness
        const cgx = Math.floor(nxp / 32), cgy = Math.floor(nyp / 32);
        for (let gx = cgx - 1; gx <= cgx + 1; gx++) for (let gy = cgy - 1; gy <= cgy + 1; gy++) {
          const bucket = selfPts.get(((gx) << 12) + (gy & 0xFFF));
          if (!bucket) continue;
          for (const sp2 of bucket) {
            if (t < sp2.t + impS) continue;         // still immune — cannot die here
            const dx2 = nxp - sp2.x, dy2 = nyp - sp2.y;
            if (dx2 * dx2 + dy2 * dy2 < lim2s) {
              return { survived: t, reason: 'self-cross', minClear: 0, avgClear: steps ? clearSum / steps : 0, minWall };
            }
          }
        }
        // Trail collision (real geometry — includes enemy trails, so enemies are
        // avoided through actual world data instead of fragile head predictions).
        if (!ghostSafe && this.world.collides(player, nxp, nyp, r, this.now + t * 1000)) {
          return { survived: t + SIM_DT, reason: 'trail', minClear: 0, avgClear: steps ? clearSum / steps : 0, minWall };
        }
        // Moving-threat check: each living enemy has a predicted future path (built
        // in EP below) showing where their trail will be drawn over the next ~2.5s.
        // Points already "born" by time t block our plan; humans get a swept capsule.
        if (!soft && !ghostSafe && enemyThreatHit(nxp, nyp, t)) {
          return { survived: t, reason: 'enemy', minClear: 0, avgClear: steps ? clearSum / steps : 0, minWall };
        }
        // Clearance is a secondary tiebreaker, so sample it every third planned
        // point. Collision and wall checks remain exact on every simulation step,
        // avoiding hundreds of unnecessary Set allocations per bot re-plan.
        let bestClear = 60;
        if (steps % 3 === 0) {
          const near = this.world.segmentsWithin(nxp, nyp, 60);
          bestClear = Infinity;
          for (const s of near) {
            if (s.owner === player.id && this.now - s.born < this.world.immuneMs + t * 1000) continue;
            const d = this.world.segmentDistance(nxp, nyp, s.ax, s.ay, s.bx, s.by);
            const c = d - r - s.radius;
            if (c < bestClear) bestClear = c;
          }
          if (bestClear === Infinity) bestClear = 60;
          else bestClear = Math.max(0, bestClear);
        }
        if (bestClear < minClear) minClear = bestClear; // worst-case margin along the plan
        clearSum += Math.min(bestClear, 45);            // open-space integral: seek sparse regions
        // Wall margin along this path — deep foresight into edges even when trails tie.
        if (!simWallPass && !ghostSafe) {
          const wm = Math.min(nxp - this.wallInner, this.width - this.wallInner - nxp, nyp - this.wallInner, this.height - this.wallInner - nyp);
          if (wm < minWall) minWall = wm;
        }
        addSelfPt(nxp, nyp, t);
        steps++;
        x = nxp; y = nyp; t += SIM_DT;
      }
      return { survived: LOOKAHEAD, reason: 'none', minClear: steps === 0 ? 60 : minClear, avgClear: steps ? clearSum / steps : 45, minWall };
    };

    // --- enemy head threat -----------------------------------------------
    // SIMPLE greedy core (the version users liked best): no phantom corridors.
    // Real geometry (walls, existing trails incl. enemies, own trail with the
    // immunity window) is checked exactly; living enemy heads contribute only a
    // short swept capsule along their current heading (~0.9s). Everything else
    // is handled by re-planning at 12 Hz as real trails materialize — breadcrumb
    // prediction of enemy plans over-blocked when bots bunched up and made every
    // candidate look instantly doomed (random-walk deaths).
    const EP = [];
    for (const other of this.players) {
      if (other === player || !other.alive) continue;
      const sp = other.speed ? Math.max(60, other.speed()) : 140;
      const halfTh = (other.thickness ? other.thickness() / 2 : 5);
      EP.push({ a0x: other.x, a0y: other.y, a0ang: other.angle, sp, halfTh });
    }
    const enemyThreatHit = (px, py, t) => {
      for (const e of EP) {
        const sweep = Math.min(t, 0.9);
        if (sweep <= 0) continue;
        const ax = e.a0x, ay = e.a0y, bx2 = ax + Math.cos(e.a0ang) * e.sp * sweep, by2 = ay + Math.sin(e.a0ang) * e.sp * sweep;
        const abx = bx2 - ax, aby = by2 - ay;
        const apx = px - ax, apy = py - ay;
        const len2 = abx * abx + aby * aby;
        let proj = len2 > 0 ? (apx * abx + apy * aby) / len2 : 0;
        proj = Math.max(0, Math.min(1, proj));
        const cx = px - (ax + abx * proj), cy = py - (ay + aby * proj);
        const rad = r + e.halfTh + 6;
        if (cx * cx + cy * cy < rad * rad) return true;
      }
      return false;
    };

    // --- candidate steering patterns ---------------------------------------
    const RATE = player.turnRate();
    // Patterns are now PHASE SEQUENCES [turn, seconds]; the first phase fills any
    // remaining horizon. Cruise candidates (straight / quarter-lock arcs) give the
    // classic wide-sweep driving; LATE-PEEL candidates ("what everyone was missing")
    // cruise straight for 2–3.5s and THEN arc away at half/quarter lock. A single
    // constant-curvature pattern either self-crosses or hits a wall, but "straight
    // now, turn late" survives both dense trails and edges far longer — and keeps
    // the trail layout clean (long straight runs) instead of loopy spaghetti, which
    // in turn lowers everyone's death rate over a full round.
    const t = -RATE; // sign-agnostic helper below
    const cruise = [
      { label: 'straight', phases: [[0, LOOKAHEAD]] },
      { label: 'softL',  phases: [[-RATE * .25, LOOKAHEAD]] },
      { label: 'softR',  phases: [[ RATE * .25, LOOKAHEAD]] }
    ];
    // Immediate hard-lock candidates WITHOUT any straight lead-in. The late-peel
    // set all begin straight/soft, so in a crowded spot every candidate funnels
    // through the same congested corridor and they die en masse; full-lock L/R give
    // the planner an actual escape vector when surrounded.
    const evade = [
      { label: 'hardL', phases: [[-RATE, LOOKAHEAD]] },
      { label: 'hardR', phases: [[ RATE, LOOKAHEAD]] },
      { label: 'medL',  phases: [[-RATE * .5, LOOKAHEAD]] },
      { label: 'medR',  phases: [[ RATE * .5, LOOKAHEAD]] }
    ];
    const mk = (label, preT, preDur, postTurn) => ({
      label,
      phases: [[preT, Math.min(preDur, LOOKAHEAD)], [postTurn, LOOKAHEAD - Math.min(preDur, LOOKAHEAD)]]
    });
    const patterns = cruise.concat(evade, [
      // late peel L: straight/soft for 2–3.5s then medium arc away
      mk('L_straight2',   0,           2.0, -RATE * .5),
      mk('L_straight25',  0,           2.5, -RATE * .5),
      mk('L_straight35',  0,           3.5, -RATE * .5),
      mk('L_soft15_25',   -RATE * .25, 1.5, -RATE * .5),
      mk('L_soft15_25b',  -RATE * .25, 1.5, -RATE * .25),
      mk('L_straight2_hard', 0,        2.0, -RATE),
      // late peel R (mirrors)
      mk('R_straight2',   0,           2.0,  RATE * .5),
      mk('R_straight25',  0,           2.5,  RATE * .5),
      mk('R_straight35',  0,           3.5,  RATE * .5),
      mk('R_soft15_25',    RATE * .25, 1.5,  RATE * .5),
      mk('R_soft15_25b',   RATE * .25, 1.5,  RATE * .25),
      mk('R_straight2_hard', 0,        2.0,  RATE)
    ]);

    // Creativity flavor: occasionally favor a gentle sustained arc (draws
    // loopy shapes) when that trait deviates and the arc is safe.
    const cr = dev(pers.creativity);
    if (cr > 0 && !st.art) {
      st.artTimer -= dt;
      if (st.artTimer <= 0) {
        st.art = Math.random() < .5 ? 'softL' : 'softR';
        st.artTimer = 2.5 + Math.random() * 2.5;
      }
    }

    // Power-up attraction target (only when trait deviates).
    let puItem = null, puDist = Infinity;
    const pw = dev(pers.powerups);
    if (pw > 0) {
      for (const item of this.powerups.items) {
        const d = Math.hypot(item.x - player.x, item.y - player.y);
        if (d < 400 && d < puDist) { puDist = d; puItem = item; }
      }
    }

    // Aggression target: nearest living enemy.
    let enemy = null, enemyDist = Infinity;
    const rawAggression = Math.max(0, Math.min(1, pers.aggression == null ? .5 : pers.aggression));
    const ag = dev(rawAggression);
    // Even balanced bots keep a mild interception instinct. This is a noticeable
    // baseline pursuit trait, while values above/below .5 remain meaningfully
    // more aggressive or evasive.
    const agStrength = .35 + Math.max(0, rawAggression - .5) * 2.2 + (rawAggression < .5 ? ag * .25 : 0);
    for (const other of this.players) {
      if (other === player || !other.alive) continue;
      const d = Math.hypot(other.x - player.x, other.y - player.y);
      if (d < enemyDist) { enemyDist = d; enemy = other; }
    }

    // Re-plan at ~12 Hz instead of every physics tick: cheaper, and the duty
    // cycling below already stretches the decision smoothly over time.
    st.planTimer = (st.planTimer || 0) - dt;
    const needReplan = !st.best || st.planTimer <= 0;
    if (!needReplan) {
      // Execute the already-selected plan without re-running trajectory
      // simulation. This keeps the 120 Hz physics loop cheap while the plan
      // itself is refreshed only ~12 times per second.
      if (!st.lastPlan || st.best.pat.label !== st.appliedLabel) {
        st.planElapsed = 0;
        st.appliedLabel = st.best.pat.label;
      }
      const elapsedInPlan = (st.planElapsed || 0) + dt;
      st.planElapsed = Math.min(elapsedInPlan, LOOKAHEAD);
      let curPhase = st.best.pat.phases[0];
      let cum = 0;
      for (const ph of st.best.pat.phases) {
        if (elapsedInPlan < cum + ph[1] - 1e-6 || ph === st.best.pat.phases[st.best.pat.phases.length - 1]) {
          curPhase = ph;
          break;
        }
        cum += ph[1];
      }
      const desired = curPhase[0] < 0 ? -1 : curPhase[0] > 0 ? 1 : 0;
      const duty = Math.min(1, Math.abs(curPhase[0]) / RATE);
      player.leftPressed = false;
      player.rightPressed = false;
      if (desired !== 0) {
        if (st.arcSide === desired) st.arcHold = (st.arcHold || 0) + dt;
        else {
          st.arcSide = desired;
          st.arcHold = dt;
        }
      } else {
        st.arcSide = 0;
        st.arcHold = 0;
      }
      const flip = player.has('reverse') ? -1 : 1;
      if (desired !== 0) {
        st.phase = (st.phase || 0) + 1;
        const ticks = Math.round(1 / duty);
        if (st.phase % ticks < duty * ticks) {
          if (desired * flip < 0) player.leftPressed = true;
          else player.rightPressed = true;
        }
      }
      st.lastDesired = desired;
      return;
    }
    // Plan commitment: once a FULL-HORIZON plan is picked, keep executing it on
    // every re-plan tick as long as re-simulating that SAME pattern still looks
    // safe. Only when the committed plan degrades below the horizon do we search
    // for a new one. Bots therefore drive smooth arcs ("original AI" feel) and
    // never saw left-right on near-equal scores (the old "waving" look).
    // Score function — survival-dominant ranking.
    const scoreOf = (sim) => {
      // Survival is ranked FIRST by bin: any plan surviving the full horizon beats
      // all truncated plans. Within a survival band, open space + wall margin pick
      // the cleanest route between equally-surviving options (anti-cascade: bots
      // keep circulating in sparse regions instead of crowding into trails).
      // Survival bins: plans that reach the horizon win outright. Within a band,
      // OPEN SPACE dominates — the cascade killer is steering into dense trail
      // zones; a route through emptiness with moderate survival beats one that
      // grazes trails for slightly longer (that just delays death inside traffic).
      const full = sim.survived >= LOOKAHEAD - .05;
      let s = full ? 1e6 : Math.floor(sim.survived / 1.0) * 400;
      const avgC = sim.avgClear === undefined ? 30 : Math.min(sim.avgClear, 60);
      s += avgC * 14;
      if (!full) s += Math.min(sim.minClear, 45) * 1.2;
      if (!simWallPass && !player.has('ghost')) {
        const wm = sim.minWall === Infinity ? 500 : sim.minWall;
        s += Math.min(wm, 120) * 1.6; // stay away from edges — deaths cluster there
      } else s += 40;
      return s;
    };
    // Stickiness: the previously executed pattern gets a head-start bonus equal
    // to a fraction of its own survival score. Alternatives only win when they
    // are CLEARLY better, so bots keep smooth arcs even in dense mid-games where
    // nothing survives long (no flip-flopping → no "waving").
    const stickSurv = st.lastPlanSurv !== undefined ? st.lastPlanSurv : 0;
    // A much smaller stickiness bonus prevents repeated full-lock arcs from
    // becoming involuntary spirals. Smoothness comes from the continuity bias,
    // not a huge score veto that freezes the bot onto one side.
    const stickBonus = (stickSurv >= LOOKAHEAD - .05 ? 1000 : Math.floor(stickSurv) * 400) * .18 + 180;
    let best = null;
    if (window.__dbg) st._all = [];
    for (const pat of patterns) {
      const sim = simulatePattern(pat.phases);
      // Survival is dominant, with open space and wall margin as secondary terms.
      let score = scoreOf(sim);

      // Continuity: bias toward the currently commanded steer for smooth driving.
      const curTurn = (st.lastDesired || 0) * RATE;
      const startTurn = pat.phases[0][0];
      if (startTurn === 0 && curTurn !== 0) score -= Math.min(.4, Math.abs(curTurn) / RATE);         // hesitation penalty
      else score += .3 - Math.abs(startTurn - curTurn) / RATE * .3; // smooth transitions

      // Break sustained one-way arcs instead of allowing a personality or
      // candidate tie to turn the bot into a permanent spiral. Straightening or
      // reversing is rewarded after 1.25 seconds of continuous turning.
      const spiralGuard = (st.arcHold || 0) > 1.25 ? (st.arcSide || 0) : 0;
      if (spiralGuard !== 0) {
        const lastTurn = pat.phases[pat.phases.length - 1][0];
        if (lastTurn * spiralGuard > 0) score -= 14000;
        if (lastTurn === 0) score += 3500;
        if (lastTurn * spiralGuard < 0) score += 1800;
      }

      const safeEnough = sim.survived >= LOOKAHEAD * .96 || sim.survived >= 1.2;

      if (safeEnough && enemy) {
        // Intercept the enemy's projected position rather than merely steering
        // toward the position where it is now. This makes aggressive bots cut
        // across headings and form a real blockade instead of chasing tails.
        const enemySpeed = enemy.speed ? enemy.speed() : 140;
        const leadTime = enemyDist < 180 ? .9 : enemyDist < 450 ? 1.35 : 1.7;
        const ex = enemy.x + Math.cos(enemy.angle) * enemySpeed * leadTime;
        const ey = enemy.y + Math.sin(enemy.angle) * enemySpeed * leadTime;
        let projectedTurn = 0;
        let elapsed = 0;
        for (const phase of pat.phases) {
          const dur = Math.min(phase[1], Math.max(0, 1.8 - elapsed));
          projectedTurn += phase[0] * dur;
          elapsed += dur;
          if (elapsed >= 1.8) break;
        }
        const projectedAngle = norm(player.angle + projectedTurn);
        const aim = Math.atan2(ey - player.y, ex - player.x);
        const headingAlignment = Math.cos(norm(projectedAngle - aim));

        if (rawAggression >= .5) {
          const aggressionWeight = .35 + (rawAggression - .5) * 2.2;
          const closePressure = enemyDist < 260 ? 1.5 : enemyDist < 500 ? 1.15 : .75;
          score += headingAlignment * 900 * aggressionWeight * closePressure;
          // Reward a pattern that crosses the enemy's forward path. It makes
          // high-aggression bots cut off escape routes rather than follow in line.
          const toEnemyAngle = Math.atan2(enemy.y - player.y, enemy.x - player.x);
          const crossSide = Math.sin(norm(player.angle - toEnemyAngle)) *
                            Math.sin(norm(enemy.angle - toEnemyAngle));
          if (crossSide < -.15) score += 450 * aggressionWeight;
        } else {
          // Timid: rotate toward a route away from the enemy and retain a
          // distance margin. The farther they are, the weaker this penalty.
          const away = Math.atan2(player.y - enemy.y, player.x - enemy.x);
          score += Math.cos(norm(projectedAngle - away)) * (500 + ag * 450) *
                   Math.max(.35, 1 - enemyDist / 900);
        }
      }

      if (safeEnough && pw > 0 && puItem) {
        const aim = Math.atan2(puItem.y - player.y, puItem.x - player.x);
        score += Math.cos(norm(player.angle + startTurn * LOOKAHEAD * .8 - aim)) * pw * (puDist < 180 ? 1.6 : .8);
      }

      if (safeEnough && cr > 0 && st.art === pat.label) {
        score += cr * 1.2; // creativity flavor within safe options
      }
      if (safeEnough && dev(pers.unpredictability) > 0 && pers.unpredictability < .5) {
        // Slightly erratic: mild random tilt — small enough to stay calm.
        score += (Math.random() - .5) * .5 * dev(pers.unpredictability);
      }

      // Stickiness bonus: previously executed pattern keeps its momentum.
      if (st.lastPlan && st.lastPlan === pat.label) score += stickBonus;

      if (window.__dbg && st._all.length < 60) st._all.push([pat.label, sim ? +Math.min(sim.survived, 9.9).toFixed(2) : -1, sim ? sim.reason : '?', Math.round(score)]);
      if (!best || score > best.score) best = { pat, score, sim };
    }
    // Panic path is inert now that phantom corridors are gone; kept as a no-op
    // guard in case future threat models reintroduce over-blocking.
    st.panic = false;
    st.best = best;
    if (window.__dbg) window.__dbg.push({ t: this.elapsed, id: player.id, n: st._all.sort((a, b) => b[3] - a[3]).slice(0, 8), picked: best && best.pat.label });
    if (window.__fid) window.__fid.push({ t: this.elapsed, id: player.id, label: best && best.pat.label, surv: best ? +best.sim.survived.toFixed(2) : -1 });
    st.lastReason = best ? best.pat.label + ':' + (best.sim ? best.sim.reason : '?') : 'none';
    st.planTimer = 1 / 12;
    st.lastPlan = best ? best.pat.label : null;
    st.lastPlanSurv = best ? best.sim.survived : 0;

    // --- apply the decision as bang-bang controls ---------------------------
    // Track elapsed time in the chosen plan and use the turn value of whichever
    // phase we're currently inside, so "straight then peel" patterns execute
    // faithfully. Curvature is emulated with duty cycling (binary steering).
    if (!st.lastPlan || st.best.pat.label !== st.appliedLabel) { st.planElapsed = 0; st.appliedLabel = st.best.pat.label; }
    const elapsedInPlan = (st.planElapsed || 0) + dt;
    st.planElapsed = Math.min(elapsedInPlan, LOOKAHEAD);
    let curPhase = st.best.pat.phases[0];
    {
      let cum = 0;
      for (const ph of st.best.pat.phases) {
        if (elapsedInPlan < cum + ph[1] - 1e-6 || ph === st.best.pat.phases[st.best.pat.phases.length - 1]) { curPhase = ph; break; }
        cum += ph[1];
      }
    }
    const desired = curPhase[0] < 0 ? -1 : curPhase[0] > 0 ? 1 : 0;
    const duty = Math.min(1, Math.abs(curPhase[0]) / RATE); // .25 .5 or 1
    player.leftPressed = false;
    player.rightPressed = false;
    // Duty-cycle faithfully: press only the fraction of ticks that averages to the
    // pattern's curvature. IMPORTANT: never force continuous full-lock steering —
    // doing so once turned a quarter-lock "soft" arc into a tight 41px-radius
    // circle that self-crossed and wall-slanted, which was killing bots that the
    // planner predicted would survive. Phase keeps ticking so the AVERAGE turn is
    // always exactly the planned curvature.
    // Reverse-controls debuff: updatePlayer swaps left/right for us, but the plan's
    // curvature is expressed in WORLD terms — compensate by mirroring here so a
    // reversed bot still follows its intended route instead of spiraling into trails.
    const flip = player.has('reverse') ? -1 : 1;
    if (desired !== 0 && (st.phase = (st.phase || 0) + 1, st.phase % Math.round(1 / duty) < duty * Math.round(1 / duty))) {
      if (desired * flip < 0) player.leftPressed = true; else player.rightPressed = true;
    }
    // Hold the plan for a minimum decision window so single-tick noise can't cut
    // a turn mid-blink (plan selection stays frozen — only the label guard changes).
    st.lastDesired = desired;
  }

  kill(player) {
    if (!player.alive) return;
    player.alive = false;
    this.deathOrder.push(player);
    this.sfx('crash');
  }

  finishRound(survivors) {
    if (this.mode !== 'playing') return;
    // Placement scoring: winner gets N-1 points, next N-2, ... last place 0.
    const n = this.players.length;
    const standings = [...survivors];
    for (let i = this.deathOrder.length - 1; i >= 0; i--) standings.push(this.deathOrder[i]);
    standings.forEach((player, i) => {
      player.score += Math.max(0, n - 1 - i);
    });
    this.ui.updateScores(this.players);

    const sorted = [...this.players].sort((a, b) => b.score - a.score);
    const winner = sorted[0];
    const matchWinner = winner.score >= this.targetScore && (sorted.length === 1 || sorted[0].score - sorted[1].score >= 2);
    if (matchWinner) {
      // Match win text persists until Space is pressed.
      this.mode = 'matchover';
      this.matchWinner = winner;
      this.showWinBanner(`${winner.name.toUpperCase()} WINS!`, winner.color);
      document.querySelector('#continue-hint').textContent = '';
      this.sfx('win');
    } else {
      const name = survivors.length === 1 ? `${survivors[0].name} wins round` : 'Tie';
      const survivorColor = survivors.length >= 1 ? survivors[0].color : '#e5c100';
      this.showWinBanner(name, survivorColor);
      this.mode = 'roundover-message';
      document.querySelector('#continue-hint').textContent = '';
    }
  }

  // Coloured outline win banner. While mode is roundover-message Space keeps the
  // text; on roundover it swaps to "Press Space for next round".
  showWinBanner(text, color) {
    const el = this.roundMessage;
    el.textContent = text;
    // Inverted: winner-coloured text with a white outline.
    el.style.color = color;
    el.style.textShadow = [
      '-2px -2px 0 #e5c100', '2px -2px 0 #e5c100', '-2px 2px 0 #e5c100', '2px 2px 0 #e5c100',
      '3px 3px 5px #000'
    ].join(',');
  }

  advanceAfterWin() {
    if (this.mode !== 'roundover-message') return false;
    this.mode = 'roundover';
    this.roundMessage.textContent = isTouchDevice() ? 'Tap for next round' : 'Press Space for next round';
    this.roundMessage.style.color = '#fff';
    this.roundMessage.style.textShadow = '2px 2px 3px #000';
    document.querySelector('#continue-hint').classList.remove('hidden');
    return true;
  }

  endMatchToLobby() {
    this.mode = 'lobby';
    this.ui.showLobby();
  }

  render() {
    if (this.trailCanvasDirty) this.rebuildTrailCanvas();
    // Identity-transform section: clear + composite the pixel-perfect trail layer.
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.clearRect(0, 0, this.pixelWidth, this.pixelHeight);
    this.ctx.fillStyle = '#000';
    this.ctx.fillRect(0, 0, this.pixelWidth, this.pixelHeight);

    // Power-ups are drawn before the trail layer is composited on top (which is
    // transparent between curves), so trails always pass over them.
    this.ctx.setTransform(this.renderScale, 0, 0, this.renderScale, 0, 0);
    this.powerups.draw(this.ctx);

    // Rebuild magnet-warped trail pixels from stored geometry before compositing.
    this.repaintWarpedRegions();

    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.drawImage(this.trailCanvas, 0, 0);

    // Back to logical coordinates (world units) for everything below.
    this.ctx.setTransform(this.renderScale, 0, 0, this.renderScale, 0, 0);
    if (this.mode === 'client') this.net.drawLiveTrails(this.ctx);
    this.ctx.save();
    this.ctx.strokeStyle = '#E5C100';
    this.ctx.lineWidth = 6;
    const inset = this.ctx.lineWidth / 2;
    // Global wall-pass: gold border fades invisible->visible on a smooth 1s sine cycle.
    if (this.now < this.wallPassUntil) {
      this.ctx.globalAlpha = .5 + .5 * Math.sin((this.now / 1000) * Math.PI * 2);
    }
    this.ctx.strokeRect(inset, inset, this.width - this.ctx.lineWidth, this.height - this.ctx.lineWidth);
    this.ctx.restore();

    for (const player of this.players) {
      if (!player.alive) continue;
      // Eraser: paint out touched trail pixels and draw the surrounding white circle.
      const eraserR = player.has('eraser') ? this.eraserRadius(player) : 0;
      if (eraserR) {
        this.trailCtx.save();
        this.trailCtx.globalCompositeOperation = 'destination-out';
        this.trailCtx.beginPath();
        // +5 world px covers the half line-width so whole strokes disappear, not just centres.
        this.trailCtx.arc(player.x, player.y, eraserR + 5, 0, Math.PI * 2);
        this.trailCtx.fill();
        this.trailCtx.restore();
        this.ctx.beginPath();
        this.ctx.arc(player.x, player.y, eraserR, 0, Math.PI * 2);
        this.ctx.fillStyle = 'rgba(255,255,255,.35)';
        this.ctx.fill();
      }
      // Force field: white semi-transparent falloff (strongest at the centre)
      // that blinks in and out on a 1s sine cycle. Drawn behind the head dot.
      if (player.has('magnet')) {
        const R = this.magnetRadius(player);
        const alpha = .45 * (.5 + .5 * Math.sin((this.now / 1000) * Math.PI * 2));
        const grad = this.ctx.createRadialGradient(player.x, player.y, 0, player.x, player.y, R);
        grad.addColorStop(0, `rgba(255,255,255,${alpha})`);
        grad.addColorStop(1, 'rgba(255,255,255,0)');
        this.ctx.beginPath();
        this.ctx.arc(player.x, player.y, R, 0, Math.PI * 2);
        this.ctx.fillStyle = grad;
        this.ctx.fill();
      }
      this.ctx.save();
      this.ctx.fillStyle = player.color;
      this.ctx.lineWidth = 2;
      this.ctx.beginPath();
      this.ctx.arc(player.x, player.y, player.thickness() / 2 * .8, 0, Math.PI * 2);
      this.ctx.fill();
      // Head tip: yellow normally; blue while controls are reversed; grey-white
      // while steering is disabled (pimmel); square while sharp-cornering; fades
      // in and out on a 1s sine cycle while ghost or own wall-pass is active.
      const blinking = player.has('ghost') || player.has('wallpass');
      if (blinking) this.ctx.globalAlpha = .5 + .5 * Math.sin((this.now / 1000) * Math.PI * 2);
      else if (player.has('reverse')) this.ctx.globalAlpha = 1;
      this.ctx.fillStyle = player.has('nosteer') ? '#CFCFCF' : player.has('reverse') ? '#3399FF' : '#FFE800';
      const tipR = player.thickness() / 2 * .8;
      if (player.has('sharp')) {
        // Square cornering head, axis-aligned with the heading.
        this.ctx.save();
        this.ctx.translate(player.x, player.y);
        this.ctx.rotate(player.angle);
        this.ctx.fillRect(-tipR * .75, -tipR * .75, tipR * 1.5, tipR * 1.5);
        this.ctx.restore();
      } else {
        this.ctx.beginPath();
        this.ctx.arc(player.x, player.y, tipR, 0, Math.PI * 2);
        this.ctx.fill();
      }
      this.ctx.restore();
    }

  }
}

window.__curveGame = new Game();
