import qrcode from './vendor/qrcode.js';
import { createTransport, randomText } from './transport.js';
import { VERSION } from './version.js';
import { isTouchDevice } from './touch.js';
import { HostSession, ClientSession, MAX_PLAYERS, cleanName } from './session.js';
import { TEAMS } from './teams.js';

const ERRORS = {
  'no-room': 'There is no room with this code.',
  full: 'This room is full.',
  gone: 'The host has left the room.',
  lost: 'The connection was lost.',
  unreachable: 'The game server cannot be reached. Start the game with start_multiplayer.bat to play on several phones.',
  'not-signed-in': 'Playing on several phones needs a Claude account that was invited to this page.'
};

const $ = selector => document.querySelector(selector);

function stored(storage, key, create) {
  try {
    let value = window[storage].getItem(key);
    if (!value) window[storage].setItem(key, value = create());
    return value;
  } catch {
    return create();
  }
}

function setPing(element, ms) {
  element.textContent = ms ? `${ms} ms` : '';
  element.className = `ping ${ms < 90 ? 'ping-good' : ms < 180 ? 'ping-fair' : 'ping-poor'}`;
}

// Home screen and room lobby.
export class Online {
  constructor(game) {
    this.game = game;
    this.cid = stored('sessionStorage', 'curve-fieber-id', () => randomText(10));
    this.inArtifact = !!window.claude?.use;

    $('#version').textContent = `v${VERSION}`;
    const name = $('#player-name');
    try { name.value = localStorage.getItem('curve-fieber-name') || ''; } catch { /* private mode */ }
    name.addEventListener('change', () => {
      try { localStorage.setItem('curve-fieber-name', name.value); } catch { /* private mode */ }
    });
    const code = $('#room-code');
    code.addEventListener('input', () => { code.value = code.value.toUpperCase().replace(/[^A-Z]/g, ''); });
    code.addEventListener('keydown', event => { if (event.key === 'Enter') this.join(); });
    const invited = (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4);
    if (invited) {
      code.value = invited;
      $('#home').classList.add('invited');
    }

    $('#create-room').addEventListener('click', () => this.create());
    $('#join-room').addEventListener('click', () => this.join());
    $('#open-local').addEventListener('click', () => {
      $('#local-powerups').appendChild($('#powerup-settings'));
      game.ui.showTeams();
      game.ui.showKeys();
      game.ui.show('lobby');
    });
    $('#invite-online').addEventListener('click', () => this.invite());
    $('#close-local').addEventListener('click', () => game.ui.show('home'));
    $('#leave-room').addEventListener('click', () => this.leave());
    // Next to steering thumbs one stray tap must not end the match.
    const exit = $('#exit-match');
    let armed = 0;
    exit.addEventListener('click', () => {
      clearTimeout(armed);
      if (!isTouchDevice() || exit.textContent === 'Sure?') {
        exit.textContent = 'Exit';
        game.leaveMatch();
        return;
      }
      exit.textContent = 'Sure?';
      armed = setTimeout(() => { exit.textContent = 'Exit'; }, 2500);
    });
    $('#start-online').addEventListener('click', () => {
      game.audio.ensure();
      const problem = game.net.start();
      if (problem) $('#room-hint').textContent = problem;
    });
    $('#locals-minus').addEventListener('click', () => { game.net.removeLocal(); this.showDevice(); });
    $('#locals-plus').addEventListener('click', () => { game.net.addLocal(); this.showDevice(); });
    $('#bots-minus').addEventListener('click', () => { game.net.bots--; this.showRoster(); });
    $('#bots-plus').addEventListener('click', () => { game.net.bots++; this.showRoster(); });
    $('#share-room').addEventListener('click', () => this.share());
    setInterval(() => this.showPing(), 1000);
    document.addEventListener('visibilitychange', () => this.keepAwake());
  }

  create() { this.enter(true); }

  // From the lobby for one screen: the same players, and others can join them online.
  async invite() {
    const chosen = this.game.ui.players.filter(player => player.enabled);
    const locals = chosen.filter(player => player.kind === 'human').map((slot, i) => ({ name: (!i && $('#player-name').value) || slot.name, slot }));
    if (isTouchDevice()) locals.splice(this.game.touch.maxPlayers);
    const button = $('#invite-online');
    await this.enter(true, null, button);
    if (!this.game.net) {
      this.game.ui.showLobbyError($('#online-error').textContent);
      return;
    }
    if (locals.length) this.game.net.locals = locals;
    this.game.net.bots = chosen.filter(player => player.kind === 'bot').length;
    this.showDevice();
  }

  showDevice() {
    const session = this.game.net;
    const changed = () => {
      if (!this.host) session.publish(); // the host's answer brings the new list
      this.showRoster();
    };
    this.game.ui.showDevicePlayers(session.locals, changed);
    changed();
  }

  join() {
    const code = $('#room-code').value;
    if (code.length !== 4) {
      this.fail('Enter the 4 letters of the room code.');
      return;
    }
    this.enter(false, code);
  }

  fail(text) { $('#online-error').textContent = text; }

  async enter(host, code, button = host ? $('#create-room') : $('#join-room')) {
    if (this.busy) return;
    this.busy = true;
    this.game.audio.ensure(); // browsers only allow sound after a tap
    this.fail('');
    const label = button.textContent;
    button.textContent = 'CONNECTING…';
    const me = { cid: this.cid, name: cleanName($('#player-name').value) };
    let transport;
    try {
      transport = await createTransport();
      this.code = await transport.open({ host, code });
    } catch (error) {
      transport?.close();
      this.fail(ERRORS[error.message] || ERRORS.unreachable);
      return;
    } finally {
      this.busy = false;
      button.textContent = label;
    }
    const session = host ? new HostSession(this.game, transport, me) : new ClientSession(this.game, transport, me);
    this.game.net = session;
    this.host = host;
    session.onRoster = () => this.showRoster();
    session.onLeave = () => this.leave();
    transport.onEnd = reason => { this.leave(); this.fail(ERRORS[reason] || ERRORS.lost); };
    if (host) $('#online-powerups').appendChild($('#powerup-settings'));
    $('#host-options').classList.toggle('hidden', !host);
    $('#guest-view').classList.toggle('hidden', host);
    $('#room-code-label').textContent = this.code;
    this.game.ui.show('online-lobby');
    this.showDevice();
    this.showInvite();
    this.keepAwake();
  }

  leave() {
    this.game.net?.close();
    this.game.net = null;
    this.game.mode = 'lobby';
    this.game.players = [];
    this.game.roundMessage.dataset.sub = '';
    this.wakeLock?.release().catch(() => {});
    this.wakeLock = null;
    this.game.ui.show('home');
    this.showPing();
  }

  async showInvite() {
    const qr = $('#room-qr');
    qr.innerHTML = '';
    $('#share-room').classList.toggle('hidden', this.inArtifact);
    if (this.inArtifact) {
      $('#room-hint').textContent = this.host ? 'Friends open this same page and enter the code.' : '';
      return;
    }
    let base = location.origin + location.pathname;
    if (['localhost', '127.0.0.1'].includes(location.hostname)) {
      // Other phones cannot open "localhost": use this computer's address in the Wi-Fi.
      try {
        const { addresses } = await (await fetch('api/info')).json();
        if (addresses[0]) base = `http://${addresses[0]}:${location.port}${location.pathname}`;
      } catch { /* keep the local address */ }
    }
    this.link = `${base}?room=${this.code}`;
    const code = qrcode(0, 'M');
    code.addData(this.link);
    code.make();
    qr.innerHTML = code.createSvgTag({ cellSize: 4, margin: 8, scalable: true });
    $('#room-hint').textContent = '';
  }

  async share() {
    try {
      if (navigator.share) await navigator.share({ title: 'Curve Fieber', text: `Join my Curve Fieber room ${this.code}`, url: this.link });
      else {
        await navigator.clipboard.writeText(this.link);
        const button = $('#share-room');
        button.textContent = 'LINK COPIED';
        setTimeout(() => { button.textContent = 'SHARE LINK'; }, 2000);
      }
    } catch (error) {
      if (error?.name !== 'AbortError') $('#room-hint').textContent = this.link;
    }
  }

  // The host runs the match itself and has no ping; it sees everyone's in the lobby.
  showPing() {
    const session = this.game.net;
    setPing($('#ping'), session && !this.host ? session.ping : 0);
    if (session && this.host && this.game.mode === 'lobby') this.showRoster();
  }

  showRoster() {
    const session = this.game.net;
    if (!session) return;
    const players = this.host ? session.lobbyPlayers() : session.rosterRows || [];
    const list = $('#online-players');
    list.innerHTML = '';
    players.forEach((player, i) => {
      const row = document.createElement('div');
      row.className = 'online-row';
      const dot = document.createElement('span');
      dot.className = 'color-dot';
      dot.style.background = player.color;
      const name = document.createElement('strong');
      name.textContent = player.name;
      const note = document.createElement('span');
      note.className = 'online-note';
      const team = player.team == null ? '' : `Team ${TEAMS[player.team].name}`;
      const first = players.find(other => other.kind === 'human' && other.cid === player.cid && !other.seat);
      const role = player.kind === 'bot' ? 'Bot'
        : player.seat ? (player.cid === this.cid ? 'On this device' : first ? `With ${first.name}` : '')
          : [player.cid === this.cid && 'You', !i && 'Host'].filter(Boolean).join(', ').replace(', H', ', h');
      note.textContent = [role, team].filter(Boolean).join(' · ');
      const ping = document.createElement('span');
      setPing(ping, player.kind === 'bot' ? 0 : player.ping);
      row.append(dot, name, note, ping);
      list.appendChild(row);
    });
    // Who plays on this device, with the colors from the list above.
    $('#local-count').textContent = session.locals.length;
    $('#locals-minus').disabled = session.locals.length === 1;
    $('#locals-plus').disabled = session.localsFull();
    $('#device-players').classList.toggle('hidden', session.locals.length === 1 && isTouchDevice());
    const own = players.filter(player => player.kind === 'human' && player.cid === this.cid);
    document.querySelectorAll('#device-players .color-dot').forEach((dot, seat) => { dot.style.background = own[seat]?.color || '#555'; });
    if (this.host) {
      const { teams } = this.game.ui; // 2 vs 2 sets the number of bots by itself
      $('#bot-count').textContent = players.filter(player => player.kind === 'bot').length;
      $('#bots-minus').disabled = teams || session.bots === 0;
      $('#bots-plus').disabled = teams || players.length >= MAX_PLAYERS;
      this.game.ui.showTeams();
      $('#start-online').disabled = players.length < 2;
      if (this.game.mode === 'lobby') session.publish();
    } else {
      const full = own.length < session.locals.length && players.filter(player => player.kind === 'human').length >= MAX_PLAYERS;
      $('#guest-wait').textContent = !full ? 'Waiting for the host to start.'
        : own.length ? `This room is full. Only ${own.map(player => player.name).join(' and ')} can play.` : 'This room is full.';
    }
  }

  // A sleeping host phone would freeze the match for everyone.
  async keepAwake() {
    if (!this.game.net || document.hidden) return;
    try { this.wakeLock = await navigator.wakeLock?.request('screen'); } catch { /* not allowed here */ }
  }
}
