// Devvit Journeys (v0.15.4 Progress Funnel telemetry).
import { telemetry } from '@devvit/analytics/client/reddit';
import { inReddit } from './platform.ts';

function track(label: string, promise: Promise<{ receipt?: { status?: string } }>): void {
  promise
    .then((res) => {
      if (res?.receipt?.status) {
        console.debug(`[journey] ${label}: ${res.receipt.status}`);
      }
    })
    .catch(() => undefined);
}

export const journeys = {
  ready(): void {
    if (inReddit) track('App.Ready', telemetry.appReady());
  },
  start(): void {
    if (inReddit) track('Journey.Start', telemetry.startJourney());
  },
  roundComplete(round: 1 | 2 | 3): void {
    if (inReddit) {
      track(
        `Journey.Progress(R${round})`,
        telemetry.progress({
          progress: Number((round / 3).toFixed(2)),
          action: `round_${round}_complete`,
        }),
      );
    }
  },
  interact(action: string, actionDetails?: string): void {
    if (inReddit) {
      track('Journey.Interaction', telemetry.interaction({ action, actionDetails }));
    }
  },
  finish(wonShootout: boolean, totalScore: number): void {
    if (inReddit) {
      track(
        'Journey.End',
        telemetry.endJourney({
          complete: true,
          game: { win: wonShootout, score: totalScore },
        }),
      );
    }
  },
};
