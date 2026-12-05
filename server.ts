import 'dotenv/config';
import express, { type NextFunction, type Request, type Response } from 'express';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import { FirestoreRestError } from './server/firestoreRest.ts';
import { publicRouter } from './server/routes/publicRoutes.ts';
import { adminRouter } from './server/routes/adminRoutes.ts';
import { replanSchedulerState, computeNextNightlyIso } from './server/battlePlan.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // Baseline security headers (no X-Frame-Options so AI Studio preview iframe works cleanly)
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '2mb' }));

  // Mount API routes
  app.use('/api', publicRouter);
  app.use('/api/admin', adminRouter);

  // Explicit 404 for unknown /api routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Centralized API error handler
  app.use((err: unknown, req: Request, res: Response, next: NextFunction) => {
    if (!req.path.startsWith('/api')) {
      return next(err);
    }

    if (err instanceof multer.MulterError) {
      const msg =
        err.code === 'LIMIT_FILE_SIZE'
          ? 'Uploaded image exceeds the 5 MB size limit.'
          : err.message;
      return res.status(400).json({ error: msg });
    }

    if (err instanceof FirestoreRestError) {
      const writeSummary =
        err.details && typeof err.details === 'object' && 'writeSummary' in err.details
          ? (err.details as { writeSummary?: string[] }).writeSummary
          : undefined;
      console.error(
        '[Firestore Error]',
        req.method,
        req.originalUrl,
        err.status,
        err.message,
        writeSummary ? JSON.stringify(writeSummary) : ''
      );
      // Avoid returning raw HTTP 403 because the preview reverse proxy intercepts 403 with an HTML page
      const status = err.status === 403 ? 422 : err.status === 404 ? 404 : err.status >= 400 && err.status < 500 ? err.status : 502;
      return res.status(status).json({
        error: err.message,
        code: err.status === 403 ? 'FIRESTORE_PERMISSION_DENIED' : 'FIRESTORE_ERROR',
        firestoreStatus: err.status,
      });
    }

    const customStatus =
      err && typeof err === 'object' && 'status' in err && typeof (err as { status: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    const message = err instanceof Error ? err.message : 'Internal server error.';
    if (customStatus >= 500) {
      console.error('[API Error]', req.method, req.originalUrl, err);
    }
    return res.status(customStatus).json({ error: message });
  });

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
