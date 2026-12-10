import type {
  AdminDashboardSummary,
  AdminSystemFlags,
  AdminUserSummary,
  AuditLogEntry,
  AuthMeResponse,
  BattlePlanRecord,
  BulkSyncReport,
  ImageSlot,
  MediaType,
  ReplanJobRecord,
  ResyncDiffResponse,
  StreakEntry,
  TitleDetailResponse,
  TitleImages,
  TitleListItem,
  TitleRecord,
  TmdbPreviewPayload,
  TmdbSearchCandidate,
  TmdbSeasonPreview,
  UserProgress,
} from '../../shared/types';
import { getCurrentIdToken } from './firebase';

export class ApiError extends Error {
  status: number;
  code?: string;
  issues?: unknown;
  manualFallbackAvailable?: boolean;
  diagnosticLine?: string;
  writeSummary?: string[];

  constructor(status: number, message: string, extra?: Record<string, unknown>) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    if (extra) {
      this.code = typeof extra.code === 'string' ? extra.code : undefined;
      this.issues = extra.issues;
      this.manualFallbackAvailable = Boolean(extra.manualFallbackAvailable);
      this.diagnosticLine =
        typeof extra.diagnosticLine === 'string' ? extra.diagnosticLine : undefined;
      this.writeSummary = Array.isArray(extra.writeSummary)
        ? (extra.writeSummary as string[])
        : undefined;
    }
  }
}

async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getCurrentIdToken();
  const headers = new Headers(init.headers || {});
  headers.set('Accept', 'application/json');
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (init.body && !(init.body instanceof FormData) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(path, { cache: 'no-store', ...init, headers });
  const text = await res.text();
  let json: Record<string, unknown> = {};
  let parsedOk = false;
  if (text) {
    try {
      const parsed = JSON.parse(text) as unknown;
      if (parsed && typeof parsed === 'object') {
        json = parsed as Record<string, unknown>;
        parsedOk = true;
      }
    } catch {
      const trimmed = text.trim();
      const isHtml = trimmed.startsWith('<');
      json = {
        error: isHtml
          ? res.status === 403
            ? 'Access forbidden (HTTP 403). Please verify your admin session and try again.'
            : `Server returned an unexpected HTML error page (HTTP ${res.status}).`
          : trimmed.slice(0, 200),
      };
    }
  }

  if (!res.ok) {
    const message =
      typeof json.error === 'string' && json.error
        ? json.error
        : `Request failed with HTTP ${res.status}`;
    throw new ApiError(res.status, message, json);
  }

  if (!parsedOk) {
    throw new ApiError(502, 'Unexpected non-JSON response from API server. Please try again.');
  }

  return json as T;
}

// Public & User API

export function fetchAuthMe(): Promise<AuthMeResponse> {
  return apiFetch<AuthMeResponse>('/api/auth/me');
}

export async function fetchTitles(params?: {
  saga?: string;
  type?: string;
  q?: string;
  includeDrafts?: boolean;
}): Promise<{
  count: number;
  totalCatalogCount: number;
  totalRuntimeMinutes: number;
  watchedCount: number;
  titles: TitleListItem[];
}> {
  const qs = new URLSearchParams();
  if (params?.saga) qs.set('saga', params.saga);
  if (params?.type) qs.set('type', params.type);
  if (params?.q) qs.set('q', params.q);
  if (params?.includeDrafts) qs.set('includeDrafts', 'true');
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const data = await apiFetch<{
    count?: number;
    totalCatalogCount?: number;
    totalRuntimeMinutes?: number;
    watchedCount?: number;
    titles?: TitleListItem[];
  }>(`/api/titles${suffix}`);
  const titles = Array.isArray(data?.titles) ? data.titles : [];
  return {
    count: typeof data?.count === 'number' ? data.count : titles.length,
    totalCatalogCount: typeof data?.totalCatalogCount === 'number' ? data.totalCatalogCount : titles.length,
    totalRuntimeMinutes: typeof data?.totalRuntimeMinutes === 'number' ? data.totalRuntimeMinutes : 0,
    watchedCount: typeof data?.watchedCount === 'number' ? data.watchedCount : 0,
    titles,
  };
}

export function fetchTitleDetail(slug: string): Promise<TitleDetailResponse> {
  return apiFetch<TitleDetailResponse>(`/api/titles/${encodeURIComponent(slug)}`);
}

export interface TicketQueryParams {
  ticketDate?: string;
  ticketTime?: string;
  timezone?: string;
  bufferHours?: number;
  weekdayBudgetHours?: number;
  weekendBudgetHours?: number;
  theaterName?: string;
}

function buildTicketQueryString(params?: TicketQueryParams): string {
  if (!params) return '';
  const qs = new URLSearchParams();
  if (params.ticketDate) qs.set('ticketDate', params.ticketDate);
  if (params.ticketTime) qs.set('ticketTime', params.ticketTime);
  if (params.timezone) qs.set('timezone', params.timezone);
  if (typeof params.bufferHours === 'number') qs.set('bufferHours', String(params.bufferHours));
  if (typeof params.weekdayBudgetHours === 'number') {
    qs.set('weekdayBudgetHours', String(params.weekdayBudgetHours));
  }
  if (typeof params.weekendBudgetHours === 'number') {
    qs.set('weekendBudgetHours', String(params.weekendBudgetHours));
  }
  if (params.theaterName) qs.set('theaterName', params.theaterName);
  const str = qs.toString();
  return str ? `?${str}` : '';
}

export async function fetchStreak(params?: TicketQueryParams): Promise<{
  watchedCount: number;
  totalCount: number;
  currentStreak: number;
  longestStreak: number;
  watchedTodayCount: number;
  watchedTodayMinutes: number;
  todayTargetCount: number;
  todayTargetMinutes: number;
  todayRemainingCount: number;
  todayGoalDone: boolean;
  todaySlateSlugs: string[];
  requiredStreakDays: number;
  daysUntilTicket: number;
  hoursUntilDeadline: number;
  cutoffLabel: string;
  msLeftTodayCutoff: number;
  paceStatus: 'completed' | 'ahead' | 'on_track' | 'tight' | 'behind' | 'overdue';
  paceLabel: string;
  streakStatusMessage: string;
  autoAdjusted: boolean;
  neededPerDayMinutes: number;
  neededTitlesPerDay: number;
  activeTitle: StreakEntry | null;
  entries: StreakEntry[];
}> {
  const data = await apiFetch<{
    watchedCount?: number;
    totalCount?: number;
    currentStreak?: number;
    longestStreak?: number;
    watchedTodayCount?: number;
    watchedTodayMinutes?: number;
    todayTargetCount?: number;
    todayTargetMinutes?: number;
    todayRemainingCount?: number;
    todayGoalDone?: boolean;
    todaySlateSlugs?: string[];
    requiredStreakDays?: number;
    daysUntilTicket?: number;
    hoursUntilDeadline?: number;
    cutoffLabel?: string;
    msLeftTodayCutoff?: number;
    paceStatus?: 'completed' | 'ahead' | 'on_track' | 'tight' | 'behind' | 'overdue';
    paceLabel?: string;
    streakStatusMessage?: string;
    autoAdjusted?: boolean;
    neededPerDayMinutes?: number;
    neededTitlesPerDay?: number;
    activeTitle?: StreakEntry | null;
    entries?: StreakEntry[];
  }>(`/api/streak${buildTicketQueryString(params)}`);
  const entries = Array.isArray(data?.entries) ? data.entries : [];
  const watchedTodayCount = data?.watchedTodayCount ?? 0;
  const todayTargetCount = data?.todayTargetCount ?? (entries.length > (data?.watchedCount ?? 0) ? 1 : 0);
  return {
    watchedCount: data?.watchedCount ?? 0,
    totalCount: data?.totalCount ?? entries.length,
    currentStreak: data?.currentStreak ?? 0,
    longestStreak: data?.longestStreak ?? 0,
    watchedTodayCount,
    watchedTodayMinutes: data?.watchedTodayMinutes ?? 0,
    todayTargetCount,
    todayTargetMinutes: data?.todayTargetMinutes ?? 0,
    todayRemainingCount: data?.todayRemainingCount ?? Math.max(0, todayTargetCount - watchedTodayCount),
    todayGoalDone: data?.todayGoalDone ?? (todayTargetCount === 0 || watchedTodayCount >= todayTargetCount),
    todaySlateSlugs: Array.isArray(data?.todaySlateSlugs) ? data.todaySlateSlugs : [],
    requiredStreakDays: data?.requiredStreakDays ?? 0,
    daysUntilTicket: data?.daysUntilTicket ?? 1,
    hoursUntilDeadline: data?.hoursUntilDeadline ?? 24,
    cutoffLabel: data?.cutoffLabel ?? 'before midnight',
    msLeftTodayCutoff: data?.msLeftTodayCutoff ?? 0,
    paceStatus: data?.paceStatus ?? 'on_track',
    paceLabel: data?.paceLabel ?? 'On Track',
    streakStatusMessage: data?.streakStatusMessage ?? '',
    autoAdjusted: Boolean(data?.autoAdjusted),
    neededPerDayMinutes: data?.neededPerDayMinutes ?? 0,
    neededTitlesPerDay: data?.neededTitlesPerDay ?? 0,
    activeTitle: data?.activeTitle ?? null,
    entries,
  };
}

export async function fetchBattlePlan(params?: TicketQueryParams): Promise<{
  authenticated: boolean;
  hasSavedPlan: boolean;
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
  scheduleItems: BattlePlanRecord['scheduleItems'];
  totalRemainingMinutes: number;
  estimatedFinishDate: string;
  requiredDailyMinutes: number;
  requiredTitlesPerDay: number;
  autoAdjusted: boolean;
  paceStatus: 'completed' | 'ahead' | 'on_track' | 'tight' | 'behind' | 'overdue';
  paceLabel: string;
  usableDaysCount: number;
  scheduledDaysCount: number;
  catalogVersion: string;
  lastReplannedAt: string;
  isStaleComparedToSaved: boolean;
}> {
  const data = await apiFetch<{
    authenticated?: boolean;
    hasSavedPlan?: boolean;
    dailyMinutesBudget?: number;
    startDate?: string;
    preferredDays?: number[];
    ticketDate?: string;
    ticketTime?: string;
    timezone?: string;
    bufferHours?: number;
    weekdayBudgetHours?: number;
    weekendBudgetHours?: number;
    theaterName?: string;
    scheduleItems?: BattlePlanRecord['scheduleItems'];
    totalRemainingMinutes?: number;
    estimatedFinishDate?: string;
    requiredDailyMinutes?: number;
    requiredTitlesPerDay?: number;
    autoAdjusted?: boolean;
    paceStatus?: 'completed' | 'ahead' | 'on_track' | 'tight' | 'behind' | 'overdue';
    paceLabel?: string;
    usableDaysCount?: number;
    scheduledDaysCount?: number;
    catalogVersion?: string;
    lastReplannedAt?: string;
    isStaleComparedToSaved?: boolean;
  }>(`/api/battle-plan${buildTicketQueryString(params)}`);
  return {
    authenticated: Boolean(data?.authenticated),
    hasSavedPlan: Boolean(data?.hasSavedPlan),
    dailyMinutesBudget: data?.dailyMinutesBudget ?? 180,
    startDate: data?.startDate ?? new Date().toISOString().slice(0, 10),
    preferredDays: Array.isArray(data?.preferredDays) ? data.preferredDays : [0, 1, 2, 3, 4, 5, 6],
    ticketDate: data?.ticketDate,
    ticketTime: data?.ticketTime,
    timezone: data?.timezone,
    bufferHours: data?.bufferHours,
    weekdayBudgetHours: data?.weekdayBudgetHours,
    weekendBudgetHours: data?.weekendBudgetHours,
    theaterName: data?.theaterName,
    scheduleItems: Array.isArray(data?.scheduleItems) ? data.scheduleItems : [],
    totalRemainingMinutes: data?.totalRemainingMinutes ?? 0,
    estimatedFinishDate: data?.estimatedFinishDate ?? '',
    requiredDailyMinutes: data?.requiredDailyMinutes ?? 0,
    requiredTitlesPerDay: data?.requiredTitlesPerDay ?? 0,
    autoAdjusted: Boolean(data?.autoAdjusted),
    paceStatus: data?.paceStatus ?? 'on_track',
    paceLabel: data?.paceLabel ?? 'On Track',
    usableDaysCount: data?.usableDaysCount ?? 1,
    scheduledDaysCount: data?.scheduledDaysCount ?? 0,
    catalogVersion: data?.catalogVersion ?? '',
    lastReplannedAt: data?.lastReplannedAt ?? '',
    isStaleComparedToSaved: Boolean(data?.isStaleComparedToSaved),
  };
}

export function updateUserProgress(
  slug: string,
  body: {
    status: 'unwatched' | 'watching' | 'watched';
    watchedMinutes?: number;
    completedEpisodes?: number;
    rating?: number;
  }
): Promise<{ ok: boolean; progress: UserProgress }> {
  return apiFetch(`/api/user/progress/${encodeURIComponent(slug)}`, {
    method: 'PUT',
    body: JSON.stringify(body),
  });
}

export function updateBattlePlanSettings(body: {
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
}): Promise<{ ok: boolean; battlePlan: BattlePlanRecord }> {
  return apiFetch('/api/user/battle-plan/settings', {
    method: 'PUT',
    body: JSON.stringify(body),
  });
}

export function bulkUpdateUserProgress(
  slugs: string[],
  status: 'unwatched' | 'watching' | 'watched' = 'watched'
): Promise<{ ok: boolean; updatedCount: number }> {
  return apiFetch('/api/user/progress/bulk', {
    method: 'POST',
    body: JSON.stringify({ slugs, status }),
  });
}

// Admin API

export async function adminSearchTmdb(params: {
  q: string;
  year?: string | number;
  type?: 'all' | 'movie' | 'tv';
}): Promise<{ candidates: TmdbSearchCandidate[]; cached: boolean }> {
  const qs = new URLSearchParams({ q: params.q, type: params.type || 'all' });
  if (params.year) qs.set('year', String(params.year));
  const data = await apiFetch<{ candidates?: TmdbSearchCandidate[]; cached?: boolean }>(
    `/api/admin/tmdb/search?${qs.toString()}`
  );
  return {
    candidates: Array.isArray(data?.candidates) ? data.candidates : [],
    cached: Boolean(data?.cached),
  };
}

export function adminPreviewTmdb(
  mediaType: MediaType,
  tmdbId: number,
  seasonNumber?: number | null
): Promise<TmdbPreviewPayload> {
  const qs =
    typeof seasonNumber === 'number' ? `?seasonNumber=${seasonNumber}` : '';
  return apiFetch(`/api/admin/tmdb/preview/${mediaType}/${tmdbId}${qs}`);
}

export function adminFetchTmdbSeason(
  tmdbId: number,
  seasonNumber: number
): Promise<TmdbSeasonPreview> {
  return apiFetch(`/api/admin/tmdb/tv/${tmdbId}/season/${seasonNumber}`);
}

export function adminUploadImage(
  file: File,
  slot: ImageSlot
): Promise<{
  ok: boolean;
  slot: ImageSlot;
  url: string;
  storage: 'vercel-blob' | 'local-fallback';
  width: number;
  height: number;
  mimeType: string;
  sizeBytes: number;
}> {
  const form = new FormData();
  form.append('slot', slot);
  form.append('file', file);
  return apiFetch('/api/admin/uploads', {
    method: 'POST',
    body: form,
  });
}

export function adminCreateTitle(
  payload: Record<string, unknown>
): Promise<{ ok: boolean; title: TitleRecord; resequencedCount: number }> {
  return apiFetch('/api/admin/titles', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export function adminUpdateTitle(
  slug: string,
  payload: Record<string, unknown>
): Promise<{ ok: boolean; title: TitleRecord }> {
  return apiFetch(`/api/admin/titles/${encodeURIComponent(slug)}`, {
    method: 'PATCH',
    body: JSON.stringify(payload),
  });
}

export function adminReorderTitles(
  orderedSlugs: string[]
): Promise<{ ok: boolean; updatedCount: number; totalCount: number }> {
  return apiFetch('/api/admin/titles/reorder', {
    method: 'POST',
    body: JSON.stringify({ orderedSlugs }),
  });
}

export function adminDeleteTitle(
  slug: string
): Promise<{ ok: boolean; deletedSlug: string; resequencedCount: number }> {
  return apiFetch(`/api/admin/titles/${encodeURIComponent(slug)}`, {
    method: 'DELETE',
  });
}

export function adminBulkDeleteTitles(body: {
  deleteAll?: boolean;
  slugs?: string[];
}): Promise<{ ok: boolean; deletedCount: number; resequencedCount: number; remainingCount: number }> {
  return apiFetch('/api/admin/titles/bulk-delete', {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function adminGetResyncDiff(
  slug: string,
  seasonNumber?: number | null
): Promise<ResyncDiffResponse> {
  const qs = typeof seasonNumber === 'number' ? `?seasonNumber=${seasonNumber}` : '';
  return apiFetch(`/api/admin/titles/${encodeURIComponent(slug)}/resync-diff${qs}`);
}

export function adminApplyResync(
  slug: string,
  body: {
    applyFields?: string[];
    overrideManualFields?: string[];
    seasonNumber?: number | null;
  }
): Promise<{
  ok: boolean;
  title: TitleRecord;
  appliedFields: string[];
  skippedManualFields: string[];
}> {
  return apiFetch(`/api/admin/titles/${encodeURIComponent(slug)}/resync`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function adminChangeMatch(
  slug: string,
  body: {
    tmdbId: number;
    mediaType: MediaType;
    seasonNumber?: number | null;
    overwriteManualFields?: boolean;
  }
): Promise<{ ok: boolean; title: TitleRecord }> {
  return apiFetch(`/api/admin/titles/${encodeURIComponent(slug)}/change-match`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export function adminSeed81(): Promise<{
  ok: boolean;
  inserted: number;
  updated?: number;
  skipped: number;
  removed?: number;
  total: number;
}> {
  return apiFetch('/api/admin/seed', { method: 'POST' });
}

export function adminBulkSync(body?: {
  limit?: number;
  onlyUnmatched?: boolean;
}): Promise<{ ok: boolean; report: BulkSyncReport }> {
  return apiFetch('/api/admin/bulk-sync', {
    method: 'POST',
    body: JSON.stringify(body || {}),
  });
}

export async function adminGetImageVerification(): Promise<{
  summary: {
    totalCatalog: number;
    verifiedCount: number;
    needsReviewCount: number;
    unmatchedCount: number;
    missingArtworkCount: number;
  };
  items: TitleListItem[];
}> {
  const data = await apiFetch<{
    summary?: {
      totalCatalog?: number;
      verifiedCount?: number;
      needsReviewCount?: number;
      unmatchedCount?: number;
      missingArtworkCount?: number;
    };
    items?: TitleListItem[];
  }>('/api/admin/image-verification');
  return {
    summary: {
      totalCatalog: data?.summary?.totalCatalog ?? 0,
      verifiedCount: data?.summary?.verifiedCount ?? 0,
      needsReviewCount: data?.summary?.needsReviewCount ?? 0,
      unmatchedCount: data?.summary?.unmatchedCount ?? 0,
      missingArtworkCount: data?.summary?.missingArtworkCount ?? 0,
    },
    items: Array.isArray(data?.items) ? data.items : [],
  };
}

export function adminResolveVerification(
  slug: string,
  body: {
    action: 'approve' | 'rematch' | 'manual';
    tmdbId?: number;
    mediaType?: MediaType;
    seasonNumber?: number | null;
    images?: TitleImages;
  }
): Promise<{ ok: boolean; title: TitleRecord }> {
  return apiFetch(`/api/admin/image-verification/${encodeURIComponent(slug)}/resolve`, {
    method: 'POST',
    body: JSON.stringify(body),
  });
}

export async function adminGetReplanStatus(): Promise<{
  scheduler: {
    catalogDirtySince: string | null;
    lastNightlyRunAt: string | null;
    nextNightlyRunAt: string;
    nightlyIntervalHours: number;
  };
  jobs: ReplanJobRecord[];
}> {
  const data = await apiFetch<{
    scheduler?: {
      catalogDirtySince: string | null;
      lastNightlyRunAt: string | null;
      nextNightlyRunAt: string;
      nightlyIntervalHours: number;
    };
    jobs?: ReplanJobRecord[];
  }>('/api/admin/replan-status');
  return {
    scheduler: data?.scheduler ?? {
      catalogDirtySince: null,
      lastNightlyRunAt: null,
      nextNightlyRunAt: '',
      nightlyIntervalHours: 24,
    },
    jobs: Array.isArray(data?.jobs) ? data.jobs : [],
  };
}

export function adminReplanAll(): Promise<{ ok: boolean; job: ReplanJobRecord }> {
  return apiFetch('/api/admin/replan-all', {
    method: 'POST',
    body: JSON.stringify({ confirmed: true }),
  });
}

export async function adminGetAuditLogs(
  limit = 50
): Promise<{ count: number; logs: AuditLogEntry[] }> {
  const data = await apiFetch<{ count?: number; logs?: AuditLogEntry[] }>(
    `/api/admin/audit-logs?limit=${limit}`
  );
  const logs = Array.isArray(data?.logs) ? data.logs : [];
  return { count: data?.count ?? logs.length, logs };
}

export function adminGetDashboard(): Promise<AdminDashboardSummary> {
  return apiFetch<AdminDashboardSummary>('/api/admin/dashboard');
}

export async function adminGetUsers(): Promise<{ count: number; users: AdminUserSummary[] }> {
  const data = await apiFetch<{ count?: number; users?: AdminUserSummary[] }>('/api/admin/users');
  const users = Array.isArray(data?.users) ? data.users : [];
  return { count: data?.count ?? users.length, users };
}

export function adminGetFlags(): Promise<{ flags: AdminSystemFlags }> {
  return apiFetch('/api/admin/flags');
}

export function adminUpdateFlags(
  patch: Partial<AdminSystemFlags>
): Promise<{ ok: boolean; flags: AdminSystemFlags }> {
  return apiFetch('/api/admin/flags', {
    method: 'PATCH',
    body: JSON.stringify(patch),
  });
}
