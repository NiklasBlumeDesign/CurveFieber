import { areFoes } from './teams.js';

// Icons come from ./textures/<file>_a.png (alpha cutouts). Types without a
// texture fall back to the drawn circle + symbol.
export const POWER_TYPES = [
  { id: 'speed-self', name: 'Speed', border: '#00e640', kind: 'self', symbol: '>>', icon: './textures/fast_green_a.png' },
  { id: 'slow-self', name: 'Slow', border: '#00e640', kind: 'self', symbol: '||', icon: './textures/slow_green_a.png' },
  { id: 'skinny', name: 'Skinny', border: '#00e640', kind: 'self', symbol: '·', icon: './textures/thiner_green_a.png' },
  { id: 'erase', name: 'Erase', border: '#00e640', kind: 'self', symbol: 'E', icon: './textures/fresh_canvas_blue_a.png' },
  { id: 'ghost', name: 'Ghost', border: '#00e640', kind: 'self', symbol: 'G', icon: './textures/invisible_green_a.png' },
  { id: 'sharp-self', name: 'Sharp Corners', corners: true, border: '#00e640', kind: 'self', symbol: '90', icon: './textures/corner_green_a.png' },
  { id: 'diagonal-self', name: '45° Corners', corners: true, border: '#00e640', kind: 'self', symbol: '45', icon: './textures/corner45_green_a.png' },
  { id: 'eraser-self', name: 'Eraser', border: '#00e640', kind: 'self', symbol: '○', icon: './textures/eraser_green_a.png' },
  // Force field with linear falloff that repels other players' headings.
  { id: 'magnet-self', name: 'Force Field', border: '#00e640', kind: 'self', symbol: '◎', icon: './textures/magnet_green_a.png' },
  // The collector's whole line glows and pulls the others in.
  { id: 'attract-self', name: 'Magnetic Line', border: '#00e640', kind: 'self', symbol: '⊃', icon: './textures/magnetic_line_green_a.png' },
  { id: 'wall-self', name: 'Wall Pass (Self)', border: '#00e640', kind: 'self', symbol: '↔', icon: './textures/through_wall_green_a.png' },
  // Back to where the curve was two seconds ago; the line drawn since then vanishes.
  { id: 'time-travel', name: 'Time Travel', border: '#00e640', kind: 'self', symbol: '«', icon: './textures/time_travel_green_a.png' },
  { id: 'speed-enemies', name: 'Enemy Speed', border: '#ff2a2a', kind: 'enemy', symbol: '>>', icon: './textures/fast_red_a.png' },
  { id: 'slow-enemies', name: 'Enemy Slow', border: '#ff2a2a', kind: 'enemy', symbol: '||', icon: './textures/slow_red_a.png' },
  { id: 'fat-enemies', name: 'Fat', border: '#ff2a2a', kind: 'enemy', symbol: 'O', icon: './textures/bigger_red_a.png' },
  { id: 'reverse-enemies', name: 'Reverse', border: '#ff2a2a', kind: 'enemy', symbol: '<>', icon: './textures/invert_red_a.png' },
  { id: 'sharp-enemies', name: 'Sharp', corners: true, border: '#ff2a2a', kind: 'enemy', symbol: '90', icon: './textures/corner_red_a.png' },
  { id: 'diagonal-enemies', name: 'Enemy 45°', corners: true, border: '#ff2a2a', kind: 'enemy', symbol: '45', icon: './textures/corner45_red_a.png' },
  // Disables steering for all opponents (go straight only) for a short time.
  { id: 'no-steer-enemies', name: 'No Steering', border: '#ff2a2a', kind: 'enemy', symbol: '|', icon: './textures/pimmel_red_a.png' },
  { id: 'spawn-more', name: 'More', border: '#3399ff', kind: 'global', symbol: '+', icon: './textures/more_items_blue_a.png' },
  { id: 'wall-pass', name: 'Wall Pass', border: '#3399ff', kind: 'global', symbol: '↔', icon: './textures/through_wall_blue_a.png' },
  { id: 'switch', name: 'Switch', border: '#3399ff', kind: 'global', symbol: '⇄', icon: './textures/switch_blue_a.png' },
  // Two linked gates: whoever drives into one comes out of the other.
  { id: 'portals', roomy: true, name: 'Portals', border: '#3399ff', kind: 'global', symbol: '∞', icon: './textures/portals_blue_a.png' },
  // Ticks where it was picked up, then takes all lines and curves within its circle.
  { id: 'bomb', roomy: true, name: 'Bomb', border: '#3399ff', kind: 'global', symbol: '✹', icon: './textures/bomb_blue_a.png' },
  // Opens somewhere, pulls curves and lines in, grows on them and finally bursts.
  { id: 'black-hole', roomy: true, name: 'Black Hole', border: '#3399ff', kind: 'global', symbol: '●', icon: './textures/black_hole_blue_a.png' },
  // These four do something to the whole arena, see special.js.
  { id: 'earthquake', name: 'Earthquake', border: '#3399ff', kind: 'global', symbol: '~', icon: './textures/earthquake_blue_a.png' },
  { id: 'shrink', roomy: true, name: 'Shrinking Arena', border: '#3399ff', kind: 'global', symbol: '□', icon: './textures/shrink_blue_a.png' },
  { id: 'carousel', name: 'Carousel', border: '#3399ff', kind: 'global', symbol: '↻', icon: './textures/carousel_blue_a.png' },
  { id: 'blackout', name: 'Blackout', border: '#3399ff', kind: 'global', symbol: '☾', icon: './textures/blackout_blue_a.png' },
  // Marks the leader: a crash gives everyone else a point.
  { id: 'bounty', name: 'Bounty', border: '#3399ff', kind: 'global', symbol: '◎', icon: './textures/bounty_blue_a.png' },
  { id: 'random', name: 'Random', border: '#e5c100', kind: 'self', symbol: '?', icon: './textures/random_a.png' }
];

export class PowerUpSystem {
  constructor(game) {
    this.game = game;
    this.items = [];
    this.nextSpawn = 0;
    this.icons = new Map();
    for (const type of POWER_TYPES) {
      if (!type.icon) continue;
      const img = new Image();
      img.onerror = () => this.icons.set(type.id, null); // fall back to circle+symbol
      img.onload = () => this.icons.set(type.id, img);
      img.src = type.icon;
    }
  }
  reset() {
    this.items = [];
    this.nextSpawn = this.game.now + 5000 + Math.random() * 5000;
  }
  enabledTypes() {
    const { enabledPowerups, special } = this.game;
    return POWER_TYPES.filter(type => enabledPowerups[type.id] !== false && !(type.roomy && special.cramped) &&
      !(type.corners && special.type?.ice) && // nobody turns on the spot there
     
      type.id !== special.type?.id); // it is dark in a blackout round already
  }
  spawn(count = 1) {
    const types = this.enabledTypes();
    if (!types.length) return;
    for (let i = 0; i < count; i++) {
      let x, y;
      for (let attempt = 0; attempt < 30; attempt++) {
        const margin = this.game.wallInner + 49;
        x = margin + Math.random() * (this.game.width - margin * 2);
        y = margin + Math.random() * (this.game.height - margin * 2);
        if (this.items.every(item => Math.hypot(item.x - x, item.y - y) > 90)) break;
      }
      this.items.push({ x, y, type: types[Math.floor(Math.random() * types.length)], born: this.game.now });
    }
  }
  update() {
    if (this.items.length < 6 && this.game.now >= this.nextSpawn) {
      this.spawn();
      this.nextSpawn = this.game.now + 6000 + Math.random() * 7000;
    }
  }
  draw(ctx) {
    const radius = 23; // scaled up like the original's chunky power-up orbs
    for (const item of this.items) {
      const icon = this.icons.get(item.type.id);
      ctx.save();
      if (icon && icon.complete && icon.naturalWidth) {
        ctx.drawImage(icon, item.x - radius, item.y - radius, radius * 2, radius * 2);
      } else if (icon === null || icon === undefined) {
        // Texture still loading or missing: circle + symbol placeholder.
        ctx.beginPath();
        ctx.arc(item.x, item.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = '#101010';
        ctx.fill();
        ctx.strokeStyle = item.type.border;
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.fillStyle = item.type.border;
        ctx.font = 'bold 15px Arial';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(item.type.symbol, item.x, item.y + 1);
      }
      ctx.restore();
    }
  }
  collect(player) {
    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i];
      if (Math.hypot(player.x - item.x, player.y - item.y) < player.thickness() / 2 + 25) {
        this.items.splice(i, 1);
        player.collected++;
        this.apply(item.type, player);
        this.game.sfx('pickup');
        return;
      }
    }
  }
  setTimed(player, key, duration) {
    player.status[key] = (player.status[key] || 0);
    const until = this.game.now + duration * 1000;
    player.status[key] = Math.max(until, player.status[key]);
  }
  // 90 and 45 degree corners replace each other: the newest one counts.
  setCorners(player, key) {
    delete player.status[key === 'sharp' ? 'diagonal' : 'sharp'];
    this.setTimed(player, key, 5);
  }
  apply(type, collector) {
    const now = this.game.now;
    if (type.id === 'speed-self') this.setTimed(collector, 'speedMult', 1.7);
    if (type.id === 'slow-self') this.setTimed(collector, 'slowMult', 5);
    if (type.id === 'skinny') this.setTimed(collector, 'slim', 6);
    if (type.id === 'erase') this.game.eraseTrails();
    // Ghost phases through trails and stops drawing; wall-pass only lets the
    // curve wrap the edges while still drawing its line.
    if (type.id === 'ghost') this.setTimed(collector, 'ghost', 5);
    if (type.id === 'wall-self') this.setTimed(collector, 'wallpass', 5);
    if (type.id === 'eraser-self') this.setTimed(collector, 'eraser', 5);
    if (type.id === 'attract-self') this.setTimed(collector, 'attract', 6);
    if (type.id === 'magnet-self') this.setTimed(collector, 'magnet', 3.5);
    if (type.id === 'sharp-self') this.setCorners(collector, 'sharp');
    if (type.id === 'diagonal-self') this.setCorners(collector, 'diagonal');
    if (type.id === 'random') {
      // Pick any other enabled power-up at random and apply it immediately.
      const pool = this.enabledTypes().filter(t => t.id !== 'random');
      if (pool.length) this.apply(pool[Math.floor(Math.random() * pool.length)], collector);
    }
    if (type.id === 'speed-enemies') this.game.players.forEach(p => areFoes(p, collector) && p.alive && this.setTimed(p, 'speedMult', 1.7));
    if (type.id === 'slow-enemies') this.game.players.forEach(p => areFoes(p, collector) && p.alive && this.setTimed(p, 'slowMult', 5));
    if (type.id === 'fat-enemies') this.game.players.forEach(p => areFoes(p, collector) && p.alive && this.setTimed(p, 'thicknessMult', 5));
    if (type.id === 'reverse-enemies') this.game.players.forEach(p => areFoes(p, collector) && p.alive && this.setTimed(p, 'reverse', 5));
    if (type.id === 'sharp-enemies') this.game.players.forEach(p => areFoes(p, collector) && p.alive && this.setCorners(p, 'sharp'));
    if (type.id === 'diagonal-enemies') this.game.players.forEach(p => areFoes(p, collector) && p.alive && this.setCorners(p, 'diagonal'));
    // Shorter than the other enemy debuffs: straight-line lockdown only.
    if (type.id === 'no-steer-enemies') this.game.players.forEach(p => areFoes(p, collector) && p.alive && this.setTimed(p, 'nosteer', 1.25));
    if (type.id === 'spawn-more') this.spawn(3 + Math.floor(Math.random() * 2));
    if (type.id === 'wall-pass') this.game.wallPassUntil = now + 6000;
    if (type.id === 'time-travel') this.game.timeTravel(collector);
    if (type.id === 'portals') this.game.openPortals();
    if (type.id === 'bomb') this.game.dropBomb(collector);
    if (type.id === 'black-hole') this.game.holes.open();
    if (['earthquake', 'shrink', 'carousel', 'blackout'].includes(type.id)) this.game.special.start(type.id);
    if (type.id === 'bounty') this.game.placeBounty();
    if (type.id === 'switch') this.game.switchPlayers();
  }
}
