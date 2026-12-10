import type {
  BattlePlanScheduleItem,
  ProgressStatus,
  TicketPaceStatus,
  UserProgress,
} from './types.js';

export interface TicketScheduleConfig {
  ticketDate: string; // YYYY-MM-DD
  ticketTime: string; // HH:mm
  timezone: string; // IANA timezone, e.g. America/New_York
  bufferHours: number; // 0..48
  weekdayBudgetHours: number; // 1..12
  weekendBudgetHours: number; // 1..16
  preferredDays: number[]; // 0..6
  dailyMinutesBudget?: number; // legacy fallback
}

export const DEFAULT_TICKET_CONFIG: TicketScheduleConfig = {
  ticketDate: '2026-12-18',
  ticketTime: '19:00',
  timezone: 'America/New_York',
  bufferHours: 6,
  weekdayBudgetHours: 3,
  weekendBudgetHours: 6,
  preferredDays: [0, 1, 2, 3, 4, 5, 6],
  dailyMinutesBudget: 180,
};

export interface TicketWindowMetrics {
  ticketDate: string;
  ticketTime: string;
  timezone: string;
  bufferHours: number;
  todayKey: string;
  deadlineDateKey: string;
  ticketEpochMs: number;
  deadlineEpochMs: number;
  msUntilTicket: number;
  msUntilDeadline: number;
  daysUntilTicket: number;
  hoursUntilTicket: number;
  minutesUntilTicket: number;
  secondsUntilTicket: number;
  totalDaysCeil: number;
  hoursUntilDeadline: number;
  usableDaysCount: number;
  isShowtimePassed: boolean;
  isDeadlinePassed: boolean;
  msLeftTodayCutoff: number;
  cutoffIsDeadline: boolean;
  cutoffLabel: string;
}

export interface ScheduleableTitle {
  slug: string;
  order: number;
  title: string;
  saga: string;
  type: BattlePlanScheduleItem['type'];
  runtimeMinutes: number;
  visibility?: string;
}

export interface ComputedTicketSchedule {
  scheduleItems: BattlePlanScheduleItem[];
  totalRemainingMinutes: number;
  remainingTitlesCount: number;
  estimatedFinishDate: string;
  requiredDailyMinutes: number;
  requiredTitlesPerDay: number;
  avgBudgetMinutesPerDay: number;
  effectiveDailyMinutes: number;
  autoAdjusted: boolean;
  paceStatus: TicketPaceStatus;
  paceLabel: string;
  window: TicketWindowMetrics;
  usableDaysCount: number;
  scheduledDaysCount: number;
}

export interface ComputedTicketStreak {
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
  paceStatus: TicketPaceStatus;
  paceLabel: string;
  streakStatusMessage: string;
  autoAdjusted: boolean;
  neededPerDayMinutes: number;
  neededTitlesPerDay: number;
}

function safeTimezone(tz: string | undefined): string {
  const candidate = (tz || '').trim() || 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: candidate }).format(new Date());
    return candidate;
  } catch {
    return 'UTC';
  }
}

interface ZonedParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
}

function getZonedParts(epochMs: number, timeZone: string): ZonedParts {
  const tz = safeTimezone(timeZone);
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  });
  const parts = fmt.formatToParts(new Date(epochMs));
  const lookup = (type: string) => Number(parts.find((p) => p.type === type)?.value || '0');
  const hour = lookup('hour');
  return {
    year: lookup('year'),
    month: lookup('month'),
    day: lookup('day'),
    hour: hour === 24 ? 0 : hour,
    minute: lookup('minute'),
    second: lookup('second'),
  };
}

export function formatEpochToZonedYmd(epochMs: number, timeZone: string): string {
  const p = getZonedParts(epochMs, timeZone);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

export function formatIsoToZonedYmd(iso: string | undefined | null, timeZone: string): string | null {
  if (!iso) return null;
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) {
    return /^\d{4}-\d{2}-\d{2}/.test(iso) ? iso.slice(0, 10) : null;
  }
  return formatEpochToZonedYmd(ms, timeZone);
}

/**
 * Converts a wall-clock YYYY-MM-DD + HH:mm in an IANA timezone into exact UTC epoch ms.
 */
export function zonedDateTimeToEpochMs(dateYmd: string, timeHm: string, timeZone: string): number {
  const tz = safeTimezone(timeZone);
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec((dateYmd || '').trim());
  const timeMatch = /^(\d{2}):(\d{2})$/.exec((timeHm || '19:00').trim());

  const year = dateMatch ? Number(dateMatch[1]) : 2026;
  const month = dateMatch ? Number(dateMatch[2]) : 12;
  const day = dateMatch ? Number(dateMatch[3]) : 18;
  const hour = timeMatch ? Math.min(23, Math.max(0, Number(timeMatch[1]))) : 19;
  const minute = timeMatch ? Math.min(59, Math.max(0, Number(timeMatch[2]))) : 0;

  const targetAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0);
  let guess = targetAsUtc;
  // Two refinement passes accurately resolve DST transitions
  for (let i = 0; i < 2; i++) {
    const p = getZonedParts(guess, tz);
    const actualAsUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    const diff = targetAsUtc - actualAsUtc;
    if (diff === 0) break;
    guess += diff;
  }
  return guess;
}

function parseYmdUtc(ymd: string): Date {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd);
  if (!m) {
    const now = new Date();
    return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  }
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

function formatUtcYmd(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(
    d.getUTCDate()
  ).padStart(2, '0')}`;
}

function addDaysYmd(ymd: string, deltaDays: number): string {
  const d = parseYmdUtc(ymd);
  d.setUTCDate(d.getUTCDate() + deltaDays);
  return formatUtcYmd(d);
}

function getDayOfWeekYmd(ymd: string): number {
  return parseYmdUtc(ymd).getUTCDay();
}

function formatClockTime(hour: number, minute: number): string {
  const suffix = hour >= 12 ? 'PM' : 'AM';
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12}:${String(minute).padStart(2, '0')} ${suffix}`;
}

export function normalizeTicketConfig(
  raw?: Partial<TicketScheduleConfig> | null
): TicketScheduleConfig {
  const ticketDate =
    raw?.ticketDate && /^\d{4}-\d{2}-\d{2}$/.test(raw.ticketDate)
      ? raw.ticketDate
      : DEFAULT_TICKET_CONFIG.ticketDate;
  const ticketTime =
    raw?.ticketTime && /^\d{2}:\d{2}$/.test(raw.ticketTime)
      ? raw.ticketTime
      : DEFAULT_TICKET_CONFIG.ticketTime;
  const timezone = safeTimezone(raw?.timezone || DEFAULT_TICKET_CONFIG.timezone);
  const bufferHours =
    typeof raw?.bufferHours === 'number' && Number.isFinite(raw.bufferHours)
      ? Math.max(0, Math.min(48, Math.round(raw.bufferHours)))
      : DEFAULT_TICKET_CONFIG.bufferHours;

  const fallbackDailyHours =
    typeof raw?.dailyMinutesBudget === 'number' && Number.isFinite(raw.dailyMinutesBudget)
      ? Math.max(1, Math.min(12, Math.round(raw.dailyMinutesBudget / 60)))
      : null;

  const weekdayBudgetHours =
    typeof raw?.weekdayBudgetHours === 'number' && Number.isFinite(raw.weekdayBudgetHours)
      ? Math.max(1, Math.min(12, Math.round(raw.weekdayBudgetHours)))
      : fallbackDailyHours ?? DEFAULT_TICKET_CONFIG.weekdayBudgetHours;

  const weekendBudgetHours =
    typeof raw?.weekendBudgetHours === 'number' && Number.isFinite(raw.weekendBudgetHours)
      ? Math.max(1, Math.min(16, Math.round(raw.weekendBudgetHours)))
      : fallbackDailyHours
        ? Math.min(16, Math.max(weekdayBudgetHours, fallbackDailyHours + 1))
        : DEFAULT_TICKET_CONFIG.weekendBudgetHours;

  const preferredDays =
    Array.isArray(raw?.preferredDays) && raw.preferredDays.length > 0
      ? Array.from(
          new Set(
            raw.preferredDays
              .map((d) => Math.round(Number(d)))
              .filter((d) => Number.isInteger(d) && d >= 0 && d <= 6)
          )
        )
      : [0, 1, 2, 3, 4, 5, 6];

  const avgDailyMinutes = Math.max(
    15,
    Math.min(720, Math.round(((weekdayBudgetHours * 5 + weekendBudgetHours * 2) / 7) * 60))
  );

  return {
    ticketDate,
    ticketTime,
    timezone,
    bufferHours,
    weekdayBudgetHours,
    weekendBudgetHours,
    preferredDays: preferredDays.length > 0 ? preferredDays : [0, 1, 2, 3, 4, 5, 6],
    dailyMinutesBudget:
      typeof raw?.dailyMinutesBudget === 'number' && Number.isFinite(raw.dailyMinutesBudget)
        ? Math.max(15, Math.min(720, Math.round(raw.dailyMinutesBudget)))
        : avgDailyMinutes,
  };
}

interface UsableDaySlot {
  dateKey: string;
  isWeekend: boolean;
  comfortableMins: number;
  hardWindowMins: number;
  targetMins: number;
}

function buildUsableDaySlots(
  config: TicketScheduleConfig,
  now: Date
): { slots: UsableDaySlot[]; window: TicketWindowMetrics } {
  const nowMs = now.getTime();
  const tz = safeTimezone(config.timezone);
  const ticketEpochMs = zonedDateTimeToEpochMs(config.ticketDate, config.ticketTime, tz);
  const deadlineEpochMs = ticketEpochMs - config.bufferHours * 3_600_000;

  const todayKey = formatEpochToZonedYmd(nowMs, tz);
  const deadlineDateKey = formatEpochToZonedYmd(deadlineEpochMs, tz);

  const msUntilTicket = Math.max(0, ticketEpochMs - nowMs);
  const msUntilDeadline = Math.max(0, deadlineEpochMs - nowMs);

  const daysUntilTicket = Math.floor(msUntilTicket / 86_400_000);
  const hoursUntilTicket = Math.floor((msUntilTicket % 86_400_000) / 3_600_000);
  const minutesUntilTicket = Math.floor((msUntilTicket % 3_600_000) / 60_000);
  const secondsUntilTicket = Math.floor((msUntilTicket % 60_000) / 1000);

  const isShowtimePassed = ticketEpochMs <= nowMs;
  const isDeadlinePassed = deadlineEpochMs <= nowMs;

  const tomorrowKey = addDaysYmd(todayKey, 1);
  const endOfTodayMs = zonedDateTimeToEpochMs(tomorrowKey, '00:00', tz);
  const cutoffIsDeadline = deadlineDateKey <= todayKey && deadlineEpochMs > nowMs;
  const msLeftTodayCutoff = cutoffIsDeadline
    ? Math.max(0, deadlineEpochMs - nowMs)
    : Math.max(0, endOfTodayMs - nowMs);

  const deadlineParts = getZonedParts(deadlineEpochMs, tz);
  const cutoffLabel = cutoffIsDeadline
    ? `before ${formatClockTime(deadlineParts.hour, deadlineParts.minute)} deadline`
    : 'before midnight';

  const allowedDays = new Set(
    config.preferredDays.length > 0 ? config.preferredDays : [0, 1, 2, 3, 4, 5, 6]
  );

  const slots: UsableDaySlot[] = [];

  if (deadlineDateKey < todayKey || isDeadlinePassed) {
    // Deadline already reached or passed: compress into today for immediate catch-up
    const dow = getDayOfWeekYmd(todayKey);
    const isWeekend = dow === 0 || dow === 6;
    const baseBudget = (isWeekend ? config.weekendBudgetHours : config.weekdayBudgetHours) * 60;
    slots.push({
      dateKey: todayKey,
      isWeekend,
      comfortableMins: Math.max(60, baseBudget),
      hardWindowMins: 960,
      targetMins: Math.max(60, baseBudget),
    });
  } else {
    // Enumerate calendar days from today through deadlineDateKey (cap at 365 days for safety)
    let cursorKey = todayKey;
    for (let guard = 0; guard < 366; guard++) {
      const dow = getDayOfWeekYmd(cursorKey);
      const isWeekend = dow === 0 || dow === 6;
      const baseBudget = (isWeekend ? config.weekendBudgetHours : config.weekdayBudgetHours) * 60;

      if (allowedDays.has(dow)) {
        let hardWindowMins = 16 * 60;
        let comfortableMins = baseBudget;

        if (cursorKey === todayKey && cursorKey === deadlineDateKey) {
          // Ticket deadline is later TODAY
          hardWindowMins = Math.max(30, Math.floor((deadlineEpochMs - nowMs) / 60_000));
          comfortableMins = Math.max(30, Math.min(baseBudget, hardWindowMins));
        } else if (cursorKey === todayKey) {
          const remainingTodayMins = Math.max(30, Math.floor((endOfTodayMs - nowMs) / 60_000));
          hardWindowMins = remainingTodayMins;
          comfortableMins = Math.max(30, Math.min(baseBudget, remainingTodayMins));
        } else if (cursorKey === deadlineDateKey) {
          // On the deadline day, usable daytime hours start around 08:00 until deadline time
          const deadlineMinuteOfDay = deadlineParts.hour * 60 + deadlineParts.minute;
          const usableMorningToDeadline = Math.max(0, deadlineMinuteOfDay - 8 * 60);
          hardWindowMins = usableMorningToDeadline;
          comfortableMins = Math.min(baseBudget, usableMorningToDeadline);
        }

        // Skip the deadline day if the showtime minus buffer is too early in the morning (< 45m usable)
        if (!(cursorKey === deadlineDateKey && cursorKey !== todayKey && hardWindowMins < 45)) {
          slots.push({
            dateKey: cursorKey,
            isWeekend,
            comfortableMins: Math.max(30, comfortableMins),
            hardWindowMins: Math.max(30, hardWindowMins),
            targetMins: Math.max(30, comfortableMins),
          });
        }
      }

      if (cursorKey >= deadlineDateKey) break;
      cursorKey = addDaysYmd(cursorKey, 1);
    }

    if (slots.length === 0) {
      const dow = getDayOfWeekYmd(todayKey);
      const isWeekend = dow === 0 || dow === 6;
      const baseBudget = (isWeekend ? config.weekendBudgetHours : config.weekdayBudgetHours) * 60;
      slots.push({
        dateKey: todayKey,
        isWeekend,
        comfortableMins: Math.max(60, baseBudget),
        hardWindowMins: 960,
        targetMins: Math.max(60, baseBudget),
      });
    }
  }

  const windowMetrics: TicketWindowMetrics = {
    ticketDate: config.ticketDate,
    ticketTime: config.ticketTime,
    timezone: tz,
    bufferHours: config.bufferHours,
    todayKey,
    deadlineDateKey,
    ticketEpochMs,
    deadlineEpochMs,
    msUntilTicket,
    msUntilDeadline,
    daysUntilTicket,
    hoursUntilTicket,
    minutesUntilTicket,
    secondsUntilTicket,
    totalDaysCeil: Math.max(1, Math.ceil(msUntilTicket / 86_400_000)),
    hoursUntilDeadline: msUntilDeadline / 3_600_000,
    usableDaysCount: slots.length,
    isShowtimePassed,
    isDeadlinePassed,
    msLeftTodayCutoff,
    cutoffIsDeadline,
    cutoffLabel,
  };

  return { slots, window: windowMetrics };
}

export function computeTicketWindow(
  rawConfig?: Partial<TicketScheduleConfig> | null,
  now: Date = new Date()
): TicketWindowMetrics {
  const config = normalizeTicketConfig(rawConfig);
  return buildUsableDaySlots(config, now).window;
}

export function computeTicketAwareSchedule(params: {
  titles: ScheduleableTitle[];
  progressBySlug: Map<string, Pick<UserProgress, 'status' | 'watchedMinutes' | 'updatedAt'>>;
  config?: Partial<TicketScheduleConfig> | null;
  now?: Date;
}): ComputedTicketSchedule {
  const now = params.now || new Date();
  const config = normalizeTicketConfig(params.config);
  const { slots, window: windowMetrics } = buildUsableDaySlots(config, now);

  const ordered = params.titles
    .filter((t) => !t.visibility || t.visibility === 'public')
    .slice()
    .sort((a, b) => a.order - b.order);

  const remainingQueue: {
    title: ScheduleableTitle;
    remainingMinutes: number;
    status: ProgressStatus;
  }[] = [];

  let totalRemainingMinutes = 0;
  for (const title of ordered) {
    const prog = params.progressBySlug.get(title.slug);
    const status: ProgressStatus = prog?.status || 'unwatched';
    if (status === 'watched') continue;
    const baseRuntime = Math.max(1, title.runtimeMinutes || 90);
    const watched =
      status === 'watching' ? Math.min(baseRuntime - 1, Math.max(0, prog?.watchedMinutes || 0)) : 0;
    const remainingMinutes = Math.max(1, baseRuntime - watched);
    totalRemainingMinutes += remainingMinutes;
    remainingQueue.push({ title, remainingMinutes, status });
  }

  const usableDaysCount = Math.max(1, slots.length);
  const avgBudgetMinutesPerDay = Math.round(
    ((config.weekdayBudgetHours * 5 + config.weekendBudgetHours * 2) / 7) * 60
  );
  const totalComfortableCapacity = slots.reduce((sum, s) => sum + s.comfortableMins, 0);
  const requiredDailyMinutes =
    totalRemainingMinutes > 0 ? Math.ceil(totalRemainingMinutes / usableDaysCount) : 0;
  const requiredTitlesPerDay =
    remainingQueue.length > 0 ? remainingQueue.length / usableDaysCount : 0;

  // Determine whether ticket deadline requires auto-accelerating beyond the user's comfortable budget
  const autoAdjusted =
    totalRemainingMinutes > 0 &&
    (totalRemainingMinutes > totalComfortableCapacity || windowMetrics.isDeadlinePassed);

  // Assign each usable day its target minutes based on ticket deadline:
  // - If behind/tight: scale UP proportionally so every remaining title finishes on or before the deadline!
  // - If comfortable: pace smoothly within budget so moving the ticket further out eases daily load,
  //   while still keeping at least 1 title on today whenever unwatched titles remain.
  if (totalRemainingMinutes > 0) {
    if (autoAdjusted) {
      const scaleFactor = totalRemainingMinutes / Math.max(1, totalComfortableCapacity);
      for (const slot of slots) {
        slot.targetMins = Math.max(60, Math.ceil(slot.comfortableMins * scaleFactor));
      }
    } else {
      const paceFactor = totalRemainingMinutes / Math.max(1, totalComfortableCapacity);
      for (const slot of slots) {
        // Keep a comfortable floor so short catalogs finish cleanly at ~1 title/day
        slot.targetMins = Math.min(
          slot.comfortableMins,
          Math.max(60, Math.round(slot.comfortableMins * paceFactor))
        );
      }
    }
  }

  // Distribute remaining titles across usable day slots so:
  // 1) No title is EVER scheduled past the last usable day before ticket deadline.
  // 2) Day loads automatically expand or relax based on ticket date & time.
  // 3) Today always starts the marathon if unwatched titles remain.
  const scheduleItems: BattlePlanScheduleItem[] = [];
  let dayIdx = 0;
  let usedOnDay = 0;
  let remainingMinutesLeft = totalRemainingMinutes;

  for (let i = 0; i < remainingQueue.length; i++) {
    const entry = remainingQueue[i];
    const remainingTitlesLeft = remainingQueue.length - i;

    // Advance day when current day already has content and adding this title would exceed
    // the ticket-adjusted daily target (unless we're already on the final usable day before showtime)
    while (dayIdx < slots.length - 1 && usedOnDay > 0) {
      const slot = slots[dayIdx];
      const daysLeftIncludingCurrent = slots.length - dayIdx;
      // Dynamic catch-up target ensures earlier days absorb extra load if we're tight
      const dynamicAvgNeeded = Math.ceil(remainingMinutesLeft / daysLeftIncludingCurrent);
      const effectiveCap = autoAdjusted
        ? Math.max(slot.targetMins, dynamicAvgNeeded)
        : slot.targetMins;

      const exceedsAllowance = usedOnDay + entry.remainingMinutes > effectiveCap * 1.15;
      // If we have enough remaining days to spread 1 title per day comfortably, advance
      const canSpreadCleanly = !autoAdjusted && remainingTitlesLeft <= daysLeftIncludingCurrent - 1;

      if (exceedsAllowance || canSpreadCleanly) {
        dayIdx += 1;
        usedOnDay = 0;
      } else {
        break;
      }
    }

    const assignedSlot = slots[Math.min(dayIdx, slots.length - 1)];
    scheduleItems.push({
      slug: entry.title.slug,
      order: entry.title.order,
      title: entry.title.title,
      saga: entry.title.saga,
      type: entry.title.type,
      runtimeMinutes: entry.title.runtimeMinutes,
      remainingMinutes: entry.remainingMinutes,
      scheduledDate: assignedSlot.dateKey,
      status: entry.status,
    });

    usedOnDay += entry.remainingMinutes;
    remainingMinutesLeft = Math.max(0, remainingMinutesLeft - entry.remainingMinutes);
  }

  const distinctDays = new Set(scheduleItems.map((s) => s.scheduledDate));
  const estimatedFinishDate =
    scheduleItems.length > 0
      ? scheduleItems[scheduleItems.length - 1].scheduledDate
      : windowMetrics.todayKey;

  const diffMinsPerDay = Math.round(requiredDailyMinutes - avgBudgetMinutesPerDay);
  let paceStatus: TicketPaceStatus = 'on_track';
  let paceLabel = 'On Track';

  if (remainingQueue.length === 0 && ordered.length > 0) {
    paceStatus = 'completed';
    paceLabel = 'Endgame Ready';
  } else if (windowMetrics.isShowtimePassed || windowMetrics.isDeadlinePassed) {
    paceStatus = 'overdue';
    paceLabel = 'Showtime Reached · Catch Up';
  } else if (requiredDailyMinutes > avgBudgetMinutesPerDay * 1.15) {
    paceStatus = 'behind';
    paceLabel = `Auto-Paced · +${Math.max(15, diffMinsPerDay)}m/day`;
  } else if (requiredDailyMinutes > avgBudgetMinutesPerDay * 0.85) {
    paceStatus = 'tight';
    paceLabel = `Tight · ${(requiredDailyMinutes / 60).toFixed(1)}h/day`;
  } else if (requiredDailyMinutes <= avgBudgetMinutesPerDay * 0.65 && remainingQueue.length > 0) {
    paceStatus = 'ahead';
    paceLabel = 'Ahead of Showtime';
  } else {
    paceStatus = 'on_track';
    paceLabel = 'On Track';
  }

  const effectiveDailyMinutes =
    distinctDays.size > 0
      ? Math.ceil(totalRemainingMinutes / distinctDays.size)
      : requiredDailyMinutes;

  return {
    scheduleItems: scheduleItems.slice(0, 250),
    totalRemainingMinutes,
    remainingTitlesCount: remainingQueue.length,
    estimatedFinishDate,
    requiredDailyMinutes,
    requiredTitlesPerDay,
    avgBudgetMinutesPerDay,
    effectiveDailyMinutes,
    autoAdjusted,
    paceStatus,
    paceLabel,
    window: windowMetrics,
    usableDaysCount,
    scheduledDaysCount: distinctDays.size,
  };
}

/**
 * Computes ticket-adjusted streak metrics:
 * - Today's watch target automatically adapts to how many titles must be watched today
 *   to finish before ticketDate + ticketTime - bufferHours.
 * - Streak counts consecutive active days in the user's timezone, locking today once
 *   today's ticket-adjusted target is met.
 */
export function computeTicketAwareStreak(params: {
  titles: ScheduleableTitle[];
  progressBySlug: Map<string, Pick<UserProgress, 'status' | 'watchedMinutes' | 'updatedAt'>>;
  config?: Partial<TicketScheduleConfig> | null;
  now?: Date;
}): ComputedTicketStreak {
  const now = params.now || new Date();
  const config = normalizeTicketConfig(params.config);
  const tz = config.timezone;

  const liveSchedule = computeTicketAwareSchedule({
    titles: params.titles,
    progressBySlug: params.progressBySlug,
    config,
    now,
  });

  const todayKey = liveSchedule.window.todayKey;
  const titleRuntimeBySlug = new Map(params.titles.map((t) => [t.slug, t.runtimeMinutes || 0]));

  // Map watched titles by completion day in user's timezone
  const watchedCountsByDay = new Map<string, number>();
  const watchedTodaySlugs = new Set<string>();
  let watchedTodayMinutes = 0;

  for (const [slug, prog] of params.progressBySlug.entries()) {
    if (prog.status === 'watched') {
      const dayKey = formatIsoToZonedYmd(prog.updatedAt, tz) || todayKey;
      watchedCountsByDay.set(dayKey, (watchedCountsByDay.get(dayKey) || 0) + 1);
      if (dayKey === todayKey) {
        watchedTodaySlugs.add(slug);
        watchedTodayMinutes += Math.max(prog.watchedMinutes || 0, titleRuntimeBySlug.get(slug) || 0);
      }
    }
  }

  const watchedTodayCount = watchedTodaySlugs.size;

  // Compute start-of-day slate so today's target doesn't shrink as you check off titles today,
  // while immediately reacting whenever you change ticketDate, ticketTime, or bufferHours!
  const startOfDayProgress = new Map<
    string,
    Pick<UserProgress, 'status' | 'watchedMinutes' | 'updatedAt'>
  >();
  for (const [slug, prog] of params.progressBySlug.entries()) {
    if (watchedTodaySlugs.has(slug)) {
      startOfDayProgress.set(slug, { status: 'unwatched', watchedMinutes: 0, updatedAt: prog.updatedAt });
    } else {
      startOfDayProgress.set(slug, prog);
    }
  }

  const startOfDaySchedule = computeTicketAwareSchedule({
    titles: params.titles,
    progressBySlug: startOfDayProgress,
    config,
    now,
  });

  const todaySlateItems = startOfDaySchedule.scheduleItems.filter(
    (item) => item.scheduledDate === todayKey
  );
  const todaySlateSlugs = todaySlateItems.map((item) => item.slug);

  const hadUnwatchedAtStartOfDay = startOfDaySchedule.remainingTitlesCount > 0;
  const todayTargetCount = hadUnwatchedAtStartOfDay ? Math.max(1, todaySlateItems.length) : 0;
  const todayTargetMinutes = todaySlateItems.reduce((sum, item) => sum + item.remainingMinutes, 0);

  const todayRemainingCount = Math.max(0, todayTargetCount - watchedTodayCount);
  const allComplete = liveSchedule.remainingTitlesCount === 0 && params.titles.length > 0;
  const todayGoalDone = allComplete || (todayTargetCount > 0 && watchedTodayCount >= todayTargetCount);

  // Build effective streak days set:
  // Past days count if >= 1 title was watched; today counts once today's ticket-adjusted target is met.
  const qualifiedDays = new Set<string>();
  for (const [dayKey, count] of watchedCountsByDay.entries()) {
    if (dayKey < todayKey && count >= 1) {
      qualifiedDays.add(dayKey);
    }
  }
  if (todayGoalDone && watchedTodayCount >= 1) {
    qualifiedDays.add(todayKey);
  }

  const sortedDays = Array.from(qualifiedDays).sort();
  let longestStreak = 0;
  let run = 0;
  for (let i = 0; i < sortedDays.length; i++) {
    if (i === 0) {
      run = 1;
    } else {
      const prev = parseYmdUtc(sortedDays[i - 1]).getTime();
      const curr = parseYmdUtc(sortedDays[i]).getTime();
      run = curr - prev === 86_400_000 ? run + 1 : 1;
    }
    if (run > longestStreak) longestStreak = run;
  }

  // Current streak: include today if locked, otherwise preserve streak through yesterday
  let currentStreak = 0;
  let cursorKey = qualifiedDays.has(todayKey) ? todayKey : addDaysYmd(todayKey, -1);
  while (qualifiedDays.has(cursorKey)) {
    currentStreak += 1;
    cursorKey = addDaysYmd(cursorKey, -1);
  }
  if (currentStreak > longestStreak) longestStreak = currentStreak;

  const requiredStreakDays = liveSchedule.scheduledDaysCount;

  let streakStatusMessage: string;
  if (allComplete) {
    streakStatusMessage = 'All catalog titles cleared — Endgame Ready for showtime!';
  } else if (liveSchedule.window.isShowtimePassed) {
    streakStatusMessage = `Showtime reached — ${liveSchedule.remainingTitlesCount} title${
      liveSchedule.remainingTitlesCount === 1 ? '' : 's'
    } left to catch up.`;
  } else if (todayGoalDone) {
    streakStatusMessage = `Today's ticket-paced goal (${watchedTodayCount}/${todayTargetCount}) locked!`;
  } else if (watchedTodayCount > 0) {
    streakStatusMessage = `${watchedTodayCount}/${todayTargetCount} done today — watch ${todayRemainingCount} more ${liveSchedule.window.cutoffLabel} to lock today's streak.`;
  } else {
    streakStatusMessage = `Watch ${todayTargetCount} title${
      todayTargetCount === 1 ? '' : 's'
    } today ${liveSchedule.window.cutoffLabel} to stay on pace for showtime.`;
  }

  return {
    currentStreak,
    longestStreak,
    watchedTodayCount,
    watchedTodayMinutes,
    todayTargetCount,
    todayTargetMinutes,
    todayRemainingCount,
    todayGoalDone,
    todaySlateSlugs,
    requiredStreakDays,
    daysUntilTicket: liveSchedule.window.totalDaysCeil,
    hoursUntilDeadline: liveSchedule.window.hoursUntilDeadline,
    cutoffLabel: liveSchedule.window.cutoffLabel,
    msLeftTodayCutoff: liveSchedule.window.msLeftTodayCutoff,
    paceStatus: liveSchedule.paceStatus,
    paceLabel: liveSchedule.paceLabel,
    streakStatusMessage,
    autoAdjusted: liveSchedule.autoAdjusted,
    neededPerDayMinutes: liveSchedule.requiredDailyMinutes,
    neededTitlesPerDay: liveSchedule.requiredTitlesPerDay,
  };
}
