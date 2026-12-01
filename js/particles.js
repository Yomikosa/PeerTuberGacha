/**
 * PeerTuberガチャ - ガチャ演出用 Canvas パーティクル & 紙吹雪エンジン
 */

const RARITY_PALETTES = {
  N: ['#e2e8f0', '#cbd5e1', '#ffffff'],
  R: ['#60a5fa', '#3b82f6', '#bfdbfe', '#ffffff'],
  SR: ['#c084fc', '#a855f7', '#e9d5ff', '#ffffff'],
  SSR: ['#fbbf24', '#fde047', '#f59e0b', '#fef9c3', '#ffffff'],
  UR: ['#fb7185', '#e11d48', '#fbbf24', '#fde047', '#ffffff'],
  LR: ['#ff1b6b', '#ff930f', '#fff04b', '#00f5a0', '#00d9f5', '#c084fc', '#ffffff']
};

export class GachaParticles {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.particles = [];
    this.rafId = null;
    this.running = false;
    this._handleResize = () => this.resize();
  }

  resize() {
    if (!this.canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.canvas.width = Math.floor(w * dpr);
    this.canvas.height = Math.floor(h * dpr);
    this.canvas.style.width = `${w}px`;
    this.canvas.style.height = `${h}px`;
    if (this.ctx) this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  start() {
    if (!this.canvas || !this.ctx || this.running) return;
    this.running = true;
    this.resize();
    window.addEventListener('resize', this._handleResize);
    const loop = () => {
      if (!this.running) return;
      this.step();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  stop() {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.particles = [];
    window.removeEventListener('resize', this._handleResize);
    if (this.ctx && this.canvas) {
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    }
  }

  /** パック周囲から立ち昇る光の粒子 */
  emitChargeMotes(rarity, count = 24) {
    const colors = RARITY_PALETTES[rarity] || RARITY_PALETTES.R;
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight / 2;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        kind: 'mote',
        x: cx + (Math.random() - 0.5) * 240,
        y: cy + 80 + Math.random() * 110,
        vx: (Math.random() - 0.5) * 1.1,
        vy: -(1.8 + Math.random() * 3.2),
        size: 2 + Math.random() * 4,
        color: colors[Math.floor(Math.random() * colors.length)],
        alpha: 0.9,
        life: 0,
        maxLife: 45 + Math.random() * 40
      });
    }
  }

  /** 開封・昇格・高レア確定時の放射バースト＆紙吹雪 */
  emitBurst(rarity, intensity = 1) {
    const colors = RARITY_PALETTES[rarity] || RARITY_PALETTES.SSR;
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight / 2;
    const isHigh = ['SSR', 'UR', 'LR'].includes(rarity);
    const sparkCount = Math.round((isHigh ? 56 : 24) * intensity);
    const ribbonCount = isHigh ? Math.round((rarity === 'LR' ? 64 : 36) * intensity) : 0;

    for (let i = 0; i < sparkCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 3 + Math.random() * (isHigh ? 11 : 7);
      this.particles.push({
        kind: 'spark',
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.5,
        size: 2.5 + Math.random() * 4.5,
        color: colors[Math.floor(Math.random() * colors.length)],
        alpha: 1,
        life: 0,
        maxLife: 38 + Math.random() * 32
      });
    }

    for (let i = 0; i < ribbonCount; i++) {
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.2;
      const speed = 4 + Math.random() * 10;
      this.particles.push({
        kind: 'confetti',
        x: cx + (Math.random() - 0.5) * 120,
        y: cy + (Math.random() - 0.5) * 60,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 2,
        w: 6 + Math.random() * 6,
        h: 3 + Math.random() * 4,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.28,
        color: colors[Math.floor(Math.random() * colors.length)],
        alpha: 1,
        life: 0,
        maxLife: 80 + Math.random() * 55
      });
    }
  }

  step() {
    const ctx = this.ctx;
    if (!ctx) return;
    ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);

    const next = [];
    for (const p of this.particles) {
      p.life += 1;
      if (p.life >= p.maxLife) continue;

      const t = p.life / p.maxLife;
      const alpha = p.alpha * (1 - Math.pow(t, 1.8));
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);

      if (p.kind === 'mote') {
        p.x += p.vx;
        p.y += p.vy;
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 10;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'spark') {
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.96;
        p.vy = p.vy * 0.96 + 0.12;
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 - t * 0.5), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'confetti') {
        p.x += p.vx;
        p.y += p.vy;
        p.vx *= 0.985;
        p.vy += 0.16;
        p.rot += p.vrot;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.cos(p.life * 0.18));
      }

      ctx.restore();
      next.push(p);
    }
    this.particles = next;
  }
}
