import { computeTicketWindow } from '../../shared/ticketSchedule';

export interface DoomUserPreferences {
  ticketDate: string; // YYYY-MM-DD
  ticketTime: string; // HH:mm
  timezone: string;
  theaterName: string;
  weekdayBudgetHours: number;
  weekendBudgetHours: number;
  bufferHours: number;
  dailyReminders: boolean;
  streakRiskAlerts: boolean;
  spoilerBlurByDefault: boolean;
  themeParticles: boolean;
  dataSaver: boolean;
  onboardingCompleted: boolean;
}

export const DEFAULT_PREFERENCES: DoomUserPreferences = {
  ticketDate: '2026-12-18',
  ticketTime: '19:00',
  timezone: 'America/New_York',
  theaterName: 'AMC Lincoln Square IMAX',
  weekdayBudgetHours: 3,
  weekendBudgetHours: 6,
  bufferHours: 6,
  dailyReminders: true,
  streakRiskAlerts: true,
  spoilerBlurByDefault: true,
  themeParticles: true,
  dataSaver: false,
  onboardingCompleted: false,
};

function prefStorageKey(uid: string | null): string {
  return `doom_clock_prefs_${uid || 'guest'}`;
}

export function loadUserPreferences(uid: string | null): DoomUserPreferences {
  try {
    const raw = localStorage.getItem(prefStorageKey(uid));
    if (!raw) return { ...DEFAULT_PREFERENCES };
    const parsed = JSON.parse(raw) as Partial<DoomUserPreferences>;
    return {
      ...DEFAULT_PREFERENCES,
      ...parsed,
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

export function saveUserPreferences(
  uid: string | null,
  prefs: DoomUserPreferences
): void {
  try {
    localStorage.setItem(prefStorageKey(uid), JSON.stringify(prefs));
  } catch {
    // ignore storage quota errors
  }
}

export function formatRuntime(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes || 0));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (h === 0) return `${m}m`;
  return `${h}h ${String(m).padStart(2, '0')}m`;
}

export function formatDurationMs(ms: number): string {
  const safe = Math.max(0, ms);
  const hrs = Math.floor(safe / 3_600_000);
  const mins = Math.floor((safe % 3_600_000) / 60_000);
  if (hrs <= 0) return `${mins}m`;
  return `${hrs}h ${mins}m`;
}

export function computeDaysUntilTicket(
  ticketDate: string,
  ticketTime: string,
  timezone?: string,
  bufferHours?: number
): {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  totalMs: number;
  totalDaysCeil: number;
  hoursUntilDeadline: number;
  todayKey: string;
  deadlineDateKey: string;
  cutoffLabel: string;
  msLeftTodayCutoff: number;
  isShowtimePassed: boolean;
  isDeadlinePassed: boolean;
} {
  const w = computeTicketWindow({
    ticketDate,
    ticketTime: ticketTime || '19:00',
    timezone: timezone || DEFAULT_PREFERENCES.timezone,
    bufferHours: typeof bufferHours === 'number' ? bufferHours : DEFAULT_PREFERENCES.bufferHours,
  });
  return {
    days: w.daysUntilTicket,
    hours: w.hoursUntilTicket,
    minutes: w.minutesUntilTicket,
    seconds: w.secondsUntilTicket,
    totalMs: w.msUntilTicket,
    totalDaysCeil: w.totalDaysCeil,
    hoursUntilDeadline: w.hoursUntilDeadline,
    todayKey: w.todayKey,
    deadlineDateKey: w.deadlineDateKey,
    cutoffLabel: w.cutoffLabel,
    msLeftTodayCutoff: w.msLeftTodayCutoff,
    isShowtimePassed: w.isShowtimePassed,
    isDeadlinePassed: w.isDeadlinePassed,
  };
}

export function buildIcsCalendar(
  items: { title: string; order: number; scheduledDate: string; runtimeMinutes: number; saga: string }[],
  ticketDate: string,
  theaterName: string
): string {
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Doom Clock//MCU Battle Plan//EN',
    'CALSCALE:GREGORIAN',
  ];

  const byDate = new Map<string, typeof items>();
  for (const item of items) {
    const arr = byDate.get(item.scheduledDate) || [];
    arr.push(item);
    byDate.set(item.scheduledDate, arr);
  }

  for (const [dateStr, dayItems] of byDate.entries()) {
    const dt = dateStr.replace(/-/g, '');
    const summary = `MCU Watch: ${dayItems.map((i) => `#${String(i.order).padStart(2, '0')} ${i.title}`).join(', ')}`;
    const totalMins = dayItems.reduce((s, i) => s + i.runtimeMinutes, 0);
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:doomclock-${dt}@doomclock.app`);
    lines.push(`DTSTART;VALUE=DATE:${dt}`);
    lines.push(`SUMMARY:${summary.replace(/[,;]/g, ' ')}`);
    lines.push(`DESCRIPTION:Doom Clock Battle Plan (${formatRuntime(totalMins)})`);
    lines.push('END:VEVENT');
  }

  if (ticketDate) {
    const dt = ticketDate.replace(/-/g, '');
    lines.push('BEGIN:VEVENT');
    lines.push(`UID:doomclock-premiere-${dt}@doomclock.app`);
    lines.push(`DTSTART;VALUE=DATE:${dt}`);
    lines.push('SUMMARY:Avengers: Doomsday Showtime');
    lines.push(`LOCATION:${(theaterName || 'Theater').replace(/[,;]/g, ' ')}`);
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}
