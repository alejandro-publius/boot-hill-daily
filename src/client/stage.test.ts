import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveShowdownAttack } from '../shared/duel.ts';
import { renderDuelStageHtml, renderFighterPortraitSvg, renderHeartsHtml } from './stage.ts';

test('Duel Stage renders pure SVG Cowboy/Wizard fighters, Hearts, and signature attack VFX without external URLs', () => {
  const cowboySvg = renderFighterPortraitSvg('cowboy', 'star', false);
  const wizardSvg = renderFighterPortraitSvg('wizard', 'rune', true);
  assert.match(cowboySvg, /fighter-svg/);
  assert.match(wizardSvg, /scale\(-1,1\)/);
  assert.equal(/https?:\/\//.test(cowboySvg + wizardSvg), false);

  const hearts = renderHeartsHtml(2, 2);
  assert.match(hearts, /heart-shatter/);

  const atk = resolveShowdownAttack('cowboy', 6, true);
  const stage = renderDuelStageHtml({
    youName: 'u/alex',
    youSubtitle: 'Sheriff',
    youFaction: 'cowboy',
    youCrest: 'star',
    youHearts: 3,
    foeName: 'u/hex_weaver',
    foeSubtitle: 'Rune Mage',
    foeFaction: 'wizard',
    foeCrest: 'rune',
    foeHearts: 2,
    roundPipsHtml: '<span class="r-pip active">R1</span>',
    animPhase: 'clash',
    activeAttack: atk,
    clashWinner: 'you',
    statusBanner: atk.name,
  });

  assert.match(stage, /stage-shake/);
  assert.match(stage, /vfx-barrage/);
  assert.match(stage, /Golden Gatling Sweep!/);
  assert.equal(/https?:\/\//.test(stage), false);
});
