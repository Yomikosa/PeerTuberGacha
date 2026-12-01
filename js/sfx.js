/**
 * PeerTuberガチャ - Web Audio API 合成効果音エンジン（yt-gacha風 開封・心音・フリップ・昇格・ファンファーレ）
 */

const SOUND_PREF_KEY = 'ptg_sound_enabled';

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.enabled = true;
    try {
      const saved = localStorage.getItem(SOUND_PREF_KEY);
      if (saved === '0') this.enabled = false;
    } catch {
      // Ignore storage errors
    }
  }

  setEnabled(flag) {
    this.enabled = Boolean(flag);
    try {
      localStorage.setItem(SOUND_PREF_KEY, this.enabled ? '1' : '0');
    } catch {
      // Ignore
    }
  }

  toggle() {
    this.setEnabled(!this.enabled);
    if (this.enabled) this.playTap();
    return this.enabled;
  }

  init() {
    if (!this.enabled) return null;
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  playTap() {
    const ctx = this.init();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(680, now);
    osc.frequency.exponentialRampToValueAtTime(920, now + 0.045);
    gain.gain.setValueAtTime(0.055, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  /** パック振動・エネルギーチャージ音 */
  playCharge() {
    const ctx = this.init();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(180, now);
    osc.frequency.exponentialRampToValueAtTime(520, now + 0.36);
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.09, now + 0.2);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.4);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.42);
  }

  /** フォイルパック裂け目音 */
  playTear() {
    const ctx = this.init();
    if (!ctx) return;
    const now = ctx.currentTime;
    const length = Math.floor(ctx.sampleRate * 0.28);
    const buf = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < length; i++) {
      const env = Math.sin((i / length) * Math.PI);
      data[i] = (Math.random() * 2 - 1) * env;
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(2.0, now);
    filter.frequency.setValueAtTime(1250, now);
    filter.frequency.exponentialRampToValueAtTime(5200, now + 0.24);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.19, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    src.connect(filter).connect(gain).connect(ctx.destination);
    src.start(now);
  }

  /** 昇格直前の心音ドクン演出 */
  playHeartbeat() {
    const ctx = this.init();
    if (!ctx) return;
    const now = ctx.currentTime;
    [0, 0.16].forEach((offset, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + offset;
      osc.frequency.setValueAtTime(idx === 0 ? 92 : 76, t);
      osc.frequency.exponentialRampToValueAtTime(34, t + 0.13);
      gain.gain.setValueAtTime(idx === 0 ? 0.22 : 0.18, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.16);
    });
  }

  /** 10連カードめくり音 */
  playCardFlip(isHigh = false) {
    const ctx = this.init();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isHigh ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isHigh ? 620 : 420, now);
    osc.frequency.exponentialRampToValueAtTime(isHigh ? 1240 : 760, now + 0.08);
    gain.gain.setValueAtTime(isHigh ? 0.11 : 0.06, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  /** 後ろのブラー色変化に合わせた昇格シマー音（雷なし・透明感のある上昇和音） */
  playPromotion() {
    const ctx = this.init();
    if (!ctx) return;
    const now = ctx.currentTime;

    // 柔らかな上昇スウェル
    const swell = ctx.createOscillator();
    const swellGain = ctx.createGain();
    swell.type = 'sine';
    swell.frequency.setValueAtTime(261.63, now);
    swell.frequency.exponentialRampToValueAtTime(783.99, now + 0.34);
    swellGain.gain.setValueAtTime(0.001, now);
    swellGain.gain.linearRampToValueAtTime(0.14, now + 0.14);
    swellGain.gain.exponentialRampToValueAtTime(0.001, now + 0.42);
    swell.connect(swellGain).connect(ctx.destination);
    swell.start(now);
    swell.stop(now + 0.44);

    // 色が切り替わる瞬間の澄んだ上昇アルペジオ
    [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      const t = now + 0.06 + idx * 0.045;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.12, t + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.44);
    });
  }

  /** 獲得ポイントが総ptへ吸い込まれる瞬間の軽いチャイム音 */
  playPointAbsorb() {
    const ctx = this.init();
    if (!ctx) return;
    const now = ctx.currentTime;
    [880, 1174.66].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.045;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.06, t + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.15);
    });
  }

  /** レアリティ別ファンファーレ */
  playReveal(rarity) {
    const ctx = this.init();
    if (!ctx) return;
    const now = ctx.currentTime;
    const chords = {
      N: [440],
      R: [523.25, 659.25],
      SR: [523.25, 659.25, 783.99],
      SSR: [587.33, 739.99, 880, 1174.66],
      UR: [523.25, 659.25, 783.99, 1046.5, 1318.5],
      LR: [523.25, 659.25, 783.99, 1046.5, 1318.5, 1567.98, 2093.0]
    };
    const notes = chords[rarity] || chords.N;
    const isHigh = ['SSR', 'UR', 'LR'].includes(rarity);
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = isHigh ? 'triangle' : 'sine';
      const t = now + idx * (rarity === 'LR' ? 0.048 : 0.055);
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(isHigh ? 0.14 : 0.11, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + (rarity === 'LR' ? 0.78 : 0.52));
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + (rarity === 'LR' ? 0.8 : 0.56));
    });
  }

  playUnlock() {
    const ctx = this.init();
    if (!ctx) return;
    const now = ctx.currentTime;
    [659.25, 880, 1318.5].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      const t = now + idx * 0.07;
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.linearRampToValueAtTime(0.11, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.32);
    });
  }
}

export const sfx = new SoundEngine();
