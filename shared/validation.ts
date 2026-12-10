import { z } from 'zod';

export const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const OTT_ALLOWED_HOSTS = new Set<string>([
  'disneyplus.com',
  'www.disneyplus.com',
  'hotstar.com',
  'www.hotstar.com',
  'primevideo.com',
  'www.primevideo.com',
  'amazon.com',
  'www.amazon.com',
  'netflix.com',
  'www.netflix.com',
  'tv.apple.com',
  'hulu.com',
  'www.hulu.com',
  'max.com',
  'www.max.com',
  'play.max.com',
  'peacocktv.com',
  'www.peacocktv.com',
  'sonypictures.com',
  'www.sonypictures.com',
  'youtube.com',
  'www.youtube.com',
  'youtu.be',
  'marvel.com',
  'www.marvel.com',
]);

export function validateOttUrl(raw: string): { ok: true; normalized: string } | { ok: false; error: string } {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { ok: true, normalized: '' };
  }
  if (trimmed.length > 500) {
    return { ok: false, error: 'OTT URL must be 500 characters or fewer.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'OTT URL must be a valid URL.' };
  }
  if (parsed.protocol !== 'https:') {
    return { ok: false, error: 'OTT URL must use HTTPS only.' };
  }
  const host = parsed.hostname.toLowerCase();
  if (!OTT_ALLOWED_HOSTS.has(host)) {
    return {
      ok: false,
      error: `OTT host "${host}" is not in the approved streaming allowlist.`,
    };
  }
  return { ok: true, normalized: parsed.toString() };
}

const OttUrlSchema = z
  .string()
  .max(500)
  .default('')
  .superRefine((val, ctx) => {
    const check = validateOttUrl(val);
    if (!check.ok) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: check.error });
    }
  });

const MediaPathSchema = z
  .string()
  .max(500)
  .default('')
  .refine(
    (val) => {
      if (!val) return true;
      if (val.startsWith('/api/uploads/')) return true;
      if (val.startsWith('/') && !val.startsWith('//')) return true;
      try {
        const u = new URL(val);
        if (u.protocol !== 'https:') return false;
        const h = u.hostname.toLowerCase();
        return h === 'image.tmdb.org' || h.endsWith('.public.blob.vercel-storage.com');
      } catch {
        return false;
      }
    },
    { message: 'Media path must be a TMDB path, allowlisted Blob URL, or /api/uploads path.' }
  );

export const TitleImagesSchema = z.object({
  posterPath: MediaPathSchema,
  backdropPath: MediaPathSchema,
  logoPath: MediaPathSchema,
  streakBackdrops: z.array(MediaPathSchema).max(12).default([]),
  posterSource: z.enum(['tmdb', 'upload', 'none']).default('none'),
  backdropSource: z.enum(['tmdb', 'upload', 'none']).default('none'),
  logoSource: z.enum(['tmdb', 'upload', 'none']).default('none'),
});

export const TitleThemeSchema = z.object({
  primaryAccent: z.string().min(3).max(32).default('#C8102E'),
  secondaryAccent: z.string().min(3).max(32).default('#D4AF37'),
  particleStyle: z.string().max(64).default('embers'),
  emblem: z.string().max(64).default('shield'),
});

export const CastMemberSchema = z.object({
  id: z.number().int().optional(),
  name: z.string().max(120),
  character: z.string().max(160).default(''),
  profilePath: z.string().max(300).default(''),
  order: z.number().int().min(0).default(0),
});

export const MediaImageOptionSchema = z.object({
  filePath: z.string().max(300),
  language: z.string().max(16).default(''),
  width: z.number().int().min(0).default(0),
  height: z.number().int().min(0).default(0),
  aspectRatio: z.number().min(0).default(0),
  voteAverage: z.number().min(0).default(0),
});

export const EpisodeSummarySchema = z.object({
  episodeNumber: z.number().int().min(0),
  name: z.string().max(200),
  runtime: z.number().int().min(0).default(0),
  airDate: z.string().max(32).default(''),
});

export const DetailsSnapshotSchema = z.object({
  cast: z.array(CastMemberSchema).max(20).default([]),
  directors: z.array(z.string().max(120)).max(10).default([]),
  creators: z.array(z.string().max(120)).max(10).default([]),
  availablePosters: z.array(MediaImageOptionSchema).max(30).default([]),
  availableBackdrops: z.array(MediaImageOptionSchema).max(30).default([]),
  availableLogos: z.array(MediaImageOptionSchema).max(20).default([]),
  episodesSummary: z.array(EpisodeSummarySchema).max(60).default([]),
});

export const CreateTitleSchema = z.object({
  slug: z
    .string()
    .min(1)
    .max(120)
    .regex(SLUG_REGEX, 'Slug must be lowercase letters, numbers, and hyphens only.')
    .optional(),
  title: z.string().trim().min(1, 'Title is required').max(200),
  originalTitle: z.string().trim().max(200).optional(),
  releaseYear: z.coerce.number().int().min(1900).max(2100),
  releaseDate: z.string().max(32).default(''),
  saga: z.string().trim().min(1).max(100).default('Infinity Saga'),
  type: z.enum(['movie', 'series', 'one-shot', 'special']).default('movie'),
  mediaType: z.enum(['movie', 'tv']).default('movie'),
  visibility: z.enum(['public', 'draft']).default('public'),
  runtimeMinutes: z.coerce.number().int().min(0).max(100000).default(0),
  overview: z.string().max(4000).default(''),
  tagline: z.string().max(400).default(''),
  genres: z.array(z.string().max(60)).max(12).default([]),
  status: z.string().max(64).default('Released'),
  ageRating: z.string().max(32).default(''),
  studio: z.string().max(200).default('Marvel Studios'),
  ottUrl: OttUrlSchema,
  trailerKey: z.string().max(64).default(''),
  postCreditNotes: z.string().max(2000).default(''),
  manualAnalysis: z.string().max(6000).default(''),
  images: TitleImagesSchema.default({
    posterPath: '',
    backdropPath: '',
    logoPath: '',
    streakBackdrops: [],
    posterSource: 'none',
    backdropSource: 'none',
    logoSource: 'none',
  }),
  theme: TitleThemeSchema.default({
    primaryAccent: '#C8102E',
    secondaryAccent: '#D4AF37',
    particleStyle: 'embers',
    emblem: 'shield',
  }),
  detailsSnapshot: DetailsSnapshotSchema.default({
    cast: [],
    directors: [],
    creators: [],
    availablePosters: [],
    availableBackdrops: [],
    availableLogos: [],
    episodesSummary: [],
  }),
  tmdbId: z.coerce.number().int().positive().nullable().optional().default(null),
  seasonNumber: z.coerce.number().int().min(0).max(100).nullable().optional().default(null),
  episodeCount: z.coerce.number().int().min(0).max(500).nullable().optional().default(null),
  episodeRuntimes: z.array(z.coerce.number().int().min(0).max(1000)).max(100).default([]),
  dataSource: z.enum(['tmdb', 'manual', 'mixed']).default('manual'),
  locked: z.boolean().default(false),
  manualOverrides: z.array(z.string().max(64)).max(30).default([]),
  verificationStatus: z.enum(['verified', 'needs_review', 'unmatched']).optional(),
  matchConfidence: z.coerce.number().min(0).max(100).optional(),
  positionMode: z.enum(['end', 'start', 'before', 'after', 'exact']).default('end'),
  anchorSlug: z.string().max(120).optional(),
  targetOrder: z.coerce.number().int().min(1).max(10000).optional(),
});

export const UpdateTitleSchema = CreateTitleSchema.partial().extend({
  markManualOverride: z.boolean().optional().default(true),
  clearManualOverrides: z.array(z.string().max(64)).max(30).optional(),
});

export const ReorderTitlesSchema = z.object({
  orderedSlugs: z.array(z.string().regex(SLUG_REGEX)).min(1).max(1000),
});

export const ResyncApplySchema = z.object({
  applyFields: z.array(z.string().max(64)).max(30).optional(),
  overrideManualFields: z.array(z.string().max(64)).max(30).optional(),
  forceUnlocked: z.boolean().optional(),
  seasonNumber: z.coerce.number().int().min(0).max(100).nullable().optional(),
});

export const ChangeMatchSchema = z.object({
  tmdbId: z.coerce.number().int().positive(),
  mediaType: z.enum(['movie', 'tv']),
  seasonNumber: z.coerce.number().int().min(0).max(100).nullable().optional().default(null),
  overwriteManualFields: z.boolean().default(false),
});

export const ResolveVerificationSchema = z.object({
  action: z.enum(['approve', 'rematch', 'manual']),
  tmdbId: z.coerce.number().int().positive().optional(),
  mediaType: z.enum(['movie', 'tv']).optional(),
  seasonNumber: z.coerce.number().int().min(0).max(100).nullable().optional(),
  images: TitleImagesSchema.optional(),
});

export const ProgressUpdateSchema = z.object({
  status: z.enum(['unwatched', 'watching', 'watched']),
  watchedMinutes: z.coerce.number().int().min(0).max(100000).default(0),
  completedEpisodes: z.coerce.number().int().min(0).max(500).default(0),
  rating: z.coerce.number().min(0).max(10).default(0),
});

export const BattlePlanSettingsSchema = z.object({
  dailyMinutesBudget: z.coerce.number().int().min(15).max(720),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format'),
  preferredDays: z.array(z.coerce.number().int().min(0).max(6)).min(1).max(7),
  ticketDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD format').optional(),
  ticketTime: z.string().regex(/^\d{2}:\d{2}$/, 'Use HH:mm format').optional(),
  timezone: z.string().trim().min(1).max(64).optional(),
  bufferHours: z.coerce.number().int().min(0).max(48).optional(),
  weekdayBudgetHours: z.coerce.number().int().min(1).max(12).optional(),
  weekendBudgetHours: z.coerce.number().int().min(1).max(16).optional(),
  theaterName: z.string().trim().max(120).optional(),
});

export const ReplanAllSchema = z.object({
  confirmed: z.literal(true, {
    message: 'Explicit confirmation is required to re-plan all users.',
  }),
});

export const TmdbSearchQuerySchema = z.object({
  q: z.string().trim().min(1, 'Search query is required').max(150),
  year: z.coerce.number().int().min(1900).max(2100).optional(),
  type: z.enum(['all', 'movie', 'tv']).default('all'),
});

export function slugifyTitle(title: string, seasonNumber?: number | null): string {
  const base = title
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 108)
    .replace(/-+$/g, '');
  const cleanBase = base || 'untitled';
  if (typeof seasonNumber === 'number' && seasonNumber > 0) {
    const alreadyHasSeason =
      cleanBase.endsWith(`-season-${seasonNumber}`) ||
      cleanBase.endsWith(`-s${seasonNumber}`);
    if (alreadyHasSeason) {
      return cleanBase;
    }
    return `${cleanBase}-s${seasonNumber}`;
  }
  return cleanBase;
}
