import { Router } from 'express';
import type { AuthMeResponse, BattlePlanRecord, StreakEntry, UserProgress } from '../../shared/types.js';
import { resolveMediaUrl } from '../../shared/types.js';
import {
  computeTicketAwareStreak,
  normalizeTicketConfig,
  type TicketScheduleConfig,
} from '../../shared/ticketSchedule.js';
import { BattlePlanSettingsSchema, ProgressUpdateSchema, SLUG_REGEX } from '../../shared/validation.js';
import { createRateLimiter, optionalAuth, requireAuth } from '../auth.js';
import { computeBattlePlanSchedule } from '../battlePlan.js';
import {
  getTitleBySlug,
  listTitles,
  listUserProgress,
  toTitleDetailResponse,
  toTitleListItem,
} from '../catalogService.js';
import {
  buildCreateWrite,
  buildUpdateWrite,
  fsCommit,
  fsGetDoc,
  getFirebaseConfig,
  type FsWrite,
} from '../firestoreRest.js';
import { isTmdbConfigured } from '../tmdb.js';
import { isBlobConfigured, serveLocalUpload } from '../uploads.js';

export const publicRouter = Router();

const userMutationLimiter = createRateLimiter({
  windowMs: 60_000,
  maxRequests: 60,
  keyPrefix: 'user_mut',
});

publicRouter.get('/health', (_req, res) => {
  const cfg = getFirebaseConfig();
  res.json({
    ok: true,
    service: 'mcu-catalog-api',
    projectId: cfg.projectId,
    databaseId: cfg.firestoreDatabaseId,
    tmdbConfigured: isTmdbConfigured(),
    blobConfigured: isBlobConfigured(),
    timestamp: new Date().toISOString(),
  });
});

publicRouter.get('/auth/me', optionalAuth, (req, res) => {
  const cfg = getFirebaseConfig();
  const payload: AuthMeResponse = {
    authenticated: Boolean(req.user),
    uid: req.user?.uid ?? null,
    email: req.user?.email ?? null,
    emailVerified: Boolean(req.user?.emailVerified),
    displayName: req.user?.displayName ?? null,
    role: req.user?.role ?? null,
    isAdmin: Boolean(req.user?.isAdmin),
    serverConfig: {
      tmdbConfigured: isTmdbConfigured(),
      blobConfigured: isBlobConfigured(),
      projectId: cfg.projectId,
      databaseId: cfg.firestoreDatabaseId,
    },
  };
  res.json(payload);
});

publicRouter.get('/uploads/:filename', serveLocalUpload);

/**
 * GET /api/titles
 * Ordered catalog list with poster thumbnails and caller progress joined server-side.
 */
publicRouter.get('/titles', optionalAuth, async (req, res, next) => {
  try {
    const includeDrafts = req.query.includeDrafts === 'true' && Boolean(req.user?.isAdmin);
    const sagaFilter = typeof req.query.saga === 'string' ? req.query.saga.trim().toLowerCase() : '';
    const typeFilter = typeof req.query.type === 'string' ? req.query.type.trim().toLowerCase() : '';
    const searchQ = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    const titles = await listTitles({
      idToken: req.user?.idToken,
      includeDrafts,
    });

    const progressMap = req.user
      ? await listUserProgress(req.user.uid, req.user.idToken)
      : new Map<string, UserProgress>();

    let filtered = titles;
    if (sagaFilter) {
      filtered = filtered.filter((t) => t.saga.toLowerCase() === sagaFilter);
    }
    if (typeFilter) {
      filtered = filtered.filter((t) => t.type.toLowerCase() === typeFilter);
    }
    if (searchQ) {
      filtered = filtered.filter(
        (t) =>
          t.title.toLowerCase().includes(searchQ) ||
          t.slug.toLowerCase().includes(searchQ) ||
          t.saga.toLowerCase().includes(searchQ)
      );
    }

    const items = filtered.map((t) => toTitleListItem(t, progressMap.get(t.slug) || null));

    const totalRuntimeMinutes = items.reduce((sum, item) => sum + (item.runtimeMinutes || 0), 0);
    const watchedCount = items.filter((i) => i.progress?.status === 'watched').length;

    res.json({
      count: items.length,
      totalCatalogCount: titles.length,
      totalRuntimeMinutes,
      watchedCount,
      titles: items,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/titles/:slug
 * Full title details, cast, gallery, YouTube trailer, theme, and caller progress joined server-side.
 */
publicRouter.get('/titles/:slug', optionalAuth, async (req, res, next) => {
  try {
    const slug = String(req.params.slug || '');
    if (!SLUG_REGEX.test(slug)) {
      return res.status(400).json({ error: 'Invalid title slug format.' });
    }

    const title = await getTitleBySlug(slug, req.user?.idToken);
    if (!title || (title.visibility !== 'public' && !req.user?.isAdmin)) {
      return res.status(404).json({ error: 'Title not found.' });
    }

    let progress: UserProgress | null = null;
    if (req.user) {
      progress = await fsGetDoc<UserProgress>(
        `users/${req.user.uid}/progress/${slug}`,
        req.user.idToken
      );
    }

    return res.json(toTitleDetailResponse(title, progress));
  } catch (err) {
    return next(err);
  }
});

function parseQueryNum(val: unknown): number | undefined {
  if (typeof val !== 'string' || !val.trim()) return undefined;
  const n = Number(val);
  return Number.isFinite(n) ? n : undefined;
}

function resolveTicketConfigForRequest(
  query: Record<string, unknown>,
  savedPlan: BattlePlanRecord | null
): { config: TicketScheduleConfig; theaterName: string; hasSavedTicket: boolean } {
  const hasSavedTicket = Boolean(savedPlan?.ticketDate);
  const qDate = typeof query.ticketDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(query.ticketDate)
    ? query.ticketDate
    : undefined;
  const qTime = typeof query.ticketTime === 'string' && /^\d{2}:\d{2}$/.test(query.ticketTime)
    ? query.ticketTime
    : undefined;
  const qTz = typeof query.timezone === 'string' && query.timezone.trim().length > 0 && query.timezone.length <= 64
    ? query.timezone.trim()
    : undefined;
  const qBuffer = parseQueryNum(query.bufferHours);
  const qWeekday = parseQueryNum(query.weekdayBudgetHours);
  const qWeekend = parseQueryNum(query.weekendBudgetHours);

  // Saved Firestore plan takes priority for authenticated users; query params serve guest mode or pre-save users
  const config = normalizeTicketConfig({
    ticketDate: hasSavedTicket ? savedPlan?.ticketDate : (qDate ?? savedPlan?.ticketDate),
    ticketTime: hasSavedTicket ? savedPlan?.ticketTime : (qTime ?? savedPlan?.ticketTime),
    timezone: hasSavedTicket ? savedPlan?.timezone : (qTz ?? savedPlan?.timezone),
    bufferHours:
      hasSavedTicket && typeof savedPlan?.bufferHours === 'number'
        ? savedPlan.bufferHours
        : (qBuffer ?? savedPlan?.bufferHours),
    weekdayBudgetHours:
      hasSavedTicket && typeof savedPlan?.weekdayBudgetHours === 'number'
        ? savedPlan.weekdayBudgetHours
        : (qWeekday ?? savedPlan?.weekdayBudgetHours),
    weekendBudgetHours:
      hasSavedTicket && typeof savedPlan?.weekendBudgetHours === 'number'
        ? savedPlan.weekendBudgetHours
        : (qWeekend ?? savedPlan?.weekendBudgetHours),
    preferredDays: savedPlan?.preferredDays,
    dailyMinutesBudget: savedPlan?.dailyMinutesBudget,
  });

  const theaterName =
    (hasSavedTicket && savedPlan?.theaterName) ||
    (typeof query.theaterName === 'string' ? query.theaterName.slice(0, 120) : '') ||
    savedPlan?.theaterName ||
    'AMC Lincoln Square IMAX';

  return { config, theaterName, hasSavedTicket };
}

/**
 * GET /api/streak
 * Returns Streak page rotation backdrops, DB title themes, and ticket-adjusted streak metrics.
 */
publicRouter.get('/streak', optionalAuth, async (req, res, next) => {
  try {
    const titles = await listTitles({ idToken: req.user?.idToken, includeDrafts: false });
    const progressMap = req.user
      ? await listUserProgress(req.user.uid, req.user.idToken)
      : new Map<string, UserProgress>();

    let savedPlan: BattlePlanRecord | null = null;
    if (req.user) {
      savedPlan = await fsGetDoc<BattlePlanRecord>(
        `users/${req.user.uid}/battle_plans/default`,
        req.user.idToken
      );
    }

    const { config: ticketConfig, theaterName } = resolveTicketConfigForRequest(
      req.query as Record<string, unknown>,
      savedPlan
    );

    const entries: StreakEntry[] = titles.map((t) => {
      const rotationRaw =
        t.images.streakBackdrops.length > 0
          ? t.images.streakBackdrops
          : t.images.backdropPath
            ? [t.images.backdropPath]
            : [];
      const rotationBackdrops = rotationRaw
        .map((p) => resolveMediaUrl(p, 'w1280'))
        .filter((u): u is string => Boolean(u));

      return {
        slug: t.slug,
        order: t.order,
        title: t.title,
        saga: t.saga,
        type: t.type,
        releaseYear: t.releaseYear,
        runtimeMinutes: t.runtimeMinutes,
        episodeCount: t.episodeCount,
        ottUrl: t.ottUrl,
        theme: t.theme,
        posterUrl: resolveMediaUrl(t.images.posterPath, 'w780'),
        rotationBackdrops,
        logoUrl: resolveMediaUrl(t.images.logoPath, 'w342'),
        progressStatus: progressMap.get(t.slug)?.status || 'unwatched',
      };
    });

    const watchedCount = entries.filter((e) => e.progressStatus === 'watched').length;
    const watchingEntry = entries.find((e) => e.progressStatus === 'watching');
    const nextUp = watchingEntry || entries.find((e) => e.progressStatus !== 'watched') || entries[0] || null;

    const streak = computeTicketAwareStreak({
      titles,
      progressBySlug: progressMap,
      config: ticketConfig,
    });

    res.json({
      watchedCount,
      totalCount: entries.length,
      currentStreak: streak.currentStreak,
      longestStreak: streak.longestStreak,
      watchedTodayCount: streak.watchedTodayCount,
      watchedTodayMinutes: streak.watchedTodayMinutes,
      todayTargetCount: streak.todayTargetCount,
      todayTargetMinutes: streak.todayTargetMinutes,
      todayRemainingCount: streak.todayRemainingCount,
      todayGoalDone: streak.todayGoalDone,
      todaySlateSlugs: streak.todaySlateSlugs,
      requiredStreakDays: streak.requiredStreakDays,
      daysUntilTicket: streak.daysUntilTicket,
      hoursUntilDeadline: streak.hoursUntilDeadline,
      cutoffLabel: streak.cutoffLabel,
      msLeftTodayCutoff: streak.msLeftTodayCutoff,
      paceStatus: streak.paceStatus,
      paceLabel: streak.paceLabel,
      streakStatusMessage: streak.streakStatusMessage,
      autoAdjusted: streak.autoAdjusted,
      neededPerDayMinutes: streak.neededPerDayMinutes,
      neededTitlesPerDay: streak.neededTitlesPerDay,
      ticketConfig: {
        ...ticketConfig,
        theaterName,
      },
      activeTitle: nextUp,
      entries,
    });
  } catch (err) {
    next(err);
  }
});

/**
 * GET /api/battle-plan
 * Returns the caller's live marathon schedule automatically adjusted to ticket date & time.
 */
publicRouter.get('/battle-plan', optionalAuth, async (req, res, next) => {
  try {
    const titles = await listTitles({ idToken: req.user?.idToken, includeDrafts: false });
    const progressMap = req.user
      ? await listUserProgress(req.user.uid, req.user.idToken)
      : new Map<string, UserProgress>();

    let savedPlan: BattlePlanRecord | null = null;
    if (req.user) {
      savedPlan = await fsGetDoc<BattlePlanRecord>(
        `users/${req.user.uid}/battle_plans/default`,
        req.user.idToken
      );
    }

    const { config: ticketConfig, theaterName, hasSavedTicket } = resolveTicketConfigForRequest(
      req.query as Record<string, unknown>,
      savedPlan
    );

    const dailyMinutesBudget =
      savedPlan?.dailyMinutesBudget || ticketConfig.dailyMinutesBudget || 180;
    const startDate = savedPlan?.startDate || new Date().toISOString().slice(0, 10);
    const preferredDays = ticketConfig.preferredDays;

    const computed = computeBattlePlanSchedule({
      titles,
      progressBySlug: progressMap,
      dailyMinutesBudget,
      startDate,
      preferredDays,
      ticketDate: ticketConfig.ticketDate,
      ticketTime: ticketConfig.ticketTime,
      timezone: ticketConfig.timezone,
      bufferHours: ticketConfig.bufferHours,
      weekdayBudgetHours: ticketConfig.weekdayBudgetHours,
      weekendBudgetHours: ticketConfig.weekendBudgetHours,
    });

    res.json({
      authenticated: Boolean(req.user),
      hasSavedPlan: hasSavedTicket,
      dailyMinutesBudget,
      startDate,
      preferredDays,
      ticketDate: ticketConfig.ticketDate,
      ticketTime: ticketConfig.ticketTime,
      timezone: ticketConfig.timezone,
      bufferHours: ticketConfig.bufferHours,
      weekdayBudgetHours: ticketConfig.weekdayBudgetHours,
      weekendBudgetHours: ticketConfig.weekendBudgetHours,
      theaterName,
      ...computed,
      lastReplannedAt: savedPlan?.lastReplannedAt || new Date().toISOString(),
      isStaleComparedToSaved: Boolean(savedPlan && savedPlan.catalogVersion !== computed.catalogVersion),
    });
  } catch (err) {
    next(err);
  }
});

/**
 * PUT /api/user/progress/:slug
 * Updates authenticated user's watch progress for a title.
 */
publicRouter.put('/user/progress/:slug', requireAuth, userMutationLimiter, async (req, res, next) => {
  try {
    const slug = String(req.params.slug || '');
    if (!SLUG_REGEX.test(slug)) {
      return res.status(400).json({ error: 'Invalid title slug.' });
    }
    const parsed = ProgressUpdateSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid progress payload.', issues: parsed.error.flatten() });
    }

    const user = req.user!;
    const title = await getTitleBySlug(slug, user.idToken);
    if (!title) {
      return res.status(404).json({ error: 'Title does not exist.' });
    }

    const writes: FsWrite[] = [];
    const existingProfile = await fsGetDoc(`users/${user.uid}`, user.idToken);
    if (!existingProfile) {
      writes.push(
        buildCreateWrite(
          `users/${user.uid}`,
          {
            uid: user.uid,
            email: user.email.slice(0, 254),
            displayName: user.displayName.slice(0, 120),
            role: 'user',
            lastReplannedAt: new Date().toISOString(),
          },
          ['createdAt', 'updatedAt']
        )
      );
    }

    const existingProg = await fsGetDoc(`users/${user.uid}/progress/${slug}`, user.idToken);
    const watchedMinutes =
      parsed.data.status === 'watched' && parsed.data.watchedMinutes === 0
        ? title.runtimeMinutes
        : parsed.data.watchedMinutes;

    if (existingProg) {
      writes.push(
        buildUpdateWrite(
          `users/${user.uid}/progress/${slug}`,
          {
            status: parsed.data.status,
            watchedMinutes,
            completedEpisodes: parsed.data.completedEpisodes,
            rating: parsed.data.rating,
          },
          ['updatedAt']
        )
      );
    } else {
      writes.push(
        buildCreateWrite(
          `users/${user.uid}/progress/${slug}`,
          {
            userId: user.uid,
            titleId: slug,
            status: parsed.data.status,
            watchedMinutes,
            completedEpisodes: parsed.data.completedEpisodes,
            rating: parsed.data.rating,
          },
          ['createdAt', 'updatedAt']
        )
      );
    }

    await fsCommit(writes, user.idToken);
    const saved = await fsGetDoc<UserProgress>(`users/${user.uid}/progress/${slug}`, user.idToken);
    return res.json({ ok: true, progress: saved });
  } catch (err) {
    return next(err);
  }
});

/**
 * PUT /api/user/battle-plan/settings
 * Persists authenticated user's Battle Plan configuration and freshly computed schedule.
 */
publicRouter.put('/user/battle-plan/settings', requireAuth, userMutationLimiter, async (req, res, next) => {
  try {
    const parsed = BattlePlanSettingsSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Invalid Battle Plan settings.', issues: parsed.error.flatten() });
    }

    const user = req.user!;
    const titles = await listTitles({ idToken: user.idToken, includeDrafts: false });
    const progressMap = await listUserProgress(user.uid, user.idToken);
    const existingPlan = await fsGetDoc<BattlePlanRecord>(
      `users/${user.uid}/battle_plans/default`,
      user.idToken
    );

    const normalizedTicket = normalizeTicketConfig({
      ticketDate: parsed.data.ticketDate ?? existingPlan?.ticketDate,
      ticketTime: parsed.data.ticketTime ?? existingPlan?.ticketTime,
      timezone: parsed.data.timezone ?? existingPlan?.timezone,
      bufferHours: parsed.data.bufferHours ?? existingPlan?.bufferHours,
      weekdayBudgetHours: parsed.data.weekdayBudgetHours ?? existingPlan?.weekdayBudgetHours,
      weekendBudgetHours: parsed.data.weekendBudgetHours ?? existingPlan?.weekendBudgetHours,
      preferredDays: parsed.data.preferredDays,
      dailyMinutesBudget: parsed.data.dailyMinutesBudget,
    });
    const theaterName = (
      parsed.data.theaterName ??
      existingPlan?.theaterName ??
      'AMC Lincoln Square IMAX'
    ).slice(0, 120);

    const computed = computeBattlePlanSchedule({
      titles,
      progressBySlug: progressMap,
      dailyMinutesBudget: parsed.data.dailyMinutesBudget,
      startDate: parsed.data.startDate,
      preferredDays: normalizedTicket.preferredDays,
      ticketDate: normalizedTicket.ticketDate,
      ticketTime: normalizedTicket.ticketTime,
      timezone: normalizedTicket.timezone,
      bufferHours: normalizedTicket.bufferHours,
      weekdayBudgetHours: normalizedTicket.weekdayBudgetHours,
      weekendBudgetHours: normalizedTicket.weekendBudgetHours,
    });

    const nowIso = new Date().toISOString();
    const writes: FsWrite[] = [];

    const existingProfile = await fsGetDoc(`users/${user.uid}`, user.idToken);
    if (!existingProfile) {
      writes.push(
        buildCreateWrite(
          `users/${user.uid}`,
          {
            uid: user.uid,
            email: user.email.slice(0, 254),
            displayName: user.displayName.slice(0, 120),
            role: 'user',
            lastReplannedAt: nowIso,
          },
          ['createdAt', 'updatedAt']
        )
      );
    }

    const planFields = {
      dailyMinutesBudget: parsed.data.dailyMinutesBudget,
      startDate: parsed.data.startDate,
      preferredDays: normalizedTicket.preferredDays,
      ticketDate: normalizedTicket.ticketDate,
      ticketTime: normalizedTicket.ticketTime,
      timezone: normalizedTicket.timezone,
      bufferHours: normalizedTicket.bufferHours,
      weekdayBudgetHours: normalizedTicket.weekdayBudgetHours,
      weekendBudgetHours: normalizedTicket.weekendBudgetHours,
      theaterName,
      scheduleItems: computed.scheduleItems,
      totalRemainingMinutes: computed.totalRemainingMinutes,
      estimatedFinishDate: computed.estimatedFinishDate,
      catalogVersion: computed.catalogVersion,
      lastReplannedAt: nowIso,
    };

    if (existingPlan) {
      writes.push(buildUpdateWrite(`users/${user.uid}/battle_plans/default`, planFields, ['updatedAt']));
    } else {
      writes.push(
        buildCreateWrite(
          `users/${user.uid}/battle_plans/default`,
          { userId: user.uid, ...planFields },
          ['createdAt', 'updatedAt']
        )
      );
    }

    await fsCommit(writes, user.idToken);
    const saved = await fsGetDoc<BattlePlanRecord>(`users/${user.uid}/battle_plans/default`, user.idToken);
    return res.json({ ok: true, battlePlan: saved, computed });
  } catch (err) {
    return next(err);
  }
});

/**
 * POST /api/user/progress/bulk
 * Marks multiple slugs with a chosen status (used by Onboarding saga selection).
 */
publicRouter.post('/user/progress/bulk', requireAuth, userMutationLimiter, async (req, res, next) => {
  try {
    const rawSlugs: unknown[] = Array.isArray(req.body?.slugs) ? req.body.slugs : [];
    const status = req.body?.status === 'watched' || req.body?.status === 'watching' || req.body?.status === 'unwatched'
      ? req.body.status
      : 'watched';
    const slugs: string[] = Array.from(
      new Set(rawSlugs.filter((s): s is string => typeof s === 'string' && SLUG_REGEX.test(s)))
    ).slice(0, 120);

    if (slugs.length === 0) {
      return res.json({ ok: true, updatedCount: 0 });
    }

    const user = req.user!;
    const allTitles = await listTitles({ idToken: user.idToken, includeDrafts: false });
    const titleMap = new Map(allTitles.map((t) => [t.slug, t]));
    const existingProgMap = await listUserProgress(user.uid, user.idToken);

    const writes: FsWrite[] = [];
    const existingProfile = await fsGetDoc(`users/${user.uid}`, user.idToken);
    if (!existingProfile) {
      writes.push(
        buildCreateWrite(
          `users/${user.uid}`,
          {
            uid: user.uid,
            email: user.email.slice(0, 254),
            displayName: user.displayName.slice(0, 120),
            role: 'user',
            lastReplannedAt: new Date().toISOString(),
          },
          ['createdAt', 'updatedAt']
        )
      );
    }

    let updatedCount = 0;
    for (const slug of slugs) {
      const title = titleMap.get(slug);
      if (!title) continue;
      const watchedMinutes = status === 'watched' ? title.runtimeMinutes : 0;
      const completedEpisodes = status === 'watched' ? (title.episodeCount || 0) : 0;
      if (existingProgMap.has(slug)) {
        writes.push(
          buildUpdateWrite(
            `users/${user.uid}/progress/${slug}`,
            {
              status,
              watchedMinutes,
              completedEpisodes,
              rating: existingProgMap.get(slug)?.rating || 0,
            },
            ['updatedAt']
          )
        );
      } else {
        writes.push(
          buildCreateWrite(
            `users/${user.uid}/progress/${slug}`,
            {
              userId: user.uid,
              titleId: slug,
              status,
              watchedMinutes,
              completedEpisodes,
              rating: 0,
            },
            ['createdAt', 'updatedAt']
          )
        );
      }
      updatedCount += 1;
    }

    if (writes.length > 0) {
      await fsCommit(writes, user.idToken);
    }

    return res.json({ ok: true, updatedCount });
  } catch (err) {
    return next(err);
  }
});
