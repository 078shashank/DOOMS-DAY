import crypto from 'crypto';
import type {
  AuditAction,
  BattlePlanScheduleItem,
  TitleRecord,
  UserProgress,
} from '../shared/types.js';
import { buildCreateWrite, type FsWrite } from './firestoreRest.js';

export function computeCatalogVersion(titles: Pick<TitleRecord, 'slug' | 'order' | 'runtimeMinutes'>[]): string {
  const sig = titles
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((t) => `${t.order}:${t.slug}:${t.runtimeMinutes}`)
    .join('|');
  return crypto.createHash('sha1').update(sig).digest('hex').slice(0, 16);
}

function formatDateYmd(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, '0');
  const d = String(date.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function parseDateYmd(ymd: string): Date {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!match) {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  }
  return new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
}

export function computeBattlePlanSchedule(params: {
  titles: TitleRecord[];
  progressBySlug: Map<string, UserProgress>;
  dailyMinutesBudget: number;
  startDate: string;
  preferredDays: number[];
}): {
  scheduleItems: BattlePlanScheduleItem[];
  totalRemainingMinutes: number;
  estimatedFinishDate: string;
  catalogVersion: string;
} {
  const ordered = params.titles
    .filter((t) => t.visibility === 'public')
    .slice()
    .sort((a, b) => a.order - b.order);

  const allowedDays = new Set(
    params.preferredDays.length > 0 ? params.preferredDays : [0, 1, 2, 3, 4, 5, 6]
  );
  const budget = Math.max(15, Math.min(720, params.dailyMinutesBudget || 120));

  const cursor = parseDateYmd(params.startDate);
  const advanceToAllowedDay = () => {
    for (let guard = 0; guard < 14; guard++) {
      if (allowedDays.has(cursor.getUTCDay())) return;
      cursor.setUTCDate(cursor.getUTCDate() + 1);
    }
  };
  advanceToAllowedDay();

  let remainingDayBudget = budget;
  let totalRemainingMinutes = 0;
  const scheduleItems: BattlePlanScheduleItem[] = [];

  for (const title of ordered) {
    const prog = params.progressBySlug.get(title.slug);
    const status = prog?.status || 'unwatched';
    if (status === 'watched') {
      continue;
    }

    const baseRuntime = Math.max(1, title.runtimeMinutes || 90);
    const watched = status === 'watching' ? Math.min(baseRuntime - 1, prog?.watchedMinutes || 0) : 0;
    const remainingMinutes = Math.max(1, baseRuntime - watched);
    totalRemainingMinutes += remainingMinutes;

    if (remainingDayBudget < remainingMinutes && remainingDayBudget < budget) {
      cursor.setUTCDate(cursor.getUTCDate() + 1);
      advanceToAllowedDay();
      remainingDayBudget = budget;
    }

    const scheduledDate = formatDateYmd(cursor);
    scheduleItems.push({
      slug: title.slug,
      order: title.order,
      title: title.title,
      saga: title.saga,
      type: title.type,
      runtimeMinutes: title.runtimeMinutes,
      remainingMinutes,
      scheduledDate,
      status,
    });

    if (remainingMinutes >= remainingDayBudget) {
      let overflow = remainingMinutes - remainingDayBudget;
      while (overflow > 0) {
        cursor.setUTCDate(cursor.getUTCDate() + 1);
        advanceToAllowedDay();
        if (overflow >= budget) {
          overflow -= budget;
        } else {
          remainingDayBudget = budget - overflow;
          overflow = 0;
        }
      }
      if (remainingMinutes === remainingDayBudget) {
        cursor.setUTCDate(cursor.getUTCDate() + 1);
        advanceToAllowedDay();
        remainingDayBudget = budget;
      }
    } else {
      remainingDayBudget -= remainingMinutes;
    }
  }

  const estimatedFinishDate =
    scheduleItems.length > 0
      ? scheduleItems[scheduleItems.length - 1].scheduledDate
      : formatDateYmd(cursor);

  return {
    scheduleItems: scheduleItems.slice(0, 250),
    totalRemainingMinutes,
    estimatedFinishDate,
    catalogVersion: computeCatalogVersion(ordered),
  };
}

export function createAuditLogWrite(params: {
  actorUid: string;
  actorEmail: string;
  action: AuditAction;
  targetId: string;
  summary: string;
  diffSummary?: string;
}): FsWrite {
  const logId = `log_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  return buildCreateWrite(
    `audit_logs/${logId}`,
    {
      actorUid: params.actorUid,
      actorEmail: params.actorEmail.slice(0, 254),
      action: params.action,
      targetId: params.targetId.slice(0, 160),
      summary: params.summary.slice(0, 1000),
      diffSummary: (params.diffSummary || '').slice(0, 4000),
    },
    ['createdAt']
  );
}

// Tracks catalog dirty state and nightly re-plan scheduling metadata
export const replanSchedulerState = {
  catalogDirtySince: null as string | null,
  lastNightlyRunAt: null as string | null,
  nextNightlyRunAt: computeNextNightlyIso(),
  nightlyIntervalHours: 24,
};

export function computeNextNightlyIso(): string {
  const now = new Date();
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() + 1, 2, 0, 0));
  return next.toISOString();
}

export function markCatalogMutated() {
  replanSchedulerState.catalogDirtySince = new Date().toISOString();
  replanSchedulerState.nextNightlyRunAt = computeNextNightlyIso();
}
