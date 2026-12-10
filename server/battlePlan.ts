import crypto from 'crypto';
import type {
  AuditAction,
  BattlePlanScheduleItem,
  TitleRecord,
  UserProgress,
} from '../shared/types.js';
import {
  computeTicketAwareSchedule,
  type ComputedTicketSchedule,
} from '../shared/ticketSchedule.js';
import { buildCreateWrite, type FsWrite } from './firestoreRest.js';

export function computeCatalogVersion(titles: Pick<TitleRecord, 'slug' | 'order' | 'runtimeMinutes'>[]): string {
  const sig = titles
    .slice()
    .sort((a, b) => a.order - b.order)
    .map((t) => `${t.order}:${t.slug}:${t.runtimeMinutes}`)
    .join('|');
  return crypto.createHash('sha1').update(sig).digest('hex').slice(0, 16);
}

export function computeBattlePlanSchedule(params: {
  titles: TitleRecord[];
  progressBySlug: Map<string, UserProgress>;
  dailyMinutesBudget: number;
  startDate: string;
  preferredDays: number[];
  ticketDate?: string;
  ticketTime?: string;
  timezone?: string;
  bufferHours?: number;
  weekdayBudgetHours?: number;
  weekendBudgetHours?: number;
}): ComputedTicketSchedule & {
  scheduleItems: BattlePlanScheduleItem[];
  totalRemainingMinutes: number;
  estimatedFinishDate: string;
  catalogVersion: string;
} {
  const ordered = params.titles
    .filter((t) => t.visibility === 'public')
    .slice()
    .sort((a, b) => a.order - b.order);

  const computed = computeTicketAwareSchedule({
    titles: ordered,
    progressBySlug: params.progressBySlug,
    config: {
      ticketDate: params.ticketDate,
      ticketTime: params.ticketTime,
      timezone: params.timezone,
      bufferHours: params.bufferHours,
      weekdayBudgetHours: params.weekdayBudgetHours,
      weekendBudgetHours: params.weekendBudgetHours,
      preferredDays: params.preferredDays,
      dailyMinutesBudget: params.dailyMinutesBudget,
    },
  });

  return {
    ...computed,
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
