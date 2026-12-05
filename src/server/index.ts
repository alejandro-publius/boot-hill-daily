import { createServer, getServerPort } from '@devvit/web/server';
import express from 'express';

const app = express();
app.use(express.json());
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, app: 'boot-hill-daily' });
});

const server = createServer(app);
const port = getServerPort();
server.listen(port, () => {
  console.log(`boot-hill-daily listening on ${port}`);
});
