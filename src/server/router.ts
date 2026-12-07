import express, { type Express, type Request } from 'express';
import type {
  PlaceTombstoneRequest,
  SubmitShootoutRequest,
  SubmitVsDuelRequest,
  ThrowGauntletRequest,
} from '../shared/protocol.ts';
import type { BootHillService, RedditGateway, RequestContext } from './service.ts';

export function createAppRouter(deps: {
  service: BootHillService;
  reddit: RedditGateway;
  resolveContext: (req: Request) => Promise<RequestContext>;
}): Express {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, app: 'boot-hill-daily' });
  });

  app.get('/api/state', async (req, res) => {
    try {
      const ctx = await deps.resolveContext(req);
      const dateParam = typeof req.query.date === 'string' ? req.query.date : undefined;
      const state = await deps.service.getDailyState(ctx, dateParam);
      res.json(state);
    } catch (err) {
      console.error('GET /api/state failed', err);
      res.status(500).json({ error: 'Failed to load daily state' });
    }
  });

  app.post('/api/submit', async (req, res) => {
    try {
      const ctx = await deps.resolveContext(req);
      const body = req.body as SubmitShootoutRequest;
      if (!body || !Array.isArray(body.masks) || body.masks.length !== 3) {
        res.status(400).json({ error: 'Invalid masks payload' });
        return;
      }
      const result = await deps.service.submitShootout(ctx, body);
      res.json(result);
    } catch (err) {
      console.error('POST /api/submit failed', err);
      res.status(500).json({ error: 'Failed to submit shootout' });
    }
  });

  app.post('/api/faction', async (req, res) => {
    try {
      const ctx = await deps.resolveContext(req);
      const { dateUtc, faction } = req.body as { dateUtc?: string; faction?: 'cowboy' | 'wizard' };
      const result = await deps.service.pledgeFaction(
        ctx,
        dateUtc ?? '',
        faction === 'wizard' ? 'wizard' : 'cowboy',
      );
      res.json(result);
    } catch (err) {
      console.error('POST /api/faction failed', err);
      res.status(500).json({ error: 'Failed to pledge faction' });
    }
  });

  app.post('/api/tombstone', async (req, res) => {
    try {
      const ctx = await deps.resolveContext(req);
      const body = req.body as PlaceTombstoneRequest;
      const result = await deps.service.placeTombstone(ctx, body);
      res.json(result);
    } catch (err) {
      console.error('POST /api/tombstone failed', err);
      res.status(500).json({ error: 'Failed to place tombstone' });
    }
  });

  app.post('/api/comment-receipt', async (req, res) => {
    try {
      const ctx = await deps.resolveContext(req);
      const { dateUtc, text, userNote } = req.body as {
        dateUtc?: string;
        text?: string;
        userNote?: string;
      };
      const result = await deps.service.postReceiptComment(
        ctx,
        dateUtc ?? '',
        text ?? '',
        userNote,
      );
      res.json(result);
    } catch (err) {
      console.error('POST /api/comment-receipt failed', err);
      res.status(500).json({ ok: false, message: 'Failed to post receipt' });
    }
  });

  app.post('/api/subscribe', async (_req, res) => {
    try {
      await deps.reddit.subscribeCurrentUser();
      res.json({ ok: true });
    } catch {
      res.json({ ok: false });
    }
  });

  // --- VS Redditor Arena & Progression Endpoints ---
  app.get('/api/vs/lobby', async (req, res) => {
    try {
      const ctx = await deps.resolveContext(req);
      const lobby = await deps.service.getVsLobby(ctx);
      res.json(lobby);
    } catch (err) {
      console.error('GET /api/vs/lobby failed', err);
      res.status(500).json({ error: 'Failed to load VS lobby' });
    }
  });

  app.get('/api/vs/gauntlet/:code', async (req, res) => {
    try {
      const gauntlet = await deps.service.getGauntletByCode(req.params.code);
      if (!gauntlet) {
        res.status(404).json({ error: 'Challenge code not found' });
        return;
      }
      res.json({ gauntlet });
    } catch (err) {
      console.error('GET /api/vs/gauntlet/:code failed', err);
      res.status(500).json({ error: 'Failed to look up gauntlet' });
    }
  });

  app.post('/api/vs/submit', async (req, res) => {
    try {
      const ctx = await deps.resolveContext(req);
      const body = req.body as SubmitVsDuelRequest;
      if (!body || !Array.isArray(body.masks) || body.masks.length !== 3) {
        res.status(400).json({ error: 'Invalid VS masks payload' });
        return;
      }
      const result = await deps.service.submitVsDuel(ctx, body);
      res.json(result);
    } catch (err) {
      console.error('POST /api/vs/submit failed', err);
      res.status(500).json({ error: 'Failed to submit VS duel' });
    }
  });

  app.post('/api/vs/throw', async (req, res) => {
    try {
      const ctx = await deps.resolveContext(req);
      const body = req.body as ThrowGauntletRequest;
      if (!body || !Array.isArray(body.masks) || !Array.isArray(body.seeds)) {
        res.status(400).json({ error: 'Invalid gauntlet payload' });
        return;
      }
      const result = await deps.service.throwGauntlet(ctx, body);
      res.json(result);
    } catch (err) {
      console.error('POST /api/vs/throw failed', err);
      res.status(500).json({ error: 'Failed to throw gauntlet' });
    }
  });

  app.post('/api/vs/comment-gauntlet', async (req, res) => {
    try {
      const ctx = await deps.resolveContext(req);
      const { code } = req.body as { code?: string };
      const result = await deps.service.postGauntletComment(ctx, code ?? '');
      res.json(result);
    } catch (err) {
      console.error('POST /api/vs/comment-gauntlet failed', err);
      res.status(500).json({ ok: false, message: 'Failed to post challenge comment' });
    }
  });

  app.post('/api/profile/equip', async (req, res) => {
    try {
      const ctx = await deps.resolveContext(req);
      const { archetypeId } = req.body as { archetypeId?: string };
      const result = await deps.service.equipArchetype(ctx, archetypeId ?? '');
      res.json(result);
    } catch (err) {
      console.error('POST /api/profile/equip failed', err);
      res.status(500).json({ ok: false });
    }
  });

  // Devvit Scheduler (00:00 UTC daily rollover)
  app.post('/internal/scheduler/daily-deal', async (req, res) => {
    try {
      const ctx = await deps.resolveContext(req);
      const posted = await deps.service.publishDailyDealPost({
        subredditName: ctx.subredditName,
        isPractice: false,
      });
      res.json({ status: 'ok', ...posted });
    } catch (err) {
      console.error('Scheduler daily-deal failed', err);
      res.status(500).json({ status: 'error' });
    }
  });

  // Moderator Menu: Post today's deal now
  app.post('/internal/menu/post-today', async (req, res) => {
    try {
      const ctx = await deps.resolveContext(req);
      const posted = await deps.service.publishDailyDealPost({
        subredditName: ctx.subredditName,
        isPractice: false,
      });
      res.json({
        navigateTo: posted.url,
      });
    } catch (err) {
      console.error('Menu post-today failed', err);
      res.status(500).json({ showToast: 'Could not create daily post.' });
    }
  });

  // Moderator Menu: Post unranked practice deal
  app.post('/internal/menu/post-practice', async (req, res) => {
    try {
      const ctx = await deps.resolveContext(req);
      const posted = await deps.service.publishDailyDealPost({
        subredditName: ctx.subredditName,
        isPractice: true,
      });
      res.json({
        navigateTo: posted.url,
      });
    } catch (err) {
      console.error('Menu post-practice failed', err);
      res.status(500).json({ showToast: 'Could not create practice post.' });
    }
  });

  // Trigger: onAppInstall — seed initial daily deal automatically so playtest has a live post immediately!
  app.post('/internal/triggers/on-app-install', async (req, res) => {
    try {
      const ctx = await deps.resolveContext(req);
      await deps.service.publishDailyDealPost({
        subredditName: ctx.subredditName,
        isPractice: false,
      });
      res.json({ status: 'ok' });
    } catch (err) {
      console.error('onAppInstall failed', err);
      res.status(200).json({ status: 'skipped' });
    }
  });

  // Trigger: onPostDelete — clean up stored post mappings per Devvit Rules data hygiene.
  app.post('/internal/triggers/on-post-delete', async (req, res) => {
    try {
      const postId =
        (req.body as { postId?: string })?.postId ??
        (await deps.resolveContext(req)).postId;
      if (postId) {
        await deps.service.cleanupDeletedPost(postId);
      }
      res.json({ status: 'ok' });
    } catch {
      res.json({ status: 'ok' });
    }
  });

  return app;
}
