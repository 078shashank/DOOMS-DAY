import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import type {
  AdminDashboardSummary,
  AdminSystemFlags,
  AdminUserSummary,
  BattlePlanRecord,
  ImageSlot,
  MediaType,
} from '../../shared/types.js';
import {
  ChangeMatchSchema,
  CreateTitleSchema,
  OTT_ALLOWED_HOSTS,
  ReorderTitlesSchema,
  ReplanAllSchema,
  ResolveVerificationSchema,
  ResyncApplySchema,
  SLUG_REGEX,
  TmdbSearchQuerySchema,
  UpdateTitleSchema,
} from '../../shared/validation.js';
import { createRateLimiter, requireAdmin } from '../auth.js';
import { createAuditLogWrite, replanSchedulerState } from '../battlePlan.js';
import {
  applyResyncAtomic,
  bulkDeleteTitlesAtomic,
  changeTmdbMatchAtomic,
  computeResyncDiff,
  createTitleAtomic,
  deleteTitleAtomic,
  getTitleBySlug,
  listAuditLogs,
  listReplanJobs,
  listTitles,
  listUserProgress,
  reorderTitlesAtomic,
  replanAllUsers,
  runBulkTmdbSync,
  seedCatalog81,
  toTitleListItem,
  updateTitleAtomic,
} from '../catalogService.js';
import { buildUpdateWrite, fsCommit, fsGetDoc, fsRunQuery } from '../firestoreRest.js';
import { fetchTmdbPreview, fetchTmdbSeason, searchTmdb, TmdbError } from '../tmdb.js';
import { MAX_UPLOAD_BYTES, storeValidatedImage } from '../uploads.js';

export const adminRouter = Router();

const adminRateLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 90,
  keyPrefix: 'admin_api',
});

const heavyJobLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 10,
  keyPrefix: 'admin_heavy',
});

const uploadMiddleware = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_UPLOAD_BYTES,
    files: 1,
  },
});

// All admin routes are strictly role-guarded and rate-limited
adminRouter.use(requireAdmin);
adminRouter.use(adminRateLimiter);

adminRouter.get('/meta/allowlists', (_req, res) => {
  res.json({
    ottAllowedHosts: Array.from(OTT_ALLOWED_HOSTS).sort(),
    imageRemotePatterns: ['image.tmdb.org', '*.public.blob.vercel-storage.com', '/api/uploads/*'],
    maxUploadBytes: MAX_UPLOAD_BYTES,
    allowedImageTypes: ['image/jpeg', 'image/png', 'image/webp'],
  });
});

// 1. TMDB Search & Preview Proxy (Server-Only Key)

adminRouter.get('/tmdb/search', async (req, res, next) => {
  try {
    const parsed = TmdbSearchQuerySchema.safeParse({
      q: req.query.q,
      year: req.query.year || undefined,
      type: req.query.type || 'all',
    });
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid search parameters.', issues: parsed.error.flatten() });
    }
    const result = await searchTmdb({
      query: parsed.data.q,
      year: parsed.data.year,
      type: parsed.data.type,
      idToken: req.user!.idToken,
    });
    return res.json(result);
  } catch (err) {
    if (err instanceof TmdbError) {
      return res.status(err.status).json({ error: err.message, code: err.code, manualFallbackAvailable: true });
    }
    return next(err);
  }
});

adminRouter.get('/tmdb/preview/:mediaType/:tmdbId', async (req, res, next) => {
  try {
    const mediaType = req.params.mediaType === 'tv' ? 'tv' : req.params.mediaType === 'movie' ? 'movie' : null;
    const tmdbId = Number(req.params.tmdbId);
    const seasonNumber =
      req.query.seasonNumber !== undefined && req.query.seasonNumber !== ''
        ? Number(req.query.seasonNumber)
        : null;

    if (!mediaType || !Number.isInteger(tmdbId) || tmdbId <= 0) {
      return res.status(400).json({ error: 'Invalid mediaType or tmdbId.' });
    }
    if (seasonNumber !== null && (!Number.isInteger(seasonNumber) || seasonNumber < 0 || seasonNumber > 100)) {
      return res.status(400).json({ error: 'Invalid seasonNumber.' });
    }

    const preview = await fetchTmdbPreview({
      mediaType,
      tmdbId,
      seasonNumber,
      idToken: req.user!.idToken,
    });
    return res.json(preview);
  } catch (err) {
    if (err instanceof TmdbError) {
      return res.status(err.status).json({ error: err.message, code: err.code, manualFallbackAvailable: true });
    }
    return next(err);
  }
});

adminRouter.get('/tmdb/tv/:tmdbId/season/:seasonNumber', async (req, res, next) => {
  try {
    const tmdbId = Number(req.params.tmdbId);
    const seasonNumber = Number(req.params.seasonNumber);
    if (!Number.isInteger(tmdbId) || tmdbId <= 0 || !Number.isInteger(seasonNumber) || seasonNumber < 0) {
      return res.status(400).json({ error: 'Invalid TV tmdbId or seasonNumber.' });
    }
    const season = await fetchTmdbSeason({
      tmdbId,
      seasonNumber,
      idToken: req.user!.idToken,
    });
    return res.json(season);
  } catch (err) {
    if (err instanceof TmdbError) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    return next(err);
  }
});

// 2. Validated Image Uploads (Vercel Blob or Confined Local Fallback)

adminRouter.post('/uploads', uploadMiddleware.single('file'), async (req, res, next) => {
  try {
    const slotRaw = String(req.body?.slot || req.query.slot || 'poster');
    const slotCheck = z.enum(['poster', 'backdrop', 'logo']).safeParse(slotRaw);
    if (!slotCheck.success) {
      return res.status(400).json({ error: 'Slot must be poster, backdrop, or logo.' });
    }
    const slot: ImageSlot = slotCheck.data;

    if (!req.file || !req.file.buffer) {
      return res.status(400).json({ error: 'Image file is required under form field "file".' });
    }

    const stored = await storeValidatedImage({
      buffer: req.file.buffer,
      slot,
    });

    await fsCommit(
      [
        createAuditLogWrite({
          actorUid: req.user!.uid,
          actorEmail: req.user!.email,
          action: 'upload_image',
          targetId: slot,
          summary: `Uploaded ${slot} image (${stored.width}x${stored.height}, ${Math.round(stored.sizeBytes / 1024)} KB via ${stored.storage})`,
          diffSummary: JSON.stringify(stored),
        }),
      ],
      req.user!.idToken
    );

    return res.status(201).json({ ok: true, slot, ...stored });
  } catch (err) {
    if (err instanceof Error && (err.message.includes('dimensions') || err.message.includes('format') || err.message.includes('5 MB') || err.message.includes('empty'))) {
      return res.status(400).json({ error: err.message });
    }
    return next(err);
  }
});

// 3. Titles & Timeline CRUD + Atomic Re-sequencing + Re-sync Diff

adminRouter.post('/titles', async (req, res, next) => {
  try {
    const parsed = CreateTitleSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Validation failed.', issues: parsed.error.flatten() });
    }
    const result = await createTitleAtomic(parsed.data, req.user!);
    return res.status(201).json({ ok: true, ...result });
  } catch (err) {
    return next(err);
  }
});

adminRouter.patch('/titles/:slug', async (req, res, next) => {
  try {
    const slug = String(req.params.slug || '');
    if (!SLUG_REGEX.test(slug)) {
      return res.status(400).json({ error: 'Invalid title slug.' });
    }
    const parsed = UpdateTitleSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Validation failed.', issues: parsed.error.flatten() });
    }
    const updated = await updateTitleAtomic(slug, parsed.data, req.user!);
    return res.json({ ok: true, title: updated });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/titles/reorder', async (req, res, next) => {
  try {
    const parsed = ReorderTitlesSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Validation failed.', issues: parsed.error.flatten() });
    }
    const result = await reorderTitlesAtomic(parsed.data.orderedSlugs, req.user!);
    return res.json({ ok: true, ...result });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/titles/bulk-delete', heavyJobLimiter, async (req, res, next) => {
  try {
    const schema = z.object({
      deleteAll: z.boolean().optional().default(false),
      slugs: z.array(z.string().regex(SLUG_REGEX)).max(500).optional().default([]),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid bulk delete payload.', issues: parsed.error.flatten() });
    }
    if (!parsed.data.deleteAll && parsed.data.slugs.length === 0) {
      return res.status(400).json({ error: 'Select at least one title or specify deleteAll: true.' });
    }
    const result = await bulkDeleteTitlesAtomic(parsed.data, req.user!);
    return res.json({ ok: true, ...result });
  } catch (err) {
    return next(err);
  }
});

adminRouter.delete('/titles/:slug', async (req, res, next) => {
  try {
    const slug = String(req.params.slug || '');
    if (!SLUG_REGEX.test(slug)) {
      return res.status(400).json({ error: 'Invalid title slug.' });
    }
    const result = await deleteTitleAtomic(slug, req.user!);
    return res.json({ ok: true, ...result });
  } catch (err) {
    return next(err);
  }
});

adminRouter.get('/titles/:slug/resync-diff', async (req, res, next) => {
  try {
    const slug = String(req.params.slug || '');
    if (!SLUG_REGEX.test(slug)) {
      return res.status(400).json({ error: 'Invalid title slug.' });
    }
    const seasonParam =
      req.query.seasonNumber !== undefined && req.query.seasonNumber !== ''
        ? Number(req.query.seasonNumber)
        : undefined;
    const diff = await computeResyncDiff(slug, req.user!, seasonParam);
    return res.json(diff);
  } catch (err) {
    if (err instanceof TmdbError) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    return next(err);
  }
});

adminRouter.post('/titles/:slug/resync', async (req, res, next) => {
  try {
    const slug = String(req.params.slug || '');
    if (!SLUG_REGEX.test(slug)) {
      return res.status(400).json({ error: 'Invalid title slug.' });
    }
    const parsed = ResyncApplySchema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid resync payload.', issues: parsed.error.flatten() });
    }
    const result = await applyResyncAtomic(slug, parsed.data, req.user!);
    return res.json({ ok: true, ...result });
  } catch (err) {
    if (err instanceof TmdbError) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    return next(err);
  }
});

adminRouter.post('/titles/:slug/change-match', async (req, res, next) => {
  try {
    const slug = String(req.params.slug || '');
    if (!SLUG_REGEX.test(slug)) {
      return res.status(400).json({ error: 'Invalid title slug.' });
    }
    const parsed = ChangeMatchSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid change-match payload.', issues: parsed.error.flatten() });
    }
    const updated = await changeTmdbMatchAtomic(slug, parsed.data, req.user!);
    return res.json({ ok: true, title: updated });
  } catch (err) {
    if (err instanceof TmdbError) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    return next(err);
  }
});

// 4. 81-Title Seed, Bulk TMDB Sync & Image Verification Queue

adminRouter.post('/seed', heavyJobLimiter, async (req, res, next) => {
  try {
    const result = await seedCatalog81(req.user!);
    return res.json({ ok: true, ...result });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/bulk-sync', heavyJobLimiter, async (req, res, next) => {
  try {
    const schema = z.object({
      limit: z.coerce.number().int().min(1).max(81).optional().default(25),
      onlyUnmatched: z.boolean().optional().default(true),
    });
    const parsed = schema.safeParse(req.body || {});
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid bulk sync options.' });
    }
    const report = await runBulkTmdbSync(req.user!, parsed.data);
    return res.json({ ok: true, report });
  } catch (err) {
    if (err instanceof TmdbError) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    return next(err);
  }
});

adminRouter.get('/image-verification', async (req, res, next) => {
  try {
    const all = await listTitles({ idToken: req.user!.idToken, includeDrafts: true });
    const needsAttention = all
      .filter(
        (t) =>
          t.verificationStatus !== 'verified' ||
          !t.images.posterPath ||
          !t.images.backdropPath
      )
      .map((t) => toTitleListItem(t, null));

    const summary = {
      totalCatalog: all.length,
      verifiedCount: all.filter((t) => t.verificationStatus === 'verified' && t.images.posterPath).length,
      needsReviewCount: all.filter((t) => t.verificationStatus === 'needs_review').length,
      unmatchedCount: all.filter((t) => t.verificationStatus === 'unmatched').length,
      missingArtworkCount: all.filter((t) => !t.images.posterPath || !t.images.backdropPath).length,
    };

    return res.json({ summary, items: needsAttention });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/image-verification/:slug/resolve', async (req, res, next) => {
  try {
    const slug = String(req.params.slug || '');
    if (!SLUG_REGEX.test(slug)) {
      return res.status(400).json({ error: 'Invalid title slug.' });
    }
    const parsed = ResolveVerificationSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid resolution payload.', issues: parsed.error.flatten() });
    }

    const current = await getTitleBySlug(slug, req.user!.idToken);
    if (!current) {
      return res.status(404).json({ error: 'Title not found.' });
    }

    if (parsed.data.action === 'rematch') {
      if (!parsed.data.tmdbId || !parsed.data.mediaType) {
        return res.status(400).json({ error: 'tmdbId and mediaType are required to rematch.' });
      }
      const updated = await changeTmdbMatchAtomic(
        slug,
        {
          tmdbId: parsed.data.tmdbId,
          mediaType: parsed.data.mediaType as MediaType,
          seasonNumber: parsed.data.seasonNumber ?? current.seasonNumber,
          overwriteManualFields: false,
        },
        req.user!
      );
      return res.json({ ok: true, title: updated });
    }

    const nextConfidence = Math.max(
      0,
      Math.min(
        100,
        Math.round(parsed.data.action === 'approve' ? Math.max(current.matchConfidence || 0, 90) : 100)
      )
    );
    const patch: Record<string, unknown> = {
      verificationStatus: 'verified',
      matchConfidence: nextConfidence,
    };
    if (parsed.data.images) {
      const normalizedImages = {
        posterPath: String(parsed.data.images.posterPath || '').slice(0, 500),
        backdropPath: String(parsed.data.images.backdropPath || '').slice(0, 500),
        logoPath: String(parsed.data.images.logoPath || '').slice(0, 500),
        streakBackdrops: (parsed.data.images.streakBackdrops || [])
          .map((p) => String(p || '').slice(0, 500))
          .filter(Boolean)
          .slice(0, 12),
        posterSource: parsed.data.images.posterSource,
        backdropSource: parsed.data.images.backdropSource,
        logoSource: parsed.data.images.logoSource,
      };
      patch.images = normalizedImages;
      const hasUpload =
        normalizedImages.posterSource === 'upload' ||
        normalizedImages.backdropSource === 'upload' ||
        normalizedImages.logoSource === 'upload';
      patch.dataSource = current.tmdbId ? (hasUpload ? 'mixed' : 'tmdb') : 'manual';
    }

    await fsCommit(
      [
        buildUpdateWrite(`titles/${slug}`, patch, ['updatedAt']),
        createAuditLogWrite({
          actorUid: req.user!.uid,
          actorEmail: req.user!.email,
          action: 'resolve_verification',
          targetId: slug,
          summary: `Resolved verification for "${current.title}" via ${parsed.data.action}`,
          diffSummary: JSON.stringify({ action: parsed.data.action }),
        }),
      ],
      req.user!.idToken
    );

    const updated = await getTitleBySlug(slug, req.user!.idToken);
    return res.json({ ok: true, title: updated });
  } catch (err) {
    if (err instanceof TmdbError) {
      return res.status(err.status).json({ error: err.message, code: err.code });
    }
    return next(err);
  }
});

// 5. Re-Plan All Users & Nightly Schedule Status

adminRouter.get('/replan-status', async (req, res, next) => {
  try {
    const jobs = await listReplanJobs(req.user!, 15);
    return res.json({
      scheduler: replanSchedulerState,
      jobs,
    });
  } catch (err) {
    return next(err);
  }
});

adminRouter.post('/replan-all', heavyJobLimiter, async (req, res, next) => {
  try {
    const parsed = ReplanAllSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Confirmation is required.', issues: parsed.error.flatten() });
    }
    const job = await replanAllUsers(req.user!, 'manual');
    replanSchedulerState.catalogDirtySince = null;
    return res.json({ ok: true, job });
  } catch (err) {
    return next(err);
  }
});

// 6. Immutable Audit Logs

adminRouter.get('/audit-logs', async (req, res, next) => {
  try {
    const limitCount = Number(req.query.limit) || 50;
    const logs = await listAuditLogs(req.user!, limitCount);
    return res.json({ count: logs.length, logs });
  } catch (err) {
    return next(err);
  }
});

// 7. System Flags, Dashboard Overview & Users Directory

const systemFlagsState: AdminSystemFlags = {
  tmdbAutoSyncEnabled: true,
  nightlyReplanEnabled: true,
  streakParticlesEnabled: true,
  spoilerBlurDefault: true,
  allowGuestMode: true,
  maintenanceBanner: '',
};

const SystemFlagsPatchSchema = z.object({
  tmdbAutoSyncEnabled: z.boolean().optional(),
  nightlyReplanEnabled: z.boolean().optional(),
  streakParticlesEnabled: z.boolean().optional(),
  spoilerBlurDefault: z.boolean().optional(),
  allowGuestMode: z.boolean().optional(),
  maintenanceBanner: z.string().trim().max(240).optional(),
});

adminRouter.get('/flags', (_req, res) => {
  return res.json({ flags: systemFlagsState });
});

adminRouter.patch('/flags', (req, res) => {
  const parsed = SystemFlagsPatchSchema.safeParse(req.body || {});
  if (!parsed.success) {
    return res.status(400).json({ error: 'Invalid flags payload.', issues: parsed.error.flatten() });
  }
  Object.assign(systemFlagsState, parsed.data);
  return res.json({ ok: true, flags: systemFlagsState });
});

adminRouter.get('/dashboard', async (req, res, next) => {
  try {
    const [allTitles, usersDocs, recentAuditLogs, recentReplanJobs] = await Promise.all([
      listTitles({ idToken: req.user!.idToken, includeDrafts: true }),
      fsRunQuery<Record<string, unknown>>(
        '',
        { from: [{ collectionId: 'users' }], limit: 500 },
        req.user!.idToken
      ).catch(() => []),
      listAuditLogs(req.user!, 10).catch(() => []),
      listReplanJobs(req.user!, 5).catch(() => []),
    ]);

    const sagaMap = new Map<string, { saga: string; count: number; verified: number }>();
    for (const t of allTitles) {
      const curr = sagaMap.get(t.saga) || { saga: t.saga, count: 0, verified: 0 };
      curr.count += 1;
      if (t.verificationStatus === 'verified' && t.images.posterPath) curr.verified += 1;
      sagaMap.set(t.saga, curr);
    }

    const summary: AdminDashboardSummary = {
      catalog: {
        total: allTitles.length,
        publicCount: allTitles.filter((t) => t.visibility === 'public').length,
        draftCount: allTitles.filter((t) => t.visibility === 'draft').length,
        verifiedCount: allTitles.filter((t) => t.verificationStatus === 'verified' && t.images.posterPath).length,
        needsReviewCount: allTitles.filter((t) => t.verificationStatus === 'needs_review').length,
        unmatchedCount: allTitles.filter((t) => t.verificationStatus === 'unmatched').length,
        missingArtworkCount: allTitles.filter((t) => !t.images.posterPath || !t.images.backdropPath).length,
        analysisPopulatedCount: allTitles.filter((t) => Boolean(t.manualAnalysis.trim() || t.postCreditNotes.trim())).length,
        totalRuntimeMinutes: allTitles.reduce((s, t) => s + (t.runtimeMinutes || 0), 0),
        sagas: Array.from(sagaMap.values()),
      },
      usersCount: usersDocs.length,
      recentAuditLogs,
      recentReplanJobs,
      flags: systemFlagsState,
    };

    return res.json(summary);
  } catch (err) {
    return next(err);
  }
});

adminRouter.get('/users', async (req, res, next) => {
  try {
    const usersDocs = await fsRunQuery<Record<string, unknown>>(
      '',
      { from: [{ collectionId: 'users' }], limit: 200 },
      req.user!.idToken
    );

    const rows: AdminUserSummary[] = await Promise.all(
      usersDocs.map(async (u) => {
        const uid = String(u.uid || u.id || '');
        const [progMap, plan] = await Promise.all([
          listUserProgress(uid, req.user!.idToken).catch(() => new Map()),
          fsGetDoc<BattlePlanRecord>(`users/${uid}/battle_plans/default`, req.user!.idToken).catch(() => null),
        ]);
        let watchedCount = 0;
        let watchingCount = 0;
        for (const p of progMap.values()) {
          if (p.status === 'watched') watchedCount += 1;
          else if (p.status === 'watching') watchingCount += 1;
        }
        return {
          uid,
          email: String(u.email || ''),
          displayName: String(u.displayName || 'Unnamed User'),
          role: u.role === 'admin' ? 'admin' : 'user',
          lastReplannedAt: String(u.lastReplannedAt || ''),
          createdAt: String(u.createdAt || ''),
          updatedAt: String(u.updatedAt || ''),
          watchedCount,
          watchingCount,
          dailyMinutesBudget: plan?.dailyMinutesBudget ?? null,
          estimatedFinishDate: plan?.estimatedFinishDate ?? null,
        };
      })
    );

    return res.json({ count: rows.length, users: rows });
  } catch (err) {
    return next(err);
  }
});
