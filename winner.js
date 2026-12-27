import { isTouchDevice } from './touch.js';

// The end of a match: who won, how well they did, and confetti. The host sends what
// `result` returns, so all screens of a room show the same.

const RAIN_TIME = 5000;   // ms for which new confetti falls
const COLORS = ['#e5c100', '#ffff00', '#ff66cc', '#66ffff', '#ff2a2a', '#3399ff', '#00e640', '#ff9900'];
export const HOLD = 2000; // ms before a tap can start the next match: people are still steering

// [name, color, members of a team, verdict, points, rounds won, rounds played, lead, power-ups]
export function result(winner, sides, rounds, goal) {
  const lead = winner.score - Math.max(0, ...sides.filter(side => side !== winner).map(side => side.score));
  const sum = key => winner.players.reduce((total, player) => total + player[key], 0);
  const won = sum('roundsWon');
  const verdict = lead <= 3 ? 'A photo finish!'
    : won === rounds ? 'Unbeatable!'
    : lead >= goal * .5 ? 'Total domination!'
    : lead >= goal * .25 ? 'In a class of their own!'
    : won < rounds / 3 ? 'Slow and steady wins!'
    : 'Well played!';
  const members = winner.players.length > 1 ? winner.players.map(player => player.name).join(' & ') : '';
  return [winner.name, winner.color, members, verdict, winner.score, won, rounds, lead, sum('collected')];
}

export class WinnerShow {
  constructor() {
    this.element = document.querySelector('#winner');
    this.canvas = document.querySelector('#confetti');
    this.shown = '';
    this.pieces = null;
  }

  // `data` is a result, or null while nobody has won.
  frame(now, data, hint) {
    const key = data ? JSON.stringify(data) : '';
    if (key !== this.shown) {
      this.shown = key;
      this.element.classList.toggle('hidden', !data);
      this.stopConfetti();
      if (data) {
        this.fill(data);
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches) this.startConfetti(now, String(data[1]));
      }
    }
    if (!data) return;
    const hintElement = this.element.querySelector('.winner-hint');
    if (hintElement.textContent !== hint) hintElement.textContent = hint;
    if (this.pieces) this.drawConfetti(now);
  }

  fill([name, color, members, verdict, points, won, rounds, lead, items]) {
    const { element } = this;
    const set = (selector, text) => { element.querySelector(selector).textContent = String(text); };
    element.style.setProperty('--winner', /^#[0-9a-f]{6}$/i.test(color) ? color : '#e5c100');
    set('.winner-name', name);
    element.querySelector('.winner-name').style.fontSize = `${Math.min(5, 44 / Math.max(1, String(name).length))}em`;
    set('.winner-members', members);
    set('.winner-verdict', verdict);
    element.querySelectorAll('.winner-stats b').forEach((field, i) => {
      field.textContent = String([points, `${won} of ${rounds}`, `+${lead}`, items][i]);
    });
  }

  startConfetti(now, color) {
    const { canvas } = this;
    canvas.classList.remove('hidden');
    this.scale = Math.min(isTouchDevice() ? 1.5 : 1, window.devicePixelRatio || 1);
    this.width = canvas.clientWidth;
    this.height = canvas.clientHeight;
    canvas.width = Math.round(this.width * this.scale);
    canvas.height = Math.round(this.height * this.scale);
    this.colors = [color, color, ...COLORS];
    this.pieces = [];
    this.startedAt = this.drawnAt = now;
    this.rained = 0;
    // One salvo from each of the lower corners.
    const power = Math.sqrt(this.height * 1100);
    for (let i = 0; i < 90; i++) {
      const side = i % 2 ? 1 : -1;
      const angle = -Math.PI / 2 - side * (.15 + Math.random() * .6);
      const speed = power * (.7 + Math.random() * .7);
      this.add(side < 0 ? 0 : this.width, this.height, Math.cos(angle) * speed, Math.sin(angle) * speed);
    }
  }

  add(x, y, vx, vy) {
    this.pieces.push({
      x, y, vx, vy, size: 5 + Math.random() * 5, color: this.colors[Math.floor(Math.random() * this.colors.length)],
      angle: Math.random() * 6, spin: (Math.random() - .5) * 9, flip: Math.random() * 6, flutter: 4 + Math.random() * 6
    });
  }

  stopConfetti() {
    this.pieces = null;
    this.canvas.classList.add('hidden');
    this.canvas.width = this.canvas.height = 1; // gives the memory back
  }

  drawConfetti(now) {
    const seconds = Math.min(.05, Math.max(0, now - this.drawnAt) / 1000);
    this.drawnAt = now;
    const age = now - this.startedAt;
    for (; this.rained < Math.min(age, RAIN_TIME) / 45; this.rained++) {
      this.add(Math.random() * this.width, -12, (Math.random() - .5) * 60, 60 + Math.random() * 80);
    }
    const ctx = this.canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    const drag = Math.exp(-1.6 * seconds);
    for (const piece of this.pieces) {
      piece.vx *= drag;
      piece.vy = piece.vy * drag + 330 * seconds;
      piece.x += (piece.vx + Math.sin(piece.flip * .5) * 25) * seconds;
      piece.y += piece.vy * seconds;
      piece.angle += piece.spin * seconds;
      piece.flip += piece.flutter * seconds;
      // Paper that turns over looks narrower and wider in turn.
      const cos = Math.cos(piece.angle) * this.scale;
      const sin = Math.sin(piece.angle) * this.scale;
      const flat = Math.cos(piece.flip);
      ctx.setTransform(cos, sin, -sin * flat, cos * flat, piece.x * this.scale, piece.y * this.scale);
      ctx.fillStyle = piece.color;
      ctx.fillRect(-piece.size / 2, -piece.size / 3, piece.size, piece.size / 1.5);
    }
    this.pieces = this.pieces.filter(piece => piece.y < this.height + 20);
    if (!this.pieces.length && age > RAIN_TIME) this.stopConfetti();
  }
}
