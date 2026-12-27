import { POWER_TYPES } from './powerups.js';
import { SPECIAL_ROUNDS } from './special.js';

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
    this.roundsEnabled = true; // the switch for all special rounds
    try { this.roundsEnabled = localStorage.getItem('curve-fieber-rounds') !== 'off'; } catch { /* private mode */ }
    this.soundEnabled = true;
    this.musicChoice = null; // on or off once someone chose, otherwise the game decides
    try { this.musicChoice = localStorage.getItem('curve-fieber-music'); } catch { /* private mode */ }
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
      row.querySelectorAll('.key-box').forEach(button => {
        button.addEventListener('click', () => {
          this.cancelBinding();
          this.binding = { player, side: button.dataset.side, button };
          button.classList.add('binding');
          button.textContent = 'PRESS';
          this.startPadCapture();
        });
      });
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
    const roundSwitch = document.querySelector('#rounds-switch');
    const roundList = document.querySelector('#round-toggle-list');
    const showRounds = () => {
      this.showOption(roundSwitch, this.roundsEnabled);
      roundSwitch.setAttribute('aria-checked', this.roundsEnabled);
      roundList.classList.toggle('hidden', !this.roundsEnabled);
    };
    roundSwitch.onclick = () => {
      this.roundsEnabled = !this.roundsEnabled;
      try { localStorage.setItem('curve-fieber-rounds', this.roundsEnabled ? 'on' : 'off'); } catch { /* private mode */ }
      showRounds();
    };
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
      'only-new': ['no-steer-enemies', 'eraser-self', 'magnet-self', 'time-travel', 'portals', 'diagonal-self', 'diagonal-enemies', 'bomb', 'bounty', 'attract-self'],
    };
    document.querySelectorAll('#power-presets .preset-button').forEach(btn => {
      btn.addEventListener('click', () => {
        const enabledIds = new Set(PRESETS[btn.dataset.preset]);
        POWER_TYPES.forEach(type => { this.enabledPowerups[type.id] = enabledIds.has(type.id); });
        powerList.querySelectorAll('.power-toggle').forEach(el => el.classList.toggle('off', !enabledIds.has(el.dataset.power)));
      });
    });

    document.querySelector('#play-button').onclick = () => this.onPlay(this.players, this.enabledPowerups);

    document.querySelector('#music-toggle').onclick = event => {
      this.musicChoice = event.currentTarget.classList.contains('off') ? 'on' : 'off';
      try { localStorage.setItem('curve-fieber-music', this.musicChoice); } catch { /* private mode */ }
      this.onMusic?.();
    };
    document.querySelector('#sound-toggle').onclick = event => {
      this.soundEnabled = !this.soundEnabled;
      this.showOption(event.currentTarget, this.soundEnabled);
    };
  }

  showOption(button, on) {
    button.querySelector('b').textContent = on ? 'on' : 'off';
    button.classList.toggle('off', !on);
  }

  cancelBinding() {
    if (this._padCaptureTimer) clearInterval(this._padCaptureTimer);
    if (this.binding?.button) this.binding.button.classList.remove('binding');
    this.binding = null;
  }

  handleKeydown(event) {
    if (!this.binding) return false;
    event.preventDefault();
    const code = event.code;
    this.binding.player[this.binding.side] = code;
    this.binding.button.textContent = keyLabel(code);
    this.cancelBinding();
    return true;
  }

  startPadCapture() {
    if (this._padCaptureTimer) clearInterval(this._padCaptureTimer);
    
    this._padCaptureTimer = setInterval(() => {
      const binding = this.binding; // Capture reference at start of interval
      if (!binding) { clearInterval(this._padCaptureTimer); return; }
      
      const pads = Array.from(navigator.getGamepads()).filter(p => p && p.connected);
      for (const pad of pads) {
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
          
          // Build display label
          let label;
          if (detected.startsWith('GAMEPAD_')) {
            const idx = parseInt(detected.slice(8), 10);
            const labels = ['A','B','X','Y','LB','RB','LT','RT'];
            label = `🎮 ${labels[idx]}`;
          } else { 
            label = detected.replace(/_/g, ' ').toUpperCase(); 
          }
          
          binding.button.textContent = label;
          binding.player[binding.side] = detected.startsWith('GAMEPAD_') ? detected : 'STICK';
          binding.player.padIndex = pad.index; // remember which controller was pressed
          this.capturedPadIndex = pad.index;
          
          this.cancelBinding(); // Clean up and allow next bind
          break; // Stop scanning after first valid input found in this tick
        }
      }
      
    }, 30); // Poll every 30ms (~33fps) for responsive capture without excessive CPU load
  }

  // Screens: home (choose a mode), lobby (one device), online-lobby, game-screen.
  show(screen) {
    this.screen = screen;
    for (const id of ['home', 'lobby', 'online-lobby', 'game-screen']) {
      document.querySelector(`#${id}`).classList.toggle('hidden', id !== screen);
    }
    this.showLobbyError('');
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
    [...players].sort((a, b) => b.score - a.score).forEach(player => {
      const row = document.createElement('div');
      row.className = `score-row${player.alive ? '' : ' dead'}${player.wanted ? ' wanted' : ''}${player.score > player.shownScore ? ' gain' : ''}`;
      player.shownScore = player.score;
      row.innerHTML = `<span class="score-color" style="background:${player.color}"></span>
        <span class="score-name"></span><span class="score-value">${player.score}</span>`;
      row.querySelector('.score-name').textContent = player.name; // online names are typed by guests
      list.appendChild(row);
    });
  }
}
