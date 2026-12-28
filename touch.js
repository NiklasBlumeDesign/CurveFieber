export function isTouchDevice() {
  return window.matchMedia('(pointer: coarse)').matches;
}

const START_GRACE = 500; // ms; a tap meant to start the round comes too late and must not pause it

// On-screen steering. One player steers with the left and right half of the
// screen; whoever can pause does so by tapping the arena, which then does not steer.
// Two to four players sharing a phone get a pair of buttons each, turned
// towards the edge they are sitting at.
export class TouchControls {
  constructor(game) {
    this.game = game;
    this.maxPlayers = 4;
    this.held = new Map(); // pointerId -> { id, side }
    this.root = document.querySelector('#touch-pads');
    this.screen = document.querySelector('#game-screen');
    document.body.classList.toggle('touch', isTouchDevice());

    const release = event => {
      if (!this.held.delete(event.pointerId)) return;
      this.updateHighlights();
    };
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    window.addEventListener('blur', () => { this.held.clear(); this.updateHighlights(); });
    this.screen.addEventListener('contextmenu', event => event.preventDefault());
    // A held finger must not select text, open the magnifier or zoom. iPhones only
    // leave that alone when the touch itself is cancelled.
    const calm = event => { if (event.cancelable && !event.target.closest('button')) event.preventDefault(); };
    for (const type of ['touchstart', 'touchmove', 'touchend']) this.screen.addEventListener(type, calm, { passive: false });
    document.addEventListener('gesturestart', event => event.preventDefault());
    document.addEventListener('selectstart', event => { if (!event.target.closest?.('input')) event.preventDefault(); });
    this.screen.addEventListener('pointerdown', event => {
      if (event.target.closest('button')) return;
      if (event.pointerType !== 'mouse' && game.canPause() && this.onArena(event)) {
        event.preventDefault();
        if (game.paused || game.now - game.startAt > START_GRACE) game.togglePause();
        return;
      }
      const pad = event.target.closest('.pad');
      if (pad) {
        event.preventDefault();
        this.held.set(event.pointerId, { id: Number(pad.dataset.player), side: pad.dataset.side });
        this.updateHighlights();
      }
      // The same tap that presses a pad may start the round, but fingers still
      // steering when a round ends must not skip the result.
      if (this.game.mode !== 'lobby' && performance.now() - this.lastModeAt > 700) this.game.advance();
    });
  }

  // The pads of a single player lie on top of the arena, and an earthquake or the
  // carousel moves it. So this goes by where it is laid out.
  onArena(event) {
    const canvas = this.game.canvas, stage = canvas.parentElement, screen = this.screen.getBoundingClientRect();
    const x = event.clientX - screen.left - stage.offsetLeft - canvas.offsetLeft;
    const y = event.clientY - screen.top - stage.offsetTop - canvas.offsetTop;
    return x >= 0 && y >= 0 && x < canvas.offsetWidth && y < canvas.offsetHeight;
  }

  // Every frame: remember when the game last changed its mode.
  tick() {
    if (this.lastMode === this.game.mode) return;
    this.lastMode = this.game.mode;
    this.lastModeAt = performance.now();
  }

  layout(players) {
    this.held.clear();
    this.root.innerHTML = '';
    const solo = players.length === 1;
    this.screen.classList.toggle('solo-pads', solo);
    this.screen.classList.toggle('shared-pads', !solo && players.length > 0);
    // Seats: near edge first, then the opposite edge, then the second pair.
    const near = players.filter((_, i) => i % 2 === 0);
    const far = players.filter((_, i) => i % 2 === 1);
    for (const [edge, group] of [['near', near], ['far', far]]) {
      if (!group.length) continue;
      const strip = document.createElement('div');
      strip.className = `pad-strip ${edge}`;
      for (const player of group) {
        for (const side of ['left', 'right']) {
          const pad = document.createElement('div');
          pad.className = `pad ${side}`;
          pad.dataset.player = player.id;
          pad.dataset.side = side;
          pad.style.setProperty('--pad-color', player.color);
          pad.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 4 7 12l8 8"/></svg>';
          strip.appendChild(pad);
        }
      }
      this.root.appendChild(strip);
    }
  }

  steer(playerId) {
    const result = { left: false, right: false };
    for (const hold of this.held.values()) if (hold.id === playerId) result[hold.side] = true;
    return result;
  }

  updateHighlights() {
    const active = new Set([...this.held.values()].map(hold => `${hold.id}-${hold.side}`));
    for (const pad of this.root.querySelectorAll('.pad')) {
      pad.classList.toggle('active', active.has(`${pad.dataset.player}-${pad.dataset.side}`));
    }
  }
}
