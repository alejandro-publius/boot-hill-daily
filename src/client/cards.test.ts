import assert from 'node:assert/strict';
import test from 'node:test';
import {
  displayRank,
  isRedSuit,
  renderBackCardHtml,
  renderFaceCardHtml,
  scoringCardIndices,
  suitGlyph,
} from './cards.ts';

test('saloon card renderer formats ranks, suits, ornate court SVGs, badges and avoids external URLs', () => {
  assert.equal(displayRank('TS'), '10');
  assert.equal(displayRank('AH'), 'A');
  assert.equal(suitGlyph('KH'), '♥');
  assert.equal(isRedSuit('QD'), true);
  assert.equal(isRedSuit('9C'), false);

  const face = renderFaceCardHtml('AS', {
    badge: 'TELL',
    badgeTone: 'tell',
    comboGlow: true,
    animateIn: true,
  });
  assert.match(face, /Ace of Spades/);
  assert.match(face, /badge-tell/);
  assert.match(face, /ace-emblem/);
  assert.match(face, /combo-glow/);
  assert.match(face, /anim-deal/);
  assert.equal(/https?:\/\//.test(face), false);

  const king = renderFaceCardHtml('KH');
  assert.match(king, /court-emblem/);

  const compactKing = renderFaceCardHtml('KH', { compact: true });
  assert.match(compactKing, /card-compact/);
  assert.equal(/court-emblem/.test(compactKing), false);

  const back = renderBackCardHtml('FOE');
  assert.match(back, /Hidden card/);
  assert.match(back, /FOE/);

  const backSized = renderBackCardHtml({ foeSize: true });
  assert.match(backSized, /foe-size/);
});

test('scoringCardIndices highlights exact contributing cards across hand categories', () => {
  assert.deepEqual([...scoringCardIndices(['AS', 'KD', '9C', '5H', '2S'])], [0]);
  assert.deepEqual([...scoringCardIndices(['7S', 'TD', 'TC', '5H', '2S'])], [1, 2]);
  assert.deepEqual([...scoringCardIndices(['3S', '3D', '8C', '8H', 'AS'])], [0, 1, 2, 3]);
  assert.deepEqual([...scoringCardIndices(['5S', '5D', '5C', '8H', '9S'])], [0, 1, 2]);
  assert.deepEqual([...scoringCardIndices(['AS', '2D', '3C', '4H', '5S'])], [0, 1, 2, 3, 4]);
  assert.deepEqual([...scoringCardIndices(['9S', '9D', '9C', '9H', 'AS'])], [0, 1, 2, 3]);
});
