import { createTelemetryRouter } from '@devvit/analytics/server/reddit';
import { createServer, getServerPort } from '@devvit/web/server';
import express from 'express';
import {
  devvitRedditGateway,
  devvitRedisStore,
  resolveDevvitContext,
} from './devvit.ts';
import { createAppRouter } from './router.ts';
import { BootHillService } from './service.ts';

const service = new BootHillService({
  store: devvitRedisStore,
  reddit: devvitRedditGateway,
});

const appRouter = createAppRouter({
  service,
  reddit: devvitRedditGateway,
  resolveContext: () => resolveDevvitContext(devvitRedisStore),
});

const telemetryApp = express();
telemetryApp.use(createTelemetryRouter());

const server = createServer(async (req, res) => {
  if (req.url?.startsWith('/api/telemetry/')) {
    telemetryApp(req, res);
    return;
  }
  appRouter(req, res);
});

const port = getServerPort();
server.on('error', (err) => console.error('boot-hill-daily server error:', err));
server.listen(port, () => {
  console.log(`boot-hill-daily listening on port ${port}`);
});
