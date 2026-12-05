import { useMemo, useState } from 'react';
import type { BattlePlanScheduleItem, ProgressStatus, TitleListItem } from '../../../shared/types';
import {
  buildIcsCalendar,
  computeDaysUntilTicket,
  formatRuntime,
  type DoomUserPreferences,
} from '../../lib/userPreferences';
import { MediaImage } from '../MediaImage';

interface BattlePlanViewProps {
  titles: TitleListItem[];
  scheduleItems: BattlePlanScheduleItem[];
  totalRemainingMinutes: number;
  prefs: DoomUserPreferences;
  onSavePreferences: (next: DoomUserPreferences) => Promise<void>;
  onOpenTitle: (slug: string) => void;
  onOpenStreak: () => void;
  onUpdateProgress: (slug: string, status: ProgressStatus) => Promise<void>;
}

function formatDayHeading(dateStr: string, weekdayHrs: number, weekendHrs: number, isToday: boolean) {
  const d = new Date(`${dateStr}T12:00:00`);
  if (Number.isNaN(d.getTime())) return dateStr.toUpperCase();
  const isWeekend = d.getDay() === 0 || d.getDay() === 6;
  const wk = d.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase();
  const md = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }).toUpperCase();
  const budgetTag = isWeekend ? `(${weekendHrs}H WEEKEND)` : `(${weekdayHrs}H WEEKDAY)`;
  return isToday ? `TODAY • ${wk} ${md} ${budgetTag}` : `${wk} • ${md} ${budgetTag}`;
}

export function BattlePlanView({
  titles,
  scheduleItems,
  totalRemainingMinutes,
  prefs,
  onSavePreferences,
  onOpenTitle,
  onOpenStreak,
  onUpdateProgress,
}: BattlePlanViewProps) {
  const [viewMode, setViewMode] = useState<'list' | 'calendar'>('list');
  const [editingBudget, setEditingBudget] = useState(false);
  const [weekdayHours, setWeekdayHours] = useState(prefs.weekdayBudgetHours);
  const [weekendHours, setWeekendHours] = useState(prefs.weekendBudgetHours);
  const [bufferHours, setBufferHours] = useState(prefs.bufferHours);
  const [replanning, setReplanning] = useState(false);
  const [flashRebalance, setFlashRebalance] = useState(false);
  const [diffMessage, setDiffMessage] = useState<string | null>(null);
  const [selectedCalDate, setSelectedCalDate] = useState<string | null>(null);
  const [busySlug, setBusySlug] = useState<string | null>(null);

  const titleBySlug = useMemo(() => new Map(titles.map((t) => [t.slug, t])), [titles]);
  const tick = useMemo(
    () => computeDaysUntilTicket(prefs.ticketDate, prefs.ticketTime),
    [prefs.ticketDate, prefs.ticketTime]
  );

  const effectiveSchedule = useMemo<BattlePlanScheduleItem[]>(() => {
    if (scheduleItems.length > 0) return scheduleItems;
    const unwatched = titles.filter((t) => t.progress?.status !== 'watched');
    const items: BattlePlanScheduleItem[] = [];
    const cursor = new Date();
    let usedToday = 0;
    for (const t of unwatched) {
      const isWeekend = cursor.getDay() === 0 || cursor.getDay() === 6;
      const dayBudgetMins = (isWeekend ? weekendHours : weekdayHours) * 60;
      const dur = Math.max(15, t.runtimeMinutes || 60);
      if (usedToday > 0 && usedToday + dur > dayBudgetMins) {
        cursor.setDate(cursor.getDate() + 1);
        usedToday = 0;
      }
      items.push({
        slug: t.slug,
        order: t.order,
        title: t.title,
        saga: t.saga,
        type: t.type,
        runtimeMinutes: t.runtimeMinutes,
        remainingMinutes: dur,
        scheduledDate: cursor.toISOString().slice(0, 10),
        status: t.progress?.status || 'unwatched',
      });
      usedToday += dur;
    }
    return items;
  }, [scheduleItems, titles, weekdayHours, weekendHours]);

  const todayKey = new Date().toISOString().slice(0, 10);

  const groupedDays = useMemo(() => {
    const map = new Map<string, BattlePlanScheduleItem[]>();
    for (const item of effectiveSchedule) {
      const list = map.get(item.scheduledDate) || [];
      list.push(item);
      map.set(item.scheduledDate, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [effectiveSchedule]);

  const missedDays = groupedDays.filter(([date]) => date < todayKey);
  const todayItems = groupedDays.find(([date]) => date === todayKey)?.[1] || [];
  const upcomingDays = groupedDays.filter(([date]) => date > todayKey);

  const remainingHours =
    (totalRemainingMinutes || effectiveSchedule.reduce((s, i) => s + i.remainingMinutes, 0)) / 60;
  const neededPerDay = tick.totalDaysCeil > 0 ? remainingHours / tick.totalDaysCeil : remainingHours;
  const avgBudget = (weekdayHours * 5 + weekendHours * 2) / 7;
  const diffMinsPerDay = Math.round((neededPerDay - avgBudget) * 60);

  const paceLabel =
    neededPerDay > avgBudget * 1.15
      ? `Behind • +${Math.max(15, diffMinsPerDay)}m/day`
      : neededPerDay > avgBudget * 0.85
        ? `Tight • +${Math.max(15, Math.abs(diffMinsPerDay))}m/day`
        : 'On Track';
  const paceClass =
    neededPerDay > avgBudget * 1.15
      ? 'bg-error-container text-on-error-container'
      : neededPerDay > avgBudget * 0.85
        ? 'bg-tertiary-container text-on-tertiary-container'
        : 'bg-primary-container text-on-primary-container';

  async function handleReplan() {
    setReplanning(true);
    try {
      const nextPrefs: DoomUserPreferences = {
        ...prefs,
        weekdayBudgetHours: Math.max(1, Math.min(12, weekdayHours)),
        weekendBudgetHours: Math.max(1, Math.min(16, weekendHours)),
        bufferHours: Math.max(0, Math.min(48, bufferHours)),
      };
      await onSavePreferences(nextPrefs);
      setEditingBudget(false);
      setFlashRebalance(true);
      const firstFew = effectiveSchedule.slice(0, 3);
      const rangeTag =
        firstFew.length > 1
          ? `#${firstFew[0].order}–#${firstFew[firstFew.length - 1].order}`
          : firstFew[0]
            ? `#${firstFew[0].order}`
            : 'Schedule';
      setDiffMessage(
        `Re-balanced: ${rangeTag} aligned across your ${nextPrefs.weekdayBudgetHours}h weekday / ${nextPrefs.weekendBudgetHours}h weekend slots.`
      );
      window.setTimeout(() => setFlashRebalance(false), 400);
    } finally {
      setReplanning(false);
    }
  }

  function handleExportIcs() {
    const ics = buildIcsCalendar(effectiveSchedule, prefs.ticketDate, prefs.theaterName);
    const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `doom-clock-battle-plan-${todayKey}.ics`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  async function handleToggleDone(slug: string, current: ProgressStatus) {
    setBusySlug(slug);
    try {
      await onUpdateProgress(slug, current === 'watched' ? 'unwatched' : 'watched');
    } finally {
      setBusySlug(null);
    }
  }

  // Calendar grid (exact Figma 7-col compact grid)
  const calendarData = useMemo(() => {
    const baseDate = groupedDays[0] ? new Date(`${groupedDays[0][0]}T12:00:00`) : new Date();
    const year = baseDate.getFullYear();
    const month = baseDate.getMonth();
    const firstDay = new Date(year, month, 1);
    const startWeekday = firstDay.getDay();
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthLastDay = new Date(year, month, 0).getDate();
    const byDate = new Map(groupedDays);

    const cells: {
      dateStr: string;
      dayNum: number;
      inMonth: boolean;
      items: BattlePlanScheduleItem[];
    }[] = [];

    for (let i = startWeekday - 1; i >= 0; i--) {
      const d = prevMonthLastDay - i;
      const pm = month === 0 ? 11 : month - 1;
      const py = month === 0 ? year - 1 : year;
      const dateStr = `${py}-${String(pm + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ dateStr, dayNum: d, inMonth: false, items: byDate.get(dateStr) || [] });
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      cells.push({ dateStr, dayNum: d, inMonth: true, items: byDate.get(dateStr) || [] });
    }

    const ticketDateObj = new Date(`${prefs.ticketDate}T12:00:00`);
    const ticketLabel = Number.isNaN(ticketDateObj.getTime())
      ? prefs.ticketDate
      : ticketDateObj.toLocaleDateString('en-US', {
          weekday: 'short',
          month: 'short',
          day: 'numeric',
        });

    return {
      monthLabel: firstDay.toLocaleDateString('en-US', { month: 'long', year: 'numeric' }),
      ticketLabel,
      cells,
    };
  }, [groupedDays, prefs.ticketDate]);

  const selectedCalItems = useMemo(() => {
    if (!selectedCalDate) return [];
    return groupedDays.find(([d]) => d === selectedCalDate)?.[1] || [];
  }, [groupedDays, selectedCalDate]);

  const earliestMissed = missedDays[0] || null;
  const missedTotalMins = missedDays.reduce(
    (sum, [, arr]) => sum + arr.reduce((s, i) => s + i.remainingMinutes, 0),
    0
  );

  return (
    <div className="flex flex-col gap-section max-w-md md:max-w-3xl w-full mx-auto">
      {/* Battle Plan Header & Telemetry */}
      <section aria-label="Schedule Summary" className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
            BATTLE PLAN
          </h1>
          <span
            role="status"
            className={`inline-flex items-center px-2.5 py-1 rounded-full font-label text-label-sm uppercase tracking-wider ${paceClass}`}
          >
            <span>{paceLabel}</span>
          </span>
        </div>

        {/* 3-Column Left-Aligned Stat Cards (Exact Figma Layout) */}
        <div className="grid grid-cols-3 gap-2">
          <div className="rounded-md bg-surface-container-low border border-outline-variant p-2.5">
            <div className="font-label text-label-sm uppercase text-on-surface-variant">
              Days Left
            </div>
            <div className="font-headline text-headline-md tabular-nums text-on-surface">
              {tick.totalDaysCeil}
            </div>
          </div>
          <div className="rounded-md bg-surface-container-low border border-outline-variant p-2.5">
            <div className="font-label text-label-sm uppercase text-on-surface-variant">
              Remaining
            </div>
            <div className="font-headline text-headline-md tabular-nums text-on-surface">
              {remainingHours.toFixed(1)}h
            </div>
          </div>
          <div className="rounded-md bg-surface-container-low border border-outline-variant p-2.5">
            <div className="font-label text-label-sm uppercase text-on-surface-variant">
              Needed/Day
            </div>
            <div className="font-headline text-headline-md tabular-nums text-tertiary">
              {neededPerDay.toFixed(1)}h
            </div>
          </div>
        </div>

        {/* Budget & Buffer Controls */}
        <div className="rounded-md bg-surface-container-low border border-outline-variant p-3 flex flex-col gap-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setEditingBudget((v) => !v)}
              className="flex flex-col text-left group"
            >
              <span className="font-label text-label-sm uppercase text-on-surface-variant flex items-center gap-1">
                <span>Daily Watch Budget</span>
                <span className="material-symbols-outlined text-body-sm text-primary">
                  {editingBudget ? 'expand_less' : 'edit'}
                </span>
              </span>
              <span className="font-mono text-mono-sm text-on-surface">
                Weekdays {weekdayHours}h • Weekends {weekendHours}h • Buffer {bufferHours}h
              </span>
            </button>

            <button
              type="button"
              disabled={replanning}
              onClick={handleReplan}
              className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded bg-primary text-on-primary font-label text-label-lg uppercase tracking-wider transition-transform hover:brightness-110 active:scale-95 disabled:opacity-50"
            >
              <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                autorenew
              </span>
              <span>{replanning ? 'Saving...' : 'Re-plan'}</span>
            </button>
          </div>

          {editingBudget && (
            <div className="grid grid-cols-3 gap-2 pt-2 border-t border-outline-variant">
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] uppercase text-on-surface-variant">
                  Weekday (h)
                </span>
                <input
                  type="number"
                  min={1}
                  max={12}
                  value={weekdayHours}
                  onChange={(e) => setWeekdayHours(Number(e.target.value) || 1)}
                  className="min-h-[40px] px-2.5 rounded bg-surface-container-lowest border border-outline-variant font-mono text-body-md text-on-surface focus:border-primary focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] uppercase text-on-surface-variant">
                  Weekend (h)
                </span>
                <input
                  type="number"
                  min={1}
                  max={16}
                  value={weekendHours}
                  onChange={(e) => setWeekendHours(Number(e.target.value) || 1)}
                  className="min-h-[40px] px-2.5 rounded bg-surface-container-lowest border border-outline-variant font-mono text-body-md text-on-surface focus:border-primary focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] uppercase text-on-surface-variant">
                  Buffer (h)
                </span>
                <input
                  type="number"
                  min={0}
                  max={48}
                  value={bufferHours}
                  onChange={(e) => setBufferHours(Number(e.target.value) || 0)}
                  className="min-h-[40px] px-2.5 rounded bg-surface-container-lowest border border-outline-variant font-mono text-body-md text-on-surface focus:border-primary focus:outline-none"
                />
              </label>
            </div>
          )}
        </div>

        {/* Diff Summary Banner */}
        {diffMessage && (
          <div className="rounded-md bg-primary-container/25 border border-primary/50 px-3 py-2 flex items-center justify-between gap-2">
            <span className="font-body text-body-sm text-primary">{diffMessage}</span>
            <span className="material-symbols-outlined text-body-md text-primary shrink-0" aria-hidden="true">
              done_all
            </span>
          </div>
        )}

        {/* View Toggle & Export .ics */}
        <div className="flex items-center justify-between gap-2">
          <div
            className="inline-flex rounded-full bg-surface-container-low border border-outline-variant p-0.5"
            role="tablist"
            aria-label="Schedule view mode"
          >
            <button
              role="tab"
              aria-selected={viewMode === 'list'}
              type="button"
              onClick={() => setViewMode('list')}
              className={`min-h-[44px] px-4 py-1.5 rounded-full font-label text-label-sm uppercase transition-colors ${
                viewMode === 'list'
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <span>List</span>
            </button>
            <button
              role="tab"
              aria-selected={viewMode === 'calendar'}
              type="button"
              onClick={() => setViewMode('calendar')}
              className={`min-h-[44px] px-4 py-1.5 rounded-full font-label text-label-sm uppercase transition-colors ${
                viewMode === 'calendar'
                  ? 'bg-primary text-on-primary'
                  : 'text-on-surface-variant hover:text-on-surface'
              }`}
            >
              <span>Calendar</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleExportIcs}
            disabled={effectiveSchedule.length === 0}
            className="min-h-[44px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-surface-container-high text-on-surface border border-outline-variant font-label text-label-sm transition-colors hover:bg-surface-bright disabled:opacity-40"
          >
            <span className="material-symbols-outlined text-body-md text-primary" aria-hidden="true">
              calendar_add_on
            </span>
            <span>Export .ics</span>
          </button>
        </div>
      </section>

      {/* List View Panel */}
      {viewMode === 'list' ? (
        <section
          aria-label="Daily Battle Plan List"
          className={`flex flex-col gap-3 ${flashRebalance ? 'rebalance-anim' : ''}`}
        >
          {effectiveSchedule.length === 0 ? (
            <div className="rounded-md bg-surface-container-low border border-outline-variant p-6 text-center">
              <span className="material-symbols-outlined text-headline-lg text-primary">task_alt</span>
              <h2 className="font-headline text-headline-md mt-2 text-on-surface">
                {titles.length === 0 ? 'NO TITLES IN CATALOG' : 'ALL TITLES COMPLETED'}
              </h2>
              <p className="font-body text-body-sm text-on-surface-variant mt-1">
                {titles.length === 0
                  ? 'Seed the MCU catalog in Admin Panel to generate your Battle Plan.'
                  : 'You are completely caught up and ready for Avengers: Doomsday.'}
              </p>
            </div>
          ) : (
            <>
              {/* Missed Day Card (with Figma Lightning Fracture SVG) */}
              {earliestMissed && (
                <article className="relative overflow-hidden rounded-md bg-error-container/35 border border-error/60 p-3.5 flex flex-col gap-2">
                  <svg
                    className="absolute right-0 top-0 h-full w-24 text-error/20 pointer-events-none"
                    viewBox="0 0 100 120"
                    fill="none"
                    aria-hidden="true"
                  >
                    <path
                      d="M60 0 L45 35 L65 55 L35 90 L55 120"
                      stroke="currentColor"
                      strokeWidth="2.5"
                    />
                  </svg>
                  <div className="flex items-center justify-between gap-2 relative">
                    <span className="font-label text-label-sm uppercase tracking-wider text-error">
                      MISSED •{' '}
                      {new Date(`${earliestMissed[0]}T12:00:00`)
                        .toLocaleDateString('en-US', {
                          weekday: 'short',
                          month: 'short',
                          day: 'numeric',
                        })
                        .toUpperCase()}
                    </span>
                    <span className="font-mono text-mono-sm text-on-error-container">
                      {formatRuntime(missedTotalMins)} overdue
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2 relative">
                    <button
                      type="button"
                      onClick={() => onOpenTitle(earliestMissed[1][0].slug)}
                      className="text-left font-title text-title-md text-on-surface truncate hover:text-primary"
                    >
                      #{String(earliestMissed[1][0].order).padStart(2, '0')}{' '}
                      {earliestMissed[1][0].title}
                    </button>
                    <button
                      type="button"
                      onClick={handleReplan}
                      className="shrink-0 min-h-[44px] px-3.5 rounded bg-error text-on-error font-label text-label-sm uppercase hover:brightness-110"
                    >
                      Absorb
                    </button>
                  </div>
                </article>
              )}

              {/* Today's Highlighted Card */}
              {todayItems.length > 0 && (
                <article className="rounded-md bg-surface-container border-2 border-primary p-3.5 flex flex-col gap-3">
                  <header className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="inline-block w-2 h-2 rounded-full bg-primary shrink-0" />
                      <span className="font-label text-label-sm uppercase tracking-wider text-primary truncate">
                        {formatDayHeading(todayKey, weekdayHours, weekendHours, true)}
                      </span>
                    </div>
                    <span className="font-mono text-mono-sm tabular-nums text-on-surface-variant shrink-0">
                      {todayItems.length} {todayItems.length === 1 ? 'title' : 'titles'} •{' '}
                      {formatRuntime(todayItems.reduce((s, i) => s + i.remainingMinutes, 0))}
                    </span>
                  </header>

                  {todayItems.map((item) => {
                    const t = titleBySlug.get(item.slug);
                    const isWatching = (t?.progress?.status || item.status) === 'watching';
                    return (
                      <div
                        key={item.slug}
                        className="rounded bg-surface-container-low border border-primary/50 p-2.5 flex items-center gap-3"
                      >
                        <span
                          className="material-symbols-outlined text-body-md text-outline shrink-0"
                          aria-hidden="true"
                        >
                          drag_indicator
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenTitle(item.slug)}
                          className="shrink-0 rounded-sm overflow-hidden border border-tertiary/40"
                        >
                          <MediaImage
                            pathOrUrl={t?.images.backdropPath || t?.images.posterPath}
                            size="w342"
                            alt={`${item.title} thumbnail`}
                            theme={t?.theme}
                            className="w-14 h-10 object-cover"
                          />
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenTitle(item.slug)}
                          className="flex-1 min-w-0 text-left"
                        >
                          <p className="font-title text-title-md text-on-surface truncate hover:text-primary">
                            #{String(item.order).padStart(2, '0')} {item.title}
                          </p>
                          <p className="font-body text-body-sm text-tertiary">
                            {isWatching ? 'Watching' : 'Today'} • {formatRuntime(item.runtimeMinutes)}
                          </p>
                        </button>
                        {t?.ottUrl ? (
                          <a
                            href={t.ottUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Open ${item.title} on streaming`}
                            className="inline-flex items-center justify-center w-11 h-11 rounded bg-primary text-on-primary shrink-0 hover:brightness-110"
                          >
                            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                              play_arrow
                            </span>
                          </a>
                        ) : (
                          <button
                            type="button"
                            disabled={busySlug === item.slug}
                            onClick={() => handleToggleDone(item.slug, t?.progress?.status || item.status)}
                            aria-label={`Mark ${item.title} watched`}
                            className="inline-flex items-center justify-center w-11 h-11 rounded bg-primary text-on-primary shrink-0 hover:brightness-110"
                          >
                            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                              check
                            </span>
                          </button>
                        )}
                      </div>
                    );
                  })}

                  <button
                    type="button"
                    onClick={onOpenStreak}
                    className="w-full min-h-[44px] inline-flex items-center justify-between px-3 py-2 rounded bg-primary-container/25 border border-primary/40 text-primary font-label text-label-lg hover:bg-primary-container/35 transition-colors"
                  >
                    <span>Open Today&apos;s Streak Check-in</span>
                    <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                      arrow_forward
                    </span>
                  </button>
                </article>
              )}

              {/* Upcoming Days */}
              {upcomingDays.slice(0, 14).map(([dateStr, dayItems]) => (
                <article
                  key={dateStr}
                  className="rounded-md bg-surface-container-low border border-outline-variant p-3.5 flex flex-col gap-2.5"
                >
                  <header className="flex items-center justify-between gap-2">
                    <span className="font-label text-label-sm uppercase tracking-wider text-on-surface-variant truncate">
                      {formatDayHeading(dateStr, weekdayHours, weekendHours, false)}
                    </span>
                    <span className="font-mono text-mono-sm tabular-nums text-on-surface-variant shrink-0">
                      {dayItems.length} {dayItems.length === 1 ? 'title' : 'titles'} •{' '}
                      {formatRuntime(dayItems.reduce((s, i) => s + i.remainingMinutes, 0))}
                    </span>
                  </header>

                  {dayItems.map((item) => {
                    const t = titleBySlug.get(item.slug);
                    const typeDisplay = item.type.charAt(0).toUpperCase() + item.type.slice(1);
                    return (
                      <button
                        key={item.slug}
                        type="button"
                        onClick={() => onOpenTitle(item.slug)}
                        className="w-full text-left rounded bg-surface-container p-2.5 flex items-center gap-3 border border-outline-variant hover:border-primary/50 transition-colors"
                      >
                        <MediaImage
                          pathOrUrl={t?.images.backdropPath || t?.images.posterPath}
                          size="w342"
                          alt={`${item.title} thumbnail`}
                          theme={t?.theme}
                          className="w-14 h-10 rounded-sm object-cover shrink-0"
                        />
                        <div className="flex-1 min-w-0">
                          <p className="font-title text-title-md text-on-surface truncate">
                            #{String(item.order).padStart(2, '0')} {item.title}
                          </p>
                          <p className="font-body text-body-sm text-on-surface-variant">
                            {typeDisplay}
                            {t?.episodeCount ? ` • ${t.episodeCount} eps` : ''} •{' '}
                            {formatRuntime(item.runtimeMinutes)}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </article>
              ))}

              {upcomingDays.length > 14 && (
                <p className="text-center font-body text-body-sm text-on-surface-variant py-1">
                  Showing next 14 days ({upcomingDays.length} total). Export .ics for your full calendar.
                </p>
              )}
            </>
          )}
        </section>
      ) : (
        /* Calendar View Panel (Exact Figma Compact Grid) */
        <section
          aria-label="Battle Plan Calendar Grid"
          className="rounded-md bg-surface-container-low border border-outline-variant p-3.5 flex flex-col gap-3"
        >
          <div className="flex items-center justify-between">
            <span className="font-title text-title-md text-on-surface">
              {calendarData.monthLabel}
            </span>
            <span className="font-label text-label-sm text-primary uppercase">
              Ticket: {calendarData.ticketLabel}
            </span>
          </div>
          <div className="grid grid-cols-7 gap-1.5 text-center">
            {['S', 'M', 'T', 'W', 'T', 'F', 'S'].map((d, idx) => (
              <span key={idx} className="font-label text-label-sm text-outline">
                {d}
              </span>
            ))}
            {calendarData.cells.map((cell) => {
              const isToday = cell.dateStr === todayKey;
              const isMissed = cell.dateStr < todayKey && cell.items.length > 0;
              const isTicket = cell.dateStr === prefs.ticketDate;
              const isSelected = selectedCalDate === cell.dateStr;

              let tileClass = 'bg-surface-container-high text-on-surface';
              if (!cell.inMonth) {
                tileClass = 'bg-surface-container text-outline';
              } else if (isToday) {
                tileClass = 'bg-primary text-on-primary font-bold';
              } else if (isMissed) {
                tileClass = 'bg-error-container/60 text-error';
              } else if (isTicket) {
                tileClass = 'bg-tertiary-container text-on-tertiary-container font-bold';
              }

              return (
                <button
                  key={cell.dateStr}
                  type="button"
                  onClick={() => setSelectedCalDate(cell.dateStr)}
                  className={`relative p-2 rounded font-mono text-mono-sm transition-all ${tileClass} ${
                    isSelected ? 'ring-2 ring-primary' : ''
                  }`}
                >
                  <span>{cell.dayNum}</span>
                  {cell.items.length > 0 && !isToday && (
                    <span className="block mx-auto mt-0.5 w-1.5 h-1.5 rounded-full bg-primary/80" />
                  )}
                </button>
              );
            })}
          </div>

          {selectedCalDate && (
            <div className="pt-2 border-t border-outline-variant flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="font-label text-label-sm uppercase text-primary">
                  {selectedCalDate}
                </span>
                <span className="font-mono text-mono-sm text-on-surface-variant">
                  {selectedCalItems.length} scheduled
                </span>
              </div>
              {selectedCalItems.length === 0 ? (
                <p className="font-body text-body-sm text-on-surface-variant">
                  No titles scheduled on this date.
                </p>
              ) : (
                selectedCalItems.map((item) => (
                  <button
                    key={item.slug}
                    type="button"
                    onClick={() => onOpenTitle(item.slug)}
                    className="w-full text-left rounded bg-surface-container border border-outline-variant p-2.5 flex items-center justify-between gap-2 hover:border-primary/60"
                  >
                    <span className="font-title text-body-md text-on-surface truncate">
                      #{String(item.order).padStart(2, '0')} {item.title}
                    </span>
                    <span className="font-mono text-mono-sm text-on-surface-variant shrink-0">
                      {formatRuntime(item.runtimeMinutes)}
                    </span>
                  </button>
                ))
              )}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
