/**
 * PeerTuberガチャ - ガチャ演出用 Canvas パーティクル & SSR以上レア度カラー花吹雪エンジン
 */

const RARITY_PALETTES = {
  N: ['#e2e8f0', '#cbd5e1', '#ffffff'],
  R: ['#60a5fa', '#3b82f6', '#bfdbfe', '#ffffff'],
  SR: ['#c084fc', '#a855f7', '#e9d5ff', '#ffffff'],
  SSR: ['#f59e0b', '#fbbf24', '#fde047', '#fcd34d', '#d97706', '#fef08a'],
  UR: ['#e11d48', '#f43f5e', '#fb7185', '#fda4af', '#be123c', '#fbbf24'],
  LR: ['#ff1b6b', '#ff930f', '#fff04b', '#00f5a0', '#00d9f5', '#9b51e0', '#f472b6']
};

export class GachaParticles {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas ? canvas.getContext('2d') : null;
    this.particles = [];
    this.rafId = null;
    this.running = false;
    this.showerTimer = null;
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

  stopShower() {
    if (this.showerTimer) {
      clearInterval(this.showerTimer);
      this.showerTimer = null;
    }
  }

  stop() {
    this.stopShower();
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

  /** 開封・昇格時の放射バースト */
  emitBurst(rarity, intensity = 1) {
    const colors = RARITY_PALETTES[rarity] || RARITY_PALETTES.SSR;
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight / 2;
    const isHigh = ['SSR', 'UR', 'LR'].includes(rarity);
    const sparkCount = Math.round((isHigh ? 48 : 22) * intensity);

    for (let i = 0; i < sparkCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 3 + Math.random() * (isHigh ? 10 : 6.5);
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
        maxLife: 38 + Math.random() * 30
      });
    }
  }

  /**
   * SSR / UR / LR 開封後のレア度カラー花吹雪（花びら＋リボンが画面全体へ華やかに舞う）
   */
  startPetalShower(rarity) {
    if (!['SSR', 'UR', 'LR'].includes(rarity)) return;
    this.stopShower();
    const colors = RARITY_PALETTES[rarity];
    const initialCount = rarity === 'LR' ? 110 : rarity === 'UR' ? 86 : 68;

    const spawnBatch = (count, fromTopOnly = false) => {
      const w = window.innerWidth;
      const h = window.innerHeight;
      for (let i = 0; i < count; i++) {
        const isPetal = Math.random() < 0.68;
        const fromSide = !fromTopOnly && Math.random() < 0.35;
        let x, y, vx, vy;
        if (fromSide) {
          const left = Math.random() < 0.5;
          x = left ? -12 : w + 12;
          y = h * (0.12 + Math.random() * 0.48);
          vx = (left ? 1 : -1) * (4.5 + Math.random() * 6.5);
          vy = -(2.5 + Math.random() * 4.5);
        } else {
          x = Math.random() * w;
          y = fromTopOnly ? -(10 + Math.random() * 70) : -(10 + Math.random() * 240);
          vx = (Math.random() - 0.5) * 2.2;
          vy = 1.6 + Math.random() * 3.0;
        }
        this.particles.push({
          kind: isPetal ? 'petal' : 'confetti',
          x,
          y,
          vx,
          vy,
          w: isPetal ? 9 + Math.random() * 7 : 7 + Math.random() * 6,
          h: isPetal ? 5.5 + Math.random() * 4 : 4 + Math.random() * 3.5,
          rot: Math.random() * Math.PI * 2,
          vrot: (Math.random() - 0.5) * 0.14,
          swayPhase: Math.random() * Math.PI * 2,
          swayFreq: 0.04 + Math.random() * 0.045,
          swayAmp: 0.6 + Math.random() * 1.1,
          flipSpeed: 0.08 + Math.random() * 0.1,
          color: colors[Math.floor(Math.random() * colors.length)],
          alpha: 0.94,
          life: 0,
          maxLife: 190 + Math.random() * 120
        });
      }
    };

    spawnBatch(initialCount, false);

    let ticks = 0;
    const maxTicks = rarity === 'LR' ? 18 : rarity === 'UR' ? 14 : 10;
    this.showerTimer = setInterval(() => {
      if (!this.running || ticks >= maxTicks) {
        this.stopShower();
        return;
      }
      ticks += 1;
      spawnBatch(rarity === 'LR' ? 16 : 11, true);
    }, 240);
  }

  step() {
    const ctx = this.ctx;
    if (!ctx) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    ctx.clearRect(0, 0, w, h);

    const next = [];
    for (const p of this.particles) {
      p.life += 1;
      if (p.life >= p.maxLife || p.y > h + 40) continue;

      const t = p.life / p.maxLife;
      const alpha = p.alpha * (t > 0.78 ? 1 - (t - 0.78) / 0.22 : 1);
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
      } else if (p.kind === 'petal') {
        p.vx *= 0.975;
        p.vy = Math.min(3.6, p.vy + 0.045);
        p.x += p.vx + Math.sin(p.life * p.swayFreq + p.swayPhase) * p.swayAmp;
        p.y += p.vy;
        p.rot += p.vrot;

        const scaleY = 0.35 + 0.65 * Math.abs(Math.cos(p.life * p.flipSpeed + p.swayPhase));
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, scaleY);
        ctx.fillStyle = p.color;
        // 花びら形状（桜／花吹雪シルエット）
        ctx.beginPath();
        ctx.moveTo(0, -p.h);
        ctx.bezierCurveTo(p.w * 0.8, -p.h * 0.8, p.w * 0.85, p.h * 0.6, 0, p.h);
        ctx.bezierCurveTo(-p.w * 0.85, p.h * 0.6, -p.w * 0.8, -p.h * 0.8, 0, -p.h);
        ctx.closePath();
        ctx.fill();
      } else if (p.kind === 'confetti') {
        p.vx *= 0.98;
        p.vy = Math.min(4.2, p.vy + 0.06);
        p.x += p.vx + Math.sin(p.life * (p.swayFreq || 0.05) + (p.swayPhase || 0)) * (p.swayAmp || 0.7);
        p.y += p.vy;
        p.rot += p.vrot;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.cos(p.life * (p.flipSpeed || 0.14)));
      }

      ctx.restore();
      next.push(p);
    }
    this.particles = next;
  }
}
