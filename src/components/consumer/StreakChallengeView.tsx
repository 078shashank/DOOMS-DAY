import { useEffect, useMemo, useState } from 'react';
import type { ProgressStatus, StreakEntry, TicketPaceStatus } from '../../../shared/types';
import {
  computeDaysUntilTicket,
  formatDurationMs,
  formatRuntime,
  type DoomUserPreferences,
} from '../../lib/userPreferences';
import { MediaImage } from '../MediaImage';

interface StreakChallengeViewProps {
  entries: StreakEntry[];
  activeTitle: StreakEntry | null;
  watchedCount: number;
  totalCount: number;
  currentStreak: number;
  longestStreak: number;
  watchedTodayCount: number;
  todayTargetCount: number;
  todayTargetMinutes: number;
  todayRemainingCount: number;
  todayGoalDone: boolean;
  todaySlateSlugs: string[];
  requiredStreakDays: number;
  cutoffLabel: string;
  paceLabel: string;
  paceStatus: TicketPaceStatus;
  streakStatusMessage: string;
  autoAdjusted: boolean;
  prefs: DoomUserPreferences;
  onSavePreferences: (next: DoomUserPreferences) => Promise<void>;
  onOpenTitle: (slug: string) => void;
  onUpdateProgress: (slug: string, status: ProgressStatus) => Promise<void>;
}

export function StreakChallengeView({
  entries,
  activeTitle,
  watchedCount,
  totalCount,
  currentStreak,
  longestStreak,
  watchedTodayCount,
  todayTargetCount,
  todayTargetMinutes,
  todayRemainingCount,
  todayGoalDone,
  todaySlateSlugs,
  requiredStreakDays,
  cutoffLabel,
  paceLabel,
  paceStatus,
  streakStatusMessage,
  autoAdjusted,
  prefs,
  onSavePreferences,
  onOpenTitle,
  onUpdateProgress,
}: StreakChallengeViewProps) {
  const [previewIdx, setPreviewIdx] = useState<number | null>(null);
  const [backdropIndex, setBackdropIndex] = useState(0);
  const [fading, setFading] = useState(false);
  const [markingDone, setMarkingDone] = useState(false);
  const [busySlateSlug, setBusySlateSlug] = useState<string | null>(null);
  const [showAllStones, setShowAllStones] = useState(false);
  const [editingTicket, setEditingTicket] = useState(false);
  const [savingTicket, setSavingTicket] = useState(false);

  const ticketWindow = useMemo(
    () =>
      computeDaysUntilTicket(
        prefs.ticketDate,
        prefs.ticketTime,
        prefs.timezone,
        prefs.bufferHours
      ),
    [prefs.ticketDate, prefs.ticketTime, prefs.timezone, prefs.bufferHours]
  );

  const todaySlateEntries = useMemo(() => {
    const bySlug = new Map(entries.map((e) => [e.slug, e]));
    return todaySlateSlugs
      .map((s) => bySlug.get(s))
      .filter((e): e is StreakEntry => Boolean(e));
  }, [entries, todaySlateSlugs]);

  const displayedTitle = useMemo(() => {
    if (previewIdx !== null && entries[previewIdx]) {
      return entries[previewIdx];
    }
    return activeTitle || entries[0] || null;
  }, [previewIdx, entries, activeTitle]);

  const nextPreviewTitle = useMemo(() => {
    if (entries.length <= 1) return null;
    const currentIndex = displayedTitle
      ? entries.findIndex((e) => e.slug === displayedTitle.slug)
      : 0;
    return entries[(currentIndex + 1) % entries.length] || null;
  }, [entries, displayedTitle]);

  const backdrops = displayedTitle?.rotationBackdrops || [];

  useEffect(() => {
    setBackdropIndex(0);
  }, [displayedTitle?.slug]);

  useEffect(() => {
    if (backdrops.length <= 1) return;
    const timer = window.setInterval(() => {
      setBackdropIndex((i) => (i + 1) % backdrops.length);
    }, 6500);
    return () => window.clearInterval(timer);
  }, [backdrops.length]);

  const activeBackdrop = backdrops[backdropIndex] || displayedTitle?.posterUrl || null;
  const primaryAccent = displayedTitle?.theme?.primaryAccent || '#63DCA6';
  const secondaryAccent = displayedTitle?.theme?.secondaryAccent || '#FFB95F';
  const leftCount = Math.max(0, totalCount - watchedCount);
  const effectiveTodayTarget = Math.max(1, todayTargetCount);
  const ringRatio =
    leftCount === 0 && totalCount > 0
      ? 1
      : Math.min(1, watchedTodayCount / effectiveTodayTarget);
  const ringDashOffset = Math.round(88 * (1 - ringRatio));

  async function handleQuickTicketChange(patch: Partial<DoomUserPreferences>) {
    setSavingTicket(true);
    try {
      await onSavePreferences({ ...prefs, ...patch });
    } finally {
      setSavingTicket(false);
    }
  }

  async function handleToggleSlateEntry(entry: StreakEntry) {
    setBusySlateSlug(entry.slug);
    try {
      await onUpdateProgress(
        entry.slug,
        entry.progressStatus === 'watched' ? 'unwatched' : 'watched'
      );
    } finally {
      setBusySlateSlug(null);
    }
  }

  const stones = useMemo(() => {
    const pct = totalCount > 0 ? watchedCount / totalCount : 0;
    return [
      {
        name: 'First Blood',
        icon: 'diamond',
        color: 'text-iron-red',
        border: 'border-iron-red/50',
        unlocked: watchedCount >= 1,
      },
      {
        name: '7-Day Streak',
        icon: 'local_fire_department',
        color: 'text-iron-gold',
        border: 'border-iron-gold/50',
        unlocked: longestStreak >= 7,
      },
      {
        name: 'Infinity Saga',
        icon: 'public',
        color: 'text-primary',
        border: 'border-primary/50',
        unlocked: pct >= 0.5 && totalCount > 0,
      },
      {
        name: '10+ Watched',
        icon: 'auto_awesome',
        color: 'text-thor-electric',
        border: 'border-thor-electric/50',
        unlocked: watchedCount >= 10,
      },
      {
        name: '14-Day Fire',
        icon: 'wb_sunny',
        color: 'text-strange-mystic',
        border: 'border-strange-mystic/50',
        unlocked: longestStreak >= 14,
      },
      {
        name: 'Endgame Ready',
        icon: 'psychology',
        color: 'text-panther-vibranium',
        border: 'border-panther-vibranium/50',
        unlocked: totalCount > 0 && watchedCount >= totalCount,
      },
    ];
  }, [watchedCount, totalCount, longestStreak]);

  const unlockedCount = stones.filter((s) => s.unlocked).length;
  const visibleStones = showAllStones ? stones : stones.slice(0, 3);

  function cyclePreviewTheme() {
    if (entries.length <= 1) return;
    setFading(true);
    window.setTimeout(() => {
      const currentIndex = displayedTitle
        ? entries.findIndex((e) => e.slug === displayedTitle.slug)
        : 0;
      setPreviewIdx((currentIndex + 1) % entries.length);
      setFading(false);
    }, 180);
  }

  async function handleMarkTodayDone() {
    if (!displayedTitle) return;
    setMarkingDone(true);
    try {
      await onUpdateProgress(displayedTitle.slug, 'watched');
      setPreviewIdx(null);
    } finally {
      setMarkingDone(false);
    }
  }

  const nextPreviewShortLabel = useMemo(() => {
    if (!nextPreviewTitle) return 'Preview Next';
    const short = nextPreviewTitle.title.split(':')[0].split('—')[0].trim();
    return `Preview ${short.length > 14 ? short.slice(0, 14).trim() : short}`;
  }, [nextPreviewTitle]);

  return (
    <>
      {/* Full-Bleed Per-Title Cinematic Backdrop (Exact Figma Viewport Layer) */}
      <div className="fixed inset-0 z-0 pointer-events-none overflow-hidden">
        {activeBackdrop ? (
          <img
            key={activeBackdrop}
            src={activeBackdrop}
            alt={displayedTitle ? `${displayedTitle.title} backdrop` : 'Streak backdrop'}
            referrerPolicy="no-referrer"
            className={`w-full h-full object-cover ken-burns transition-opacity duration-500 ${
              fading ? 'opacity-15' : 'opacity-75'
            }`}
          />
        ) : (
          <div
            className="w-full h-full opacity-80"
            style={{
              background: `radial-gradient(circle at 25% 20%, ${primaryAccent}44 0%, #0B0E11 55%, ${secondaryAccent}33 100%)`,
            }}
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-surface-dim/75 via-surface-dim/85 to-surface-dim" />
        {/* Animated Theme Particles (Embers) */}
        <span
          className="ember absolute bottom-24 left-12 w-1.5 h-1.5 rounded-full bg-iron-gold"
          style={{ animationDelay: '0s' }}
        />
        <span
          className="ember absolute bottom-32 left-1/3 w-2 h-2 rounded-full bg-iron-red"
          style={{ animationDelay: '1.1s' }}
        />
        <span
          className="ember absolute bottom-20 right-16 w-1.5 h-1.5 rounded-full bg-iron-gold"
          style={{ animationDelay: '2.3s' }}
        />
        <span
          className="ember absolute bottom-40 right-1/4 w-1 h-1 rounded-full bg-iron-red"
          style={{ animationDelay: '0.6s' }}
        />
      </div>

      {/* Foreground Content */}
      <div className="relative z-10 flex flex-col gap-section max-w-md md:max-w-2xl w-full mx-auto">
        {/* Active Title Theme Banner */}
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="font-label text-label-sm uppercase tracking-widest text-primary block">
              {displayedTitle
                ? `ACTIVE THEME • WATCHING #${String(displayedTitle.order).padStart(2, '0')}`
                : 'ACTIVE THEME'}
            </span>
            <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface uppercase truncate">
              {displayedTitle ? displayedTitle.title : 'SEED CATALOG TO START'}
            </h1>
          </div>

          {entries.length > 1 && (
            <button
              type="button"
              onClick={cyclePreviewTheme}
              className="shrink-0 min-h-[44px] px-3.5 py-2 rounded-full bg-surface-container-high/80 backdrop-blur-md border border-outline-variant font-label text-label-sm text-on-surface hover:bg-surface-bright transition-colors"
            >
              <span>{nextPreviewShortLabel}</span>
            </button>
          )}
        </div>

        {/* Foreground 3D Poster Card + Overlapping Streak Flame */}
        <section aria-label="Active Title Poster and Streak" className="relative mx-auto w-56 pt-2">
          <button
            type="button"
            disabled={!displayedTitle}
            onClick={() => displayedTitle && onOpenTitle(displayedTitle.slug)}
            className="poster-tilt block w-full text-left relative rounded-lg overflow-hidden border-2 border-primary/70 shadow-2xl bg-surface-container-low"
          >
            <MediaImage
              pathOrUrl={displayedTitle?.posterUrl}
              size="w780"
              alt={displayedTitle ? `${displayedTitle.title} poster` : 'Active title poster'}
              theme={displayedTitle?.theme}
              className="w-full aspect-[2/3] object-cover"
            />
            <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-surface-dim via-surface-dim/80 to-transparent">
              <span className="font-label text-label-sm uppercase text-tertiary block truncate">
                {displayedTitle
                  ? `${displayedTitle.saga} • ${formatRuntime(displayedTitle.runtimeMinutes)}`
                  : 'No active title'}
              </span>
            </div>
          </button>

          {/* Overlapping Streak Flame Badge */}
          <div className="absolute -top-1 -right-4 rounded-full bg-surface-container-lowest/95 border-2 border-tertiary px-3.5 py-2 flex items-center gap-1.5 shadow-xl">
            <span
              className={`material-symbols-outlined material-symbols-filled text-headline-md text-tertiary transition-transform ${
                todayGoalDone ? 'scale-125' : ''
              }`}
              aria-hidden="true"
            >
              local_fire_department
            </span>
            <div className="flex flex-col leading-none">
              <span className="font-headline text-headline-md tabular-nums text-on-surface">
                {currentStreak}
              </span>
              <span className="font-label text-label-sm uppercase text-tertiary">Days</span>
            </div>
          </div>
        </section>

        {/* Glassmorphism Stats Panel */}
        <section
          aria-label="Streak Statistics"
          className="rounded-lg bg-surface-container-lowest/70 backdrop-blur-md border border-outline-variant/70 p-4 grid grid-cols-4 gap-2 text-center"
        >
          <div className="flex flex-col items-center justify-center gap-1">
            <span className="font-headline text-headline-md tabular-nums text-tertiary">
              {currentStreak}d
            </span>
            <span className="font-label text-label-sm text-on-surface-variant">Streak</span>
          </div>
          <div className="flex flex-col items-center justify-center gap-1">
            <span className="font-headline text-headline-md tabular-nums text-on-surface">
              {longestStreak}d
            </span>
            <span className="font-label text-label-sm text-on-surface-variant">Longest</span>
          </div>
          <div className="flex flex-col items-center justify-center gap-1">
            <div className="relative w-8 h-8 flex items-center justify-center">
              <svg className="w-8 h-8 -rotate-90" viewBox="0 0 36 36" aria-hidden="true">
                <circle
                  cx="18"
                  cy="18"
                  r="14"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3.5"
                  className="text-surface-container-highest"
                />
                <circle
                  cx="18"
                  cy="18"
                  r="14"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="3.5"
                  strokeDasharray="88"
                  strokeDashoffset={ringDashOffset}
                  className="text-primary transition-all duration-500"
                />
              </svg>
              <span className="absolute font-mono text-[11px] text-on-surface">
                {leftCount === 0 && totalCount > 0
                  ? '✓'
                  : `${Math.min(effectiveTodayTarget, watchedTodayCount)}/${effectiveTodayTarget}`}
              </span>
            </div>
            <span className="font-label text-label-sm text-on-surface-variant">Today</span>
          </div>
          <div className="flex flex-col items-center justify-center gap-1">
            <span className="font-headline text-headline-md tabular-nums text-on-surface">
              {leftCount}
            </span>
            <span className="font-label text-label-sm text-on-surface-variant">Left</span>
          </div>
        </section>

        {/* Ticket-Synced Streak Pace & Today's Watch Slate */}
        <section
          aria-label="Ticket-Adjusted Daily Goal"
          className="rounded-lg bg-surface-container-low/85 backdrop-blur-md border border-outline-variant p-3.5 flex flex-col gap-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-label text-label-sm uppercase tracking-wider text-primary">
                  Ticket-Paced Streak
                </span>
                <span
                  className={`font-mono text-[11px] px-2 py-0.5 rounded-full ${
                    paceStatus === 'behind' || paceStatus === 'overdue'
                      ? 'bg-error-container text-on-error-container'
                      : paceStatus === 'tight'
                        ? 'bg-tertiary-container text-on-tertiary-container'
                        : 'bg-primary-container text-on-primary-container'
                  }`}
                >
                  {paceLabel}
                </span>
              </div>
              <p className="font-body text-body-sm text-on-surface mt-1">
                {streakStatusMessage ||
                  `Watch ${todayTargetCount} title${todayTargetCount === 1 ? '' : 's'} ${cutoffLabel}.`}
              </p>
              <p className="font-mono text-[11px] text-on-surface-variant mt-0.5">
                Showtime: {prefs.ticketDate} {prefs.ticketTime} • {ticketWindow.totalDaysCeil}d left •{' '}
                {requiredStreakDays > 0
                  ? `${requiredStreakDays} watch day${requiredStreakDays === 1 ? '' : 's'} to finish`
                  : 'Marathon complete'}
                {todayTargetMinutes > 0 ? ` • Today ~${formatRuntime(todayTargetMinutes)}` : ''}
                {!todayGoalDone && leftCount > 0
                  ? ` • ${formatDurationMs(ticketWindow.msLeftTodayCutoff)} left`
                  : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEditingTicket((v) => !v)}
              className="shrink-0 min-h-[36px] px-3 rounded bg-surface-container-high border border-outline-variant text-primary font-label text-label-sm hover:bg-surface-bright"
            >
              {editingTicket ? 'Done' : 'Adjust Ticket'}
            </button>
          </div>

          {editingTicket && (
            <div className="grid grid-cols-2 gap-2 pt-2 border-t border-outline-variant">
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] uppercase text-on-surface-variant">
                  Ticket Date
                </span>
                <input
                  type="date"
                  disabled={savingTicket}
                  value={prefs.ticketDate}
                  onChange={(e) => {
                    if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) {
                      void handleQuickTicketChange({ ticketDate: e.target.value });
                    }
                  }}
                  className="min-h-[40px] px-2.5 rounded bg-surface-container-lowest border border-outline-variant font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-[11px] uppercase text-on-surface-variant">
                  Show Time
                </span>
                <input
                  type="time"
                  disabled={savingTicket}
                  value={prefs.ticketTime}
                  onChange={(e) => {
                    if (/^\d{2}:\d{2}$/.test(e.target.value)) {
                      void handleQuickTicketChange({ ticketTime: e.target.value });
                    }
                  }}
                  className="min-h-[40px] px-2.5 rounded bg-surface-container-lowest border border-outline-variant font-mono text-body-sm text-on-surface focus:border-primary focus:outline-none"
                />
              </label>
            </div>
          )}

          {todaySlateEntries.length > 0 && (
            <div className="flex flex-col gap-1.5 pt-2 border-t border-outline-variant/60">
              <div className="flex items-center justify-between text-xs">
                <span className="font-label uppercase tracking-wider text-on-surface-variant">
                  Today&apos;s Auto-Adjusted Watch Slate ({watchedTodayCount}/{effectiveTodayTarget})
                </span>
                {autoAdjusted && (
                  <span className="font-mono text-[11px] text-tertiary">Tightened for showtime</span>
                )}
              </div>
              {todaySlateEntries.map((item) => {
                const isDone = item.progressStatus === 'watched';
                return (
                  <div
                    key={item.slug}
                    className={`rounded px-2.5 py-2 border flex items-center justify-between gap-2 ${
                      isDone
                        ? 'bg-primary-container/20 border-primary/40'
                        : 'bg-surface-container border-outline-variant'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onOpenTitle(item.slug)}
                      className="flex-1 min-w-0 text-left"
                    >
                      <span
                        className={`font-title text-body-md block truncate ${
                          isDone ? 'line-through text-on-surface-variant' : 'text-on-surface'
                        }`}
                      >
                        #{String(item.order).padStart(2, '0')} {item.title}
                      </span>
                      <span className="font-mono text-[11px] text-on-surface-variant">
                        {formatRuntime(item.runtimeMinutes)}
                      </span>
                    </button>
                    <button
                      type="button"
                      disabled={busySlateSlug === item.slug}
                      onClick={() => void handleToggleSlateEntry(item)}
                      className={`shrink-0 min-h-[36px] px-3 rounded font-label text-label-sm uppercase transition-colors ${
                        isDone
                          ? 'bg-primary text-on-primary'
                          : 'bg-surface-container-high border border-outline-variant text-on-surface hover:border-primary'
                      }`}
                    >
                      {busySlateSlug === item.slug ? '...' : isDone ? 'Done' : 'Mark Done'}
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* Hero Completion Button */}
        <button
          type="button"
          disabled={!displayedTitle || markingDone}
          onClick={handleMarkTodayDone}
          className={`w-full py-4 px-5 rounded-lg border font-headline text-headline-md tracking-wider uppercase flex items-center justify-center gap-2.5 shadow-lg transition-transform hover:brightness-110 active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-iron-gold disabled:opacity-50 ${
            todayGoalDone
              ? 'bg-primary text-on-primary border-primary'
              : 'bg-iron-red text-on-secondary-container border-iron-gold/60'
          }`}
        >
          <span
            className={`material-symbols-outlined material-symbols-filled text-title-lg ${
              todayGoalDone ? 'text-on-primary' : 'text-iron-gold'
            }`}
            aria-hidden="true"
          >
            {todayGoalDone ? 'check_circle' : 'bolt'}
          </span>
          <span>
            {markingDone
              ? 'UPDATING STREAK...'
              : todayGoalDone
                ? `STREAK LOCKED — ${Math.max(1, currentStreak)} ${currentStreak === 1 ? 'DAY' : 'DAYS'}!`
                : todayRemainingCount > 1
                  ? `MARK WATCHED (${todayRemainingCount} LEFT TODAY)`
                  : "MARK TODAY'S WATCH DONE"}
          </span>
        </button>

        {/* Infinity Stone Badges */}
        <section
          aria-label="Infinity Stone Achievements"
          className="rounded-lg bg-surface-container-low/85 backdrop-blur-md border border-outline-variant p-3.5 flex flex-col gap-2.5"
        >
          <div className="flex items-center justify-between">
            <h2 className="font-title text-title-md text-on-surface">Infinity Stone Badges</h2>
            <button
              type="button"
              onClick={() => setShowAllStones((v) => !v)}
              className="font-label text-label-sm text-iron-gold hover:underline"
            >
              {unlockedCount} / {stones.length} Unlocked
            </button>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {visibleStones.map((stone) => (
              <div
                key={stone.name}
                className={`rounded bg-surface-container p-2 text-center border transition-opacity ${
                  stone.unlocked ? stone.border : `${stone.border} opacity-65`
                }`}
              >
                <span
                  className={`material-symbols-outlined material-symbols-filled text-title-lg ${stone.color}`}
                  aria-hidden="true"
                >
                  {stone.icon}
                </span>
                <p className="font-label text-label-sm text-on-surface mt-1">{stone.name}</p>
              </div>
            ))}
          </div>
        </section>

        {/* TMDB Attribution Footer */}
        <footer className="pt-1 pb-2 text-center">
          <p className="font-body text-body-sm text-on-surface-variant">
            This product uses the TMDB API but is not endorsed or certified by TMDB.
          </p>
        </footer>
      </div>
    </>
  );
}
