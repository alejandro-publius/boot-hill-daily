// Deadpan Saloon character barks keyed to actual round outcomes.
// Adds tabletop personality without cluttering the viewport or slowing play.

import type { RoundPlayResult } from './daily.ts';

export function pickShowdownTaunt(result: RoundPlayResult, isBossRound: boolean): string {
  const speaker = isBossRound ? 'Wanted Boss' : 'The Wizard';
  if (result.isGoldenCut) {
    return `${speaker}: "You counted the brass rail down to the last card. Respect."`;
  }
  if (result.winner === 'cowboy') {
    if (result.indices.length === 0) {
      return `${speaker}: "Stood pat and stared me down cold."`;
    }
    return `${speaker}: "That ${result.indices.length}-card toss pushed my draw into the dirt."`;
  }
  if (result.winner === 'draw') {
    return `${speaker}: "Split pot of dust—neither barrel blinked."`;
  }
  if (result.indices.length >= 4) {
    return `${speaker}: "Tossed four cards and slid my winning card right to me."`;
  }
  return `${speaker}: "You left my out sitting on the rail, partner."`;
}
