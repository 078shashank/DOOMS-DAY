import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { createApiApp } from './server/createApiApp.ts';
import { replanSchedulerState, computeNextNightlyIso } from './server/battlePlan.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = createApiApp();

  // Nightly re-plan schedule heartbeat (tracks nightly window; dynamic recalculation also happens on read)
  setInterval(() => {
    const now = new Date();
    if (now.toISOString() >= replanSchedulerState.nextNightlyRunAt) {
      replanSchedulerState.lastNightlyRunAt = now.toISOString();
      replanSchedulerState.nextNightlyRunAt = computeNextNightlyIso();
    }
  }, 60 * 60 * 1000).unref();

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build output not found. Run npm run build first.');
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
