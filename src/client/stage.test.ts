import assert from 'node:assert/strict';
import test from 'node:test';
import { ARCHETYPES, resolveShowdownAttack } from '../shared/duel.ts';
import { renderDuelStageHtml, renderFighterPortraitSvg, renderHeartsHtml } from './stage.ts';

test('Duel Stage renders pure SVG 16-bit pixel Cowboy/Wizard fighters, segmented HP bars, 45-degree weapon diamonds, and attack VFX without external URLs', () => {
  for (const arch of ARCHETYPES) {
    const svg = renderFighterPortraitSvg(arch.faction, arch.crest, arch.faction === 'wizard');
    assert.match(svg, /fighter-svg pixel-sprite/);
    assert.match(svg, /shape-rendering="crispEdges"/);
    assert.equal(/https?:\/\//.test(svg), false);
  }

  const wizardSvg = renderFighterPortraitSvg('wizard', 'rune', true);
  assert.match(wizardSvg, /scale\(-1,1\)/);

  const hearts = renderHeartsHtml(2, 2, 'foe');
  assert.match(hearts, /heart-shatter/);
  assert.match(hearts, /hp-seg/);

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
    previewTier: 3,
    hasStealActive: true,
  });

  assert.match(stage, /canyon-arena/);
  assert.match(stage, /stage-shake/);
  assert.match(stage, /vfx-barrage/);
  assert.match(stage, /class-diamond/);
  assert.match(stage, /light-pillar/);
  assert.match(stage, /Golden Gatling Sweep!/);
  assert.equal(/https?:\/\//.test(stage), false);
});
