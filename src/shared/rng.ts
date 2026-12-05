// Seeded PRNG carried over from Cowboys vs. Wizards (packages/frontier-kit/seeded-rng.js).
// Identical 32-bit unsigned integer arithmetic across browsers and Node v24.

export function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return function next(): number {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function normalizeSeed(seed: number | string | null | undefined): number {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return Math.trunc(seed) >>> 0;
  }
  const text = String(seed ?? '').trim();
  if (/^-?\d+$/.test(text)) {
    return Number(text) >>> 0;
  }
  let hash = 2166136261; // FNV-1a 32-bit
  for (const ch of text) {
    hash ^= ch.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
