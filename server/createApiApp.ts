import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import multer from 'multer';
import { FirestoreRestError } from './firestoreRest.js';
import { publicRouter } from './routes/publicRoutes.js';
import { adminRouter } from './routes/adminRoutes.js';

export function createApiApp(): Express {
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
      const detailsObj =
        err.details && typeof err.details === 'object'
          ? (err.details as Record<string, unknown>)
          : undefined;
      const writeSummary = Array.isArray(detailsObj?.writeSummary)
        ? (detailsObj.writeSummary as string[])
        : undefined;
      const diagnosticLine =
        typeof detailsObj?.diagnosticLine === 'string' ? detailsObj.diagnosticLine : undefined;
      const diagnostic = detailsObj?.diagnostic;
      console.error(
        '[Firestore Error]',
        req.method,
        req.originalUrl,
        err.status,
        err.message,
        diagnosticLine || (writeSummary ? JSON.stringify(writeSummary) : '')
      );
      const status =
        err.status === 403
          ? 422
          : err.status === 404
            ? 404
            : err.status >= 400 && err.status < 500
              ? err.status
              : 502;
      return res.status(status).json({
        error: err.message,
        code: err.status === 403 ? 'FIRESTORE_PERMISSION_DENIED' : 'FIRESTORE_ERROR',
        firestoreStatus: err.status,
        ...(req.user?.isAdmin && diagnosticLine ? { diagnosticLine } : {}),
        ...(req.user?.isAdmin && writeSummary ? { writeSummary } : {}),
        ...(req.user?.isAdmin && diagnostic ? { diagnostic } : {}),
      });
    }

    const customStatus =
      err &&
      typeof err === 'object' &&
      'status' in err &&
      typeof (err as { status: unknown }).status === 'number'
        ? (err as { status: number }).status
        : 500;
    const message = err instanceof Error ? err.message : 'Internal server error.';
    if (customStatus >= 500) {
      console.error('[API Error]', req.method, req.originalUrl, err);
    }
    return res.status(customStatus).json({ error: message });
  });

  return app;
}
