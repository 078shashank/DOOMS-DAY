import crypto from 'crypto';
import type {
  AuditLogEntry,
  BattlePlanRecord,
  BulkSyncReport,
  DetailsSnapshot,
  ReplanJobRecord,
  ResyncDiffField,
  ResyncDiffResponse,
  TitleDetailResponse,
  TitleImages,
  TitleListItem,
  TitleRecord,
  TmdbPreviewPayload,
  UserProgress,
} from '../shared/types.js';
import { resolveMediaUrl } from '../shared/types.js';
import { resolveDirectOttUrl } from '../shared/ottLinks.js';
import type { z } from 'zod';
import {
  CreateTitleSchema,
  UpdateTitleSchema,
  slugifyTitle,
} from '../shared/validation.js';
import {
  buildCreateWrite,
  buildDeleteWrite,
  buildUpdateWrite,
  FirestoreRestError,
  fsCommit,
  fsCommitChunked,
  fsGetDoc,
  fsRunQuery,
  type FsWrite,
} from './firestoreRest.js';
import {
  computeBattlePlanSchedule,
  createAuditLogWrite,
  markCatalogMutated,
} from './battlePlan.js';
import { MCU_SEED_18 } from './seedCatalog.js';
import {
  computeMatchConfidence,
  fetchTmdbPreview,
  searchTmdb,
} from './tmdb.js';
import type { VerifiedUser } from './auth.js';

const DEFAULT_SNAPSHOT: DetailsSnapshot = {
  cast: [],
  directors: [],
  creators: [],
  availablePosters: [],
  availableBackdrops: [],
  availableLogos: [],
  episodesSummary: [],
};

const DEFAULT_IMAGES: TitleImages = {
  posterPath: '',
  backdropPath: '',
  logoPath: '',
  streakBackdrops: [],
  posterSource: 'none',
  backdropSource: 'none',
  logoSource: 'none',
};

export function normalizeTitleRecord(raw: Record<string, unknown> & { id: string }): TitleRecord {
  const imagesRaw = (raw.images || {}) as Partial<TitleImages>;
  const themeRaw = (raw.theme || {}) as Partial<TitleRecord['theme']>;
  const snapRaw = (raw.detailsSnapshot || {}) as Partial<DetailsSnapshot>;

  return {
    id: raw.id,
    slug: String(raw.slug || raw.id),
    order: typeof raw.order === 'number' ? raw.order : 1,
    title: String(raw.title || ''),
    originalTitle: String(raw.originalTitle || raw.title || ''),
    releaseYear: typeof raw.releaseYear === 'number' ? raw.releaseYear : 2008,
    releaseDate: String(raw.releaseDate || ''),
    saga: String(raw.saga || 'Infinity Saga'),
    type: (raw.type as TitleRecord['type']) || 'movie',
    mediaType: (raw.mediaType as TitleRecord['mediaType']) || 'movie',
    visibility: (raw.visibility as TitleRecord['visibility']) || 'public',
    runtimeMinutes: typeof raw.runtimeMinutes === 'number' ? raw.runtimeMinutes : 0,
    overview: String(raw.overview || ''),
    tagline: String(raw.tagline || ''),
    genres: Array.isArray(raw.genres) ? (raw.genres as string[]) : [],
    status: String(raw.status || 'Released'),
    ageRating: String(raw.ageRating || ''),
    studio: String(raw.studio || 'Marvel Studios'),
    ottUrl: resolveDirectOttUrl(
      String(raw.slug || raw.id || ''),
      String(raw.title || ''),
      String(raw.ottUrl || '')
    ),
    trailerKey: String(raw.trailerKey || ''),
    postCreditNotes: String(raw.postCreditNotes || ''),
    manualAnalysis: String(raw.manualAnalysis || ''),
    images: {
      posterPath: String(imagesRaw.posterPath || ''),
      backdropPath: String(imagesRaw.backdropPath || ''),
      logoPath: String(imagesRaw.logoPath || ''),
      streakBackdrops: Array.isArray(imagesRaw.streakBackdrops) ? (imagesRaw.streakBackdrops as string[]) : [],
      posterSource: (imagesRaw.posterSource as TitleImages['posterSource']) || 'none',
      backdropSource: (imagesRaw.backdropSource as TitleImages['backdropSource']) || 'none',
      logoSource: (imagesRaw.logoSource as TitleImages['logoSource']) || 'none',
    },
    theme: {
      primaryAccent: String(themeRaw.primaryAccent || '#C8102E'),
      secondaryAccent: String(themeRaw.secondaryAccent || '#D4AF37'),
      particleStyle: String(themeRaw.particleStyle || 'embers'),
      emblem: String(themeRaw.emblem || 'shield'),
    },
    detailsSnapshot: {
      cast: Array.isArray(snapRaw.cast) ? snapRaw.cast : [],
      directors: Array.isArray(snapRaw.directors) ? snapRaw.directors : [],
      creators: Array.isArray(snapRaw.creators) ? snapRaw.creators : [],
      availablePosters: Array.isArray(snapRaw.availablePosters) ? snapRaw.availablePosters : [],
      availableBackdrops: Array.isArray(snapRaw.availableBackdrops) ? snapRaw.availableBackdrops : [],
      availableLogos: Array.isArray(snapRaw.availableLogos) ? snapRaw.availableLogos : [],
      episodesSummary: Array.isArray(snapRaw.episodesSummary) ? snapRaw.episodesSummary : [],
    },
    tmdbId: typeof raw.tmdbId === 'number' ? raw.tmdbId : null,
    seasonNumber: typeof raw.seasonNumber === 'number' ? raw.seasonNumber : null,
    episodeCount: typeof raw.episodeCount === 'number' ? raw.episodeCount : null,
    episodeRuntimes: Array.isArray(raw.episodeRuntimes) ? (raw.episodeRuntimes as number[]) : [],
    dataSource: (raw.dataSource as TitleRecord['dataSource']) || 'manual',
    syncedAt: typeof raw.syncedAt === 'string' ? raw.syncedAt : null,
    locked: Boolean(raw.locked),
    manualOverrides: Array.isArray(raw.manualOverrides) ? (raw.manualOverrides as string[]) : [],
    verificationStatus: (raw.verificationStatus as TitleRecord['verificationStatus']) || 'unmatched',
    matchConfidence: typeof raw.matchConfidence === 'number' ? raw.matchConfidence : 0,
    createdAt: String(raw.createdAt || ''),
    updatedAt: String(raw.updatedAt || ''),
  };
}

export async function listTitles(options: {
  idToken?: string;
  includeDrafts?: boolean;
}): Promise<TitleRecord[]> {
  const structuredQuery: Record<string, unknown> = {
    from: [{ collectionId: 'titles' }],
    limit: 500,
  };

  if (!options.includeDrafts) {
    structuredQuery.where = {
      fieldFilter: {
        field: { fieldPath: 'visibility' },
        op: 'EQUAL',
        value: { stringValue: 'public' },
      },
    };
  }

  const docs = await fsRunQuery<Record<string, unknown>>('', structuredQuery, options.idToken);
  return docs.map(normalizeTitleRecord).sort((a, b) => a.order - b.order);
}

export async function getTitleBySlug(
  slug: string,
  idToken?: string
): Promise<TitleRecord | null> {
  const doc = await fsGetDoc<Record<string, unknown>>(`titles/${slug}`, idToken);
  if (!doc) return null;
  return normalizeTitleRecord(doc);
}

export async function listUserProgress(
  userId: string,
  idToken: string
): Promise<Map<string, UserProgress>> {
  const docs = await fsRunQuery<UserProgress>(
    `users/${userId}`,
    {
      from: [{ collectionId: 'progress' }],
      where: {
        fieldFilter: {
          field: { fieldPath: 'userId' },
          op: 'EQUAL',
          value: { stringValue: userId },
        },
      },
      limit: 500,
    },
    idToken
  );
  const map = new Map<string, UserProgress>();
  for (const d of docs) {
    map.set(d.titleId || d.id, d);
  }
  return map;
}

export function toTitleListItem(
  t: TitleRecord,
  progress: UserProgress | null
): TitleListItem {
  return {
    id: t.id,
    slug: t.slug,
    order: t.order,
    title: t.title,
    originalTitle: t.originalTitle,
    releaseYear: t.releaseYear,
    releaseDate: t.releaseDate,
    saga: t.saga,
    type: t.type,
    mediaType: t.mediaType,
    visibility: t.visibility,
    runtimeMinutes: t.runtimeMinutes,
    episodeCount: t.episodeCount,
    seasonNumber: t.seasonNumber,
    genres: t.genres,
    ageRating: t.ageRating,
    ottUrl: t.ottUrl,
    trailerKey: t.trailerKey,
    posterThumbnailUrl: resolveMediaUrl(t.images.posterPath, 'w342'),
    backdropUrl: resolveMediaUrl(t.images.backdropPath, 'w780'),
    logoUrl: resolveMediaUrl(t.images.logoPath, 'w342'),
    images: t.images,
    theme: t.theme,
    tmdbId: t.tmdbId,
    dataSource: t.dataSource,
    syncedAt: t.syncedAt,
    locked: t.locked,
    verificationStatus: t.verificationStatus,
    matchConfidence: t.matchConfidence,
    progress,
  };
}

export function toTitleDetailResponse(
  t: TitleRecord,
  progress: UserProgress | null
): TitleDetailResponse {
  return {
    ...t,
    resolvedImages: {
      poster: {
        w342: resolveMediaUrl(t.images.posterPath, 'w342'),
        w780: resolveMediaUrl(t.images.posterPath, 'w780'),
        original: resolveMediaUrl(t.images.posterPath, 'original'),
      },
      backdrop: {
        w780: resolveMediaUrl(t.images.backdropPath, 'w780'),
        w1280: resolveMediaUrl(t.images.backdropPath, 'w1280'),
        original: resolveMediaUrl(t.images.backdropPath, 'original'),
      },
      logo: {
        w342: resolveMediaUrl(t.images.logoPath, 'w342'),
        original: resolveMediaUrl(t.images.logoPath, 'original'),
      },
      streakBackdrops: t.images.streakBackdrops
        .map((p) => resolveMediaUrl(p, 'w1280'))
        .filter((u): u is string => Boolean(u)),
    },
    progress,
  };
}

function deriveDataSource(
  requested: 'tmdb' | 'manual' | 'mixed',
  tmdbId: number | null,
  images: TitleImages
): 'tmdb' | 'manual' | 'mixed' {
  const hasUploads =
    images.posterSource === 'upload' ||
    images.backdropSource === 'upload' ||
    images.logoSource === 'upload';
  if (!tmdbId) return 'manual';
  if (hasUploads || requested === 'mixed') return 'mixed';
  return 'tmdb';
}

function clampUtf8(raw: unknown, maxBytes: number): string {
  const str = String(raw ?? '');
  if (Buffer.byteLength(str, 'utf8') <= maxBytes) return str;
  let out = str.slice(0, maxBytes);
  while (out.length > 0 && Buffer.byteLength(out, 'utf8') > maxBytes) {
    out = out.slice(0, -1);
  }
  return out;
}

function sanitizeTitleImages(raw: Partial<TitleImages> | undefined): TitleImages {
  const posterPath = clampUtf8(String(raw?.posterPath || '').trim(), 500);
  const backdropPath = clampUtf8(String(raw?.backdropPath || '').trim(), 500);
  const logoPath = clampUtf8(String(raw?.logoPath || '').trim(), 500);
  const streakBackdrops = Array.isArray(raw?.streakBackdrops)
    ? raw.streakBackdrops
        .map((p) => clampUtf8(String(p || '').trim(), 500))
        .filter(Boolean)
        .slice(0, 12)
    : [];

  const inferSource = (pathVal: string, requested?: TitleImages['posterSource']): TitleImages['posterSource'] => {
    if (!pathVal) return 'none';
    if (requested === 'tmdb' || requested === 'upload') return requested;
    return pathVal.startsWith('/api/uploads/') || pathVal.startsWith('https://') ? 'upload' : 'tmdb';
  };

  return {
    posterPath,
    backdropPath,
    logoPath,
    streakBackdrops,
    posterSource: inferSource(posterPath, raw?.posterSource),
    backdropSource: inferSource(backdropPath, raw?.backdropSource),
    logoSource: inferSource(logoPath, raw?.logoSource),
  };
}

function sanitizeTitleTheme(raw: Partial<TitleRecord['theme']> | undefined): TitleRecord['theme'] {
  return {
    primaryAccent: clampUtf8(String(raw?.primaryAccent || '#C8102E').trim(), 32) || '#C8102E',
    secondaryAccent: clampUtf8(String(raw?.secondaryAccent || '#D4AF37').trim(), 32) || '#D4AF37',
    particleStyle: clampUtf8(String(raw?.particleStyle || 'embers').trim(), 64) || 'embers',
    emblem: clampUtf8(String(raw?.emblem || 'shield').trim(), 64) || 'shield',
  };
}

function buildTitleDocumentPayload(
  slug: string,
  order: number,
  input: z.infer<typeof CreateTitleSchema>
): Record<string, unknown> {
  const rawTmdbId = input.tmdbId ?? null;
  const tmdbId =
    rawTmdbId !== null && Number.isFinite(Number(rawTmdbId)) && Number(rawTmdbId) >= 1
      ? Math.max(1, Math.min(999999999, Math.round(Number(rawTmdbId))))
      : null;

  const images = sanitizeTitleImages({ ...DEFAULT_IMAGES, ...input.images });
  const theme = sanitizeTitleTheme(input.theme);
  const dataSource = deriveDataSource(input.dataSource, tmdbId, images);
  const verificationStatus =
    input.verificationStatus ||
    (tmdbId || images.posterPath ? 'verified' : 'unmatched');

  const safeOrder = Math.max(1, Math.min(10000, Math.round(Number(order) || 1)));
  const safeYear = Math.max(1900, Math.min(2100, Math.round(Number(input.releaseYear) || new Date().getFullYear())));
  const safeRuntime = Math.max(0, Math.min(100000, Math.round(Number(input.runtimeMinutes) || 0)));
  const safeSeasonNumber =
    input.seasonNumber !== null && input.seasonNumber !== undefined && Number.isFinite(Number(input.seasonNumber))
      ? Math.max(0, Math.min(100, Math.round(Number(input.seasonNumber))))
      : null;
  const safeEpisodeCount =
    input.episodeCount !== null && input.episodeCount !== undefined && Number.isFinite(Number(input.episodeCount))
      ? Math.max(0, Math.min(500, Math.round(Number(input.episodeCount))))
      : null;
  const safeEpisodeRuntimes = Array.isArray(input.episodeRuntimes)
    ? input.episodeRuntimes
        .slice(0, 100)
        .map((r) => Math.max(0, Math.min(1000, Math.round(Number(r) || 0))))
    : [];
  const safeGenres = Array.isArray(input.genres)
    ? input.genres
        .map((g) => clampUtf8(String(g || '').trim(), 120))
        .filter(Boolean)
        .slice(0, 12)
    : [];
  const safeManualOverrides = Array.isArray(input.manualOverrides)
    ? input.manualOverrides
        .map((m) => clampUtf8(String(m || '').trim(), 120))
        .filter(Boolean)
        .slice(0, 30)
    : [];
  const safeTitle = clampUtf8(String(input.title || '').trim(), 200) || 'Untitled';
  const safeOriginalTitle = clampUtf8(String(input.originalTitle || '').trim() || safeTitle, 200);
  const safeConfidence =
    typeof input.matchConfidence === 'number' && Number.isFinite(input.matchConfidence)
      ? Math.max(0, Math.min(100, Math.round(input.matchConfidence)))
      : tmdbId
        ? 100
        : 0;

  return {
    slug,
    order: safeOrder,
    title: safeTitle,
    originalTitle: safeOriginalTitle,
    releaseYear: safeYear,
    releaseDate: clampUtf8(String(input.releaseDate || `${safeYear}-01-01`).trim(), 32),
    saga: clampUtf8(String(input.saga || 'Multiverse Saga').trim(), 100) || 'Multiverse Saga',
    type: input.type,
    mediaType: input.mediaType,
    visibility: input.visibility,
    runtimeMinutes: safeRuntime,
    overview: clampUtf8(input.overview || '', 4000),
    tagline: clampUtf8(input.tagline || '', 400),
    genres: safeGenres,
    status: clampUtf8(String(input.status || 'Released').trim(), 64) || 'Released',
    ageRating: clampUtf8(String(input.ageRating || '').trim(), 32),
    studio: clampUtf8(String(input.studio || 'Marvel Studios').trim(), 200) || 'Marvel Studios',
    ottUrl: clampUtf8(String(input.ottUrl || '').trim(), 500),
    trailerKey: clampUtf8(String(input.trailerKey || '').trim(), 64),
    postCreditNotes: clampUtf8(input.postCreditNotes || '', 2000),
    manualAnalysis: clampUtf8(input.manualAnalysis || '', 6000),
    images,
    theme,
    detailsSnapshot: { ...DEFAULT_SNAPSHOT, ...input.detailsSnapshot },
    tmdbId,
    seasonNumber: safeSeasonNumber,
    episodeCount: safeEpisodeCount,
    episodeRuntimes: safeEpisodeRuntimes,
    dataSource,
    syncedAt: tmdbId ? new Date().toISOString().slice(0, 40) : null,
    locked: Boolean(input.locked),
    manualOverrides: safeManualOverrides,
    verificationStatus,
    matchConfidence: safeConfidence,
  };
}

const TITLE_ALLOWED_KEYS = new Set([
  'slug', 'order', 'title', 'originalTitle', 'releaseYear', 'releaseDate',
  'saga', 'type', 'mediaType', 'visibility', 'runtimeMinutes', 'overview',
  'tagline', 'genres', 'status', 'ageRating', 'studio', 'ottUrl',
  'trailerKey', 'postCreditNotes', 'manualAnalysis', 'images', 'theme',
  'detailsSnapshot', 'tmdbId', 'seasonNumber', 'episodeCount', 'episodeRuntimes',
  'dataSource', 'syncedAt', 'locked', 'manualOverrides',
  'verificationStatus', 'matchConfidence',
]);

function checkLocalTitleRulePredicates(
  slug: string,
  payload: Record<string, unknown>
): string[] {
  const failed: string[] = [];
  for (const k of Object.keys(payload)) {
    if (!TITLE_ALLOWED_KEYS.has(k)) failed.push(`extraKey(${k})`);
  }
  if (typeof slug !== 'string' || slug.length < 1 || slug.length > 120 || !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
    failed.push(`slug(${JSON.stringify(slug)})`);
  }
  if (payload.slug !== slug) failed.push('slugMismatch');
  if (!Number.isInteger(payload.order) || (payload.order as number) < 1 || (payload.order as number) > 10000) {
    failed.push(`order(${String(payload.order)})`);
  }
  if (!Number.isInteger(payload.releaseYear) || (payload.releaseYear as number) < 1900 || (payload.releaseYear as number) > 2100) {
    failed.push(`releaseYear(${String(payload.releaseYear)})`);
  }
  if (!Number.isInteger(payload.runtimeMinutes) || (payload.runtimeMinutes as number) < 0 || (payload.runtimeMinutes as number) > 100000) {
    failed.push(`runtimeMinutes(${String(payload.runtimeMinutes)})`);
  }
  if (!['movie', 'series', 'one-shot', 'special'].includes(String(payload.type))) {
    failed.push(`type(${String(payload.type)})`);
  }
  if (!['movie', 'tv'].includes(String(payload.mediaType))) {
    failed.push(`mediaType(${String(payload.mediaType)})`);
  }
  if (!['public', 'draft'].includes(String(payload.visibility))) {
    failed.push(`visibility(${String(payload.visibility)})`);
  }
  if (typeof payload.title !== 'string' || Buffer.byteLength(payload.title, 'utf8') < 1) {
    failed.push('titleEmpty');
  }
  const strBounds: [string, number][] = [
    ['title', 200],
    ['originalTitle', 200],
    ['releaseDate', 32],
    ['saga', 100],
    ['overview', 4000],
    ['tagline', 400],
    ['status', 64],
    ['ageRating', 32],
    ['studio', 200],
    ['ottUrl', 500],
    ['trailerKey', 64],
    ['postCreditNotes', 2000],
    ['manualAnalysis', 6000],
  ];
  for (const [k, max] of strBounds) {
    const v = payload[k];
    if (typeof v !== 'string' || Buffer.byteLength(v, 'utf8') > max) {
      failed.push(`${k}(type=${typeof v},bytes=${typeof v === 'string' ? Buffer.byteLength(v, 'utf8') : -1})`);
    }
  }
  const genres = payload.genres;
  if (!Array.isArray(genres) || genres.length > 12 || (genres.length > 0 && (typeof genres[0] !== 'string' || Buffer.byteLength(genres[0], 'utf8') > 120))) {
    failed.push(`genres(${JSON.stringify(genres)})`);
  }
  const images = payload.images as Record<string, unknown> | undefined;
  if (!images || typeof images !== 'object') {
    failed.push('imagesMissing');
  } else {
    const validSrc = ['tmdb', 'upload', 'none'];
    for (const k of ['posterPath', 'backdropPath', 'logoPath']) {
      if (typeof images[k] !== 'string' || Buffer.byteLength(images[k] as string, 'utf8') > 500) {
        failed.push(`images.${k}`);
      }
    }
    for (const k of ['posterSource', 'backdropSource', 'logoSource']) {
      if (!validSrc.includes(String(images[k]))) failed.push(`images.${k}(${String(images[k])})`);
    }
    const sb = images.streakBackdrops;
    if (!Array.isArray(sb) || sb.length > 12 || (sb.length > 0 && (typeof sb[0] !== 'string' || Buffer.byteLength(sb[0], 'utf8') > 500))) {
      failed.push('images.streakBackdrops');
    }
  }
  const theme = payload.theme as Record<string, unknown> | undefined;
  if (!theme || typeof theme !== 'object') {
    failed.push('themeMissing');
  } else {
    for (const [k, max] of [['primaryAccent', 32], ['secondaryAccent', 32], ['particleStyle', 64], ['emblem', 64]] as const) {
      if (typeof theme[k] !== 'string' || Buffer.byteLength(theme[k] as string, 'utf8') > max) {
        failed.push(`theme.${k}`);
      }
    }
  }
  if (!payload.detailsSnapshot || typeof payload.detailsSnapshot !== 'object' || Array.isArray(payload.detailsSnapshot)) {
    failed.push('detailsSnapshot');
  }
  const epRuntimes = payload.episodeRuntimes;
  if (epRuntimes !== null && (!Array.isArray(epRuntimes) || epRuntimes.length > 100 || (epRuntimes.length > 0 && typeof epRuntimes[0] !== 'number'))) {
    failed.push(`episodeRuntimes(${JSON.stringify(epRuntimes)})`);
  }
  if (!['tmdb', 'manual', 'mixed'].includes(String(payload.dataSource))) failed.push(`dataSource(${String(payload.dataSource)})`);
  if (payload.syncedAt !== null && (typeof payload.syncedAt !== 'string' || Buffer.byteLength(payload.syncedAt, 'utf8') > 64)) failed.push('syncedAt');
  if (typeof payload.locked !== 'boolean') failed.push('locked');
  if (!['verified', 'needs_review', 'unmatched'].includes(String(payload.verificationStatus))) failed.push('verificationStatus');
  if (typeof payload.matchConfidence !== 'number' || payload.matchConfidence < 0 || payload.matchConfidence > 100) failed.push('matchConfidence');
  return failed;
}

const SAFE_TITLE_BATCH_SIZE = 8;

async function commitTitleWritesSafely(
  writes: FsWrite[],
  idToken: string,
  batchSize = SAFE_TITLE_BATCH_SIZE
): Promise<void> {
  if (writes.length <= batchSize) {
    await fsCommit(writes, idToken);
    return;
  }
  for (let i = 0; i < writes.length; i += batchSize) {
    await fsCommit(writes.slice(i, i + batchSize), idToken);
  }
}

export async function createTitleAtomic(
  input: z.infer<typeof CreateTitleSchema>,
  admin: VerifiedUser
): Promise<{ title: TitleRecord; resequencedCount: number }> {
  const existingTitles = await listTitles({ idToken: admin.idToken, includeDrafts: true });
  const slug = input.slug || slugifyTitle(input.title, input.seasonNumber);

  if (existingTitles.some((t) => t.slug === slug)) {
    throw Object.assign(new Error(`A title with slug "${slug}" already exists.`), { status: 409 });
  }

  let insertIndex = existingTitles.length;
  if (input.positionMode === 'start') {
    insertIndex = 0;
  } else if (input.positionMode === 'exact' && typeof input.targetOrder === 'number') {
    insertIndex = Math.max(0, Math.min(existingTitles.length, input.targetOrder - 1));
  } else if ((input.positionMode === 'before' || input.positionMode === 'after') && input.anchorSlug) {
    const anchorIdx = existingTitles.findIndex((t) => t.slug === input.anchorSlug);
    if (anchorIdx === -1) {
      throw Object.assign(new Error(`Anchor title "${input.anchorSlug}" was not found.`), { status: 400 });
    }
    insertIndex = input.positionMode === 'before' ? anchorIdx : anchorIdx + 1;
  }

  const orderedSlugs = existingTitles.map((t) => t.slug);
  orderedSlugs.splice(insertIndex, 0, slug);

  const newOrder = insertIndex + 1;
  const payload = buildTitleDocumentPayload(slug, newOrder, input);
  const createWrite = buildCreateWrite(`titles/${slug}`, payload, ['createdAt', 'updatedAt']);

  let resequencedCount = 0;
  const resequencedSlugs: string[] = [];
  const resequenceWrites: FsWrite[] = [];
  const existingBySlug = new Map(existingTitles.map((t) => [t.slug, t]));
  orderedSlugs.forEach((s, idx) => {
    if (s === slug) return;
    const desiredOrder = idx + 1;
    const prev = existingBySlug.get(s);
    if (prev && prev.order !== desiredOrder) {
      resequenceWrites.push(buildUpdateWrite(`titles/${s}`, { order: desiredOrder }, ['updatedAt']));
      resequencedCount++;
      resequencedSlugs.push(`${s}:${prev.order}->${desiredOrder}`);
    }
  });

  const auditWrite = createAuditLogWrite({
    actorUid: admin.uid,
    actorEmail: admin.email,
    action: 'create_title',
    targetId: slug,
    summary: `Created "${input.title}" at order #${newOrder} (${payload.dataSource})`,
    diffSummary: JSON.stringify({ order: newOrder, dataSource: payload.dataSource, tmdbId: payload.tmdbId, resequencedCount }),
  });

  const writes: FsWrite[] = [createWrite, ...resequenceWrites, auditWrite];

  try {
    if (writes.length <= SAFE_TITLE_BATCH_SIZE) {
      await fsCommit(writes, admin.idToken);
    } else {
      await fsCommit([createWrite, auditWrite], admin.idToken);
      await commitTitleWritesSafely(resequenceWrites, admin.idToken);
    }
  } catch (err) {
    if (err instanceof FirestoreRestError && err.status === 403) {
      const [existingDoc, userDoc] = await Promise.all([
        fsGetDoc<Record<string, unknown>>(`titles/${slug}`, admin.idToken).catch(() => null),
        fsGetDoc<Record<string, unknown>>(`users/${admin.uid}`, admin.idToken).catch(() => null),
      ]);
      const failedLocalChecks = checkLocalTitleRulePredicates(slug, payload);
      const diagnostic = {
        slug,
        newOrder,
        existingTitlesCount: existingTitles.length,
        resequencedCount,
        resequencedSlugs: resequencedSlugs.slice(0, 10),
        docAlreadyExists: Boolean(existingDoc),
        adminRoleInDb: userDoc?.role ?? null,
        failedLocalChecks,
        scalarFields: {
          type: payload.type,
          mediaType: payload.mediaType,
          visibility: payload.visibility,
          releaseYear: payload.releaseYear,
          releaseDate: payload.releaseDate,
          runtimeMinutes: payload.runtimeMinutes,
          tmdbId: payload.tmdbId,
          seasonNumber: payload.seasonNumber,
          episodeCount: payload.episodeCount,
          episodeRuntimes: payload.episodeRuntimes,
          genres: payload.genres,
          status: payload.status,
          ageRating: payload.ageRating,
          studio: payload.studio,
          trailerKey: payload.trailerKey,
          dataSource: payload.dataSource,
          syncedAt: payload.syncedAt,
          verificationStatus: payload.verificationStatus,
          matchConfidence: payload.matchConfidence,
          images: payload.images,
          theme: payload.theme,
        },
      };
      const writeOps = writes.slice(0, 6).map((w) => {
        if (w.delete) return `DEL:${w.delete.split('/documents/')[1] || w.delete}`;
        if (w.update) {
          const op = w.currentDocument?.exists === false ? 'CRT' : 'UPD';
          return `${op}:${w.update.name.split('/documents/')[1] || w.update.name}`;
        }
        return 'W';
      });
      const diagnosticLine = [
        `slug=${slug}`,
        `order=${newOrder}`,
        `exists=${Boolean(existingDoc)}`,
        `role=${String(userDoc?.role ?? 'missing')}`,
        `reseq=${resequencedCount}${resequencedSlugs.length ? `[${resequencedSlugs.slice(0, 4).join(',')}]` : ''}`,
        `type=${String(payload.type)}/${String(payload.mediaType)}`,
        `tmdb=${String(payload.tmdbId)}`,
        `s=${String(payload.seasonNumber)}`,
        `eps=${String(payload.episodeCount)}`,
        `epRuntimes=${JSON.stringify(payload.episodeRuntimes)}`,
        `writes=${writeOps.join(',')}`,
        `failedChecks=${failedLocalChecks.length ? failedLocalChecks.join('|') : 'none'}`,
      ].join(' ');
      err.details = {
        ...(typeof err.details === 'object' && err.details !== null
          ? (err.details as Record<string, unknown>)
          : {}),
        diagnosticLine,
        diagnostic,
      };
    }
    throw err;
  }

  markCatalogMutated();

  const created = await getTitleBySlug(slug, admin.idToken);
  if (!created) {
    throw new Error('Title saved but could not be reloaded.');
  }
  return { title: created, resequencedCount };
}

const SYNCABLE_TRACKED_FIELDS = new Set([
  'title',
  'originalTitle',
  'releaseYear',
  'releaseDate',
  'runtimeMinutes',
  'overview',
  'tagline',
  'genres',
  'status',
  'ageRating',
  'studio',
  'trailerKey',
  'images',
  'episodeCount',
  'episodeRuntimes',
]);

export async function updateTitleAtomic(
  slug: string,
  input: z.infer<typeof UpdateTitleSchema>,
  admin: VerifiedUser
): Promise<TitleRecord> {
  const current = await getTitleBySlug(slug, admin.idToken);
  if (!current) {
    throw Object.assign(new Error(`Title "${slug}" not found.`), { status: 404 });
  }

  const patch: Record<string, unknown> = {};
  const changedFields: string[] = [];
  const nextManualOverrides = new Set<string>(current.manualOverrides || []);

  if (Array.isArray(input.clearManualOverrides)) {
    for (const f of input.clearManualOverrides) {
      nextManualOverrides.delete(f);
    }
  }

  const updatableKeys = [
    'title',
    'originalTitle',
    'releaseYear',
    'releaseDate',
    'saga',
    'type',
    'mediaType',
    'visibility',
    'runtimeMinutes',
    'overview',
    'tagline',
    'genres',
    'status',
    'ageRating',
    'studio',
    'ottUrl',
    'trailerKey',
    'postCreditNotes',
    'manualAnalysis',
    'images',
    'theme',
    'detailsSnapshot',
    'tmdbId',
    'seasonNumber',
    'episodeCount',
    'episodeRuntimes',
    'locked',
    'verificationStatus',
    'matchConfidence',
  ] as const;

  for (const key of updatableKeys) {
    if (input[key] !== undefined) {
      patch[key] = input[key];
      changedFields.push(key);
      if (input.markManualOverride !== false && SYNCABLE_TRACKED_FIELDS.has(key)) {
        nextManualOverrides.add(key);
      }
    }
  }

  if (input.manualOverrides !== undefined) {
    nextManualOverrides.clear();
    for (const f of input.manualOverrides) nextManualOverrides.add(f);
  }

  if (patch.images !== undefined) {
    patch.images = sanitizeTitleImages(patch.images as Partial<TitleImages>);
  }
  if (patch.theme !== undefined) {
    patch.theme = sanitizeTitleTheme(patch.theme as Partial<TitleRecord['theme']>);
  }
  if (patch.tmdbId !== undefined && patch.tmdbId !== null) {
    patch.tmdbId = Math.max(1, Math.min(999999999, Math.round(Number(patch.tmdbId))));
  }
  if (patch.seasonNumber !== undefined && patch.seasonNumber !== null) {
    patch.seasonNumber = Math.max(0, Math.min(100, Math.round(Number(patch.seasonNumber))));
  }
  if (patch.episodeCount !== undefined && patch.episodeCount !== null) {
    patch.episodeCount = Math.max(0, Math.min(500, Math.round(Number(patch.episodeCount))));
  }
  if (Array.isArray(patch.episodeRuntimes)) {
    patch.episodeRuntimes = (patch.episodeRuntimes as unknown[])
      .slice(0, 100)
      .map((r) => Math.max(0, Math.min(1000, Math.round(Number(r) || 0))));
  }

  const nextImages = (patch.images as TitleImages | undefined) || current.images;
  const nextTmdbId = patch.tmdbId !== undefined ? (patch.tmdbId as number | null) : current.tmdbId;
  const requestedSource = (input.dataSource || current.dataSource) as TitleRecord['dataSource'];
  patch.dataSource = deriveDataSource(requestedSource, nextTmdbId, nextImages);
  patch.manualOverrides = Array.from(nextManualOverrides).slice(0, 30);

  if (changedFields.length === 0 && input.clearManualOverrides === undefined && input.manualOverrides === undefined) {
    return current;
  }

  const writes: FsWrite[] = [
    buildUpdateWrite(`titles/${slug}`, patch, ['updatedAt']),
    createAuditLogWrite({
      actorUid: admin.uid,
      actorEmail: admin.email,
      action: 'update_title',
      targetId: slug,
      summary: `Updated "${current.title}" (${changedFields.join(', ') || 'overrides'})`,
      diffSummary: JSON.stringify({ changedFields, locked: patch.locked ?? current.locked }),
    }),
  ];
  await fsCommit(writes, admin.idToken);
  if (patch.runtimeMinutes !== undefined || patch.visibility !== undefined) {
    markCatalogMutated();
  }
  const updated = await getTitleBySlug(slug, admin.idToken);
  if (!updated) throw new Error('Failed to reload updated title.');
  return updated;
}

export async function reorderTitlesAtomic(
  orderedSlugs: string[],
  admin: VerifiedUser
): Promise<{ updatedCount: number; totalCount: number }> {
  const existing = await listTitles({ idToken: admin.idToken, includeDrafts: true });
  const existingMap = new Map(existing.map((t) => [t.slug, t]));

  // Append any slugs omitted from input at the end to guarantee zero gaps
  const seen = new Set<string>();
  const finalSequence: string[] = [];
  for (const s of orderedSlugs) {
    if (existingMap.has(s) && !seen.has(s)) {
      seen.add(s);
      finalSequence.push(s);
    }
  }
  for (const t of existing) {
    if (!seen.has(t.slug)) {
      seen.add(t.slug);
      finalSequence.push(t.slug);
    }
  }

  const writes: FsWrite[] = [];
  finalSequence.forEach((slug, idx) => {
    const nextOrder = idx + 1;
    const prev = existingMap.get(slug);
    if (prev && prev.order !== nextOrder) {
      writes.push(buildUpdateWrite(`titles/${slug}`, { order: nextOrder }, ['updatedAt']));
    }
  });

  if (writes.length === 0) {
    return { updatedCount: 0, totalCount: finalSequence.length };
  }

  writes.push(
    createAuditLogWrite({
      actorUid: admin.uid,
      actorEmail: admin.email,
      action: 'reorder_titles',
      targetId: 'catalog',
      summary: `Reordered timeline (${writes.length} positions updated, gapless 1..${finalSequence.length})`,
      diffSummary: JSON.stringify({ updatedCount: writes.length, totalCount: finalSequence.length }),
    })
  );

  await commitTitleWritesSafely(writes, admin.idToken);
  markCatalogMutated();
  return { updatedCount: writes.length - 1, totalCount: finalSequence.length };
}

export async function deleteTitleAtomic(
  slug: string,
  admin: VerifiedUser
): Promise<{ deletedSlug: string; resequencedCount: number }> {
  const existing = await listTitles({ idToken: admin.idToken, includeDrafts: true });
  const target = existing.find((t) => t.slug === slug);
  if (!target) {
    throw Object.assign(new Error(`Title "${slug}" not found.`), { status: 404 });
  }

  const remaining = existing.filter((t) => t.slug !== slug);
  const writes: FsWrite[] = [buildDeleteWrite(`titles/${slug}`)];
  let resequencedCount = 0;

  remaining.forEach((t, idx) => {
    const desiredOrder = idx + 1;
    if (t.order !== desiredOrder) {
      writes.push(buildUpdateWrite(`titles/${t.slug}`, { order: desiredOrder }, ['updatedAt']));
      resequencedCount++;
    }
  });

  writes.push(
    createAuditLogWrite({
      actorUid: admin.uid,
      actorEmail: admin.email,
      action: 'delete_title',
      targetId: slug,
      summary: `Deleted "${target.title}" and re-sequenced ${resequencedCount} titles`,
      diffSummary: JSON.stringify({ deletedOrder: target.order, resequencedCount }),
    })
  );

  await commitTitleWritesSafely(writes, admin.idToken);
  markCatalogMutated();
  return { deletedSlug: slug, resequencedCount };
}

export async function bulkDeleteTitlesAtomic(
  options: { slugs?: string[]; deleteAll?: boolean },
  admin: VerifiedUser
): Promise<{ deletedCount: number; resequencedCount: number; remainingCount: number }> {
  const existing = await listTitles({ idToken: admin.idToken, includeDrafts: true });
  if (existing.length === 0) {
    return { deletedCount: 0, resequencedCount: 0, remainingCount: 0 };
  }

  const deleteSet = options.deleteAll
    ? new Set(existing.map((t) => t.slug))
    : new Set((options.slugs || []).filter((s) => existing.some((t) => t.slug === s)));

  if (deleteSet.size === 0) {
    return { deletedCount: 0, resequencedCount: 0, remainingCount: existing.length };
  }

  const writes: FsWrite[] = [];
  for (const slug of deleteSet) {
    writes.push(buildDeleteWrite(`titles/${slug}`));
  }

  const remaining = existing.filter((t) => !deleteSet.has(t.slug));
  let resequencedCount = 0;
  remaining.forEach((t, idx) => {
    const desiredOrder = idx + 1;
    if (t.order !== desiredOrder) {
      writes.push(buildUpdateWrite(`titles/${t.slug}`, { order: desiredOrder }, ['updatedAt']));
      resequencedCount++;
    }
  });

  writes.push(
    createAuditLogWrite({
      actorUid: admin.uid,
      actorEmail: admin.email,
      action: 'delete_title',
      targetId: options.deleteAll ? 'catalog-all' : 'bulk-delete',
      summary: options.deleteAll
        ? `Deleted all ${deleteSet.size} titles from catalog`
        : `Bulk deleted ${deleteSet.size} titles and re-sequenced ${resequencedCount} remaining titles`,
      diffSummary: JSON.stringify({
        deleteAll: Boolean(options.deleteAll),
        deletedCount: deleteSet.size,
        resequencedCount,
        remainingCount: remaining.length,
      }),
    })
  );

  await commitTitleWritesSafely(writes, admin.idToken);
  markCatalogMutated();
  return {
    deletedCount: deleteSet.size,
    resequencedCount,
    remainingCount: remaining.length,
  };
}

function previewToIncomingFields(
  preview: TmdbPreviewPayload,
  current: TitleRecord
): Record<string, unknown> {
  const season = preview.selectedSeason;
  const nextPoster = String(season?.posterPath || preview.images.posters[0]?.filePath || '').slice(0, 500);
  const nextBackdrop = String(preview.images.backdrops[0]?.filePath || '').slice(0, 500);
  const nextLogo = String(preview.images.logos[0]?.filePath || '').slice(0, 500);

  const images: TitleImages = {
    posterPath: (current.images.posterSource === 'upload' ? current.images.posterPath : nextPoster).slice(0, 500),
    backdropPath: (current.images.backdropSource === 'upload' ? current.images.backdropPath : nextBackdrop).slice(0, 500),
    logoPath: (current.images.logoSource === 'upload' ? current.images.logoPath : nextLogo).slice(0, 500),
    streakBackdrops: (
      current.images.streakBackdrops.length > 0
        ? current.images.streakBackdrops
        : preview.images.backdrops.slice(0, 4).map((b) => b.filePath)
    )
      .map((p) => String(p || '').slice(0, 500))
      .filter(Boolean)
      .slice(0, 12),
    posterSource:
      current.images.posterSource === 'upload' ? 'upload' : nextPoster ? 'tmdb' : 'none',
    backdropSource:
      current.images.backdropSource === 'upload' ? 'upload' : nextBackdrop ? 'tmdb' : 'none',
    logoSource:
      current.images.logoSource === 'upload' ? 'upload' : nextLogo ? 'tmdb' : 'none',
  };

  const detailsSnapshot: DetailsSnapshot = {
    cast: (preview.credits.cast || []).slice(0, 14),
    directors: (preview.credits.directors || []).slice(0, 10),
    creators: (preview.credits.creators || []).slice(0, 10),
    availablePosters: (preview.images.posters || []).slice(0, 16),
    availableBackdrops: (preview.images.backdrops || []).slice(0, 16),
    availableLogos: (preview.images.logos || []).slice(0, 10),
    episodesSummary: (season?.episodesSummary || []).slice(0, 60),
  };

  const rawTitle = season && current.type === 'series'
    ? `${preview.title || current.title} (Season ${season.seasonNumber})`
    : preview.title || current.title;
  const parsedSeasonYear = season?.airDate ? Number(season.airDate.slice(0, 4)) : NaN;
  const rawYear = Number.isInteger(parsedSeasonYear) && parsedSeasonYear >= 1900 && parsedSeasonYear <= 2100
    ? parsedSeasonYear
    : Number.isInteger(preview.releaseYear) && preview.releaseYear >= 1900 && preview.releaseYear <= 2100
      ? preview.releaseYear
      : current.releaseYear;
  const rawRuntime = season && season.totalRuntimeMinutes > 0
    ? season.totalRuntimeMinutes
    : preview.runtimeMinutes > 0
      ? preview.runtimeMinutes
      : current.runtimeMinutes;

  return {
    title: String(rawTitle || current.title || 'Untitled').trim().slice(0, 200) || 'Untitled',
    originalTitle: String(preview.originalTitle || preview.title || current.originalTitle || current.title || '').slice(0, 200),
    releaseDate: String(season?.airDate || preview.releaseDate || current.releaseDate || '').slice(0, 32),
    releaseYear: Math.max(1900, Math.min(2100, Math.round(rawYear))),
    runtimeMinutes: Math.max(0, Math.min(100000, Math.round(rawRuntime || 0))),
    overview: String(season?.overview || preview.overview || '').slice(0, 4000),
    tagline: String(preview.tagline || '').slice(0, 400),
    genres: (preview.genres || []).map((g) => String(g).trim().slice(0, 120)).filter(Boolean).slice(0, 12),
    status: String(preview.status || 'Released').slice(0, 64),
    ageRating: String(preview.ageRating || '').slice(0, 32),
    studio: String(preview.studio || current.studio || 'Marvel Studios').slice(0, 200),
    trailerKey: String(preview.videos.officialTrailerKey || '').slice(0, 64),
    episodeCount: season ? Math.max(0, Math.min(500, Math.round(season.episodeCount))) : null,
    episodeRuntimes: season
      ? season.episodeRuntimes.slice(0, 100).map((r) => Math.max(0, Math.round(r || 0)))
      : [],
    images,
    detailsSnapshot,
  };
}

export async function computeResyncDiff(
  slug: string,
  admin: VerifiedUser,
  overrideSeason?: number | null
): Promise<ResyncDiffResponse> {
  const current = await getTitleBySlug(slug, admin.idToken);
  if (!current) {
    throw Object.assign(new Error(`Title "${slug}" not found.`), { status: 404 });
  }
  if (!current.tmdbId) {
    throw Object.assign(new Error('This title is not linked to a TMDB ID yet. Use "Change Match" first.'), { status: 400 });
  }

  const preview = await fetchTmdbPreview({
    mediaType: current.mediaType,
    tmdbId: current.tmdbId,
    seasonNumber: overrideSeason !== undefined ? overrideSeason : current.seasonNumber,
    idToken: admin.idToken,
  });

  const incoming = previewToIncomingFields(preview, current);
  const manualSet = new Set(current.manualOverrides || []);
  const diffableKeys = [
    'title',
    'originalTitle',
    'releaseDate',
    'releaseYear',
    'runtimeMinutes',
    'overview',
    'tagline',
    'genres',
    'status',
    'ageRating',
    'studio',
    'trailerKey',
    'episodeCount',
    'episodeRuntimes',
    'images',
  ];

  const diffs: ResyncDiffField[] = [];
  for (const field of diffableKeys) {
    const currentVal = (current as unknown as Record<string, unknown>)[field];
    const incomingVal = incoming[field];
    if (JSON.stringify(currentVal) !== JSON.stringify(incomingVal)) {
      const isManual = manualSet.has(field);
      diffs.push({
        field,
        currentValue: currentVal,
        incomingValue: incomingVal,
        isManualOverride: isManual,
        willApplyByDefault: !current.locked && !isManual,
      });
    }
  }

  return {
    titleId: current.id,
    slug: current.slug,
    tmdbId: current.tmdbId,
    locked: current.locked,
    manualOverrides: current.manualOverrides,
    diffs,
    incomingPreview: preview,
  };
}

export async function applyResyncAtomic(
  slug: string,
  options: {
    applyFields?: string[];
    overrideManualFields?: string[];
    seasonNumber?: number | null;
  },
  admin: VerifiedUser
): Promise<{ title: TitleRecord; appliedFields: string[]; skippedManualFields: string[] }> {
  const current = await getTitleBySlug(slug, admin.idToken);
  if (!current) {
    throw Object.assign(new Error(`Title "${slug}" not found.`), { status: 404 });
  }
  if (current.locked) {
    throw Object.assign(new Error('Title is locked against TMDB sync. Unlock it before applying re-sync.'), { status: 409 });
  }
  if (!current.tmdbId) {
    throw Object.assign(new Error('No TMDB ID linked to this title.'), { status: 400 });
  }

  const diffResp = await computeResyncDiff(slug, admin, options.seasonNumber);
  const incoming = previewToIncomingFields(diffResp.incomingPreview, current);
  const manualSet = new Set(current.manualOverrides || []);
  const allowManualOverride = new Set(options.overrideManualFields || []);
  const requestedSet = options.applyFields ? new Set(options.applyFields) : null;

  const patch: Record<string, unknown> = {
    detailsSnapshot: incoming.detailsSnapshot,
    syncedAt: new Date().toISOString(),
  };

  if (options.seasonNumber !== undefined) {
    patch.seasonNumber = options.seasonNumber;
  }

  const appliedFields: string[] = [];
  const skippedManualFields: string[] = [];

  for (const d of diffResp.diffs) {
    if (requestedSet && !requestedSet.has(d.field)) continue;
    if (manualSet.has(d.field) && !allowManualOverride.has(d.field)) {
      skippedManualFields.push(d.field);
      continue;
    }
    patch[d.field] = d.incomingValue;
    appliedFields.push(d.field);
    if (allowManualOverride.has(d.field)) {
      manualSet.delete(d.field);
    }
  }

  const nextImages = (patch.images as TitleImages | undefined) || current.images;
  patch.manualOverrides = Array.from(manualSet);
  patch.dataSource = deriveDataSource(current.dataSource, current.tmdbId, nextImages);

  const writes: FsWrite[] = [
    buildUpdateWrite(`titles/${slug}`, patch, ['updatedAt']),
    createAuditLogWrite({
      actorUid: admin.uid,
      actorEmail: admin.email,
      action: 'resync_title',
      targetId: slug,
      summary: `Re-synced "${current.title}" from TMDB (${appliedFields.length} fields updated, ${skippedManualFields.length} manual fields preserved)`,
      diffSummary: JSON.stringify({ appliedFields, skippedManualFields }),
    }),
  ];
  await fsCommit(writes, admin.idToken);
  if (appliedFields.includes('runtimeMinutes')) {
    markCatalogMutated();
  }
  const updated = await getTitleBySlug(slug, admin.idToken);
  if (!updated) throw new Error('Could not reload synced title.');
  return { title: updated, appliedFields, skippedManualFields };
}

export async function changeTmdbMatchAtomic(
  slug: string,
  params: {
    tmdbId: number;
    mediaType: 'movie' | 'tv';
    seasonNumber: number | null;
    overwriteManualFields: boolean;
  },
  admin: VerifiedUser
): Promise<TitleRecord> {
  const current = await getTitleBySlug(slug, admin.idToken);
  if (!current) {
    throw Object.assign(new Error(`Title "${slug}" not found.`), { status: 404 });
  }

  const preview = await fetchTmdbPreview({
    mediaType: params.mediaType,
    tmdbId: params.tmdbId,
    seasonNumber: params.seasonNumber,
    idToken: admin.idToken,
  });

  const incoming = previewToIncomingFields(preview, current);
  const manualSet = new Set(params.overwriteManualFields ? [] : current.manualOverrides || []);

  const safeTmdbId = Math.max(1, Math.min(999999999, Math.round(params.tmdbId)));
  const rawSeasonNum = params.mediaType === 'tv' ? (params.seasonNumber ?? preview.selectedSeason?.seasonNumber ?? 1) : null;
  const safeSeasonNum = rawSeasonNum === null ? null : Math.max(0, Math.min(100, Math.round(rawSeasonNum)));

  const patch: Record<string, unknown> = {
    tmdbId: safeTmdbId,
    mediaType: params.mediaType,
    seasonNumber: safeSeasonNum,
    detailsSnapshot: incoming.detailsSnapshot,
    syncedAt: new Date().toISOString().slice(0, 40),
    verificationStatus: 'verified',
    matchConfidence: 100,
    manualOverrides: Array.from(manualSet).slice(0, 30),
  };

  for (const [key, val] of Object.entries(incoming)) {
    if (key === 'detailsSnapshot') continue;
    if (!manualSet.has(key)) {
      patch[key] = val;
    }
  }

  const nextImages = (patch.images as TitleImages | undefined) || current.images;
  patch.dataSource = deriveDataSource('tmdb', params.tmdbId, nextImages);

  const writes: FsWrite[] = [
    buildUpdateWrite(`titles/${slug}`, patch, ['updatedAt']),
    createAuditLogWrite({
      actorUid: admin.uid,
      actorEmail: admin.email,
      action: 'update_title',
      targetId: slug,
      summary: `Changed TMDB match for "${current.title}" to ${params.mediaType}:${params.tmdbId}`,
      diffSummary: JSON.stringify({
        previousTmdbId: current.tmdbId,
        newTmdbId: params.tmdbId,
        mediaType: params.mediaType,
        seasonNumber: patch.seasonNumber,
      }),
    }),
  ];
  await fsCommit(writes, admin.idToken);
  const updated = await getTitleBySlug(slug, admin.idToken);
  if (!updated) throw new Error('Could not reload title after match change.');
  return updated;
}

export async function seedCatalog81(
  admin: VerifiedUser
): Promise<{ inserted: number; skipped: number; updated: number; removed: number; total: number }> {
  const existing = await listTitles({ idToken: admin.idToken, includeDrafts: true });
  const existingMap = new Map(existing.map((t) => [t.slug, t]));
  const seedSlugSet = new Set(MCU_SEED_18.map((item) => item.slug));
  const writes: FsWrite[] = [];
  let inserted = 0;
  let updated = 0;
  let skipped = 0;
  let removed = 0;

  // Remove all stale entries not in the exact 18-title curated catalog
  for (const oldDoc of existing) {
    if (!seedSlugSet.has(oldDoc.slug)) {
      writes.push(buildDeleteWrite(`titles/${oldDoc.slug}`));
      removed++;
    }
  }

  for (const item of MCU_SEED_18) {
    const prev = existingMap.get(item.slug);
    if (prev) {
      const needsUpdate =
        prev.order !== item.order ||
        prev.saga !== item.saga ||
        prev.title !== item.title ||
        prev.type !== item.type ||
        prev.mediaType !== item.mediaType ||
        prev.seasonNumber !== item.seasonNumber ||
        prev.episodeCount !== item.episodeCount ||
        prev.releaseYear !== item.releaseYear ||
        prev.status !== item.status ||
        prev.ottUrl !== item.ottUrl ||
        (!prev.locked && prev.postCreditNotes !== item.postCreditNotes) ||
        (!prev.manualAnalysis && Boolean(item.notes));

      if (needsUpdate) {
        const patch: Record<string, unknown> = {
          order: item.order,
          title: item.title,
          releaseYear: item.releaseYear,
          releaseDate: prev.releaseDate && !prev.releaseDate.endsWith('-01-01') ? prev.releaseDate : item.releaseDate,
          saga: item.saga,
          type: item.type,
          mediaType: item.mediaType,
          seasonNumber: item.seasonNumber,
          episodeCount: prev.episodeCount || item.episodeCount,
          status: item.status,
          ottUrl: item.ottUrl,
          manualAnalysis: prev.manualAnalysis || item.notes,
        };
        if (!prev.locked) {
          patch.postCreditNotes = item.postCreditNotes;
        }
        writes.push(buildUpdateWrite(`titles/${item.slug}`, patch, ['updatedAt']));
        updated++;
      } else {
        skipped++;
      }
      continue;
    }

    writes.push(
      buildCreateWrite(
        `titles/${item.slug}`,
        {
          slug: item.slug,
          order: item.order,
          title: item.title,
          originalTitle: item.title,
          releaseYear: item.releaseYear,
          releaseDate: item.releaseDate,
          saga: item.saga,
          type: item.type,
          mediaType: item.mediaType,
          visibility: 'public',
          runtimeMinutes: item.runtimeMinutes,
          overview: '',
          tagline: '',
          genres: [],
          status: item.status,
          ageRating: '',
          studio: 'Marvel Studios',
          ottUrl: item.ottUrl,
          trailerKey: '',
          postCreditNotes: item.postCreditNotes,
          manualAnalysis: item.notes,
          images: DEFAULT_IMAGES,
          theme: item.theme,
          detailsSnapshot: DEFAULT_SNAPSHOT,
          tmdbId: null,
          seasonNumber: item.seasonNumber,
          episodeCount: item.episodeCount,
          episodeRuntimes: [],
          dataSource: 'manual',
          syncedAt: null,
          locked: false,
          manualOverrides: [],
          verificationStatus: 'unmatched',
          matchConfidence: 0,
        },
        ['createdAt', 'updatedAt']
      )
    );
    inserted++;
  }

  if (writes.length > 0) {
    writes.push(
      createAuditLogWrite({
        actorUid: admin.uid,
        actorEmail: admin.email,
        action: 'seed_catalog',
        targetId: 'doomsday-18',
        summary: `Replaced & seeded exact 18-title Road to Doomsday catalog (${inserted} inserted, ${updated} updated, ${removed} removed)`,
        diffSummary: JSON.stringify({
          inserted,
          updated,
          skipped,
          removed,
          totalSeedList: MCU_SEED_18.length,
        }),
      })
    );
    await commitTitleWritesSafely(writes, admin.idToken, 3);
    markCatalogMutated();
  }

  return {
    inserted,
    updated,
    skipped,
    removed,
    total: MCU_SEED_18.length,
  };
}

export async function runBulkTmdbSync(
  admin: VerifiedUser,
  options: { limit?: number; onlyUnmatched?: boolean } = {}
): Promise<BulkSyncReport> {
  const allTitles = await listTitles({ idToken: admin.idToken, includeDrafts: true });
  const seedQueryBySlug = new Map(
    MCU_SEED_18.map((s) => [s.slug, s.tmdbSearchQuery || s.title])
  );

  const candidatesToProcess = allTitles.filter((t) => {
    if (options.onlyUnmatched !== false) {
      return !t.tmdbId || t.verificationStatus === 'unmatched';
    }
    return true;
  });

  const maxBatch = Math.max(1, Math.min(81, options.limit ?? 18));
  const batch = candidatesToProcess.slice(0, maxBatch);

  const report: BulkSyncReport = {
    processed: 0,
    syncedHighConfidence: 0,
    flaggedForReview: 0,
    unmatched: 0,
    skippedLocked: 0,
    errors: [],
  };

  const writes: FsWrite[] = [];

  for (const title of batch) {
    report.processed++;
    if (title.locked) {
      report.skippedLocked++;
      continue;
    }

    const searchQuery =
      seedQueryBySlug.get(title.slug) ||
      title.title
        .replace(/\s*[–—-]\s*Season\s+\d+\s*$/i, '')
        .replace(/\s*\(Season\s+\d+\)\s*$/i, '')
        .trim();

    try {
      const { candidates } = await searchTmdb({
        query: searchQuery,
        year: title.mediaType === 'movie' ? title.releaseYear : undefined,
        type: title.mediaType,
        idToken: admin.idToken,
      });

      if (candidates.length === 0) {
        report.unmatched++;
        writes.push(
          buildUpdateWrite(
            `titles/${title.slug}`,
            { verificationStatus: 'unmatched', matchConfidence: 0 },
            ['updatedAt']
          )
        );
        continue;
      }

      const scored = candidates
        .map((c) => ({
          candidate: c,
          confidence: computeMatchConfidence(searchQuery, title.releaseYear, title.mediaType, c),
        }))
        .sort((a, b) => b.confidence - a.confidence);

      const best = scored[0];

      if (best.confidence < 40) {
        report.unmatched++;
        writes.push(
          buildUpdateWrite(
            `titles/${title.slug}`,
            { verificationStatus: 'unmatched', matchConfidence: best.confidence },
            ['updatedAt']
          )
        );
        continue;
      }

      const preview = await fetchTmdbPreview({
        mediaType: best.candidate.mediaType,
        tmdbId: best.candidate.tmdbId,
        seasonNumber: title.seasonNumber,
        idToken: admin.idToken,
      });

      const incoming = previewToIncomingFields(preview, title);
      const manualSet = new Set(title.manualOverrides || []);
      const isHighConfidence = best.confidence >= 75 && Boolean((incoming.images as TitleImages).posterPath);

      const safeConfidence = Math.max(0, Math.min(100, Math.round(best.confidence)));
      const safeBulkTmdbId = Math.max(1, Math.min(999999999, Math.round(best.candidate.tmdbId)));
      const patch: Record<string, unknown> = {
        tmdbId: safeBulkTmdbId,
        detailsSnapshot: incoming.detailsSnapshot,
        syncedAt: new Date().toISOString().slice(0, 40),
        verificationStatus: isHighConfidence ? 'verified' : 'needs_review',
        matchConfidence: safeConfidence,
      };

      for (const [key, val] of Object.entries(incoming)) {
        if (key === 'detailsSnapshot' || key === 'title') continue; // preserve curated title naming on bulk sync
        if (!manualSet.has(key)) {
          patch[key] = val;
        }
      }

      const nextImages = (patch.images as TitleImages | undefined) || title.images;
      patch.dataSource = deriveDataSource('tmdb', best.candidate.tmdbId, nextImages);

      writes.push(buildUpdateWrite(`titles/${title.slug}`, patch, ['updatedAt']));

      if (isHighConfidence) {
        report.syncedHighConfidence++;
      } else {
        report.flaggedForReview++;
      }
    } catch (err) {
      report.errors.push({
        slug: title.slug,
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  writes.push(
    createAuditLogWrite({
      actorUid: admin.uid,
      actorEmail: admin.email,
      action: 'bulk_sync',
      targetId: 'catalog',
      summary: `Bulk TMDB sync processed ${report.processed}: ${report.syncedHighConfidence} verified, ${report.flaggedForReview} flagged, ${report.unmatched} unmatched`,
      diffSummary: JSON.stringify(report),
    })
  );

  await fsCommitChunked(writes, admin.idToken);
  return report;
}

export async function listAuditLogs(
  admin: VerifiedUser,
  limitCount = 50
): Promise<AuditLogEntry[]> {
  const docs = await fsRunQuery<AuditLogEntry>(
    '',
    {
      from: [{ collectionId: 'audit_logs' }],
      limit: Math.min(200, Math.max(1, limitCount)),
    },
    admin.idToken
  );
  return docs.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export async function listReplanJobs(
  admin: VerifiedUser,
  limitCount = 20
): Promise<ReplanJobRecord[]> {
  const docs = await fsRunQuery<ReplanJobRecord>(
    '',
    {
      from: [{ collectionId: 'replan_jobs' }],
      limit: Math.min(100, Math.max(1, limitCount)),
    },
    admin.idToken
  );
  return docs.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
}

export async function replanAllUsers(
  admin: VerifiedUser,
  trigger: 'manual' | 'nightly' = 'manual'
): Promise<ReplanJobRecord> {
  const jobId = `replan_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
  const titles = await listTitles({ idToken: admin.idToken, includeDrafts: false });

  await fsCommit(
    [
      buildCreateWrite(
        `replan_jobs/${jobId}`,
        {
          actorUid: admin.uid,
          trigger,
          status: 'running',
          usersUpdated: 0,
          titlesCount: titles.length,
          errorMessage: '',
          completedAt: '',
        },
        ['createdAt']
      ),
    ],
    admin.idToken
  );

  try {
    const users = await fsRunQuery<{ uid: string; displayName?: string }>(
      '',
      {
        from: [{ collectionId: 'users' }],
        limit: 500,
      },
      admin.idToken
    );

    const nowIso = new Date().toISOString();
    let usersUpdated = 0;

    for (const u of users) {
      const userId = u.uid || u.id;
      if (!userId) continue;

      const progressMap = await listUserProgress(userId, admin.idToken);
      const existingPlan = await fsGetDoc<BattlePlanRecord>(
        `users/${userId}/battle_plans/default`,
        admin.idToken
      );

      const dailyBudget = existingPlan?.dailyMinutesBudget || 120;
      const startDate = existingPlan?.startDate || nowIso.slice(0, 10);
      const preferredDays = existingPlan?.preferredDays || [0, 1, 2, 3, 4, 5, 6];

      const computed = computeBattlePlanSchedule({
        titles,
        progressBySlug: progressMap,
        dailyMinutesBudget: dailyBudget,
        startDate,
        preferredDays,
        ticketDate: existingPlan?.ticketDate,
        ticketTime: existingPlan?.ticketTime,
        timezone: existingPlan?.timezone,
        bufferHours: existingPlan?.bufferHours,
        weekdayBudgetHours: existingPlan?.weekdayBudgetHours,
        weekendBudgetHours: existingPlan?.weekendBudgetHours,
      });

      const writes: FsWrite[] = [];
      if (existingPlan) {
        writes.push(
          buildUpdateWrite(
            `users/${userId}/battle_plans/default`,
            {
              scheduleItems: computed.scheduleItems,
              totalRemainingMinutes: computed.totalRemainingMinutes,
              estimatedFinishDate: computed.estimatedFinishDate,
              catalogVersion: computed.catalogVersion,
              lastReplannedAt: nowIso,
            },
            ['updatedAt']
          )
        );
      } else {
        writes.push(
          buildCreateWrite(
            `users/${userId}/battle_plans/default`,
            {
              userId,
              dailyMinutesBudget: dailyBudget,
              startDate,
              preferredDays,
              scheduleItems: computed.scheduleItems,
              totalRemainingMinutes: computed.totalRemainingMinutes,
              estimatedFinishDate: computed.estimatedFinishDate,
              catalogVersion: computed.catalogVersion,
              lastReplannedAt: nowIso,
            },
            ['createdAt', 'updatedAt']
          )
        );
      }

      writes.push(
        buildUpdateWrite(`users/${userId}`, { lastReplannedAt: nowIso }, ['updatedAt'])
      );

      await fsCommit(writes, admin.idToken);
      usersUpdated++;
    }

    const completedAt = new Date().toISOString();
    await fsCommit(
      [
        buildUpdateWrite(
          `replan_jobs/${jobId}`,
          {
            status: 'completed',
            usersUpdated,
            titlesCount: titles.length,
            errorMessage: '',
            completedAt,
          },
          []
        ),
        createAuditLogWrite({
          actorUid: admin.uid,
          actorEmail: admin.email,
          action: 'replan_all',
          targetId: jobId,
          summary: `Re-planned Battle Plans for ${usersUpdated} users across ${titles.length} public titles (${trigger})`,
          diffSummary: JSON.stringify({ trigger, usersUpdated, titlesCount: titles.length }),
        }),
      ],
      admin.idToken
    );

    const jobDoc = await fsGetDoc<ReplanJobRecord>(`replan_jobs/${jobId}`, admin.idToken);
    if (!jobDoc) throw new Error('Replan job completed but could not be loaded.');
    return jobDoc;
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    await fsCommit(
      [
        buildUpdateWrite(
          `replan_jobs/${jobId}`,
          {
            status: 'failed',
            errorMessage: errMsg.slice(0, 1000),
            completedAt: new Date().toISOString(),
          },
          []
        ),
      ],
      admin.idToken
    ).catch(() => {});
    throw err;
  }
}
