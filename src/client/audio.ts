// Original synthesized WebAudio cues (zero external audio files or copyright risk).
// Includes card-table foley + Cowboy vs. Wizard signature attack synths.

import type { AttackVfx } from '../shared/duel.ts';

let ctx: AudioContext | null = null;
let muted = false;

try {
  muted = localStorage.getItem('bhd_muted') === '1';
} catch {
  // ignore storage errors in sandboxed frames
}

function ensureCtx(): AudioContext | null {
  if (muted) return null;
  if (!ctx && typeof window !== 'undefined') {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (Ctor) ctx = new Ctor();
  }
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => undefined);
  }
  return ctx;
}

function tone(
  freq: number,
  durationSec: number,
  type: OscillatorType = 'triangle',
  gainPeak = 0.08,
  delaySec = 0,
  endFreq?: number,
): void {
  const ac = ensureCtx();
  if (!ac) return;
  const now = ac.currentTime + delaySec;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  if (endFreq !== undefined) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + durationSec);
  }
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.01);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);
  osc.connect(gain);
  gain.connect(ac.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

export const sound = {
  isMuted(): boolean {
    return muted;
  },
  toggleMute(): boolean {
    muted = !muted;
    try {
      localStorage.setItem('bhd_muted', muted ? '1' : '0');
    } catch {
      // ignore
    }
    if (!muted) this.cardTap(true);
    return muted;
  },
  cardTap(selected: boolean): void {
    tone(selected ? 520 : 390, 0.065, 'triangle', 0.07);
  },
  drawSlide(): void {
    tone(290, 0.07, 'sine', 0.06, 0, 420);
    tone(440, 0.08, 'triangle', 0.07, 0.055, 580);
  },
  foeDraw(): void {
    tone(240, 0.065, 'triangle', 0.055, 0, 310);
    tone(330, 0.075, 'sine', 0.055, 0.06, 260);
  },
  cardFlip(): void {
    tone(620, 0.045, 'triangle', 0.05, 0, 780);
    tone(700, 0.045, 'triangle', 0.045, 0.055, 860);
  },
  attackSfx(vfx: AttackVfx): void {
    switch (vfx) {
      case 'bullet':
        // Crisp revolver snap + brass ricochet whine
        tone(820, 0.06, 'sawtooth', 0.09, 0, 140);
        tone(1240, 0.14, 'sine', 0.045, 0.05, 620);
        break;
      case 'blast':
        // Booming Powder Blast
        tone(220, 0.18, 'sawtooth', 0.1, 0, 65);
        tone(440, 0.14, 'triangle', 0.07, 0.03, 150);
        break;
      case 'barrage':
        // 3-shot Gatling Sweep volley
        [0, 0.07, 0.14].forEach((d) => {
          tone(880, 0.055, 'sawtooth', 0.085, d, 160);
        });
        tone(1320, 0.18, 'triangle', 0.06, 0.2, 660);
        break;
      case 'spark':
        // Arcane Bolt zap
        tone(540, 0.09, 'sine', 0.075, 0, 980);
        tone(980, 0.08, 'triangle', 0.055, 0.05, 480);
        break;
      case 'beam':
        // Rune Cannon harmonic beam
        tone(330, 0.2, 'sawtooth', 0.07, 0, 660);
        tone(660, 0.2, 'sine', 0.07, 0.02, 990);
        break;
      case 'meteor':
        // Hellfire Volley descend + impact
        [0, 0.08, 0.16].forEach((d, idx) => {
          tone(760 - idx * 90, 0.09, 'sawtooth', 0.075, d, 140);
        });
        break;
    }
  },
  heartHit(): void {
    tone(150, 0.12, 'sawtooth', 0.08, 0.12, 72);
  },
  winSting(golden: boolean): void {
    const notes = golden ? [440, 554.37, 659.25, 880] : [392, 493.88, 587.33];
    notes.forEach((n, idx) => tone(n, 0.14, 'triangle', 0.085, idx * 0.065));
  },
  lossSting(): void {
    tone(293.66, 0.14, 'sawtooth', 0.05, 0);
    tone(220, 0.22, 'sawtooth', 0.055, 0.09);
  },
};
