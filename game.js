import { Player } from './player.js';
import { CollisionWorld } from './collision.js';
import { PowerUpSystem } from './powerups.js';
import { AudioManager } from './audio.js';
import { Music } from './music.js';
import { LOBBY_SONG, PLAYLIST, endOf } from './songs.js';
import { UI } from './ui.js';
import { BotBrain } from './bot.js';
import { TouchControls, isTouchDevice } from './touch.js';
import { Online } from './online.js';
import { SpecialRounds } from './special.js';
import { HOLD, result, WinnerShow } from './winner.js';
import { SlidingLines, skidOf } from './ice.js';
import { setUpFullscreen } from './fullscreen.js';
import { startPlaces } from './spawn.js';
import { BlackHoles } from './blackhole.js';
import { LineGlow } from './glow.js';
import { areFoes, assignTeams, sidesOf, TEAM_ERROR, TEAM_PLAYERS } from './teams.js';

const TIME_TRAVEL = 2000;     // ms
const REWIND_TIME = 1000;     // ms, how long the way back takes
const PORTAL_TIME = 12000;    // ms
export const PORTAL_RADIUS = 26;
const LURE_RANGE = 130;       // px around a magnetic line
const LURE_POWER = .45;       // right at the line, compared with steering
const BOMB_FUSE = 3000;       // ms
const BOMB_RADIUS = 130;

class Game {
  constructor() {
    this.canvas = document.querySelector('#game-canvas');
    this.ctx = this.canvas.getContext('2d', { alpha: false }); // nothing shines through, which spares the phone work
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
    this.redrawTrails = false; // all lines have moved
    this.undrawn = [];        // new pieces of trail, painted together once per frame
    this.trailCtx = this.trailCanvas.getContext('2d');
    this.trailCtx.setTransform(this.renderScale, 0, 0, this.renderScale, 0, 0);
    this.trailCanvas.addEventListener('contextrestored', () => { this.trailCanvasDirty = true; });
    this.border = 3;
    // Inner face of the gold border stroke (drawn at inset 3 with width 6).
    this.wallInner = this.border + 3;
    this.world = new CollisionWorld(24);
    this.audio = new AudioManager();
    this.music = new Music(this.audio, () => (this.net ? this.net.songStart() : this.songStart));
    this.track = 0;           // which song of the playlist is next or playing
    this.songStart = null;    // when the music began, for play on one device
    this.bots = new BotBrain(this);
    this.powerups = new PowerUpSystem(this);
    this.ui = new UI((configs, enabled) => this.startMatch(configs, enabled));
    this.ui.lobbyPlayers = () => this.net ? this.net.lobbyPlayers?.() || [] : assignTeams(this.ui.players.filter(p => p.enabled), this.ui.pairing);
    this.ui.onTeams = () => this.net && this.online.showRoster();
    setUpFullscreen(this.ui);
    this.ui.onMusic = () => this.updateMusic();
    this.ui.onSong = () => this.changeSong();
    this.showSong();
    document.addEventListener('visibilitychange', () => {
      this.updateMusic();
      this.audio.rest(document.hidden);
    });
    this.audio.session(this.ui.musicChoice !== 'off');
    this.keys = new Set();
    this.enabledPowerups = {};
    this.players = [];
    this.now = performance.now(); // the game's clock
    this.skew = 0;            // how far fast-forwarding has put it ahead of real time, and pauses behind
    this.paused = false;
    this.forward = 1;         // how much faster than usual the round runs
    this.lastTime = this.now;
    this.accumulator = 0;
    this.frameTime = 16;      // ms, average
    this.mode = 'lobby';
    this.switchPauseUntil = 0;
    this.roundMessage = document.querySelector('#round-message');
    this.simNow = this.now;   // time of the physics step being computed
    this.net = null;          // HostSession or ClientSession while playing online
    this.portals = null;      // { until, gates: [{x, y}, {x, y}] }
    this.holes = new BlackHoles(this);
    this.bombs = [];          // { x, y, at }: `at` is when it goes off
    this.effects = [];
    this.sfxCount = { pickup: 0, crash: 0, win: 0, beep: 0, boom: 0, hole: 0, burst: 0 };
    this.sliding = new SlidingLines(this);
    this.special = new SpecialRounds(this);
    this.winnerShow = new WinnerShow();
    this.result = null;       // of the match, once it is won
    this.lineGlow = new LineGlow(this, LURE_RANGE);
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
        if (event.repeat) return;
        if (!this.canPause()) this.advance();
        else if (!this.steersWithSpace()) this.togglePause();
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
    if (this.mode === 'matchover' && performance.now() - this.wonAt < HOLD) return;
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

  // Space, or a tap on the arena, pauses a running round. Online only the host can do
  // that, for everyone.
  canPause() {
    return this.mode === 'playing' && this.now >= this.startAt;
  }

  steersWithSpace() {
    return this.players.some(p => !p.bot && !p.remote && (p.keys.left === 'Space' || p.keys.right === 'Space'));
  }

  togglePause() {
    this.paused = !this.paused;
    const el = this.roundMessage;
    if (this.paused) {
      this.messageBefore = [el.textContent, el.style.color];
      el.textContent = 'PAUSED';
      el.style.color = '#fff';
      el.style.textShadow = '2px 2px 3px #000';
    } else {
      [el.textContent, el.style.color] = this.messageBefore;
    }
    document.querySelector('#continue-hint').classList.toggle('hidden', !this.paused);
    el.classList.toggle('tap-on', this.paused);
  }

  // Start freeze is over: unfreeze play without touching trails again.
  beginRound() {
    this.startAt = this.now;
    this.world.refreshImmunity(this.now);
    this.roundMessage.textContent = '';
  }

  nextRound() {
    if (this.mode === 'matchover') {
      this.rounds = 0;
      this.players.forEach(player => { player.score = player.roundsWon = player.collected = 0; });
    }
    this.resetRound();
  }

  // Escape, controller B or the exit button.
  leaveMatch() {
    if (this.net) this.net.leaveMatch();
    else this.endMatchToLobby();
  }

  // Music plays in the lobby and during matches, unless someone turned it off on this
  // phone. The lobby has its own song. Matches have the chosen one, or all in turn.
  updateMusic() {
    const { screen } = this.ui;
    const on = this.ui.musicChoice !== 'off';
    this.ui.showMusic(on);
    const plays = screen !== 'home';
    if (this.musicScreen === 'game-screen' && screen !== 'game-screen') this.track++; // the next match goes on with the next one
    this.musicScreen = screen;
    if (!plays) {
      this.music.choose(LOBBY_SONG);
      this.songStart = null; // begins anew next time
    } else if (this.net?.isHost !== false) { // guests hear from the host what plays
      this.playSong(screen === 'game-screen' ? this.matchSong() : LOBBY_SONG);
    }
    this.audio.session(on);
    this.music.play(on && plays && !document.hidden);
    if (on && plays && this.net?.isHost !== false) this.music.download(this.matchSong()).catch(() => {}); // ready when the match starts
    if (this.net?.isHost !== false) this.showSong();
  }

  matchSong(ahead = 0) { return this.ui.song || PLAYLIST[(this.track + ahead) % PLAYLIST.length]; }

  // Goes on to the next song when one is over. The host does it for everyone.
  followPlaylist() {
    if (this.ui.song || this.musicScreen !== 'game-screen' || this.net?.isHost === false) return;
    const startedAt = this.net ? this.net.songStart() : this.songStart;
    if (startedAt === null) return;
    const left = endOf(this.music.song) - (performance.now() - startedAt) / 1000;
    this.upcoming = left < 25 ? this.matchSong(1) : null; // time to fetch it
    if (this.upcoming && this.ui.musicChoice !== 'off') this.music.download(this.upcoming).catch(() => {});
    if (left > 0) return;
    this.track++;
    this.upcoming = null;
    this.updateMusic();
  }

  // The host chooses the song for everyone in the room.
  changeSong() {
    // Back to all in turn: go on from the song that is playing.
    const playing = this.music.song;
    if (!this.ui.song && PLAYLIST.includes(playing)) {
      this.track = PLAYLIST.indexOf(playing);
      // It may have been round several times: what counts is where it is now.
      const startedAt = this.net ? this.net.songStart() : this.songStart;
      const rounds = Math.floor(((performance.now() - startedAt) / 1000 - playing.loopStart) / playing.length);
      if (startedAt !== null && rounds > 0) this.setSongStart(startedAt + rounds * playing.length * 1000);
    }
    this.upcoming = null;
    this.updateMusic();
  }

  // Goes on if it is playing already. Otherwise it starts from its beginning, as soon as
  // this phone has loaded it.
  async playSong(song) {
    const startedAt = () => (this.net ? this.net.songStart() : this.songStart);
    if (song === this.music.song && startedAt() !== null) return;
    this.music.choose(song);
    this.setSongStart(null);
    if (this.ui.musicChoice !== 'off') await this.music.load().catch(() => {});
    if (startedAt() === null && song === this.music.song) this.setSongStart(performance.now() + 700); // enough for everyone to hear about it
  }

  setSongStart(time) {
    if (this.net) {
      this.net.songBegan = time;
      this.net.publish(); // in the lobby the next message could take a second
    } else {
      this.songStart = time;
    }
  }

  showSong(song = this.matchSong()) {
    const button = document.querySelector('#song-button');
    button.querySelector('b').textContent = song.name;
    button.disabled = this.net?.isHost === false;
  }

  // Phones vibrate when anyone crashes. iPhones do not offer this to web pages.
  buzz() {
    if (isTouchDevice()) navigator.vibrate?.(150);
  }

  // Counts every sound so online guests can hear them too.
  sfx(name) {
    this.sfxCount[name]++;
    if (name === 'crash') this.buzz();
    if (this.ui.soundEnabled) this.audio[name]();
  }

  startMatch(configs, enabledPowerups) {
    this.audio.ensure();
    this.enabledPowerups = enabledPowerups;
    
    // Convert lobby bindings (including any gamepad captures) to Player config format
    let entries = configs.filter(p => p.enabled);
    if (this.ui.teams && !this.net) {
      if (entries.length !== TEAM_PLAYERS) {
        this.ui.showLobbyError(TEAM_ERROR);
        return;
      }
      entries = assignTeams(entries, this.ui.pairing);
    }
    const playerConfigs = entries.map((cfg, i) => ({
      name: cfg.name || `P${i}`, color: cfg.color, left: cfg.left || 'ArrowLeft', right: cfg.right || 'ArrowRight', kind: cfg.kind, personality: cfg.personality, enabled: true, padIndex: cfg.padIndex, cid: cfg.cid, seat: cfg.seat, remote: cfg.remote, team: cfg.team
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
    this.special.reset();
    this.rounds = 0;
    this.resetRound();
  }

  resetRound() {
    this.eraseTrails();
    this.special.pick();
    this.powerups.reset();
    this.wallPassUntil = 0;
    this.portals = null;
    this.bombs = [];
    this.holes.clear();
    this.lineGlow.clear();
    this.effects = []; // short flashes: { x, y, color, at, size }
    const places = startPlaces(this.players.length, this.width);
    this.players.forEach((p, i) => {
      const position = places[i];
      p.reset(position.x, position.y, position.angle);
      p.gapTimer = 2.5 + Math.random() * 1.5;
      p.gapRemaining = 0;
    });
    // Simulate that each curve already drew a brief trail behind its spawn point
    // so the stub is part of the persistent trail and survives into play.
    this.players.forEach(p => {
      // In short segments like the rest, so that it can be erased and bent like the rest.
      const point = back => [p.x - Math.cos(p.angle) * back, p.y - Math.sin(p.angle) * back];
      for (let back = 30; back > 0; back -= 2) this.drawTrail(p, ...point(back), ...point(back - 2));
    });
    this.startAt = Infinity; // wait for spacebar to begin
    this.roundMessage.classList.remove('tap-on'); // left during a pause
    this.mode = 'playing';
    this.roundMessage.textContent = isTouchDevice() ? 'Tap to start' : 'Press Space to start';
    this.roundMessage.style.color = '#fff';
    this.roundMessage.style.textShadow = '2px 2px 3px #000';
    document.querySelector('#continue-hint').textContent = '';
    document.querySelector('#continue-hint').classList.add('hidden');
    this.ui.updateScores(this.players);
    this.net?.roundReset();
  }

  eraseTrails() {
    this.world.clear();
    this.undrawn = [];
    this.sliding.clear();
    this.net?.trailsCleared();
    this.trailCanvasDirty = false;
    this.trailCtx.save();
    this.trailCtx.setTransform(1, 0, 0, 1, 0, 0);
    this.trailCtx.clearRect(0, 0, this.trailCanvas.width, this.trailCanvas.height);
    this.trailCtx.restore();
  }

  rebuildTrailCanvas() {
    if (this.mode === 'client') {
      this.trailCtx.setTransform(this.renderScale, 0, 0, this.renderScale, 0, 0);
      this.net.rebuildTrailCanvas();
      return;
    }
    this.undrawn = [];
    const segments = new Set();
    for (const bucket of this.world.grid.values()) {
      for (const segment of bucket) segments.add(segment);
    }

    // Resetting the backing dimensions is the only way to guarantee that no
    // stale destination pixels from the previous trail color survive in gaps.
    this.trailCanvas.width = this.pixelWidth;
    this.trailCanvas.height = this.pixelHeight;
    this.trailCtx = this.trailCanvas.getContext('2d');
    this.trailCtx.setTransform(this.renderScale, 0, 0, this.renderScale, 0, 0);
    this.trailCtx.globalCompositeOperation = 'source-over';
    this.trailCtx.globalAlpha = 1;
    this.trailCtx.lineCap = 'round';
    this.strokeSegments(segments);
    this.world.pendingRepaints = [];
    this.trailCanvasDirty = false;
  }

  switchPlayers() {
    const active = this.players.filter(player => player.alive);
    this.switchPauseUntil = this.now + 1000;
    for (const bomb of this.bombs) bomb.at += 1000; // nobody can flee during the pause
    this.holes.delay(1000);
    this.special.flood.delay(1000);
    this.special.kraken.letAllGo();
    this.special.kraken.delay(1000);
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
    for (const player of active) player.stopRewind();
    const snapshots = active.map(player => ({
      x: player.x,
      y: player.y,
      angle: player.angle,
      slip: player.slip,
      owner: player.id,
      status: { ...player.status },
      gapTimer: player.gapTimer,
      gapRemaining: player.gapRemaining,
      gapThickness: player.gapThickness,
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
      player.slip = source.slip;
      // Only a brief 100 ms grace is needed after the one-second visual pause.
      player.switchImmuneUntil = this.switchPauseUntil + 100;
      player.stopRewind(); // the past belongs to another curve now
      player.status = { ...source.status };
      player.gapTimer = source.gapTimer;
      player.gapRemaining = source.gapRemaining;
      player.gapThickness = source.gapThickness;
      player.leftPressed = source.leftPressed;
      player.rightPressed = source.rightPressed;
      player.lastSharpLeft = source.lastSharpLeft;
      player.lastSharpRight = source.lastSharpRight;
    });

    // Reassign whole existing trail groups by the source player they came from.
    // This is deliberately done at segment level, not by segment birth time or
    // switch-boundary position, so old and new halves become one trail.
    const newOwners = new Map(active.map((player, index) => [snapshots[(index + offset) % active.length].owner, player]));

    // A segment on the edge of a grid cell is in several buckets, but must change
    // hands only once.
    const done = new Set();
    for (const bucket of this.world.grid.values()) {
      for (const segment of bucket) {
        if (done.has(segment)) continue;
        done.add(segment);
        const player = newOwners.get(segment.owner);
        if (!player) continue;
        segment.owner = player.id;
        segment.color = player.color;
        this.world.touch(segment);
      }
    }

    // Rebuild the whole offscreen trail in one pass. This removes stale pixels
    // and applies one persistent control color to every segment of that trail,
    // even after repeated switches.
    this.trailCanvasDirty = true;

    this.bots.states.clear(); // plans were made for another place
    this.world.refreshImmunity(this.now);
  }

  loop(timestamp) {
    const passed = timestamp - this.lastTime;
    let elapsed = Math.min(50, passed);
    this.lastTime = timestamp;
    this.frameTime += (elapsed - this.frameTime) * .1;
    if (this.mode === 'client') {
      if (!this.paused) this.now = timestamp;
    } else if (this.paused && this.mode === 'playing') {
      this.skew -= passed; // the game's clock stands still
      elapsed = 0;
    } else {
      this.paused = false;
      this.forward += (this.forwardGoal() - this.forward) * Math.min(1, elapsed / 250);
      if (this.forward < 1.02) this.forward = 1;
      this.skew += elapsed * (this.forward - 1);
      elapsed *= this.forward;
    }
    if (this.mode !== 'client') this.now = timestamp + this.skew;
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
    this.net?.frame(timestamp);
    this.followPlaylist();
    this.special.frame();
    if (this.mode !== 'client') this.sliding.move(this.now);
    this.showResult(timestamp);
    this.render();
    requestAnimationFrame(time => this.loop(time));
  }

  // Once every human is out, the bots finish the round in fast motion. More bots and
  // slower phones get less of it, because every bot has to think that much faster.
  forwardGoal() {
    if (this.mode !== 'playing' || this.now < this.startAt || this.now < this.switchPauseUntil) return 1;
    const humans = this.players.filter(player => !player.bot);
    if (!humans.length || humans.some(player => player.alive)) return 1;
    const bots = this.players.filter(player => player.alive).length;
    return (bots < 3 ? 3.5 : bots === 3 ? 3 : 2.2) * (this.frameTime > 24 ? .7 : 1);
  }

  // The fast-forward sign in the top corner.
  drawForward(ctx) {
    if (this.forward <= 1) return;
    ctx.save();
    ctx.globalAlpha = .55 + .25 * Math.sin(performance.now() / 150);
    ctx.fillStyle = '#ffe800';
    for (const x of [0, 24]) {
      ctx.beginPath();
      ctx.moveTo(this.width - 76 + x, 28);
      ctx.lineTo(this.width - 52 + x, 44);
      ctx.lineTo(this.width - 76 + x, 60);
      ctx.fill();
    }
    ctx.restore();
  }

  fixedUpdate(dt) {
    if (this.now < this.switchPauseUntil) return;
    if (this.now < this.startAt) return;
    if (this.roundMessage.textContent) this.roundMessage.textContent = '';
    this.powerups.update();
    this.explodeBombs();
    this.holes.update();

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
      if (player.rewind) {
        this.rewindPlayer(player);
        continue;
      }
      if (player.held) continue; // the tentacle moves it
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
    for (const player of this.players) player.drift = 0;
    for (const holder of this.players) {
      if (!holder.alive || !holder.has('magnet')) continue;
      const R = this.magnetRadius(holder);
      for (const p of this.players) {
        if (p === holder || !p.alive || p.rewind) continue;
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
        const turned = Math.max(-maxTurn, Math.min(maxTurn, delta));
        p.angle += turned;
        p.drift += turned / dt;
      }
    }
    this.pullToMagneticLines(dt);
    this.holes.pull(dt);
    this.special.flood.update(dt);
    this.special.kraken.update(dt);

    // Eraser: everything inside the white circle around an active eraser's head
    // is removed from collision immediately (the picture follows once per frame in
    // render(), to keep the 120 Hz substeps cheap).
    for (const player of this.players) {
      if (player.alive && player.has('eraser') && !player.rewind) this.world.removeNear(player.x, player.y, this.eraserRadius(player));
    }

    const alive = this.players.filter(p => p.alive);
    if (alive.length <= 2 && sidesOf(this.players).filter(side => side.players.some(p => p.alive)).length <= 1) this.finishRound(alive);
  }

  flash(x, y, color, size = 48) {
    this.effects = this.effects.filter(effect => this.now - effect.at < 600);
    this.effects.push({ x, y, color, at: this.now, size });
  }

  dropBomb(player) {
    this.bombs.push({ x: player.x, y: player.y, at: this.now + BOMB_FUSE, beeped: Infinity });
  }

  // One beep per second, then a bomb takes all lines and curves within its circle.
  explodeBombs() {
    for (const bomb of this.bombs) {
      const seconds = Math.ceil((bomb.at - this.now) / 1000);
      if (seconds <= 0 || seconds >= bomb.beeped) continue;
      bomb.beeped = seconds;
      this.sfx('beep');
    }
    if (!this.bombs.some(bomb => this.now >= bomb.at)) return;
    for (const bomb of this.bombs) {
      if (this.now < bomb.at) continue;
      this.world.removeNear(bomb.x, bomb.y, BOMB_RADIUS);
      this.flash(bomb.x, bomb.y, '#ffffff', BOMB_RADIUS);
      this.sfx('boom');
      for (const player of this.players) {
        if (!player.rewind && Math.hypot(player.x - bomb.x, player.y - bomb.y) < BOMB_RADIUS) this.kill(player);
      }
    }
    this.bombs = this.bombs.filter(bomb => this.now < bomb.at);
    this.trailCanvasDirty = true;
  }

  // Marks whoever leads. With a tie, chance decides between the leaders.
  placeBounty() {
    if (this.players.some(p => p.alive && p.wanted)) return;
    const alive = this.players.filter(p => p.alive);
    const top = Math.max(...alive.map(p => p.score));
    const leaders = alive.filter(p => p.score === top);
    if (!leaders.length) return;
    const target = leaders[Math.floor(Math.random() * leaders.length)];
    target.wanted = true;
    this.flash(target.x, target.y, '#ffe800', 90);
    this.ui.updateScores(this.players);
  }

  // A magnetic line turns the others towards it, the more the closer they are.
  // It always turns less than steering does, so steering against it helps.
  pullToMagneticLines(dt) {
    for (const holder of this.players) {
      if (!holder.alive || !holder.has('attract')) continue;
      for (const p of this.players) {
        // Without steering or with fixed corners there would be no way to resist.
        if (!areFoes(p, holder) || !p.alive || p.rewind || p.has('ghost') || p.has('nosteer') || p.cornerAngle()) continue;
        // Searching the line is the costly part: 25 times a second is enough.
        if (!p.lure || p.lure.holder !== holder || this.simNow >= p.lure.until) {
          p.lure = { holder, until: this.simNow + 40, point: this.world.nearestOf(holder.id, p.x, p.y, LURE_RANGE) };
        }
        const { point } = p.lure;
        if (!point) continue;
        const distance = Math.hypot(point.x - p.x, point.y - p.y);
        const towards = Math.atan2(point.y - p.y, point.x - p.x) - p.angle;
        const delta = Math.atan2(Math.sin(towards), Math.cos(towards));
        const facing = Math.min(1, 1 + Math.cos(delta)); // whoever drives away gets away
        const maxTurn = p.turnRate() * LURE_POWER * Math.max(0, 1 - distance / LURE_RANGE) * facing * dt;
        const turned = Math.max(-maxTurn, Math.min(maxTurn, delta));
        p.angle += turned;
        p.drift += turned / dt;
      }
    }
  }

  // Sends the curve back along its own line to where it was two seconds ago.
  timeTravel(player) {
    if (player.rewind || player.held || !player.history.length) return;
    const duration = Math.max(200, REWIND_TIME * Math.min(1, (this.simNow - player.history[0].time) / TIME_TRAVEL));
    player.rewind = { start: this.simNow, duration, cutAt: 0 };
    player.status.rewind = this.now + duration + 100; // tells online guests; cleared in rewindPlayer
    this.flash(player.x, player.y, player.color);
  }

  // One step of the way back. The line vanishes along the way, and nothing can
  // happen to the curve until it has arrived.
  rewindPlayer(player) {
    if (player.remote) this.net.steerFor(player); // keeps the clock of its steering going
    const { history, rewind } = player;
    const progress = Math.min(1, (this.simNow - rewind.start) / rewind.duration);
    const then = history[Math.round((1 - progress) * (history.length - 1))];
    player.x = then.x;
    player.y = then.y;
    player.angle = then.angle;
    player.slip = 0;
    if (progress === 1 || this.simNow >= rewind.cutAt) {
      rewind.cutAt = this.simNow + 30;
      this.world.removeDrawnAfter(player.id, then.time);
    }
    if (progress < 1) return;
    player.stopRewind();
    // The walls may have moved over this spot.
    const lo = this.wallInner + player.thickness() / 2 + 1;
    player.x = Math.max(lo, Math.min(this.width - lo, player.x));
    player.y = Math.max(lo, Math.min(this.height - lo, player.y));
    player.gapRemaining = 0;
    // Someone may have crossed this spot in the meantime: time to get clear of it.
    player.switchImmuneUntil = this.now + 600;
    this.bots.states.delete(player.id);
    this.flash(player.x, player.y, player.color);
  }

  openPortals() {
    const margin = this.wallInner + 104;
    const spot = () => ({ x: margin + Math.random() * (this.width - margin * 2), y: margin + Math.random() * (this.height - margin * 2) });
    const room = gate => Math.min(...[...this.players.filter(p => p.alive), ...this.holes.list].map(p => Math.hypot(p.x - gate.x, p.y - gate.y)));
    let best = null;
    for (let attempt = 0; attempt < 60; attempt++) {
      const gates = [spot(), spot()];
      const score = Math.min(Math.hypot(gates[0].x - gates[1].x, gates[0].y - gates[1].y) / 380, room(gates[0]) / 130, room(gates[1]) / 130);
      if (!best || score > best.score) best = { gates, score };
      if (score >= 1) break;
    }
    this.portals = { until: this.now + PORTAL_TIME, gates: best.gates };
    // Old lines must not block the way in or out.
    for (const gate of best.gates) this.world.removeNear(gate.x, gate.y, PORTAL_RADIUS + 12);
    this.trailCanvasDirty = true;
  }

  // Where a head at (x, y) comes out, or null if it is not inside a portal.
  portalExit(x, y, angle, at = this.now) {
    if (!this.portals || at >= this.portals.until) return null;
    const { gates } = this.portals;
    for (let i = 0; i < 2; i++) {
      if (Math.hypot(x - gates[i].x, y - gates[i].y) >= PORTAL_RADIUS) continue;
      const out = gates[1 - i];
      const step = PORTAL_RADIUS + 2;
      return { x: out.x + Math.cos(angle) * step, y: out.y + Math.sin(angle) * step };
    }
    return null;
  }

  // Out on one side, in on the other. The arena is square, but its walls can move.
  wrap(v) {
    const lo = this.wallInner - this.border - 3;
    const span = this.width - lo * 2;
    return v < lo ? v + span : v > lo + span ? v - span : v;
  }

  updatePlayer(player, dt) {
    let left, right;
    if (player.bot) {
      this.bots.steer(player, dt);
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

    const corner = player.cornerAngle();
    if (corner && !player.has('nosteer')) {
      if (left && !player.lastSharpLeft) player.angle -= corner;
      if (right && !player.lastSharpRight) player.angle += corner;
      player.lastSharpLeft = left;
      player.lastSharpRight = right;
    } else {
      const direction = (right ? 1 : 0) - (left ? 1 : 0);
      player.turn(direction * player.turnRate() * dt, dt);
    }

    player.skidBefore = player.skid;
    if (player.ice) player.skid = skidOf(player);
    const distance = player.speed() * dt;
    const ox = player.x;
    const oy = player.y;
    player.history.push({ time: this.simNow, x: ox, y: oy, angle: player.angle });
    if (player.history[0].time < this.simNow - TIME_TRAVEL - 100) player.history.shift();
    let nx = ox + Math.cos(player.angle) * distance;
    let ny = oy + Math.sin(player.angle) * distance;

    const exit = this.portalExit(nx, ny, player.angle);
    if (exit) {
      player.x = exit.x;
      player.y = exit.y;
      player.switchImmuneUntil = Math.max(player.switchImmuneUntil, this.now + 250); // others may just have left a line here
      this.flash(exit.x, exit.y, player.color);
      return;
    }

    const wallPass = player.has('ghost') || player.has('wallpass') || this.now < this.wallPassUntil;
    let wrapped = false;
    if (wallPass) {
      const wx = this.wrap(nx);
      const wy = this.wrap(ny);
      wrapped = wx !== nx || wy !== ny;
      nx = wx;
      ny = wy;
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
    if (player.gapRemaining > 0) {
      // Gaps are measured in distance, not time: the physical hole in a trail is
      // always the same size and independent of speed changes. The end behind it has
      // the thickness of now, which may have changed since the gap began.
      const thickness = player.thickness();
      player.gapRemaining += (thickness - player.gapThickness) / 2;
      player.gapThickness = thickness;
      const drawn = distance - Math.max(0, player.gapRemaining);
      player.gapRemaining -= distance;
      // The line goes on exactly where the gap ends, also in the middle of a step.
      if (drawn > .01 && !wrapped) {
        const part = drawn / distance;
        this.drawTrail(player, nx - (nx - ox) * part, ny - (ny - oy) * part, nx, ny);
      }
      player.x = nx;
      player.y = ny;
      return;
    }
    if (player.gapTimer === undefined) player.gapTimer = 2.5 + Math.random() * 1.5;
    player.gapTimer -= dt;
    if (player.gapTimer <= 0) {
      player.gapThickness = player.thickness();
      player.gapRemaining = player.gapLength() - distance;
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
    const segment = { owner: player.id, ax, ay, bx, by, radius, born: this.now, drawn: this.simNow, color: player.color, naturalLen: Math.hypot(bx - ax, by - ay) };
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
    if (player.ice) this.sliding.add(segment, player.skidBefore, player.skid);
    this.world.addSegment(segment);
    if (!segment.skid) this.undrawn.push(segment);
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

  // Repaints the places where trails were bent or removed from the stored geometry,
  // so that the picture always is what the curves really collide with. Rectangles on
  // whole pixels leave no traces at their edges, unlike erasing with round shapes.
  repaintChangedRegions() {
    if (this.redrawTrails) {
      this.redrawAllTrails();
      return;
    }
    if (this.undrawn.length) this.strokeSegments(this.undrawn.filter(segment => !segment.erased));
    this.undrawn = [];
    const disks = this.world.pendingRepaints;
    if (!disks.length) return;
    this.world.pendingRepaints = [];
    const boxes = [];
    for (const { x, y, R } of disks) {
      let box = { x0: x - R, y0: y - R, x1: x + R, y1: y + R };
      for (let i = boxes.length - 1; i >= 0; i--) {
        const other = boxes[i];
        if (other.x0 > box.x1 || other.x1 < box.x0 || other.y0 > box.y1 || other.y1 < box.y0) continue;
        boxes.splice(i, 1);
        box = { x0: Math.min(box.x0, other.x0), y0: Math.min(box.y0, other.y0), x1: Math.max(box.x1, other.x1), y1: Math.max(box.y1, other.y1) };
      }
      boxes.push(box);
    }
    const ctx = this.trailCtx;
    const scale = this.renderScale;
    for (const box of boxes) {
      const x = Math.floor(box.x0 * scale);
      const y = Math.floor(box.y0 * scale);
      const width = Math.ceil(box.x1 * scale) - x;
      const height = Math.ceil(box.y1 * scale) - y;
      const segments = this.world.segmentsWithin((box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2, Math.hypot(box.x1 - box.x0, box.y1 - box.y0) / 2 + 4);
      ctx.save();
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(x, y, width, height);
      ctx.beginPath();
      ctx.rect(x, y, width, height);
      ctx.clip();
      ctx.setTransform(scale, 0, 0, scale, 0, 0);
      this.strokeSegments(segments);
      ctx.restore();
    }
  }

  // While a black hole moves all lines, they are painted anew many times a second. So it
  // joins the short segments to longer strokes, which is much less work.
  redrawAllTrails() {
    this.redrawTrails = false;
    this.undrawn = [];
    this.world.pendingRepaints = [];
    const ctx = this.trailCtx;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.pixelWidth, this.pixelHeight);
    ctx.restore();
    const strokes = new Map();
    for (const segment of this.world.segments) {
      if (segment.skid) continue;
      const key = `${segment.color}/${segment.radius}`;
      let stroke = strokes.get(key);
      if (!stroke) strokes.set(key, stroke = { segment, path: new Path2D(), x: NaN, y: NaN, sx: 0, sy: 0 });
      const { path } = stroke;
      if (!(Math.abs(stroke.x - segment.ax) < 1 && Math.abs(stroke.y - segment.ay) < 1)) {
        if (stroke.x !== stroke.sx || stroke.y !== stroke.sy) path.lineTo(stroke.x, stroke.y); // what was left out
        path.moveTo(stroke.sx = segment.ax, stroke.sy = segment.ay);
      }
      stroke.x = segment.bx;
      stroke.y = segment.by;
      if (Math.abs(stroke.x - stroke.sx) + Math.abs(stroke.y - stroke.sy) > 5) path.lineTo(stroke.sx = stroke.x, stroke.sy = stroke.y);
    }
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const { segment, path, x, y, sx, sy } of strokes.values()) {
      if (x !== sx || y !== sy) path.lineTo(x, y);
      ctx.strokeStyle = segment.color;
      ctx.lineWidth = segment.radius * 2;
      ctx.stroke(path);
    }
  }

  // One stroke per color and width: thousands of single ones would take a phone
  // several frames.
  // Lines that still slide on ice are drawn anew for every picture instead.
  strokeSegments(segments, ctx = this.trailCtx) {
    const groups = new Map();
    for (const segment of segments) {
      if (segment.skid && ctx === this.trailCtx) continue;
      const key = `${segment.color}/${segment.radius}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(segment);
    }
    ctx.lineCap = 'round';
    for (const group of groups.values()) {
      ctx.strokeStyle = group[0].color || '#ffffff';
      ctx.lineWidth = group[0].radius * 2;
      ctx.beginPath();
      for (const segment of group) {
        ctx.moveTo(segment.ax, segment.ay);
        ctx.lineTo(segment.bx, segment.by);
      }
      ctx.stroke();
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
      // During a round only Start counts, as it pauses: A is pressed by accident too easily.
      const running = this.mode === 'playing' && this.now >= this.startAt;
      if (a && !prev.a && (!running || btnDown(pad, 9))) window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Space' }));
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

  kill(player) {
    if (!player.alive) return;
    player.alive = false;
    this.sfx('crash');
    this.scoreDeath(player);
    if (player.wanted) {
      player.wanted = false;
      for (const other of this.players) if (areFoes(other, player)) other.score++;
      this.flash(player.x, player.y, '#ffe800', 90);
    }
    this.ui.updateScores(this.players);
  }

  // Points count at once: whoever outlives someone gets one. So the last survivor
  // ends up with N-1 points, the one before with N-2, and the first to crash with 0.
  // In 2 vs 2 a crash only gives points to the other team.
  scoreDeath(player) {
    for (const other of this.players) if (areFoes(other, player) && other.alive) other.score++;
  }

  finishRound(survivors) {
    if (this.mode !== 'playing') return;
    this.bombs = [];
    this.holes.clear();
    this.ui.updateScores(this.players);

    const sides = sidesOf(this.players);
    const best = sides.find(side => side.players.includes(survivors[0]));
    this.rounds++;
    if (best) best.players[0].roundsWon++; // for a team, only the sum counts
    const sorted = [...sides].sort((a, b) => b.score - a.score);
    const winner = sorted[0];
    const matchWinner = winner.score >= this.targetScore && (sorted.length === 1 || sorted[0].score - sorted[1].score >= 2);
    if (matchWinner) {
      this.mode = 'matchover';
      this.wonAt = performance.now();
      this.result = result(winner, sides, this.rounds, this.targetScore);
      this.roundMessage.textContent = '';
      document.querySelector('#continue-hint').textContent = '';
      this.sfx('win');
    } else {
      this.showWinBanner(best ? `${best.name} wins round` : 'Tie', best ? best.color : '#e5c100');
      this.mode = 'roundover-message';
      document.querySelector('#continue-hint').textContent = '';
    }
  }

  showResult(timestamp) {
    const client = this.mode === 'client';
    if (!client && this.mode !== 'matchover') this.result = null;
    const hint = client ? 'The host continues'
      : performance.now() - this.wonAt < HOLD ? ''
      : isTouchDevice() ? 'Tap for a new match' : 'Press Space for a new match';
    this.winnerShow.frame(timestamp, this.mode === 'lobby' ? null : this.result, hint);
  }

  // Coloured outline win banner. While mode is roundover-message Space keeps the
  // text; on roundover it swaps to "Press Space for next round".
  showWinBanner(text, color) {
    const el = this.roundMessage;
    el.textContent = text;
    // Inverted: winner-coloured text with a white outline.
    el.style.color = color;
    // A tie is gold itself: with a gold outline, it would look like printed twice.
    el.style.textShadow = color === '#e5c100' ? '2px 2px 3px #000' : [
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

  drawPortals(ctx) {
    if (!this.portals || this.now >= this.portals.until) return;
    const left = this.portals.until - this.now;
    ctx.save();
    // Blinks before it closes.
    if (left < 2000) ctx.globalAlpha = .55 + .45 * Math.cos(left / 1000 * Math.PI * 4);
    this.portals.gates.forEach((gate, i) => {
      const color = i ? '#ff9a2e' : '#3db4ff';
      const glow = ctx.createRadialGradient(gate.x, gate.y, 4, gate.x, gate.y, PORTAL_RADIUS);
      glow.addColorStop(0, '#000');
      glow.addColorStop(1, color + '99');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(gate.x, gate.y, PORTAL_RADIUS, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.lineWidth = 3;
      for (let arm = 0; arm < 3; arm++) {
        const turn = this.now / 300 + arm * Math.PI * 2 / 3;
        ctx.beginPath();
        ctx.arc(gate.x, gate.y, PORTAL_RADIUS * .55, turn, turn + 1.3);
        ctx.stroke();
      }
    });
    ctx.restore();
  }

  // The blast circle is gold like the border, because both are deadly. A line runs
  // around it like a curve and closes it at the moment of the explosion.
  drawBombs(ctx) {
    const icon = this.powerups.icons.get('bomb');
    ctx.save();
    ctx.lineCap = 'round';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const bomb of this.bombs) {
      const left = Math.max(0, bomb.at - this.now);
      const top = -Math.PI / 2;
      const head = top + (1 - Math.min(1, left / BOMB_FUSE)) * Math.PI * 2;
      ctx.strokeStyle = '#e5c100';
      ctx.globalAlpha = .45;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(bomb.x, bomb.y, BOMB_RADIUS, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
      ctx.lineWidth = 7;
      ctx.beginPath();
      ctx.arc(bomb.x, bomb.y, BOMB_RADIUS, top, head);
      ctx.stroke();
      ctx.fillStyle = '#ffe800';
      ctx.beginPath();
      ctx.arc(bomb.x + Math.cos(head) * BOMB_RADIUS, bomb.y + Math.sin(head) * BOMB_RADIUS, 5.5, 0, Math.PI * 2);
      ctx.fill();
      // The orb from the pickup, a little larger, jumps with every beep.
      const beep = Math.max(0, 1 - (1000 - left % 1000) / 250);
      const radius = 30 + (left > 0 ? beep * 5 : 0);
      if (icon) ctx.drawImage(icon, bomb.x - radius, bomb.y - radius, radius * 2, radius * 2);
      ctx.font = `bold ${Math.round(radius * .52)}px Arial`;
      ctx.fillText(String(Math.max(1, Math.ceil(left / 1000))), bomb.x - radius * .14, bomb.y + radius * .19);
    }
    ctx.restore();
  }

  // Splinters of line fly out to the edge of the blast circle.
  drawExplosion(ctx, effect, progress) {
    const out = 1 - (1 - progress) ** 3;
    ctx.save();
    ctx.globalAlpha = Math.min(1, (1 - progress) * 1.6);
    ctx.lineCap = 'round';
    ctx.strokeStyle = '#e5c100';
    ctx.lineWidth = 7;
    ctx.beginPath();
    ctx.arc(effect.x, effect.y, Math.max(1, effect.size * out), 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#ffe800';
    ctx.lineWidth = 6;
    ctx.beginPath();
    for (let i = 0; i < 16; i++) {
      const angle = i / 16 * Math.PI * 2 + effect.x;
      const reach = effect.size * out * (i % 2 ? .82 : .55);
      const length = 26 * (1 - progress);
      ctx.moveTo(effect.x + Math.cos(angle) * reach, effect.y + Math.sin(angle) * reach);
      ctx.lineTo(effect.x + Math.cos(angle) * Math.max(0, reach - length), effect.y + Math.sin(angle) * Math.max(0, reach - length));
    }
    ctx.stroke();
    ctx.restore();
  }

  // Crosshairs around the curve with the bounty. Whoever has a phone to themselves
  // knows after two seconds that they are the target; everyone else keeps seeing it.
  drawBounty(ctx, player) {
    player.wantedSince ??= this.now;
    const here = this.players.filter(p => !p.bot && !p.remote);
    const left = here.length === 1 && here[0] === player ? player.wantedSince + 2000 - this.now : Infinity;
    if (left <= 0) return;
    const radius = player.thickness() / 2 + 17;
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.globalAlpha = Math.min(1, left / 400);
    ctx.rotate(this.now / 900);
    ctx.strokeStyle = '#ffe800';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.moveTo(radius - 6, 0);
      ctx.lineTo(radius + 7, 0);
    }
    ctx.stroke();
    ctx.restore();
  }

  drawEffects(ctx) {
    ctx.save();
    ctx.lineWidth = 4;
    for (const effect of this.effects) {
      const progress = (this.now - effect.at) / 600;
      if (progress < 0 || progress >= 1) continue;
      ctx.globalAlpha = 1 - progress;
      if (effect.size >= BOMB_RADIUS) {
        this.drawExplosion(ctx, effect, progress);
        continue;
      }
      ctx.strokeStyle = effect.color;
      ctx.beginPath();
      ctx.arc(effect.x, effect.y, 8 + progress * (effect.size - 8), 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  strokeWalls(ctx) {
    ctx.strokeStyle = '#E5C100';
    ctx.lineWidth = 6;
    const inset = this.wallInner - 3;
    ctx.strokeRect(inset, inset, this.width - inset * 2, this.height - inset * 2);
  }

  render() {
    // A phone may throw away the picture of the trails, for example while another app is
    // in front. It comes back empty and without its scale, which would put every line
    // drawn from then on beside its head.
    if (Math.abs(this.trailCtx.getTransform().a - this.renderScale) > .001) this.trailCanvasDirty = true;
    if (this.trailCanvasDirty) this.rebuildTrailCanvas();
    // Identity-transform section: clear + composite the pixel-perfect trail layer.
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.fillStyle = '#000';
    this.ctx.fillRect(0, 0, this.pixelWidth, this.pixelHeight);

    // Power-ups are drawn before the trail layer is composited on top (which is
    // transparent between curves), so trails always pass over them.
    this.ctx.setTransform(this.renderScale, 0, 0, this.renderScale, 0, 0);
    this.special.drawFloor(this.ctx);
    this.lineGlow.draw(this.ctx);
    this.powerups.draw(this.ctx);
    this.drawPortals(this.ctx);

    if (this.mode !== 'client') this.repaintChangedRegions();

    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.drawImage(this.trailCanvas, 0, 0);

    // Back to logical coordinates (world units) for everything below.
    this.ctx.setTransform(this.renderScale, 0, 0, this.renderScale, 0, 0);
    if (this.mode === 'client') this.net.drawLiveTrails(this.ctx);
    else this.strokeSegments(this.sliding.lines, this.ctx);
    this.special.drawBeyondWalls(this.ctx);
    this.ctx.save();
    // Global wall-pass: gold border fades invisible->visible on a smooth 1s sine cycle.
    if (this.now < this.wallPassUntil) {
      this.ctx.globalAlpha = .5 + .5 * Math.sin((this.now / 1000) * Math.PI * 2);
    }
    this.strokeWalls(this.ctx);
    this.ctx.restore();

    this.holes.draw(this.ctx);
    this.drawBombs(this.ctx);
    this.drawEffects(this.ctx);

    for (const player of this.players) {
      if (!player.alive) continue;
      if (player.wanted) this.drawBounty(this.ctx, player);
      else player.wantedSince = null;
      // Eraser: the white circle.
      const eraserR = player.has('eraser') ? this.eraserRadius(player) : 0;
      if (eraserR) {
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
      if (player.has('rewind')) {
        this.ctx.save();
        this.ctx.fillStyle = '#ffe800';
        for (const x of [-15, -1]) { // the rewind sign
          this.ctx.beginPath();
          this.ctx.moveTo(player.x + x, player.y - 24);
          this.ctx.lineTo(player.x + x + 14, player.y - 32);
          this.ctx.lineTo(player.x + x + 14, player.y - 16);
          this.ctx.fill();
        }
        this.ctx.restore();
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
      if (player.cornerAngle()) {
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
    this.special.flood.drawBreath(this.ctx);
    this.special.kraken.draw(this.ctx);
    this.special.drawDarkness(this.ctx);
    this.drawForward(this.ctx);
  }
}

window.__curveGame = new Game();
