// Pure code-drawn SVG/HTML Saloon playing card helpers (zero AI-generated card art).
import { cardName } from '../shared/engine.ts';

const SUIT_GLYPHS: Readonly<Record<string, string>> = Object.freeze({
  S: '♠',
  H: '♥',
  D: '♦',
  C: '♣',
});

export function displayRank(code: string): string {
  const r = code[0] ?? '';
  return r === 'T' ? '10' : r;
}

export function suitGlyph(code: string): string {
  return SUIT_GLYPHS[code[1] ?? 'S'] ?? '♠';
}

export function isRedSuit(code: string): boolean {
  const s = code[1];
  return s === 'H' || s === 'D';
}

export function renderFaceCardHtml(
  card: string,
  opts: {
    badge?: string;
    badgeTone?: 'tell' | 'toss' | 'you' | 'foe' | 'new';
    compact?: boolean;
  } = {},
): string {
  const rank = displayRank(card);
  const suit = suitGlyph(card);
  const redClass = isRedSuit(card) ? 'is-red' : 'is-dark';
  const compactClass = opts.compact ? 'card-compact' : '';
  const badgeHtml = opts.badge
    ? `<span class="card-badge badge-${opts.badgeTone ?? 'tell'}">${opts.badge}</span>`
    : '';
  return `
    <span class="playing-card ${redClass} ${compactClass}" aria-label="${cardName(card)}">
      ${badgeHtml}
      <span class="card-corner top"><span class="c-rank">${rank}</span><span class="c-suit">${suit}</span></span>
      <span class="card-pip">${suit}</span>
      <span class="card-corner bottom"><span class="c-rank">${rank}</span><span class="c-suit">${suit}</span></span>
    </span>
  `;
}

export function renderBackCardHtml(label = ''): string {
  const badge = label ? `<span class="card-badge badge-back">${label}</span>` : '';
  return `
    <span class="playing-card card-back" aria-label="Hidden card">
      ${badge}
      <span class="card-back-pattern">✦</span>
    </span>
  `;
}
