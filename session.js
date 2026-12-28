import { Player } from './player.js';
import { POWER_TYPES } from './powerups.js';
import { assignTeams, TEAM_ERROR, TEAM_PLAYERS } from './teams.js';
import { isTouchDevice } from './touch.js';
import { songById } from './songs.js';
import { TrailSender, TrailReceiver } from './trail-sync.js';

// One phone (the host) runs the whole game. Guests send their steering and draw
// what the host reports. To make up for the way there and back, guests move
// their own curve ahead with their latest steering; the host's word is final.

const FLAGS = ['speedMult', 'slowMult', 'thicknessMult', 'slim', 'ghost', 'wallpass', 'sharp', 'reverse', 'nosteer', 'magnet', 'eraser', 'diagonal', 'rewind', 'attract', 'held'];
const COUNTDOWN = 3000;
const MAX_PREDICTION = 1500;  // the own curve must not stop while messages are held up on a long way
const MAX_COASTING = 250;     // how long other curves drive on without news
const STEP = 1000 / 120;
const GLIDE = 110;            // ms in which most of a correction is made up
const OWN_GLIDE = 220;        // gentler for the own curve,
const OWN_PULL = .7;          // and never faster than this share of its speed: it must not move backwards
const MAX_WAIT = 400;         // ms that steering waits at most, so that late messages still count
export const MAX_PLAYERS = 6;

const number = value => (Number.isFinite(value) ? value : 0);
const tenths = ms => Math.round(ms * 10) / 10;
export const cleanName = value => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, 12) || 'Player';

// The people who play on this device, on the host's as well as on a guest's. Each has a
// name and a slot in ui.players, which knows the keys. A player in the room is found by
// the device's id (cid) and the place among those people (seat).
class DeviceSession {
  constructor(game, transport, me) {
    this.game = game;
    this.transport = transport;
    this.me = me;
    this.locals = [{ name: me.name, slot: game.ui.players[0] }];
  }

  addLocal() {
    const slot = this.game.ui.players.find(player => !this.locals.some(local => local.slot === player));
    if (this.localsFull() || !slot) return;
    this.locals.push({ name: slot.name, slot });
  }

  removeLocal() { if (this.locals.length > 1) this.locals.pop(); }

  localsFull() {
    return this.othersCount() + this.locals.length >= MAX_PLAYERS || (isTouchDevice() && this.locals.length >= this.game.touch.maxPlayers);
  }
}

export class HostSession extends DeviceSession {
  constructor(game, transport, me) {
    super(game, transport, me);
    this.guests = [];           // { cid, names, id, online, log, ... } in joining order
    this.bots = 0;
    this.trails = new TrailSender(game.world);
    this.clearCount = 0;
    this.epoch = 0;             // new whenever guests must restart reading the log
    this.log = [];              // { seq, text } not confirmed by everyone yet
    this.nextSeq = 0;
    this.goAt = Infinity;
    this.count = 0;             // numbers the messages: guests skip overtaken ones
    this.lastPublish = 0;
    this.lastResync = 0;
    this.isHost = true;
    this.songBegan = null;      // not yet
    transport.onData = (id, data) => this.receive(id, data);
    transport.onLeave = id => this.guestLeft(id);
    this.timer = setInterval(() => { if (this.game.mode === 'lobby') this.publish(); }, 1000);
  }

  roster() {
    return [
      ...this.locals.map(({ name, slot }, seat) => ({ cid: this.me.cid, seat, name: cleanName(name), slot, online: true })),
      ...this.guests.flatMap(({ cid, names, online, ping }) => names.map((name, seat) => ({ cid, seat, name, online, ping })))
    ];
  }

  othersCount() { return this.roster().length - this.locals.length; }

  lobbyPlayers() {
    const humans = this.roster().slice(0, MAX_PLAYERS);
    this.bots = Math.max(0, Math.min(this.bots, MAX_PLAYERS - humans.length));
    // Those on this device keep their color, the others get what is left.
    const free = this.game.ui.players.filter(slot => !this.locals.some(local => local.slot === slot));
    const players = humans.map(human => ({ ...human, color: (human.slot || free.shift()).color, kind: 'human' }));
    // 2 vs 2 fills up with bots by itself.
    const { teams, pairing } = this.game.ui;
    const bots = teams ? Math.max(0, TEAM_PLAYERS - humans.length) : this.bots;
    for (let i = 0; i < bots; i++) {
      const slot = free.shift();
      players.push({ cid: null, name: slot.name, color: slot.color, kind: 'bot', personality: slot.personality, online: true });
    }
    return teams ? assignTeams(players, pairing) : players;
  }

  receive(id, data) {
    if (!data || typeof data.c !== 'string' || !data.c || data.c === this.me.cid) return;
    let guest = this.guests.find(g => g.cid === data.c);
    if (!guest) {
      if (this.roster().length >= MAX_PLAYERS) return;
      guest = { cid: data.c.slice(0, 16), names: [], log: [], lastInput: -1, offset: null, late: 30, ack: -1, ackAt: performance.now() };
      this.guests.push(guest);
    }
    const now = performance.now();
    const clock = number(data.t);
    // Once a second a message also takes the slow way over the server. That copy brings
    // nothing new, and would make the line look late.
    if (guest.id === id && guest.online && clock <= guest.clock) return;
    guest.clock = clock; // sent back, so that the guest can measure its ping
    guest.clockAt = now;
    guest.ping = data.p > 0 ? Math.min(9999, Math.round(data.p)) : 0;
    if (guest.id !== id) { // new or returned after a reload
      guest.id = id;
      guest.log = [];
      guest.lastInput = -1;
      guest.offset = null;
      guest.time = null;
    }
    const names = (Array.isArray(data.n) ? data.n.slice(0, MAX_PLAYERS) : [data.n]).map(cleanName);
    // During a match everyone stays in their place.
    const changed = !guest.online || (this.game.mode === 'lobby' && names.join('\n') !== guest.names.join('\n'));
    guest.online = true;
    if (this.game.mode === 'lobby' || !guest.names.length) guest.names = names.length ? names : [cleanName()];
    // Guest clock -> host clock, following the fastest deliveries.
    const offset = now - clock;
    guest.offset = guest.offset === null || offset < guest.offset ? offset : guest.offset + (offset - guest.offset) * .02;
    // How late messages get here compared with the fastest: steering waits that long
    // before it counts, so that it hardly ever comes too late.
    const late = offset - guest.offset;
    guest.late += (late - guest.late) * (late > guest.late ? .3 : .004);
    for (const entry of Array.isArray(data.i) ? data.i.slice(-8) : []) {
      if (!Array.isArray(entry) || !(entry[0] > guest.lastInput)) continue;
      guest.lastInput = entry[0];
      guest.log.push({ time: number(entry[1]), bits: number(entry[2]) });
    }
    if (guest.log.length > 60) guest.log.splice(0, guest.log.length - 60);
    if (Array.isArray(data.a) && data.a[0] === this.epoch && data.a[1] > guest.ack) {
      guest.ack = data.a[1];
      guest.ackAt = now;
    }
    if (data.r === this.epoch && data.r !== undefined && now - this.lastResync > 2000) this.resync();
    if (changed) this.onRoster?.();
  }

  guestLeft(id) {
    const guest = this.guests.find(g => g.id === id);
    if (!guest) return;
    guest.online = false;
    guest.log = [];
    if (this.game.mode === 'lobby') this.guests.splice(this.guests.indexOf(guest), 1);
    this.onRoster?.();
  }

  // The guest's steering for the physics step being computed.
  steerFor(player) {
    const guest = this.guests.find(g => g.cid === player.cid);
    let bits = 0;
    if (guest?.online && guest.offset !== null) {
      const time = this.guestTime(guest);
      for (const entry of guest.log) {
        if (entry.time > time) break;
        bits = entry.bits;
      }
    }
    bits >>= 2 * player.seat; // two for everyone on that device
    return { left: !!(bits & 1), right: !!(bits & 2) };
  }

  // The moment on the guest's clock whose steering counts now. It follows changes of
  // the delay by running a little faster or slower: jumps would skip or repeat steering.
  // The guest sees its own curve change speed by as much, so it must stay unnoticed.
  guestTime(guest) {
    const now = this.game.simNow - this.game.skew;
    const target = now - guest.offset - Math.max(15, Math.min(MAX_WAIT, guest.late + 8));
    const gone = now - (guest.timeAt ?? now);
    guest.timeAt = now;
    const next = (guest.time ?? target) + gone;
    guest.time = Math.abs(target - next) > 300 ? target : next + Math.max(-gone * .05, Math.min(gone * .05, target - next));
    return guest.time;
  }

  songStart() { return this.songBegan; }

  // Returns what is in the way, if anything.
  start() {
    this.guests = this.guests.filter(guest => guest.online);
    const configs = this.lobbyPlayers().map(player => ({
      ...player, enabled: true, remote: player.kind === 'human' && !player.slot,
      left: player.slot?.left, right: player.slot?.right, padIndex: player.slot?.padIndex
    }));
    if (this.game.ui.teams && configs.length !== TEAM_PLAYERS) return TEAM_ERROR;
    if (configs.length < 2) return 'You need a second player. Wait for a friend or add a bot.';
    this.game.startMatch(configs, this.game.ui.enabledPowerups);
    return '';
  }

  advance() {
    const { game } = this;
    if (game.mode === 'roundover-message' || game.mode === 'matchover') {
      const present = game.players.filter(p => this.isPresent(p));
      if (present.length < 2) this.leaveMatch();
      else game.nextRound();
    }
  }

  isPresent(player) {
    return !player.remote || !!this.guests.find(g => g.cid === player.cid)?.online;
  }

  leaveMatch() {
    this.game.mode = 'lobby';
    this.guests = this.guests.filter(guest => guest.online);
    this.game.ui.show('online-lobby');
    this.onRoster?.();
    this.publish();
  }

  // Called by the game when a new round is set up: count down, then go.
  roundReset() {
    this.goAt = this.game.now + COUNTDOWN;
    const absent = this.game.players.filter(player => !this.isPresent(player));
    if (!absent.length) return;
    for (const player of absent) player.alive = false;
    for (const player of absent) this.game.scoreDeath(player);
    this.game.ui.updateScores(this.game.players);
  }

  trailsCleared() {
    this.trails.clear();
    this.clearCount++;
    this.restartLog();
  }

  trackSegment(player, segment) {
    this.trails.add(player, segment);
  }

  restartLog() {
    this.epoch++;
    this.log = [];
    this.nextSeq = 0;
    for (const guest of this.guests) {
      guest.ack = -1;
      guest.ackAt = performance.now();
    }
  }

  // Someone missed trail data: send every trail once more.
  resync() {
    this.lastResync = performance.now();
    this.restartLog();
    this.trails.markAllDirty();
  }

  frame() {
    const { game } = this;
    if (game.mode === 'lobby') return;
    if (game.mode === 'playing' && this.goAt !== Infinity) {
      if (game.now >= this.goAt) {
        this.goAt = Infinity;
        game.beginRound();
      } else {
        game.roundMessage.textContent = String(Math.ceil((this.goAt - game.now) / 1000));
      }
    }
    const sub = game.mode === 'roundover-message' ? 'Tap for next round' : '';
    if (game.roundMessage.dataset.sub !== sub) game.roundMessage.dataset.sub = sub;
    if (game.paused || this.goAt !== Infinity) for (const guest of this.guests) if (guest.offset !== null) this.guestTime(guest);
    const now = performance.now(); // not the game's clock, which can run faster or stand still
    if (now - this.lastPublish >= 32) {
      this.lastPublish = now;
      this.publish();
    }
  }

  publish() {
    const { game } = this;
    const lobby = game.mode === 'lobby';
    const players = lobby ? this.lobbyPlayers() : game.players;
    const message = {
      m: lobby ? 'lobby' : 'play',
      k: ++this.count,
      ro: players.map(p => [p.name, p.color, p.cid || '', p.kind === 'bot' ? 1 : 0, p.team ?? -1, p.seat || 0]),
      // Per player: the guest's last clock value, how long it waited here, and its ping.
      pi: players.map(p => {
        const guest = p.cid && this.guests.find(g => g.cid === p.cid);
        return guest ? [guest.clock, tenths(performance.now() - guest.clockAt), guest.ping] : 0;
      }),
      no: tenths(performance.now()), // for comparing clocks
      so: game.music.song.id,
      nx: (lobby ? game.matchSong() : game.upcoming || game.music.song).id, // needed soon
      mu: this.songBegan === null ? null : Math.round(this.songBegan) // null: not yet
    };
    if (lobby) message.pw = POWER_TYPES.map(type => (game.ui.enabledPowerups[type.id] ? 1 : 0)).join('');
    else this.addMatchState(message);
    this.transport.publish(message);
  }

  addMatchState(message) {
    const { game } = this;
    const now = performance.now();
    // Keep repeating what a guest may have missed, but do not let one sleeping
    // phone hold up the others.
    const waiting = this.guests.filter(g => g.online && (g.ack >= this.nextSeq - 1 || now - g.ackAt < 2500));
    for (const guest of this.guests) if (guest.ack >= this.nextSeq - 1) guest.ackAt = now;
    const confirmed = Math.min(this.nextSeq - 1, ...waiting.map(g => g.ack));
    this.log = this.log.filter(entry => entry.seq > confirmed);
    let size = this.log.reduce((sum, entry) => sum + entry.text.length, 0);
    const colors = game.players.map(p => p.color);
    this.trails.correct(game.holes.list.length ? 16 : 40);
    while (size < this.transport.logLimit) {
      const text = this.trails.take(colors, !!game.special.type?.ice);
      if (!text) break;
      this.log.push({ seq: this.nextSeq++, text });
      size += text.length;
    }
    const running = game.mode === 'playing' && !game.paused && game.now >= game.startAt && game.now >= game.switchPauseUntil;
    const text = game.roundMessage.textContent;
    Object.assign(message, {
      go: running ? 1 : 0,
      gi: this.goAt === Infinity ? 0 : Math.max(1, Math.round(this.goAt - game.simNow)), // ms until the round begins
      pa: game.paused ? 1 : 0,
      h: Math.round(game.simNow - game.skew), // the moment this describes
      ff: Math.round(game.forward * 10) / 10,
      ps: game.players.map(p => this.playerState(p)),
      it: game.powerups.items.map(item => [POWER_TYPES.indexOf(item.type), Math.round(item.x), Math.round(item.y)]),
      wp: game.now < game.wallPassUntil ? 1 : 0,
      po: game.portals && game.now < game.portals.until
        ? [...game.portals.gates.flatMap(gate => [Math.round(gate.x), Math.round(gate.y)]), Math.round(game.portals.until - game.now)] : 0,
      bo: game.bombs.map(bomb => [Math.round(bomb.x), Math.round(bomb.y), Math.round(bomb.at - game.now)]),
      bh: game.holes.state(),
      wa: game.players.findIndex(p => p.alive && p.wanted),
      ef: game.effects.filter(effect => game.now - effect.at < 500)
        .map(effect => [Math.round(effect.x), Math.round(effect.y), colors.indexOf(effect.color), Math.round(game.now - effect.at), effect.size]).slice(-6),
      sp: game.special.state(),
      fl: game.special.flood.state(),
      kr: game.special.kraken.state(),
      sc: game.players.map(p => p.score),
      fx: [game.sfxCount.pickup, game.sfxCount.crash, game.sfxCount.win, game.sfxCount.beep, game.sfxCount.boom, game.sfxCount.hole, game.sfxCount.burst],
      ms: text ? [text, game.roundMessage.style.color, game.mode === 'playing' ? 0 : 1] : 0,
      wn: game.result || 0,
      cl: this.clearCount,
      ep: this.epoch,
      sq: this.log.length ? this.log[0].seq : this.nextSeq,
      lg: this.log.map(entry => entry.text)
    });
  }

  playerState(player) {
    let flags = 0;
    FLAGS.forEach((name, i) => { if (player.has(name)) flags |= 1 << i; });
    const bits = (player.leftPressed ? 1 : 0) | (player.rightPressed ? 2 : 0) | (player.lastSharpLeft ? 4 : 0) |
      (player.lastSharpRight ? 8 : 0) | (player.alive ? 32 : 0);
    const guest = player.remote ? this.guests.find(g => g.cid === player.cid) : null;
    // Guest clock time up to which its steering is contained in this position.
    const until = guest?.time != null ? Math.round(guest.time) : 0;
    // Trail gaps: time until the next one starts, or minus the distance left in this one.
    const gap = player.gapRemaining > 0 ? -Math.ceil(player.gapRemaining * 10) : Math.round((player.gapTimer ?? 9) * 1000);
    return [Math.round(player.x * 10), Math.round(player.y * 10), Math.round(player.angle * 1000), flags, bits, until, gap, Math.round(player.drift * 1000), Math.round(player.slip * 1000),
      ...(guest ? this.endings(player) : [])];
  }

  // Which effects end soon, as pairs of flag and ms: the guest is already past that moment.
  endings(player) {
    return FLAGS.flatMap((name, i) => {
      const left = player.status[name] - this.game.simNow;
      return left > 0 && left < MAX_PREDICTION ? [i, Math.round(left)] : [];
    });
  }

  close() {
    clearInterval(this.timer);
    this.game.world.onChange = null;
    this.transport.close();
  }
}

export class ClientSession extends DeviceSession {
  constructor(game, transport, me) {
    super(game, transport, me);
    this.rosterRows = [];
    this.own = [];              // the curves steered on this device
    this.trails = new TrailReceiver();
    this.inputs = [];           // [number, time, bits]
    this.inputCount = 0;
    this.epoch = null;
    this.ack = -1;
    this.clearCount = null;
    this.missing = false;
    this.state = null;
    this.count = 0;             // number of the newest message
    this.hostOffset = null;     // host clock -> my clock, for the fastest deliveries
    this.lastPublish = 0;
    this.lastHeard = performance.now();
    this.live = [];
    this.ping = 0;              // ms to the host and back
    this.pings = [];
    this.clocks = [];           // recent comparisons with the host's clock
    this.isHost = false;
    this.songBegan = null;      // on the host's clock
    transport.onData = (id, data) => this.receive(data);
    this.timer = setInterval(() => { if (this.game.mode === 'lobby') this.publish(); }, 1000);
    this.publish();
  }

  othersCount() { return this.rosterRows.filter(row => row.kind === 'human' && row.cid !== this.me.cid).length; }

  publish() {
    const message = { c: this.me.cid, n: this.locals.map(local => cleanName(local.name)), t: tenths(performance.now()), i: this.inputs.slice(-6), a: [this.epoch, this.ack], p: this.ping };
    if (this.missing) message.r = this.epoch;
    this.lastPublish = performance.now();
    this.transport.publish(message);
  }

  receive(data) {
    if (!data || !Array.isArray(data.ro) || data.k <= this.count) return;
    this.count = data.k;
    this.lastHeard = performance.now();
    this.rosterRows = data.ro.slice(0, MAX_PLAYERS).map((row, i) => ({
      ping: number(data.pi?.[i]?.[2]), name: cleanName(row?.[0]), color: /^#[0-9a-f]{6}$/i.test(row?.[1]) ? row[1] : '#ffffff', cid: row?.[2] || null, kind: row?.[3] ? 'bot' : 'human', team: row?.[4] === 0 || row?.[4] === 1 ? row[4] : null, seat: number(row?.[5])
    }));
    this.measurePing(data);
    this.hearSong(data);
    if (data.m !== 'play') {
      if (this.game.mode === 'client') {
        this.game.mode = 'lobby';
        this.game.paused = false;
        this.game.ui.show('online-lobby');
      }
      this.state = null;
      this.game.ui.showPowerups(String(data.pw ?? ''));
      this.onRoster?.();
      return;
    }
    if (!Array.isArray(data.ps) || data.ps.length !== this.rosterRows.length) return;
    if (this.game.mode !== 'client') this.enterMatch();
    this.syncPlayers();
    this.applyTrails(data);
    this.state = data;
    // When this state was current. Counting from there and not from its arrival keeps
    // curves moving evenly when messages arrive unevenly.
    const offset = performance.now() - data.h;
    if (this.hostOffset === null || offset < this.hostOffset || offset > this.hostOffset + 1000) this.hostOffset = offset;
    else this.hostOffset += (offset - this.hostOffset) * .01;
    this.stateAt = data.h + this.hostOffset;
    // During a pause everything on this screen stands still as well.
    const pausedBefore = this.game.paused;
    if (!(data.pa && pausedBefore)) {
      this.game.now = performance.now();
      this.applyExtras(data);
    }
    this.game.paused = !!data.pa;
  }

  measurePing(data) {
    const echo = data.pi?.[this.rosterRows.findIndex(row => row.cid === this.me.cid)];
    if (!Array.isArray(echo) || !(echo[0] > 0) || echo[0] === this.lastEcho) return;
    this.lastEcho = echo[0];
    const now = performance.now();
    const trip = now - echo[0] - number(echo[1]);
    // The host wrote this half a trip ago.
    this.clocks.push({ at: now, trip, ahead: number(data.no) + trip / 2 - now });
    this.clocks = this.clocks.filter(clock => now - clock.at < 15000);
    this.pings.push(Math.max(1, trip));
    if (this.pings.length > 9) this.pings.shift();
    // The middle value: one late message should not make the display jump.
    this.ping = Math.round([...this.pings].sort((a, b) => a - b)[this.pings.length >> 1]);
  }

  hearSong(data) {
    this.songBegan = data.mu === null ? null : number(data.mu);
    const song = songById(data.so);
    if (song !== this.song) {
      this.song = song;
      this.game.music.choose(song);
      this.game.showSong(song);
    }
    const next = songById(data.nx);
    if (next === this.next) return;
    this.next = next;
    if (this.game.ui.musicChoice !== 'off') this.game.music.download(next).catch(() => {}); // ready when it is needed
  }

  // When the music began, on this phone's clock. The fastest messages are the ones
  // that were not held up anywhere, so they show best how the clocks differ.
  songStart() {
    if (this.songBegan === null || this.clocks.length < 3) return null;
    const best = [...this.clocks].sort((a, b) => a.trip - b.trip).slice(0, 3);
    return this.songBegan - best.reduce((sum, clock) => sum + clock.ahead, 0) / best.length;
  }

  enterMatch() {
    const { game } = this;
    game.mode = 'client';
    this.rosterKey = '';
    this.scoreKey = '';
    this.sounds = null;
    game.ui.showGame();
  }

  syncPlayers() {
    const key = JSON.stringify(this.rosterRows.map(({ ping, ...row }) => row));
    if (key === this.rosterKey) return;
    this.rosterKey = key;
    const { game } = this;
    game.players = this.rosterRows.map((row, i) => {
      const slot = row.cid === this.me.cid && this.locals[row.seat]?.slot;
      return new Player({ ...row, enabled: true, left: slot?.left, right: slot?.right, padIndex: slot?.padIndex, remote: !slot }, i);
    });
    game.players.forEach(player => { player.shift = { x: 0, y: 0 }; });
    this.own = game.players.filter(player => !player.bot && !player.remote);
    game.touch.layout(this.own.map(({ id, color }) => ({ id, color })));
    game.refreshPadAssignment();
  }

  applyTrails(data) {
    if (data.cl !== this.clearCount) {
      this.clearCount = data.cl;
      this.trails.clear();
      this.repaint = true;
    }
    if (data.ep !== this.epoch) {
      this.epoch = data.ep;
      this.ack = -1;
      this.missing = false;
    }
    if (!Array.isArray(data.lg)) return;
    if (data.sq > this.ack + 1) this.missing = true; // joined late or lost something
    data.lg.forEach((text, i) => {
      const seq = data.sq + i;
      if (seq <= this.ack || typeof text !== 'string') return;
      this.ack = seq;
      if (this.trails.apply(text, piece => this.paint(piece), performance.now(), this.game.holes.list.length ? 1.5 : 0)) this.repaint = true;
    });
  }

  applyExtras(data) {
    const { game } = this;
    game.powerups.items = data.items = (Array.isArray(data.it) ? data.it : [])
      .filter(item => POWER_TYPES[item?.[0]])
      .map(item => ({ type: POWER_TYPES[item[0]], x: number(item[1]), y: number(item[2]) }));
    const po = Array.isArray(data.po) ? data.po.map(number) : null;
    game.portals = po ? { until: game.now + po[4], gates: [{ x: po[0], y: po[1] }, { x: po[2], y: po[3] }] } : null;
    game.effects = (Array.isArray(data.ef) ? data.ef : [])
      .map(effect => ({ x: number(effect?.[0]), y: number(effect?.[1]), color: game.players[effect?.[2]]?.color || '#fff', at: game.now - number(effect?.[3]), size: number(effect?.[4]) || 48 }));
    game.bombs = (Array.isArray(data.bo) ? data.bo : [])
      .map(bomb => ({ x: number(bomb?.[0]), y: number(bomb?.[1]), at: game.now + number(bomb?.[2]) }));
    game.holes.apply(data.bh);
    game.forward = Math.max(1, Math.min(5, number(data.ff)));
    game.special.apply(data.sp, this.stateAt);
    game.special.flood.apply(data.fl, this.stateAt);
    game.special.kraken.apply(data.kr, this.stateAt);
    game.result = Array.isArray(data.wn) ? data.wn : null;
    const fx = Array.isArray(data.fx) ? data.fx : [0, 0, 0];
    ['pickup', 'crash', 'win', 'beep', 'boom', 'hole', 'burst'].forEach((name, i) => {
      if (!this.sounds || !(fx[i] > this.sounds[i])) return;
      if (name === 'crash') game.buzz();
      if (game.ui.soundEnabled) game.audio[name]();
    });
    this.sounds = fx;
    const scoreKey = JSON.stringify([data.sc, data.wa, this.rosterKey, data.ps.map(p => p[4] & 32)]);
    if (scoreKey !== this.scoreKey) {
      this.scoreKey = scoreKey;
      game.players.forEach((player, i) => {
        player.score = number(data.sc?.[i]);
        player.wanted = data.wa === i;
        player.alive = !!(data.ps[i][4] & 32);
      });
      game.ui.updateScores(game.players);
    }
  }

  showMessage() {
    const { game } = this;
    const el = game.roundMessage;
    const silent = performance.now() - this.lastHeard > 2000;
    const ms = this.countdown() || this.state.ms;
    const key = silent ? 'silent' : JSON.stringify(ms) + this.own.length;
    if (key === this.messageKey) return;
    this.messageKey = key;
    el.dataset.sub = '';
    if (silent) {
      game.say('Waiting for the host…');
    } else if (Array.isArray(ms)) {
      if (ms[2]) {
        game.showWinBanner(String(ms[0]), String(ms[1]));
        el.dataset.sub = 'The host continues';
      } else {
        game.say(String(ms[0]), String(ms[1]));
      }
    } else {
      el.textContent = '';
    }
    if (!this.own.length && !silent) el.dataset.sub = 'You join in the next match';
  }

  // Whoever steers here starts ahead of the host's news, so the numbers run ahead as well.
  countdown() {
    const { gi, ps } = this.state;
    const own = gi && this.own.find(player => player.alive);
    if (!own) return null;
    const left = number(ps[own.id][5]) + gi - this.lastFrame;
    return [left > 0 ? String(Math.ceil(left / 1000)) : '', '#fff', 0];
  }

  bitsAt(time) {
    let bits = 0;
    for (const input of this.inputs) {
      if (input[1] > time) break;
      bits = input[2];
    }
    return bits;
  }

  // Everything is drawn where it is at the time of the picture. performance.now() would
  // depend on what the phone did just before, and curves would jerk.
  frame(now) {
    const { game } = this;
    if (game.mode !== 'client' || !this.state) return;
    if (this.own.length) {
      let bits = 0;
      for (const player of this.own) {
        const steer = game.localSteer(player);
        bits |= ((steer.left ? 1 : 0) | (steer.right ? 2 : 0)) << 2 * player.seat;
      }
      if (bits !== (this.inputs.at(-1)?.[2] ?? 0)) {
        this.inputs.push([this.inputCount++, Math.round(now), bits]);
        if (this.inputs.length > 60) this.inputs.shift();
        this.publish();
      }
    }
    if (now - this.lastPublish > 45) this.publish();

    const passed = Math.min(100, now - (this.lastFrame ?? now));
    this.lastFrame = now;
    for (const piece of this.trails.slide(now, game.holes.list.length > 0)) this.paint(piece);
    this.live = [];
    const news = this.shown && this.shown.state !== this.state && this.shown.state.cl === this.state.cl &&
      this.shown.state.ps.length === this.state.ps.length;
    game.players.forEach((player, i) => {
      // When news arrives, glide from the predicted to the reported position.
      if (news) {
        this.predict(player, this.shown.state, i, now, this.shown.at);
        const before = { x: player.x, y: player.y };
        this.predict(player, this.state, i, now, this.stateAt);
        player.shift.x += before.x - player.x;
        player.shift.y += before.y - player.y;
        if (Math.hypot(player.shift.x, player.shift.y) > (this.own.includes(player) ? 150 : 45)) player.shift = { x: 0, y: 0 };
      }
      const path = this.predict(player, this.state, i, now, this.stateAt);
      const own = this.own.includes(player);
      const off = Math.hypot(player.shift.x, player.shift.y);
      let left = Math.exp(-passed / (own ? OWN_GLIDE : GLIDE));
      if (own && off) left = Math.max(left, 1 - player.speed() * OWN_PULL * passed / 1000 / off);
      player.shift.x *= left;
      player.shift.y *= left;
      player.x += player.shift.x;
      player.y += player.shift.y;
      // Spread the correction along the path: no kink where it meets the trail.
      path.forEach((point, step) => {
        const share = path.length > 1 ? step / (path.length - 1) : 1;
        point.x += player.shift.x * share;
        point.y += player.shift.y * share;
      });
      if (player.alive) this.live.push({ player, path });
    });
    this.shown = { state: this.state, at: this.stateAt };
    game.wallPassUntil = this.state.wp ? game.now + 1000 : 0;
    this.showMessage();
    if (this.state.go && game.holes.pullPieces(this.trails.pieces.values(), now)) game.trailCanvasDirty = true;
    else if (this.repaint && now - (this.lastRepaint || 0) > 60) game.trailCanvasDirty = true;
  }

  // Puts the player where the reported state plus elapsed time says, and returns
  // the path travelled since that report. `draws` marks the points that a line
  // leads to: gaps start and end here exactly when they do for the host.
  predict(player, state, index, now, receivedAt) {
    const [x, y, angle, flags, bits, until, gap, drift, slip, ...endings] = state.ps[index].map(number);
    player.x = x / 10;
    player.y = y / 10;
    player.angle = angle / 1000;
    player.slip = (slip || 0) / 1000;
    player.alive = !!(bits & 32);
    player.status = {};
    FLAGS.forEach((name, i) => { if (flags & (1 << i)) player.status[name] = 1; });
    let sharpLeft = !!(bits & 4);
    let sharpRight = !!(bits & 8);
    let gapTimer = Math.max(0, gap);
    let gapRemaining = Math.max(0, -gap) / 10;
    const path = [{ x: player.x, y: player.y, draws: false }];
    if (!(state.go || state.gi) || !player.alive || player.has('rewind') || player.has('held')) return path;
    const own = this.own.includes(player) && until > 0;
    const from = (own ? until : receivedAt) + number(state.gi);
    if (state.gi && now <= from) return path; // still counting down
    const ahead = Math.min(own ? MAX_PREDICTION : MAX_COASTING, now - from) * (own ? 1 : this.game.forward);
    // The newest message may describe a moment just after this picture's.
    if (ahead < 0) {
      const back = Math.max(-30, ahead) * player.speed() / 1000;
      player.x += Math.cos(player.angle) * back;
      player.y += Math.sin(player.angle) * back;
      return path;
    }
    for (let begun = 0; begun < ahead; begun += STEP) {
      const step = Math.min(STEP, ahead - begun); // the last one is shorter, or curves would move in jerks
      const elapsed = begun + step;
      for (let i = 0; i < endings.length; i += 2) if (begun >= endings[i + 1]) delete player.status[FLAGS[endings[i]]];
      // What it will have picked up by then already works, or it would jump once the host says so.
      const item = own && state.items?.find(({ type, x, y }) => type.gives && type.kind === 'self' && Math.hypot(player.x - x, player.y - y) < player.thickness() / 2 + 25);
      if (item) {
        if (item.type.corners) delete player.status.sharp, delete player.status.diagonal;
        player.status[item.type.gives] = 1;
      }
      const steer = own ? this.bitsAt(from + elapsed) >> 2 * player.seat : bits & 3;
      let left = !!(steer & 1);
      let right = !!(steer & 2);
      if (player.has('reverse')) [left, right] = [right, left];
      if (player.has('nosteer')) left = right = false;
      const corner = player.cornerAngle();
      if (corner && !player.has('nosteer')) {
        if (own || !bits) {
          if (left && !sharpLeft) player.angle -= corner;
          if (right && !sharpRight) player.angle += corner;
        }
        sharpLeft = left;
        sharpRight = right;
      } else {
        player.turn(((right ? 1 : 0) - (left ? 1 : 0)) * player.turnRate() * step / 1000, step / 1000);
      }
      if (drift && begun < MAX_COASTING) player.angle += drift / 1000 * step / 1000;
      const distance = player.speed() * step / 1000;
      let nx = player.x + Math.cos(player.angle) * distance;
      let ny = player.y + Math.sin(player.angle) * distance;
      const exit = this.game.portalExit(nx, ny, player.angle);
      if (exit) {
        player.x = exit.x;
        player.y = exit.y;
        path.push({ ...exit, draws: false });
        continue;
      }
      if (player.has('ghost') || player.has('wallpass') || state.wp) {
        nx = this.game.wrap(nx);
        ny = this.game.wrap(ny);
      } else if (!this.game.pointInsideArena(nx, ny, player.thickness() / 2)) {
        break;
      }
      player.x = nx;
      player.y = ny;
      let draws = false;
      if (!player.has('ghost')) {
        if (gapRemaining > 0) {
          gapRemaining -= distance;
          if (gapRemaining <= 0) gapTimer = Infinity; // the next gap is seconds away
          draws = gapRemaining < -distance / 2 && !player.has('eraser');
        } else {
          gapTimer -= step;
          if (gapTimer <= 0) gapRemaining = player.gapLength() - distance;
          else draws = !player.has('eraser'); // it wipes out its own line as well
        }
      }
      path.push({ x: nx, y: ny, draws });
    }
    return path;
  }

  trailOf(player) {
    const color = this.game.players.indexOf(player);
    return [...this.trails.pieces.values()].filter(piece => piece.color === color);
  }

  paint(piece, ctx = this.game.trailCtx) {
    ctx.strokeStyle = this.game.players[piece.color]?.color || '#ffffff';
    ctx.lineWidth = piece.radius * 2;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(piece.ax, piece.ay);
    ctx.lineTo(piece.bx, piece.by);
    ctx.stroke();
  }

  redrawTrails() {
    const { game } = this;
    game.strokeSegments(this.trails.pieces.values(), game.trailCtx, piece => game.players[piece.color]?.color);
    this.repaint = false;
    this.lastRepaint = performance.now();
  }

  // The stretch between the last reported trail and the predicted heads.
  drawLiveTrails(ctx) {
    for (const piece of this.trails.fresh.values()) this.paint(piece, ctx);
    for (const { player, path } of this.live) {
      ctx.strokeStyle = player.color;
      ctx.lineWidth = player.thickness();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      path.forEach(({ x, y, draws }, i) => {
        const jump = i && Math.hypot(x - path[i - 1].x, y - path[i - 1].y) > 60; // passed through the border
        if (!draws || jump) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.stroke();
    }
  }

  advance() {} // only the host continues

  leaveMatch() { this.onLeave?.(); }

  close() {
    clearInterval(this.timer);
    this.transport.close();
  }
}
