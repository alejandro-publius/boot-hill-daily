import assert from 'node:assert/strict';
import test from 'node:test';
import { displayRank, isRedSuit, renderBackCardHtml, renderFaceCardHtml, suitGlyph } from './cards.ts';

test('saloon card renderer formats ranks, suits, badges and avoids external URLs', () => {
  assert.equal(displayRank('TS'), '10');
  assert.equal(displayRank('AH'), 'A');
  assert.equal(suitGlyph('KH'), '♥');
  assert.equal(isRedSuit('QD'), true);
  assert.equal(isRedSuit('9C'), false);

  const face = renderFaceCardHtml('AS', { badge: 'TELL', badgeTone: 'tell' });
  assert.match(face, /Ace of Spades/);
  assert.match(face, /badge-tell/);
  assert.equal(/https?:\/\//.test(face), false);

  const back = renderBackCardHtml('FOE');
  assert.match(back, /Hidden card/);
  assert.match(back, /FOE/);
});
