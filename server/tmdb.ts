import crypto from 'crypto';
import type {
  CastMember,
  EpisodeSummary,
  MediaImageOption,
  MediaType,
  TmdbPreviewPayload,
  TmdbSearchCandidate,
  TmdbSeasonOption,
  TmdbSeasonPreview,
} from '../shared/types.js';
import { resolveMediaUrl } from '../shared/types.js';
import { buildCreateWrite, buildUpdateWrite, fsCommit, fsGetDoc } from './firestoreRest.js';

const TMDB_BASE_URL = 'https://api.themoviedb.org/3';
const SEARCH_TTL_MS = 15 * 60 * 1000; // 15 minutes
const DETAIL_TTL_MS = 12 * 60 * 60 * 1000; // 12 hours

interface CacheItem {
  value: unknown;
  expiresAt: number;
}

const memoryCache = new Map<string, CacheItem>();
const MAX_MEMORY_CACHE_ITEMS = 400;

export class TmdbError extends Error {
  status: number;
  code: 'TMDB_NOT_CONFIGURED' | 'TMDB_RATE_LIMITED' | 'TMDB_UPSTREAM_ERROR' | 'TMDB_NOT_FOUND';
  constructor(
    status: number,
    code: 'TMDB_NOT_CONFIGURED' | 'TMDB_RATE_LIMITED' | 'TMDB_UPSTREAM_ERROR' | 'TMDB_NOT_FOUND',
    message: string
  ) {
    super(message);
    this.name = 'TmdbError';
    this.status = status;
    this.code = code;
  }
}

export function isTmdbConfigured(): boolean {
  return Boolean((process.env.TMDB_API_KEY || '').trim());
}

function getTmdbKey(): string {
  const key = (process.env.TMDB_API_KEY || '').trim();
  if (!key) {
    throw new TmdbError(
      503,
      'TMDB_NOT_CONFIGURED',
      'TMDB_API_KEY is not configured in server environment variables. You can still create or edit titles manually.'
    );
  }
  return key;
}

function cacheKeyHash(prefix: string, rawKey: string): string {
  const digest = crypto.createHash('sha256').update(rawKey).digest('hex').slice(0, 40);
  return `${prefix}_${digest}`;
}

function setMemoryCache(key: string, value: unknown, ttlMs: number) {
  if (memoryCache.size >= MAX_MEMORY_CACHE_ITEMS) {
    const firstKey = memoryCache.keys().next().value;
    if (firstKey) memoryCache.delete(firstKey);
  }
  memoryCache.set(key, { value, expiresAt: Date.now() + ttlMs });
}

async function getCached<T>(
  key: string,
  idToken?: string
): Promise<T | null> {
  const now = Date.now();
  const mem = memoryCache.get(key);
  if (mem && mem.expiresAt > now) {
    return mem.value as T;
  }
  if (mem) {
    memoryCache.delete(key);
  }

  if (idToken) {
    try {
      const doc = await fsGetDoc<{ payload?: T; expiresAtMs?: number }>(
        `tmdb_cache/${key}`,
        idToken
      );
      if (doc && typeof doc.expiresAtMs === 'number' && doc.expiresAtMs > now && doc.payload) {
        setMemoryCache(key, doc.payload, doc.expiresAtMs - now);
        return doc.payload;
      }
    } catch {
      // Cache lookup failure should never break TMDB calls
    }
  }
  return null;
}

async function setCached(
  key: string,
  kind: 'search' | 'movie' | 'tv' | 'season',
  payload: Record<string, unknown>,
  ttlMs: number,
  idToken?: string
): Promise<void> {
  setMemoryCache(key, payload, ttlMs);
  if (!idToken) return;
  const expiresAtMs = Date.now() + ttlMs;
  try {
    const existing = await fsGetDoc(`tmdb_cache/${key}`, idToken);
    const write = existing
      ? buildUpdateWrite(`tmdb_cache/${key}`, { payload, expiresAtMs }, ['updatedAt'])
      : buildCreateWrite(
          `tmdb_cache/${key}`,
          { cacheKey: key, kind, payload, expiresAtMs },
          ['createdAt', 'updatedAt']
        );
    await fsCommit([write], idToken);
  } catch {
    // Non-fatal: Firestore cache write skipped
  }
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function tmdbFetchJson<T>(
  endpointPath: string,
  params: Record<string, string | number | undefined> = {}
): Promise<T> {
  const key = getTmdbKey();
  const isV4Token = key.length > 60 || key.includes('.');
  const url = new URL(`${TMDB_BASE_URL}${endpointPath}`);

  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== '') {
      url.searchParams.set(k, String(v));
    }
  }
  if (!isV4Token) {
    url.searchParams.set('api_key', key);
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  if (isV4Token) {
    headers.Authorization = `Bearer ${key}`;
  }

  const maxAttempts = 4;
  let lastError: Error | null = null;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 12000);
      const res = await fetch(url.toString(), { headers, signal: controller.signal });
      clearTimeout(timeout);

      if (res.ok) {
        return (await res.json()) as T;
      }

      if (res.status === 404) {
        throw new TmdbError(404, 'TMDB_NOT_FOUND', 'Requested TMDB resource was not found.');
      }

      if (res.status === 401 || res.status === 403) {
        throw new TmdbError(
          502,
          'TMDB_UPSTREAM_ERROR',
          'TMDB rejected the configured TMDB_API_KEY. Check the key or create the title manually.'
        );
      }

      if (res.status === 429 || res.status >= 500) {
        const retryAfterHeader = res.headers.get('retry-after');
        const retryAfterMs = retryAfterHeader ? Number(retryAfterHeader) * 1000 : 0;
        const backoffMs = Math.max(retryAfterMs, Math.min(4000, 350 * 2 ** attempt + Math.random() * 200));
        if (attempt < maxAttempts - 1) {
          await sleep(backoffMs);
          continue;
        }
        throw new TmdbError(
          res.status === 429 ? 429 : 503,
          res.status === 429 ? 'TMDB_RATE_LIMITED' : 'TMDB_UPSTREAM_ERROR',
          res.status === 429
            ? 'TMDB rate limit reached after retries. Try again shortly or create manually.'
            : `TMDB service temporarily unavailable (HTTP ${res.status}). Manual creation remains available.`
        );
      }

      throw new TmdbError(502, 'TMDB_UPSTREAM_ERROR', `TMDB request failed with HTTP ${res.status}.`);
    } catch (err) {
      if (err instanceof TmdbError) {
        throw err;
      }
      lastError = err instanceof Error ? err : new Error(String(err));
      if (attempt < maxAttempts - 1) {
        await sleep(350 * 2 ** attempt + Math.random() * 150);
        continue;
      }
    }
  }

  throw new TmdbError(
    503,
    'TMDB_UPSTREAM_ERROR',
    `Could not reach TMDB (${lastError?.message || 'network timeout'}). You can still create titles manually.`
  );
}

interface TmdbRawSearchItem {
  id: number;
  media_type?: string;
  title?: string;
  original_title?: string;
  name?: string;
  original_name?: string;
  release_date?: string;
  first_air_date?: string;
  poster_path?: string | null;
  backdrop_path?: string | null;
  overview?: string;
  vote_average?: number;
  popularity?: number;
}

function normalizeCandidate(item: TmdbRawSearchItem, fallbackType: MediaType): TmdbSearchCandidate {
  const mediaType: MediaType =
    item.media_type === 'tv' || fallbackType === 'tv' ? 'tv' : 'movie';
  const title = (mediaType === 'tv' ? item.name : item.title) || item.title || item.name || 'Untitled';
  const originalTitle =
    (mediaType === 'tv' ? item.original_name : item.original_title) || title;
  const releaseDate = (mediaType === 'tv' ? item.first_air_date : item.release_date) || '';
  const yearNum = releaseDate ? Number(releaseDate.slice(0, 4)) : NaN;
  const overview = (item.overview || '').trim();
  const overviewSnippet =
    overview.length > 220 ? `${overview.slice(0, 217).trim()}...` : overview;
  const posterPath = item.poster_path || '';

  return {
    tmdbId: item.id,
    mediaType,
    title,
    originalTitle,
    year: Number.isFinite(yearNum) && yearNum > 1800 ? yearNum : null,
    releaseDate,
    posterPath,
    posterThumbnailUrl: resolveMediaUrl(posterPath, 'w342'),
    backdropPath: item.backdrop_path || '',
    overviewSnippet,
    voteAverage: Number((item.vote_average || 0).toFixed(1)),
    popularity: Number((item.popularity || 0).toFixed(2)),
  };
}

export async function searchTmdb(params: {
  query: string;
  year?: number;
  type: 'all' | 'movie' | 'tv';
  idToken?: string;
}): Promise<{ candidates: TmdbSearchCandidate[]; cached: boolean }> {
  const cleanQuery = params.query.trim();
  const key = cacheKeyHash(
    'search',
    `${params.type}|${params.year || ''}|${cleanQuery.toLowerCase()}`
  );

  const cached = await getCached<{ candidates: TmdbSearchCandidate[] }>(key, params.idToken);
  if (cached?.candidates) {
    return { candidates: cached.candidates, cached: true };
  }

  let candidates: TmdbSearchCandidate[] = [];

  if (params.type === 'movie') {
    const data = await tmdbFetchJson<{ results?: TmdbRawSearchItem[] }>('/search/movie', {
      query: cleanQuery,
      year: params.year,
      include_adult: 'false',
      language: 'en-US',
      page: 1,
    });
    candidates = (data.results || []).slice(0, 10).map((item) => normalizeCandidate(item, 'movie'));
  } else if (params.type === 'tv') {
    const data = await tmdbFetchJson<{ results?: TmdbRawSearchItem[] }>('/search/tv', {
      query: cleanQuery,
      first_air_date_year: params.year,
      include_adult: 'false',
      language: 'en-US',
      page: 1,
    });
    candidates = (data.results || []).slice(0, 10).map((item) => normalizeCandidate(item, 'tv'));
  } else {
    // Search both movie + tv (parallel when year is specified, or /search/multi otherwise)
    if (params.year) {
      const [movies, shows] = await Promise.all([
        tmdbFetchJson<{ results?: TmdbRawSearchItem[] }>('/search/movie', {
          query: cleanQuery,
          year: params.year,
          include_adult: 'false',
          language: 'en-US',
          page: 1,
        }),
        tmdbFetchJson<{ results?: TmdbRawSearchItem[] }>('/search/tv', {
          query: cleanQuery,
          first_air_date_year: params.year,
          include_adult: 'false',
          language: 'en-US',
          page: 1,
        }),
      ]);
      const combined = [
        ...(movies.results || []).map((r) => normalizeCandidate(r, 'movie')),
        ...(shows.results || []).map((r) => normalizeCandidate(r, 'tv')),
      ];
      combined.sort((a, b) => b.popularity - a.popularity);
      candidates = combined.slice(0, 10);
    } else {
      const data = await tmdbFetchJson<{ results?: TmdbRawSearchItem[] }>('/search/multi', {
        query: cleanQuery,
        include_adult: 'false',
        language: 'en-US',
        page: 1,
      });
      candidates = (data.results || [])
        .filter((r) => r.media_type === 'movie' || r.media_type === 'tv')
        .slice(0, 10)
        .map((r) => normalizeCandidate(r, r.media_type === 'tv' ? 'tv' : 'movie'));
    }
  }

  await setCached(key, 'search', { candidates }, SEARCH_TTL_MS, params.idToken);
  return { candidates, cached: false };
}

function mapImages(rawList: unknown[] | undefined, maxItems: number): MediaImageOption[] {
  if (!Array.isArray(rawList)) return [];
  return rawList
    .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object'))
    .map((img) => ({
      filePath: typeof img.file_path === 'string' ? img.file_path : '',
      language: typeof img.iso_639_1 === 'string' ? img.iso_639_1 : 'und',
      width: typeof img.width === 'number' ? Math.round(img.width) : 0,
      height: typeof img.height === 'number' ? Math.round(img.height) : 0,
      aspectRatio: typeof img.aspect_ratio === 'number' ? Number(img.aspect_ratio.toFixed(2)) : 0,
      voteAverage: typeof img.vote_average === 'number' ? Number(img.vote_average.toFixed(1)) : 0,
    }))
    .filter((img) => Boolean(img.filePath))
    .slice(0, maxItems);
}

function extractMovieAgeRating(releaseDates: unknown): string {
  const results = (releaseDates as { results?: { iso_3166_1?: string; release_dates?: { certification?: string }[] }[] })?.results;
  if (!Array.isArray(results)) return '';
  const us = results.find((r) => r.iso_3166_1 === 'US');
  const pickFrom = us || results[0];
  if (!pickFrom?.release_dates) return '';
  const cert = pickFrom.release_dates.find((rd) => rd.certification && rd.certification.trim());
  return (cert?.certification?.trim() || '').slice(0, 32);
}

function extractTvAgeRating(contentRatings: unknown): string {
  const results = (contentRatings as { results?: { iso_3166_1?: string; rating?: string }[] })?.results;
  if (!Array.isArray(results)) return '';
  const us = results.find((r) => r.iso_3166_1 === 'US');
  return (us?.rating || results[0]?.rating || '').trim().slice(0, 32);
}

function extractTrailers(videos: unknown): {
  officialTrailerKey: string;
  trailers: { key: string; name: string; official: boolean; type: string }[];
} {
  const results = (videos as { results?: Record<string, unknown>[] })?.results;
  if (!Array.isArray(results)) {
    return { officialTrailerKey: '', trailers: [] };
  }
  const yt = results
    .filter((v) => v.site === 'YouTube' && typeof v.key === 'string')
    .map((v) => ({
      key: String(v.key),
      name: String(v.name || 'Trailer'),
      official: Boolean(v.official),
      type: String(v.type || 'Trailer'),
    }));

  const officialTrailer =
    yt.find((v) => v.official && v.type.toLowerCase() === 'trailer') ||
    yt.find((v) => v.type.toLowerCase() === 'trailer') ||
    yt[0];

  return {
    officialTrailerKey: officialTrailer?.key || '',
    trailers: yt.slice(0, 8),
  };
}

export async function fetchTmdbSeason(params: {
  tmdbId: number;
  seasonNumber: number;
  idToken?: string;
}): Promise<TmdbSeasonPreview> {
  const key = cacheKeyHash('season', `tv_${params.tmdbId}_s_${params.seasonNumber}`);
  const cached = await getCached<TmdbSeasonPreview>(key, params.idToken);
  if (cached) return cached;

  const raw = await tmdbFetchJson<Record<string, unknown>>(
    `/tv/${params.tmdbId}/season/${params.seasonNumber}`,
    {
      language: 'en-US',
      append_to_response: 'images',
      include_image_language: 'en,null',
    }
  );

  const rawEpisodes = Array.isArray(raw.episodes) ? (raw.episodes as Record<string, unknown>[]) : [];
  const episodesSummary: EpisodeSummary[] = rawEpisodes.slice(0, 60).map((ep, idx) => ({
    episodeNumber: typeof ep.episode_number === 'number' ? ep.episode_number : idx + 1,
    name: typeof ep.name === 'string' ? ep.name.slice(0, 200) : `Episode ${idx + 1}`,
    runtime: typeof ep.runtime === 'number' && ep.runtime > 0 ? Math.round(ep.runtime) : 0,
    airDate: typeof ep.air_date === 'string' ? ep.air_date : '',
  }));

  const episodeRuntimes = episodesSummary.map((e) => e.runtime);
  const totalRuntimeMinutes = episodeRuntimes.reduce((acc, r) => acc + r, 0);

  const preview: TmdbSeasonPreview = {
    seasonNumber: params.seasonNumber,
    name: typeof raw.name === 'string' ? raw.name : `Season ${params.seasonNumber}`,
    airDate: typeof raw.air_date === 'string' ? raw.air_date : '',
    overview: typeof raw.overview === 'string' ? raw.overview.slice(0, 4000) : '',
    posterPath: typeof raw.poster_path === 'string' ? raw.poster_path : '',
    episodeCount: rawEpisodes.length,
    episodeRuntimes,
    totalRuntimeMinutes,
    episodesSummary,
  };

  await setCached(key, 'season', preview as unknown as Record<string, unknown>, DETAIL_TTL_MS, params.idToken);
  return preview;
}

export async function fetchTmdbPreview(params: {
  mediaType: MediaType;
  tmdbId: number;
  seasonNumber?: number | null;
  idToken?: string;
}): Promise<TmdbPreviewPayload> {
  const key = cacheKeyHash(params.mediaType, `${params.mediaType}_${params.tmdbId}`);
  let basePreview = await getCached<TmdbPreviewPayload>(key, params.idToken);

  if (!basePreview) {
    const append =
      params.mediaType === 'movie'
        ? 'credits,images,videos,release_dates'
        : 'credits,images,videos,content_ratings';

    const raw = await tmdbFetchJson<Record<string, unknown>>(
      `/${params.mediaType}/${params.tmdbId}`,
      {
        language: 'en-US',
        append_to_response: append,
        include_image_language: 'en,null',
      }
    );

    const credits = (raw.credits || {}) as {
      cast?: Record<string, unknown>[];
      crew?: Record<string, unknown>[];
    };

    const cast: CastMember[] = (credits.cast || []).slice(0, 16).map((c, idx) => ({
      id: typeof c.id === 'number' ? c.id : undefined,
      name: String(c.name || 'Unknown').slice(0, 120),
      character: String(c.character || '').slice(0, 160),
      profilePath: typeof c.profile_path === 'string' ? c.profile_path : '',
      order: typeof c.order === 'number' ? c.order : idx,
    }));

    const directors = Array.from(
      new Set(
        (credits.crew || [])
          .filter((c) => c.job === 'Director' && typeof c.name === 'string')
          .map((c) => String(c.name).slice(0, 120))
      )
    ).slice(0, 10);

    const creators = Array.isArray(raw.created_by)
      ? (raw.created_by as Record<string, unknown>[])
          .map((c) => String(c.name || '').slice(0, 120))
          .filter(Boolean)
          .slice(0, 10)
      : [];

    const imagesRaw = (raw.images || {}) as {
      posters?: unknown[];
      backdrops?: unknown[];
      logos?: unknown[];
    };
    const posters = mapImages(imagesRaw.posters, 24);
    const backdrops = mapImages(imagesRaw.backdrops, 24);
    const logos = mapImages(imagesRaw.logos, 16);

    // Ensure main poster/backdrop appear first if missing from gallery list
    if (typeof raw.poster_path === 'string' && raw.poster_path && !posters.some((p) => p.filePath === raw.poster_path)) {
      posters.unshift({
        filePath: raw.poster_path,
        language: 'en',
        width: 0,
        height: 0,
        aspectRatio: 0.67,
        voteAverage: 0,
      });
    }
    if (
      typeof raw.backdrop_path === 'string' &&
      raw.backdrop_path &&
      !backdrops.some((b) => b.filePath === raw.backdrop_path)
    ) {
      backdrops.unshift({
        filePath: raw.backdrop_path,
        language: 'en',
        width: 0,
        height: 0,
        aspectRatio: 1.78,
        voteAverage: 0,
      });
    }

    const genres = Array.isArray(raw.genres)
      ? (raw.genres as { name?: string }[])
          .map((g) => String(g.name || '').trim())
          .filter(Boolean)
          .slice(0, 12)
      : [];

    const companies = Array.isArray(raw.production_companies)
      ? (raw.production_companies as { name?: string }[])
          .map((c) => String(c.name || '').trim())
          .filter(Boolean)
      : [];

    const releaseDate = String(
      params.mediaType === 'movie' ? raw.release_date || '' : raw.first_air_date || ''
    );
    const parsedYear = Number(releaseDate.slice(0, 4));
    const releaseYear = Number.isFinite(parsedYear) && parsedYear > 1800 ? parsedYear : new Date().getFullYear();

    const seasons: TmdbSeasonOption[] =
      params.mediaType === 'tv' && Array.isArray(raw.seasons)
        ? (raw.seasons as Record<string, unknown>[])
            .filter((s) => typeof s.season_number === 'number')
            .map((s) => ({
              seasonNumber: Number(s.season_number),
              name: String(s.name || `Season ${s.season_number}`),
              episodeCount: typeof s.episode_count === 'number' ? s.episode_count : 0,
              airDate: typeof s.air_date === 'string' ? s.air_date : '',
              posterPath: typeof s.poster_path === 'string' ? s.poster_path : '',
            }))
        : [];

    const avgEpisodeRuntime =
      Array.isArray(raw.episode_run_time) && typeof raw.episode_run_time[0] === 'number'
        ? Math.round(raw.episode_run_time[0])
        : 0;

    basePreview = {
      tmdbId: params.tmdbId,
      mediaType: params.mediaType,
      title: String(params.mediaType === 'movie' ? raw.title || '' : raw.name || '').slice(0, 200),
      originalTitle: String(
        params.mediaType === 'movie' ? raw.original_title || raw.title || '' : raw.original_name || raw.name || ''
      ).slice(0, 200),
      releaseDate,
      releaseYear,
      runtimeMinutes:
        params.mediaType === 'movie'
          ? typeof raw.runtime === 'number'
            ? Math.round(raw.runtime)
            : 0
          : avgEpisodeRuntime,
      overview: String(raw.overview || '').slice(0, 4000),
      tagline: String(raw.tagline || '').slice(0, 400),
      genres,
      status: String(raw.status || 'Released').slice(0, 64),
      ageRating:
        params.mediaType === 'movie'
          ? extractMovieAgeRating(raw.release_dates)
          : extractTvAgeRating(raw.content_ratings),
      studio: (companies[0] || 'Marvel Studios').slice(0, 200),
      credits: { cast, directors, creators },
      images: { posters, backdrops, logos },
      videos: extractTrailers(raw.videos),
      seasons,
      selectedSeason: null,
    };

    await setCached(
      key,
      params.mediaType,
      basePreview as unknown as Record<string, unknown>,
      DETAIL_TTL_MS,
      params.idToken
    );
  }

  let selectedSeason: TmdbSeasonPreview | null = null;
  if (params.mediaType === 'tv') {
    const requestedSeason =
      typeof params.seasonNumber === 'number'
        ? params.seasonNumber
        : basePreview.seasons.find((s) => s.seasonNumber >= 1)?.seasonNumber ?? null;
    if (requestedSeason !== null) {
      try {
        selectedSeason = await fetchTmdbSeason({
          tmdbId: params.tmdbId,
          seasonNumber: requestedSeason,
          idToken: params.idToken,
        });
      } catch {
        selectedSeason = null;
      }
    }
  }

  const enriched: TmdbPreviewPayload = {
    ...basePreview,
    selectedSeason,
    runtimeMinutes:
      selectedSeason && selectedSeason.totalRuntimeMinutes > 0
        ? selectedSeason.totalRuntimeMinutes
        : basePreview.runtimeMinutes,
    releaseDate: selectedSeason?.airDate || basePreview.releaseDate,
    images: {
      ...basePreview.images,
      posters:
        selectedSeason?.posterPath &&
        !basePreview.images.posters.some((p) => p.filePath === selectedSeason.posterPath)
          ? [
              {
                filePath: selectedSeason.posterPath,
                language: 'en',
                width: 0,
                height: 0,
                aspectRatio: 0.67,
                voteAverage: 10,
              },
              ...basePreview.images.posters,
            ]
          : basePreview.images.posters,
    },
  };

  return enriched;
}

function normalizeTitleTokens(s: string): string[] {
  return s
    .toLowerCase()
    .replace(/\bseason\s+\d+\b/g, '')
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length > 1 && !['the', 'of', 'and', 'marvel', 'studios', 'one', 'shot'].includes(t));
}

export function computeMatchConfidence(
  targetTitle: string,
  targetYear: number,
  targetMediaType: MediaType,
  candidate: TmdbSearchCandidate
): number {
  let score = 0;

  if (candidate.mediaType === targetMediaType) {
    score += 25;
  }

  if (candidate.year !== null) {
    const yearDelta = Math.abs(candidate.year - targetYear);
    if (yearDelta === 0) score += 30;
    else if (yearDelta === 1) score += 20;
    else if (yearDelta <= 2) score += 10;
  }

  const targetNorm = targetTitle
    .toLowerCase()
    .replace(/\bseason\s+\d+\b/g, '')
    .replace(/[^a-z0-9]/g, '');
  const candNorm = candidate.title.toLowerCase().replace(/[^a-z0-9]/g, '');

  if (targetNorm && targetNorm === candNorm) {
    score += 45;
  } else {
    const aTokens = new Set(normalizeTitleTokens(targetTitle));
    const bTokens = new Set(normalizeTitleTokens(candidate.title));
    if (aTokens.size > 0 && bTokens.size > 0) {
      let overlap = 0;
      for (const tok of aTokens) {
        if (bTokens.has(tok)) overlap++;
      }
      const jaccard = overlap / (aTokens.size + bTokens.size - overlap);
      score += Math.round(jaccard * 42);
    }
  }

  return Math.max(0, Math.min(100, score));
}
