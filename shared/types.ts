export type TitleType = 'movie' | 'series' | 'one-shot' | 'special';
export type MediaType = 'movie' | 'tv';
export type Visibility = 'public' | 'draft';
export type DataSource = 'tmdb' | 'manual' | 'mixed';
export type VerificationStatus = 'verified' | 'needs_review' | 'unmatched';
export type ImageSource = 'tmdb' | 'upload' | 'none';
export type ImageSlot = 'poster' | 'backdrop' | 'logo';
export type ProgressStatus = 'unwatched' | 'watching' | 'watched';
export type UserRole = 'user' | 'admin';

export type TmdbImageSize = 'w342' | 'w780' | 'w1280' | 'original';

export interface TitleImages {
  posterPath: string;
  backdropPath: string;
  logoPath: string;
  streakBackdrops: string[];
  posterSource: ImageSource;
  backdropSource: ImageSource;
  logoSource: ImageSource;
}

export interface TitleTheme {
  primaryAccent: string;
  secondaryAccent: string;
  particleStyle: string;
  emblem: string;
}

export interface CastMember {
  id?: number;
  name: string;
  character: string;
  profilePath: string;
  order: number;
}

export interface CrewMember {
  id?: number;
  name: string;
  job: string;
  profilePath: string;
}

export interface MediaImageOption {
  filePath: string;
  language: string;
  width: number;
  height: number;
  aspectRatio: number;
  voteAverage: number;
}

export interface EpisodeSummary {
  episodeNumber: number;
  name: string;
  runtime: number;
  airDate: string;
}

export interface DetailsSnapshot {
  cast: CastMember[];
  directors: string[];
  creators: string[];
  availablePosters: MediaImageOption[];
  availableBackdrops: MediaImageOption[];
  availableLogos: MediaImageOption[];
  episodesSummary: EpisodeSummary[];
}

export interface TitleRecord {
  id: string;
  slug: string;
  order: number;
  title: string;
  originalTitle: string;
  releaseYear: number;
  releaseDate: string;
  saga: string;
  type: TitleType;
  mediaType: MediaType;
  visibility: Visibility;
  runtimeMinutes: number;
  overview: string;
  tagline: string;
  genres: string[];
  status: string;
  ageRating: string;
  studio: string;
  ottUrl: string;
  trailerKey: string;
  postCreditNotes: string;
  manualAnalysis: string;
  images: TitleImages;
  theme: TitleTheme;
  detailsSnapshot: DetailsSnapshot;
  tmdbId: number | null;
  seasonNumber: number | null;
  episodeCount: number | null;
  episodeRuntimes: number[];
  dataSource: DataSource;
  syncedAt: string | null;
  locked: boolean;
  manualOverrides: string[];
  verificationStatus: VerificationStatus;
  matchConfidence: number;
  createdAt: string;
  updatedAt: string;
}

export interface UserProgress {
  userId: string;
  titleId: string;
  status: ProgressStatus;
  watchedMinutes: number;
  completedEpisodes: number;
  rating: number;
  createdAt: string;
  updatedAt: string;
}

export interface TitleListItem {
  id: string;
  slug: string;
  order: number;
  title: string;
  originalTitle: string;
  releaseYear: number;
  releaseDate: string;
  saga: string;
  type: TitleType;
  mediaType: MediaType;
  visibility: Visibility;
  runtimeMinutes: number;
  episodeCount: number | null;
  seasonNumber: number | null;
  genres: string[];
  ageRating: string;
  ottUrl: string;
  trailerKey: string;
  posterThumbnailUrl: string | null;
  backdropUrl: string | null;
  logoUrl: string | null;
  images: TitleImages;
  theme: TitleTheme;
  tmdbId: number | null;
  dataSource: DataSource;
  syncedAt: string | null;
  locked: boolean;
  verificationStatus: VerificationStatus;
  matchConfidence: number;
  progress: UserProgress | null;
}

export interface TitleDetailResponse extends TitleRecord {
  resolvedImages: {
    poster: { w342: string | null; w780: string | null; original: string | null };
    backdrop: { w780: string | null; w1280: string | null; original: string | null };
    logo: { w342: string | null; original: string | null };
    streakBackdrops: string[];
  };
  progress: UserProgress | null;
}

export interface StreakEntry {
  slug: string;
  order: number;
  title: string;
  saga: string;
  type: TitleType;
  releaseYear: number;
  runtimeMinutes: number;
  episodeCount: number | null;
  ottUrl: string;
  theme: TitleTheme;
  posterUrl: string | null;
  rotationBackdrops: string[];
  logoUrl: string | null;
  progressStatus: ProgressStatus;
}

export interface AdminUserSummary {
  uid: string;
  email: string;
  displayName: string;
  role: UserRole;
  lastReplannedAt: string;
  createdAt: string;
  updatedAt: string;
  watchedCount: number;
  watchingCount: number;
  dailyMinutesBudget: number | null;
  estimatedFinishDate: string | null;
}

export interface AdminSystemFlags {
  tmdbAutoSyncEnabled: boolean;
  nightlyReplanEnabled: boolean;
  streakParticlesEnabled: boolean;
  spoilerBlurDefault: boolean;
  allowGuestMode: boolean;
  maintenanceBanner: string;
}

export interface AdminDashboardSummary {
  catalog: {
    total: number;
    publicCount: number;
    draftCount: number;
    verifiedCount: number;
    needsReviewCount: number;
    unmatchedCount: number;
    missingArtworkCount: number;
    analysisPopulatedCount: number;
    totalRuntimeMinutes: number;
    sagas: { saga: string; count: number; verified: number }[];
  };
  usersCount: number;
  recentAuditLogs: AuditLogEntry[];
  recentReplanJobs: ReplanJobRecord[];
  flags: AdminSystemFlags;
}

export type TicketPaceStatus =
  | 'completed'
  | 'ahead'
  | 'on_track'
  | 'tight'
  | 'behind'
  | 'overdue';

export interface BattlePlanScheduleItem {
  slug: string;
  order: number;
  title: string;
  saga: string;
  type: TitleType;
  runtimeMinutes: number;
  remainingMinutes: number;
  scheduledDate: string;
  status: ProgressStatus;
}

export interface BattlePlanRecord {
  userId: string;
  dailyMinutesBudget: number;
  startDate: string;
  preferredDays: number[];
  ticketDate?: string;
  ticketTime?: string;
  timezone?: string;
  bufferHours?: number;
  weekdayBudgetHours?: number;
  weekendBudgetHours?: number;
  theaterName?: string;
  scheduleItems: BattlePlanScheduleItem[];
  totalRemainingMinutes: number;
  estimatedFinishDate: string;
  catalogVersion: string;
  lastReplannedAt: string;
  createdAt: string;
  updatedAt: string;
}

export interface TmdbSearchCandidate {
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  originalTitle: string;
  year: number | null;
  releaseDate: string;
  posterPath: string;
  posterThumbnailUrl: string | null;
  backdropPath: string;
  overviewSnippet: string;
  voteAverage: number;
  popularity: number;
}

export interface TmdbSeasonOption {
  seasonNumber: number;
  name: string;
  episodeCount: number;
  airDate: string;
  posterPath: string;
}

export interface TmdbSeasonPreview {
  seasonNumber: number;
  name: string;
  airDate: string;
  overview: string;
  posterPath: string;
  episodeCount: number;
  episodeRuntimes: number[];
  totalRuntimeMinutes: number;
  episodesSummary: EpisodeSummary[];
}

export interface TmdbPreviewPayload {
  tmdbId: number;
  mediaType: MediaType;
  title: string;
  originalTitle: string;
  releaseDate: string;
  releaseYear: number;
  runtimeMinutes: number;
  overview: string;
  tagline: string;
  genres: string[];
  status: string;
  ageRating: string;
  studio: string;
  credits: {
    cast: CastMember[];
    directors: string[];
    creators: string[];
  };
  images: {
    posters: MediaImageOption[];
    backdrops: MediaImageOption[];
    logos: MediaImageOption[];
  };
  videos: {
    officialTrailerKey: string;
    trailers: { key: string; name: string; official: boolean; type: string }[];
  };
  seasons: TmdbSeasonOption[];
  selectedSeason: TmdbSeasonPreview | null;
}

export interface ResyncDiffField {
  field: string;
  currentValue: unknown;
  incomingValue: unknown;
  isManualOverride: boolean;
  willApplyByDefault: boolean;
}

export interface ResyncDiffResponse {
  titleId: string;
  slug: string;
  tmdbId: number;
  locked: boolean;
  manualOverrides: string[];
  diffs: ResyncDiffField[];
  incomingPreview: TmdbPreviewPayload;
}

export type AuditAction =
  | 'create_title'
  | 'update_title'
  | 'delete_title'
  | 'reorder_titles'
  | 'resync_title'
  | 'seed_catalog'
  | 'bulk_sync'
  | 'resolve_verification'
  | 'replan_all'
  | 'upload_image';

export interface AuditLogEntry {
  id: string;
  actorUid: string;
  actorEmail: string;
  action: AuditAction;
  targetId: string;
  summary: string;
  diffSummary: string;
  createdAt: string;
}

export interface ReplanJobRecord {
  id: string;
  actorUid: string;
  trigger: 'manual' | 'nightly' | 'catalog_change';
  status: 'running' | 'completed' | 'failed';
  usersUpdated: number;
  titlesCount: number;
  errorMessage: string;
  createdAt: string;
  completedAt: string;
}

export interface BulkSyncReport {
  processed: number;
  syncedHighConfidence: number;
  flaggedForReview: number;
  unmatched: number;
  skippedLocked: number;
  errors: { slug: string; message: string }[];
}

export interface AuthMeResponse {
  authenticated: boolean;
  uid: string | null;
  email: string | null;
  emailVerified: boolean;
  displayName: string | null;
  role: UserRole | null;
  isAdmin: boolean;
  serverConfig: {
    tmdbConfigured: boolean;
    blobConfigured: boolean;
    projectId: string;
    databaseId: string;
  };
}

const TMDB_IMAGE_BASE = 'https://image.tmdb.org/t/p';

export function isAllowedMediaUrl(value: string): boolean {
  if (!value) return false;
  if (value.startsWith('/api/uploads/')) return true;
  if (value.startsWith('/') && !value.startsWith('//')) return true;
  try {
    const parsed = new URL(value);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    if (host === 'image.tmdb.org') return true;
    if (host.endsWith('.public.blob.vercel-storage.com')) return true;
    return false;
  } catch {
    return false;
  }
}

export function resolveMediaUrl(
  pathOrUrl: string | null | undefined,
  size: TmdbImageSize = 'w780'
): string | null {
  if (!pathOrUrl) return null;
  const trimmed = pathOrUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/api/uploads/')) {
    return trimmed;
  }
  if (trimmed.startsWith('https://')) {
    return isAllowedMediaUrl(trimmed) ? trimmed : null;
  }
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return `${TMDB_IMAGE_BASE}/${size}${trimmed}`;
  }
  return null;
}

export function buildMediaSrcSet(pathOrUrl: string | null | undefined): string | undefined {
  if (!pathOrUrl || !pathOrUrl.startsWith('/') || pathOrUrl.startsWith('/api/uploads/')) {
    return undefined;
  }
  return [
    `${TMDB_IMAGE_BASE}/w342${pathOrUrl} 342w`,
    `${TMDB_IMAGE_BASE}/w780${pathOrUrl} 780w`,
    `${TMDB_IMAGE_BASE}/w1280${pathOrUrl} 1280w`,
  ].join(', ');
}
