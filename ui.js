import { POWER_TYPES } from './powerups.js';
import { SPECIAL_ROUNDS } from './special.js';
import { SONGS } from './songs.js';
import { sidesOf, TEAM_PLAYERS, TEAMS } from './teams.js';

export const ROSTER = [
  { name: 'Pinky', color: '#FF66CC', left: 'ArrowLeft', right: 'ArrowRight' },
  { name: 'Willem', color: '#66FFFF', left: 'Digit1', right: 'KeyQ' },
  { name: 'Fred', color: '#FF2A2A', left: 'KeyA', right: 'KeyS' },
  { name: 'Bluebell', color: '#3399FF', left: 'KeyV', right: 'KeyB' },
  { name: 'Greenlee', color: '#00E640', left: 'KeyM', right: 'Comma' },
  { name: 'Greydon', color: '#FF9900', left: 'KeyO', right: 'KeyP' }
];

export function keyLabel(code) {
  const map = {
    ArrowLeft: '←', ArrowRight: '→', ArrowUp: '↑', ArrowDown: '↓',
    Space: 'SPACE', Comma: ',', Period: '.', KeyQ: 'Q', Digit1: '1'
  };
  if (map[code]) return map[code];
  if (/^Key/.test(code)) return code.slice(3);
  if (/^Digit/.test(code)) return code.slice(5);
  if (/^GAMEPAD_/.test(code)) return `🎮 ${['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT'][code.slice(8)]}`;
  return code;
}

// Generate random personality for a bot (all traits between 0-1)
function randomPersonality() {
  return {
    aggression: Math.random(),
    unpredictability: Math.random(),
    creativity: Math.random(),
    powerups: Math.random()
  };
}

export class UI {
  constructor(onPlay) {
    this.onPlay = onPlay;
    this.players = ROSTER.map((player, index) => ({
      ...player,
      enabled: index < 2,
      kind: index < 2 ? 'human' : 'bot',
      personality: randomPersonality() // every player gets a random character; only bots use it
    }));
    this.enabledPowerups = Object.fromEntries(POWER_TYPES.map(type => [type.id, true]));
    this.enabledRounds = Object.fromEntries(SPECIAL_ROUNDS.map(type => [type.id, true]));
    this.teams = false;   // 2 vs 2
    this.pairing = 0;     // who plays with whom
    this.roundsEnabled = true; // the switch for all special rounds
    try { this.roundsEnabled = localStorage.getItem('curve-fieber-rounds') !== 'off'; } catch { /* private mode */ }
    this.alwaysSpecial = false; // every round is a special one
    try { this.alwaysSpecial = localStorage.getItem('curve-fieber-always') === 'on'; } catch { /* private mode */ }
    this.soundEnabled = true;
    this.song = null;        // the one for matches, or null: all in turn
    this.musicChoice = null; // 'on' or 'off' once someone chose
    try {
      this.musicChoice = localStorage.getItem('curve-fieber-music');
      this.song = SONGS.find(song => song.id === localStorage.getItem('curve-fieber-match-song')) || null;
    } catch { /* private mode */ }
    this.binding = null;
    this.screen = 'home';
    this.capturedPadIndex = null; // pad whose last press was consumed as a key binding
    this.buildLobby();
  }

  buildLobby() {
    const playerList = document.querySelector('#player-list');
    playerList.innerHTML = '';
    this.players.forEach((player, index) => {
      const row = document.createElement('div');
      row.className = `player-row${player.enabled ? '' : ' disabled'}`;
      // Bot character readout — shown when this slot is a bot, refreshed by the type-button.
      // Traits: Aggression (avoid↔cut off), Unpredictability (wavy↔straight), Creativity (draws shapes), Powerups (chase them).
      // Mini vertical bar chart: bar height = trait value, color red(low) -> yellow(mid) -> green(high).
      const TRAIT_COLORS = ['#e63946', '#ff8c1a', '#ffd23f', '#7ac74f', '#2ec27e']; // 5 stops low->high
      const barColor = v => TRAIT_COLORS[Math.min(TRAIT_COLORS.length - 1, Math.floor(v * (TRAIT_COLORS.length - 1) + .001))];
      const traitBar = (letter, v) => `
        <span class="tr-bar"><i style="height:${Math.round(6 + v * 94)}%;background:${barColor(v)}"></i><b>${letter}</b></span>`;
      const statsChart = p => ['A', 'U', 'C', 'P'].map((_, i) => traitBar(['A', 'U', 'C', 'P'][i], [p.aggression, p.unpredictability, p.creativity, p.powerups][i])).join('');
      const traitTip = p => `Aggression ${Math.round(p.aggression * 100)}% · Unpredictability ${Math.round(p.unpredictability * 100)}% · Creativity ${Math.round(p.creativity * 100)}% · Powerups ${Math.round(p.powerups * 100)}%`;
      row.innerHTML = `
        <input type="checkbox" ${player.enabled ? 'checked' : ''} aria-label="Enable ${player.name}">
        <span class="color-dot" style="background:${player.color}"></span>
        <strong>${player.name}</strong>
        <button class="type-button">${player.kind.toUpperCase()}</button>
        <button class="key-box" data-side="left">${keyLabel(player.left)}</button>
        <button class="key-box" data-side="right">${keyLabel(player.right)}</button>
        <span class="bot-stats" title="${traitTip(player.personality)}" ${player.kind === 'human' ? 'hidden' : ''}>${statsChart(player.personality)}</span>`;
      const checkbox = row.querySelector('input');
      checkbox.addEventListener('change', () => {
        player.enabled = checkbox.checked;
        row.classList.toggle('disabled', !player.enabled);
        this.showTeams();
      });
      row.querySelector('.type-button').addEventListener('click', event => {
        player.kind = player.kind === 'human' ? 'bot' : 'human';
        event.currentTarget.textContent = player.kind.toUpperCase();
        const statsEl = row.querySelector('.bot-stats');
        if (player.kind === 'bot') {
          statsEl.title = traitTip(player.personality);
          statsEl.hidden = false;
        } else {
          statsEl.hidden = true;
        }
      });
      this.wireKeys(row, player);
      playerList.appendChild(row);
    });

    const powerList = document.querySelector('#power-toggle-list');
    powerList.innerHTML = '';
    POWER_TYPES.forEach(type => {
      const button = document.createElement('button');
      button.className = 'power-toggle';
      button.dataset.power = type.id;
      button.title = type.name;
      if (type.icon) {
        button.innerHTML = `<img class="power-icon" src="${type.icon}" alt=""><span>${type.name}</span>`;
      } else {
        button.innerHTML = `<i style="background:${type.border}"></i><span>${type.name}</span>`;
      }
      button.addEventListener('click', () => {
        this.enabledPowerups[type.id] = !this.enabledPowerups[type.id];
        button.classList.toggle('off', !this.enabledPowerups[type.id]);
      });
      powerList.appendChild(button);
    });
    document.querySelectorAll('#mode-choice button').forEach(button => {
      button.onclick = () => {
        this.teams = button.dataset.mode === 'teams';
        // On one device, fill up to four players.
        if (this.teams && this.screen === 'lobby') {
          for (const box of playerList.querySelectorAll('input')) {
            if (this.players.filter(p => p.enabled).length < TEAM_PLAYERS && !box.checked) box.click();
          }
        }
        this.showTeams();
        this.onTeams?.();
      };
    });
    document.querySelector('#change-teams').onclick = () => {
      this.pairing = (this.pairing + 1) % 3;
      this.showTeams();
      this.onTeams?.();
    };
    this.showTeams();
    const roundList = document.querySelector('#round-toggle-list');
    const switches = [['#rounds-switch', 'roundsEnabled', 'curve-fieber-rounds'], ['#always-switch', 'alwaysSpecial', 'curve-fieber-always']];
    const showRounds = () => {
      for (const [id, setting] of switches) {
        const button = document.querySelector(id);
        this.showOption(button, this[setting]);
        button.setAttribute('aria-checked', this[setting]);
      }
      roundList.classList.toggle('hidden', !this.roundsEnabled);
      document.querySelector('#always-row').classList.toggle('hidden', !this.roundsEnabled);
    };
    for (const [id, setting, key] of switches) {
      document.querySelector(id).onclick = () => {
        this[setting] = !this[setting];
        try { localStorage.setItem(key, this[setting] ? 'on' : 'off'); } catch { /* private mode */ }
        showRounds();
      };
    }
    showRounds();
    roundList.innerHTML = '';
    SPECIAL_ROUNDS.forEach(type => {
      const button = document.createElement('button');
      button.className = 'power-toggle';
      button.dataset.round = type.id;
      button.title = type.label;
      button.innerHTML = `<img class="power-icon" src="${type.icon}" alt=""><span>${type.label}</span>`;
      button.addEventListener('click', () => {
        this.enabledRounds[type.id] = !this.enabledRounds[type.id];
        button.classList.toggle('off', !this.enabledRounds[type.id]);
      });
      roundList.appendChild(button);
    });
    // Preset buttons (filter-style pills) bulk-set all power-up toggles.
    const PRESETS = {
      all: POWER_TYPES.map(t => t.id),
      none: [],
      'only-new': ['no-steer-enemies', 'eraser-self', 'magnet-self', 'time-travel', 'portals', 'diagonal-self', 'diagonal-enemies', 'bomb', 'black-hole', 'bounty', 'attract-self', 'earthquake', 'shrink', 'carousel', 'blackout'],
    };
    document.querySelectorAll('#power-presets .preset-button').forEach(btn => {
      btn.addEventListener('click', () => {
        const enabledIds = new Set(PRESETS[btn.dataset.preset]);
        POWER_TYPES.forEach(type => { this.enabledPowerups[type.id] = enabledIds.has(type.id); });
        powerList.querySelectorAll('.power-toggle').forEach(el => el.classList.toggle('off', !enabledIds.has(el.dataset.power)));
      });
    });

    document.querySelector('#play-button').onclick = () => this.onPlay(this.players, this.enabledPowerups);

    for (const button of document.querySelectorAll('#music-toggle, .music-switch')) {
      button.onclick = () => {
        this.musicChoice = this.musicChoice === 'off' ? 'on' : 'off';
        try { localStorage.setItem('curve-fieber-music', this.musicChoice); } catch { /* private mode */ }
        this.onMusic?.();
      };
    }
    const songButton = document.querySelector('#song-button');
    songButton.onclick = () => this.toggleSongList();
    document.addEventListener('pointerdown', event => {
      if (!event.target.closest?.('#song-list, #song-button')) this.toggleSongList(false);
      if (!event.target.closest?.('.key-box')) this.cancelBinding();
    });
    document.querySelector('#sound-toggle').onclick = event => {
      this.soundEnabled = !this.soundEnabled;
      this.showOption(event.currentTarget, this.soundEnabled);
    };
  }

  // The chosen mode, and in 2 vs 2 who plays with whom.
  showTeams() {
    document.querySelectorAll('#mode-choice button').forEach(button => {
      const on = (button.dataset.mode === 'teams') === this.teams;
      button.classList.toggle('chosen', on);
      button.setAttribute('aria-pressed', on);
    });
    const players = this.teams && this.lobbyPlayers?.() || [];
    const complete = players.length === TEAM_PLAYERS;
    document.querySelector('#team-settings').classList.toggle('hidden', !this.teams);
    document.querySelector('#change-teams').classList.toggle('hidden', !complete);
    const list = document.querySelector('#team-list');
    list.innerHTML = '';
    if (!complete) {
      list.textContent = `Exactly four players are needed, but there are ${players.length} now.`;
      return;
    }
    TEAMS.forEach((team, i) => {
      const box = document.createElement('div');
      box.style.borderColor = team.color;
      const title = document.createElement('b');
      title.style.color = team.color;
      title.textContent = `Team ${team.name}`;
      box.append(title);
      for (const player of players.filter(p => p.team === i)) {
        const name = document.createElement('span');
        name.textContent = player.name;
        box.append(name);
      }
      list.append(box);
    });
  }

  // A key box waits for a key or a controller button after a click. The left one hands on
  // to the right one, so that one click is enough for both.
  wireKeys(row, player) {
    row.querySelectorAll('.key-box').forEach(button => {
      button.textContent = keyLabel(player[button.dataset.side]);
      const next = button.dataset.side === 'left' ? row.querySelector('.key-box[data-side="right"]') : null;
      button.addEventListener('click', () => this.bind({ player, side: button.dataset.side, button, next }));
    });
  }

  // The keys may have been changed in an online room.
  showKeys() {
    document.querySelectorAll('#player-list .player-row').forEach((row, i) => {
      for (const button of row.querySelectorAll('.key-box')) button.textContent = keyLabel(this.players[i][button.dataset.side]);
    });
  }

  // Name and keys of everyone who plays on this device in an online room.
  showDevicePlayers(locals, onName) {
    this.cancelBinding();
    document.querySelector('#device-players').replaceChildren(...locals.map(local => {
      const row = document.createElement('div');
      row.className = 'device-player';
      row.innerHTML = `<span class="color-dot"></span><input type="text" maxlength="12" autocomplete="off" spellcheck="false" aria-label="Name">
        <button class="key-box" data-side="left" aria-label="Key for left"></button>
        <button class="key-box" data-side="right" aria-label="Key for right"></button>`;
      const input = row.querySelector('input');
      input.value = local.name;
      input.addEventListener('input', () => { local.name = input.value; onName(); });
      this.wireKeys(row, local.slot);
      return row;
    }));
  }

  showMusic(on) {
    for (const button of document.querySelectorAll('#music-toggle, .music-switch')) this.showOption(button, on);
    for (const button of document.querySelectorAll('.music-switch')) button.setAttribute('aria-checked', on);
  }

  // The songs to choose from, right below the button if there is room.
  toggleSongList(open) {
    const list = document.querySelector('#song-list');
    const button = document.querySelector('#song-button');
    open ??= list.classList.contains('hidden');
    list.classList.toggle('hidden', !open);
    button.setAttribute('aria-expanded', open);
    if (!open) return;
    list.replaceChildren(...[null, ...SONGS].map(song => {
      const row = document.createElement('button');
      row.textContent = song ? song.name : 'All in turn';
      row.classList.toggle('chosen', song === this.song);
      row.onclick = () => {
        this.toggleSongList(false);
        if (song === this.song) return;
        this.song = song;
        try { localStorage.setItem('curve-fieber-match-song', song ? song.id : 'all'); } catch { /* private mode */ }
        this.onSong?.();
      };
      return row;
    }));
    const edge = 8;
    const at = button.getBoundingClientRect();
    list.style.maxHeight = `${window.innerHeight - edge * 2}px`;
    list.style.left = `${Math.max(edge, Math.min(at.left, window.innerWidth - edge - list.offsetWidth))}px`;
    list.style.top = `${Math.max(edge, Math.min(at.bottom, window.innerHeight - edge - list.offsetHeight))}px`;
  }

  showOption(button, on) {
    button.querySelector('b').textContent = on ? 'on' : 'off';
    button.classList.toggle('off', !on);
  }

  bind(binding) {
    this.cancelBinding();
    this.binding = binding;
    binding.button.classList.add('binding');
    binding.button.textContent = 'PRESS';
    this.startPadCapture();
  }

  cancelBinding() {
    if (this._padCaptureTimer) clearInterval(this._padCaptureTimer);
    if (this.binding) {
      const { player, side, button } = this.binding;
      button.classList.remove('binding');
      button.textContent = keyLabel(player[side]);
    }
    this.binding = null;
  }

  finishBinding(code) {
    const { player, side, next } = this.binding;
    player[side] = code;
    this.cancelBinding();
    if (next) this.bind({ player, side: 'right', button: next, second: true });
  }

  handleKeydown(event) {
    if (!this.binding) return false;
    event.preventDefault();
    if (event.repeat) return true; // still the key for the other side
    const { second, player } = this.binding;
    if (second && event.code === 'Escape') this.cancelBinding(); // the right key stays as it was
    else if (!second || event.code !== player.left) this.finishBinding(event.code);
    return true;
  }

  startPadCapture() {
    if (this._padCaptureTimer) clearInterval(this._padCaptureTimer);
    let before = null; // what is still held from the other side does not count
    this._padCaptureTimer = setInterval(() => {
      const binding = this.binding; // Capture reference at start of interval
      if (!binding) { clearInterval(this._padCaptureTimer); return; }
      
      const pads = Array.from(navigator.getGamepads()).filter(p => p && p.connected);
      const held = pads.map(pad => pad.buttons.some(button => button.pressed || button.value > .3) || Math.abs(pad.axes[0]) > .3);
      before = before ? before.map((was, i) => was && held[i]) : held;
      for (const [n, pad] of pads.entries()) {
        if (before[n]) continue;
        let detected = null;
        
        // Button check - Xbox standard layout: A=0,B=1,X=2,Y=3,LB=4,RB=5,LT=6,RT=7
        for (let i = 0; i < Math.min(pad.buttons.length, 8); i++) {
          if (pad.buttons[i].pressed || pad.buttons[i].value > .3) {
            detected = `GAMEPAD_${i}`; break;
          }
        }
        
        // Axis check (left stick) past dead zone threshold
        if (!detected && Math.abs(pad.axes[0]) > .5) {
          detected = 'STICK_L';
        }
        
        if (detected) {
          clearInterval(this._padCaptureTimer);
          this._padCaptureTimer = null;
          
          binding.player.padIndex = pad.index; // remember which controller was pressed
          this.capturedPadIndex = pad.index;
          
          this.finishBinding(detected.startsWith('GAMEPAD_') ? detected : 'STICK');
          break; // Stop scanning after first valid input found in this tick
        }
      }
      
    }, 30); // Poll every 30ms (~33fps) for responsive capture without excessive CPU load
  }

  // Screens: home (choose a mode), lobby (one device), online-lobby, game-screen.
  show(screen) {
    this.screen = screen;
    this.cancelBinding();
    for (const id of ['home', 'lobby', 'online-lobby', 'game-screen']) {
      document.querySelector(`#${id}`).classList.toggle('hidden', id !== screen);
    }
    this.showLobbyError('');
    this.toggleSongList(false);
    this.onMusic?.();
  }
  showGame() { this.show('game-screen'); }
  showLobby() { this.show('lobby'); }

  showLobbyError(text) {
    document.querySelector('#lobby-error').textContent = text;
  }

  updateScores(players) {
    const target = (players.filter(p => p.enabled).length - 1) * 10;
    document.querySelector('#goal-score').textContent = target;
    const list = document.querySelector('#score-list');
    list.innerHTML = '';
    const addRow = (parent, player) => {
      const row = document.createElement('div');
      row.className = `score-row${player.alive ? '' : ' dead'}${player.wanted ? ' wanted' : ''}${player.score > player.shownScore ? ' gain' : ''}`;
      player.shownScore = player.score;
      row.innerHTML = `<span class="score-color" style="background:${player.color}"></span>
        <span class="score-name"></span><span class="score-value">${player.score}</span>`;
      row.querySelector('.score-name').textContent = player.name; // online names are typed by guests
      parent.appendChild(row);
    };
    const teams = players[0]?.team != null;
    list.classList.toggle('teams', teams);
    if (!teams) {
      [...players].sort((a, b) => b.score - a.score).forEach(player => addRow(list, player));
      return;
    }
    // One block per team: the common points on top, the members below.
    for (const side of sidesOf(players)) {
      const block = document.createElement('div');
      const gain = side.players.some(player => player.score > player.shownScore) ? ' gain' : '';
      block.innerHTML = `<div class="score-row team-row${gain}" style="color:${side.color}"><span class="score-color" style="background:${side.color}"></span>
        <span class="score-name">${side.name.replace('Team ', '<i>Team </i>')}</span><span class="score-value">${side.score}</span></div>`;
      for (const player of side.players) addRow(block, player);
      list.appendChild(block);
    }
  }
}
