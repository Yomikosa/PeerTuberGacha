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

  /** 次の演出へ花吹雪やパーティクルを残さないよう即時全消去 */
  clear() {
    this.particles = [];
    if (this.ctx && this.canvas) {
      this.ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }
  }

  stop() {
    this.running = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.clear();
    window.removeEventListener('resize', this._handleResize);
  }

  /** パック周囲から立ち昇る光の粒子 */
  emitChargeMotes(rarity, count = 22) {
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
        maxLife: 34 + Math.random() * 24
      });
    }
  }

  /** 開封・昇格時の放射バースト */
  emitBurst(rarity, intensity = 1) {
    const colors = RARITY_PALETTES[rarity] || RARITY_PALETTES.SSR;
    const cx = window.innerWidth / 2;
    const cy = window.innerHeight / 2;
    const isHigh = ['SSR', 'UR', 'LR'].includes(rarity);
    const sparkCount = Math.round((isHigh ? 40 : 18) * intensity);

    for (let i = 0; i < sparkCount; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 3.5 + Math.random() * (isHigh ? 10 : 6.5);
      this.particles.push({
        kind: 'spark',
        x: cx,
        y: cy,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.5,
        size: 2.5 + Math.random() * 4,
        color: colors[Math.floor(Math.random() * colors.length)],
        alpha: 1,
        life: 0,
        maxLife: 28 + Math.random() * 20
      });
    }
  }

  /**
   * SSR / UR / LR 開封後のレア度カラー花吹雪（短く華やかに舞ってすぐ消える）
   */
  startPetalShower(rarity) {
    if (!['SSR', 'UR', 'LR'].includes(rarity)) return;
    const colors = RARITY_PALETTES[rarity];
    const count = rarity === 'LR' ? 74 : rarity === 'UR' ? 58 : 46;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const cx = w / 2;
    const cy = h * 0.44;

    for (let i = 0; i < count; i++) {
      const isPetal = Math.random() < 0.72;
      const angle = -Math.PI / 2 + (Math.random() - 0.5) * 2.5;
      const speed = 4.5 + Math.random() * 9.5;
      this.particles.push({
        kind: isPetal ? 'petal' : 'confetti',
        x: cx + (Math.random() - 0.5) * Math.min(360, w * 0.65),
        y: cy + (Math.random() - 0.5) * 140,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 1.5,
        w: isPetal ? 9 + Math.random() * 6 : 7 + Math.random() * 5,
        h: isPetal ? 5.5 + Math.random() * 3.5 : 4 + Math.random() * 3,
        rot: Math.random() * Math.PI * 2,
        vrot: (Math.random() - 0.5) * 0.22,
        swayPhase: Math.random() * Math.PI * 2,
        swayFreq: 0.08 + Math.random() * 0.06,
        swayAmp: 0.5 + Math.random() * 0.9,
        flipSpeed: 0.14 + Math.random() * 0.12,
        color: colors[Math.floor(Math.random() * colors.length)],
        alpha: 0.95,
        life: 0,
        maxLife: 42 + Math.random() * 26 // 約0.7〜1.1秒で素早くフェードアウト
      });
    }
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
      const alpha = p.alpha * (t > 0.42 ? Math.max(0, 1 - (t - 0.42) / 0.58) : 1);
      ctx.save();
      ctx.globalAlpha = alpha;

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
        p.vx *= 0.94;
        p.vy = p.vy * 0.94 + 0.16;
        ctx.fillStyle = p.color;
        ctx.shadowColor = p.color;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (1 - t * 0.55), 0, Math.PI * 2);
        ctx.fill();
      } else if (p.kind === 'petal') {
        p.vx *= 0.96;
        p.vy = Math.min(5.2, p.vy + 0.14);
        p.x += p.vx + Math.sin(p.life * p.swayFreq + p.swayPhase) * p.swayAmp;
        p.y += p.vy;
        p.rot += p.vrot;

        const scaleY = 0.35 + 0.65 * Math.abs(Math.cos(p.life * p.flipSpeed + p.swayPhase));
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.scale(1, scaleY);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(0, -p.h);
        ctx.bezierCurveTo(p.w * 0.8, -p.h * 0.8, p.w * 0.85, p.h * 0.6, 0, p.h);
        ctx.bezierCurveTo(-p.w * 0.85, p.h * 0.6, -p.w * 0.8, -p.h * 0.8, 0, -p.h);
        ctx.closePath();
        ctx.fill();
      } else if (p.kind === 'confetti') {
        p.vx *= 0.96;
        p.vy = Math.min(5.4, p.vy + 0.16);
        p.x += p.vx + Math.sin(p.life * (p.swayFreq || 0.08) + (p.swayPhase || 0)) * (p.swayAmp || 0.7);
        p.y += p.vy;
        p.rot += p.vrot;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.cos(p.life * (p.flipSpeed || 0.16)));
      }

      ctx.restore();
      next.push(p);
    }
    this.particles = next;
  }
}
