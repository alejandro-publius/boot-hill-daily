// Pure code-drawn SVG/HTML Saloon playing cards with ornate Western court & Ace
// vector medallions + winning-combination card highlighter (zero AI-generated art).
import { cardName, evaluateHand, rankValue } from '../shared/engine.ts';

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

/**
 * Returns the indices (0..4) of cards that actively contribute to the hand's
 * poker rank (e.g. both Tens in Pair of Tens, all 5 cards in Straight/Flush/Full House,
 * or the highest card in High Card) so Showdown lights up the winning combo!
 */
export function scoringCardIndices(cards: readonly string[]): Set<number> {
  if (cards.length !== 5) return new Set();
  const ev = evaluateHand(cards);
  if (ev.category >= 4 && ev.category !== 7) {
    return new Set([0, 1, 2, 3, 4]); // Straight, Flush, Full House, Straight Flush
  }
  const freq = new Map<number, number>();
  cards.forEach((c) => {
    const rv = rankValue(c);
    freq.set(rv, (freq.get(rv) ?? 0) + 1);
  });
  if (ev.category >= 1) {
    const matched = new Set<number>();
    cards.forEach((c, idx) => {
      if ((freq.get(rankValue(c)) ?? 0) >= 2) matched.add(idx);
    });
    return matched;
  }
  // High card: highlight the single highest card
  let bestIdx = 0;
  cards.forEach((c, idx) => {
    if (rankValue(c) > rankValue(cards[bestIdx]!)) bestIdx = idx;
  });
  return new Set([bestIdx]);
}

function centerArtworkHtml(code: string, compact: boolean): string {
  const r = code[0] ?? '';
  const suit = suitGlyph(code);
  if (compact) {
    return `<span class="card-pip">${suit}</span>`;
  }
  if (r === 'A') {
    return `
      <span class="court-emblem ace-emblem" aria-hidden="true">
        <svg viewBox="0 0 40 40" width="32" height="32">
          <circle cx="20" cy="20" r="16" fill="none" stroke="currentColor" stroke-width="1.4" stroke-dasharray="2.5 2"/>
          <text x="20" y="26" text-anchor="middle" font-size="20" font-weight="900" fill="currentColor">${suit}</text>
        </svg>
      </span>
    `;
  }
  if (r === 'K') {
    // Sheriff Star + Crowned King
    return `
      <span class="court-emblem" aria-hidden="true">
        <svg viewBox="0 0 40 40" width="30" height="30">
          <polygon points="20,4 24,14 35,14 26,21 29,32 20,25 11,32 14,21 5,14 16,14" fill="none" stroke="currentColor" stroke-width="1.8"/>
          <circle cx="20" cy="19" r="4" fill="currentColor"/>
        </svg>
      </span>
    `;
  }
  if (r === 'Q') {
    // Saloon Lantern / Diamond Medallion
    return `
      <span class="court-emblem" aria-hidden="true">
        <svg viewBox="0 0 40 40" width="30" height="30">
          <polygon points="20,5 33,20 20,35 7,20" fill="none" stroke="currentColor" stroke-width="1.8"/>
          <polygon points="20,11 27,20 20,29 13,20" fill="currentColor" opacity="0.28"/>
          <circle cx="20" cy="20" r="3.2" fill="currentColor"/>
        </svg>
      </span>
    `;
  }
  if (r === 'J') {
    // Outlaw Spurs / Crossed Diamond Crest
    return `
      <span class="court-emblem" aria-hidden="true">
        <svg viewBox="0 0 40 40" width="28" height="28">
          <circle cx="20" cy="20" r="11" fill="none" stroke="currentColor" stroke-width="1.8"/>
          <line x1="20" y1="5" x2="20" y2="35" stroke="currentColor" stroke-width="1.6"/>
          <line x1="5" y1="20" x2="35" y2="20" stroke="currentColor" stroke-width="1.6"/>
          <circle cx="20" cy="20" r="3.5" fill="currentColor"/>
        </svg>
      </span>
    `;
  }
  return `<span class="card-pip">${suit}</span>`;
}

export function renderFaceCardHtml(
  card: string,
  opts: {
    badge?: string;
    badgeTone?: 'tell' | 'toss' | 'you' | 'foe' | 'new';
    compact?: boolean;
    foeSize?: boolean;
    comboGlow?: boolean;
    animateIn?: boolean;
    extraClass?: string;
    delayMs?: number;
  } = {},
): string {
  const rank = displayRank(card);
  const suit = suitGlyph(card);
  const classes = [
    'playing-card',
    isRedSuit(card) ? 'is-red' : 'is-dark',
    opts.compact ? 'card-compact' : '',
    opts.foeSize ? 'foe-size' : '',
    opts.comboGlow ? 'combo-glow' : '',
    opts.animateIn ? 'anim-deal' : '',
    opts.extraClass ?? '',
  ]
    .filter(Boolean)
    .join(' ');

  const styleAttr =
    opts.delayMs && opts.delayMs > 0 ? ` style="animation-delay:${opts.delayMs}ms"` : '';
  const badgeHtml = opts.badge
    ? `<span class="card-badge badge-${opts.badgeTone ?? 'tell'}">${opts.badge}</span>`
    : '';
  return `
    <span class="${classes}"${styleAttr} aria-label="${cardName(card)}">
      ${badgeHtml}
      <span class="card-corner top"><span class="c-rank">${rank}</span><span class="c-suit">${suit}</span></span>
      ${centerArtworkHtml(card, Boolean(opts.compact))}
      <span class="card-corner bottom"><span class="c-rank">${rank}</span><span class="c-suit">${suit}</span></span>
    </span>
  `;
}

export function renderBackCardHtml(
  opts: string | { label?: string; foeSize?: boolean; extraClass?: string } = {},
): string {
  const normalized = typeof opts === 'string' ? { label: opts } : opts;
  const badge = normalized.label
    ? `<span class="card-badge badge-back">${normalized.label}</span>`
    : '';
  const sizeCls = normalized.foeSize ? 'foe-size' : '';
  const extraCls = normalized.extraClass ?? '';
  return `
    <span class="playing-card card-back ${sizeCls} ${extraCls}" aria-label="Hidden card">
      ${badge}
      <span class="card-back-medallion" aria-hidden="true">
        <svg viewBox="0 0 36 36" width="26" height="26">
          <rect x="4" y="4" width="28" height="28" rx="4" fill="none" stroke="currentColor" stroke-width="1.3" opacity="0.65"/>
          <polygon points="18,9 23,18 18,27 13,18" fill="currentColor" opacity="0.75"/>
        </svg>
      </span>
    </span>
  `;
}
