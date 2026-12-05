// Original synthesized WebAudio cues (zero external audio files or copyright risk).
// Respects mute state and browser autoplay unlock on first user interaction.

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
): void {
  const ac = ensureCtx();
  if (!ac) return;
  const now = ac.currentTime + delaySec;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(gainPeak, now + 0.012);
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
    tone(290, 0.07, 'sine', 0.06, 0);
    tone(440, 0.08, 'triangle', 0.07, 0.055);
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
