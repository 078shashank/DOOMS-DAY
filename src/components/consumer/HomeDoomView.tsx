import { useEffect, useMemo, useState } from 'react';
import type {
  BattlePlanScheduleItem,
  ProgressStatus,
  TitleListItem,
  UserProgress,
} from '../../../shared/types';
import { computeTicketAwareSchedule } from '../../../shared/ticketSchedule';
import { getOttButtonLabel } from '../../../shared/ottLinks';
import {
  computeDaysUntilTicket,
  formatDurationMs,
  formatRuntime,
  type DoomUserPreferences,
} from '../../lib/userPreferences';
import { MediaImage } from '../MediaImage';
import doomHeroImg from '../../assets/images/doom_hero_throne_1796482549936.jpg';
import doomCitadelImg from '../../assets/images/doom_citadel_incursion_1796482550533.jpg';

interface HomeDoomViewProps {
  titles: TitleListItem[];
  loading: boolean;
  isAdmin: boolean;
  prefs: DoomUserPreferences;
  currentStreak: number;
  longestStreak: number;
  watchedTodayCount: number;
  todayTargetCount: number;
  todayGoalDone: boolean;
  todaySlateSlugs: string[];
  cutoffLabel: string;
  streakStatusMessage: string;
  requiredStreakDays: number;
  autoAdjusted: boolean;
  scheduleItems: BattlePlanScheduleItem[];
  onOpenTitle: (slug: string) => void;
  onUpdateProgress: (slug: string, status: ProgressStatus) => Promise<void>;
  onNavigate: (
    tab: 'home' | 'battle-plan' | 'timeline' | 'streak' | 'settings' | 'onboarding' | 'auth'
  ) => void;
  onOpenAdmin: () => void;
}

const HERO_SPARKS = [
  { left: '8%', bottom: '12%', delay: '0s', duration: '4.6s', size: 3, tone: 'emerald' },
  { left: '19%', bottom: '8%', delay: '1.1s', duration: '5.2s', size: 2, tone: 'gold' },
  { left: '31%', bottom: '16%', delay: '2.2s', duration: '4.1s', size: 3, tone: 'emerald' },
  { left: '46%', bottom: '10%', delay: '0.6s', duration: '5.5s', size: 2, tone: 'emerald' },
  { left: '58%', bottom: '14%', delay: '1.8s', duration: '4.4s', size: 3, tone: 'gold' },
  { left: '71%', bottom: '9%', delay: '2.7s', duration: '5.0s', size: 2, tone: 'emerald' },
  { left: '84%', bottom: '18%', delay: '0.9s', duration: '4.8s', size: 3, tone: 'emerald' },
  { left: '92%', bottom: '11%', delay: '1.5s', duration: '4.2s', size: 2, tone: 'gold' },
] as const;

function DoomArcaneSigil({ active }: { active: boolean }) {
  return (
    <svg
      viewBox="0 0 320 320"
      aria-hidden="true"
      className="pointer-events-none absolute -right-14 -top-14 w-64 h-64 md:w-80 md:h-80 opacity-35 select-none"
    >
      <g className={active ? 'doom-sigil-spin origin-center' : 'origin-center'} style={{ transformOrigin: '160px 160px' }}>
        <circle
          cx="160"
          cy="160"
          r="146"
          fill="none"
          stroke="#63DCA6"
          strokeWidth="1"
          strokeDasharray="6 10"
          strokeOpacity="0.65"
        />
        <circle
          cx="160"
          cy="160"
          r="122"
          fill="none"
          stroke="#10B981"
          strokeWidth="1.2"
          strokeDasharray="24 8 4 8"
          strokeOpacity="0.55"
        />
        <polygon
          points="160,26 276,227 44,227"
          fill="none"
          stroke="#63DCA6"
          strokeWidth="0.9"
          strokeOpacity="0.4"
        />
      </g>
      <g
        className={active ? 'doom-sigil-spin-reverse origin-center' : 'origin-center'}
        style={{ transformOrigin: '160px 160px' }}
      >
        <circle
          cx="160"
          cy="160"
          r="94"
          fill="none"
          stroke="#FFB95F"
          strokeWidth="0.9"
          strokeDasharray="3 9"
          strokeOpacity="0.5"
        />
        <polygon
          points="160,294 44,93 276,93"
          fill="none"
          stroke="#63DCA6"
          strokeWidth="0.8"
          strokeOpacity="0.35"
        />
        <rect
          x="104"
          y="104"
          width="112"
          height="112"
          fill="none"
          stroke="#63DCA6"
          strokeWidth="0.7"
          strokeOpacity="0.3"
          transform="rotate(45 160 160)"
        />
      </g>
    </svg>
  );
}

export function HomeDoomView({
  titles,
  loading,
  isAdmin,
  prefs,
  currentStreak,
  longestStreak,
  watchedTodayCount,
  todayTargetCount,
  todayGoalDone,
  todaySlateSlugs,
  cutoffLabel,
  streakStatusMessage,
  requiredStreakDays,
  autoAdjusted,
  scheduleItems,
  onOpenTitle,
  onUpdateProgress,
  onNavigate,
  onOpenAdmin,
}: HomeDoomViewProps) {
  const [tick, setTick] = useState(() =>
    computeDaysUntilTicket(prefs.ticketDate, prefs.ticketTime, prefs.timezone, prefs.bufferHours)
  );
  const [fxEnabled, setFxEnabled] = useState<boolean>(() => prefs.themeParticles);
  const [surgeKey, setSurgeKey] = useState(0);
  const [dossierTab, setDossierTab] = useState<'convergence' | 'threads' | 'relics'>('convergence');
  const [markingSlug, setMarkingSlug] = useState<string | null>(null);

  useEffect(() => {
    setFxEnabled(prefs.themeParticles);
  }, [prefs.themeParticles]);

  useEffect(() => {
    setTick(computeDaysUntilTicket(prefs.ticketDate, prefs.ticketTime, prefs.timezone, prefs.bufferHours));
    const timer = window.setInterval(() => {
      setTick(computeDaysUntilTicket(prefs.ticketDate, prefs.ticketTime, prefs.timezone, prefs.bufferHours));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [prefs.ticketDate, prefs.ticketTime, prefs.timezone, prefs.bufferHours]);

  const leftToday = formatDurationMs(tick.msLeftTodayCutoff);

  const stats = useMemo(() => {
    const total = titles.length;
    const watchedTitles = titles.filter((t) => t.progress?.status === 'watched');
    const watched = watchedTitles.length;
    const remainingTitles = titles.filter((t) => t.progress?.status !== 'watched');
    const watchedMinutes = watchedTitles.reduce((acc, t) => acc + (t.runtimeMinutes || 0), 0);
    const remainingMinutes = remainingTitles.reduce((acc, t) => acc + (t.runtimeMinutes || 0), 0);
    const totalMinutes = watchedMinutes + remainingMinutes;
    const remainingHours = remainingMinutes / 60;
    const watchedHours = watchedMinutes / 60;

    const progressMap = new Map<string, Pick<UserProgress, 'status' | 'watchedMinutes' | 'updatedAt'>>();
    for (const t of titles) {
      if (t.progress) progressMap.set(t.slug, t.progress);
    }
    const ticketPlan = computeTicketAwareSchedule({
      titles,
      progressBySlug: progressMap,
      config: {
        ticketDate: prefs.ticketDate,
        ticketTime: prefs.ticketTime,
        timezone: prefs.timezone,
        bufferHours: prefs.bufferHours,
        weekdayBudgetHours: prefs.weekdayBudgetHours,
        weekendBudgetHours: prefs.weekendBudgetHours,
        preferredDays: [0, 1, 2, 3, 4, 5, 6],
      },
    });

    const neededPerDayHours = ticketPlan.requiredDailyMinutes / 60;
    const titlesPerDay = ticketPlan.requiredTitlesPerDay;
    const paceLabel = ticketPlan.paceLabel;
    const paceTone: 'emerald' | 'amber' | 'red' =
      ticketPlan.paceStatus === 'behind' || ticketPlan.paceStatus === 'overdue'
        ? 'red'
        : ticketPlan.paceStatus === 'tight'
          ? 'amber'
          : 'emerald';

    const watching = titles.find((t) => t.progress?.status === 'watching') || null;
    const todayKey = ticketPlan.window.todayKey;
    const activeSchedule = scheduleItems.length > 0 ? scheduleItems : ticketPlan.scheduleItems;
    const scheduledToday = activeSchedule.find(
      (s) => s.scheduledDate <= todayKey && s.status !== 'watched'
    );
    const nextFromSchedule = scheduledToday
      ? titles.find((t) => t.slug === scheduledToday.slug) || null
      : null;
    const watchNext = watching || nextFromSchedule || remainingTitles[0] || titles[0] || null;
    const progressPct = total > 0 ? Math.min(100, Math.round((watched / total) * 100)) : 0;

    // Next 4 upcoming unwatched titles (excluding the primary Watch Next highlight if more exist)
    const upcomingQueue = remainingTitles
      .filter((t) => t.slug !== watchNext?.slug)
      .slice(0, 4);
    const displayQueue = upcomingQueue.length > 0 ? upcomingQueue : remainingTitles.slice(0, 4);

    // Phase / Saga Conquest Breakdown dynamically computed from Firestore catalog
    const phaseMap = new Map<
      string,
      {
        saga: string;
        total: number;
        watched: number;
        remainingMinutes: number;
        firstUnwatchedSlug: string | null;
        firstSlug: string;
      }
    >();

    for (const t of titles) {
      const key = t.saga || 'MCU Catalog';
      const entry = phaseMap.get(key) || {
        saga: key,
        total: 0,
        watched: 0,
        remainingMinutes: 0,
        firstUnwatchedSlug: null,
        firstSlug: t.slug,
      };
      entry.total += 1;
      if (t.progress?.status === 'watched') {
        entry.watched += 1;
      } else {
        entry.remainingMinutes += t.runtimeMinutes || 0;
        if (!entry.firstUnwatchedSlug) {
          entry.firstUnwatchedSlug = t.slug;
        }
      }
      phaseMap.set(key, entry);
    }

    const phases = Array.from(phaseMap.values());
    const completedPhases = phases.filter((p) => p.total > 0 && p.watched === p.total).length;

    // Spotlight late-saga / pivotal Doomsday thread titles from the live catalog
    const threadTitles = titles.slice(-4).reverse();

    // Live computed marathon relics / milestones
    const relics = [
      {
        id: 'first-blood',
        name: 'First Blood',
        requirement: 'Complete your first MCU title',
        unlocked: watched >= 1,
        metric: `${Math.min(1, watched)}/1`,
        icon: 'bolt',
      },
      {
        id: 'streak-forged',
        name: 'Latverian Discipline',
        requirement: 'Reach a 3-day active or best streak',
        unlocked: Math.max(currentStreak, longestStreak) >= 3,
        metric: `${Math.min(3, Math.max(currentStreak, longestStreak))}/3d`,
        icon: 'local_fire_department',
      },
      {
        id: 'phase-conqueror',
        name: 'Phase Conqueror',
        requirement: 'Finish every title in any MCU phase',
        unlocked: completedPhases >= 1,
        metric: `${completedPhases}/${Math.max(1, phases.length)}`,
        icon: 'shield',
      },
      {
        id: 'ten-hours',
        name: 'Temporal Stamina',
        requirement: 'Log 10+ hours of runtime watched',
        unlocked: watchedHours >= 10,
        metric: `${watchedHours.toFixed(1)}h`,
        icon: 'schedule',
      },
      {
        id: 'halfway',
        name: 'Nexus Point',
        requirement: 'Cross 50% of the full marathon',
        unlocked: progressPct >= 50,
        metric: `${progressPct}%`,
        icon: 'hub',
      },
      {
        id: 'doomsday-ready',
        name: 'Doomsday Ready',
        requirement: 'Clear 100% before showtime',
        unlocked: total > 0 && remainingTitles.length === 0,
        metric: `${watched}/${total}`,
        icon: 'military_tech',
      },
    ];

    return {
      total,
      watched,
      leftCount: remainingTitles.length,
      watchedHours,
      remainingHours,
      totalHours: totalMinutes / 60,
      neededPerDayHours,
      titlesPerDay,
      paceLabel,
      paceTone,
      watchNext,
      progressPct,
      displayQueue,
      phases,
      completedPhases,
      threadTitles,
      relics,
      unlockedRelicsCount: relics.filter((r) => r.unlocked).length,
    };
  }, [
    titles,
    prefs.ticketDate,
    prefs.ticketTime,
    prefs.timezone,
    prefs.bufferHours,
    prefs.weekdayBudgetHours,
    prefs.weekendBudgetHours,
    scheduleItems,
    currentStreak,
    longestStreak,
  ]);

  const paceTextClass =
    stats.paceTone === 'red'
      ? 'text-error'
      : stats.paceTone === 'amber'
        ? 'text-tertiary'
        : 'text-primary';

  const formattedTicketLine = useMemo(() => {
    const d = new Date(`${prefs.ticketDate}T${prefs.ticketTime || '19:00'}:00`);
    if (Number.isNaN(d.getTime())) return `${prefs.theaterName} · ${prefs.ticketDate}`;
    const datePart = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
    const timePart = d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
    return `${prefs.theaterName} · ${datePart} · ${timePart}`;
  }, [prefs.theaterName, prefs.ticketDate, prefs.ticketTime]);

  const todayFormatted = useMemo(
    () => new Date().toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' }),
    []
  );

  async function handleQuickMarkWatched(slug: string) {
    setMarkingSlug(slug);
    try {
      await onUpdateProgress(slug, 'watched');
    } finally {
      setMarkingSlug(null);
    }
  }

  function triggerArcaneSurge() {
    setSurgeKey((k) => k + 1);
  }

  if (loading && titles.length === 0) {
    return (
      <div className="flex flex-col gap-section animate-pulse">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-section items-start">
          <div className="md:col-span-7 h-80 rounded-lg bg-surface-container-low border border-outline-variant" />
          <div className="md:col-span-5 h-80 rounded-lg bg-surface-container-low border border-outline-variant" />
        </div>
        <div className="h-44 rounded-lg bg-surface-container-low border border-outline-variant" />
      </div>
    );
  }

  return (
    <div className="relative flex flex-col gap-6 pb-4">
      {/* Subtle Ambient Emerald Doom Horizon Glow */}
      {fxEnabled && (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed inset-x-0 top-0 h-[420px] -z-0 overflow-hidden"
        >
          <div
            className="mx-auto w-[900px] max-w-full h-full doom-aura-breathe"
            style={{
              background:
                'radial-gradient(ellipse at 35% 15%, rgba(16, 185, 129, 0.16) 0%, rgba(99, 220, 166, 0.05) 38%, transparent 72%)',
            }}
          />
        </div>
      )}

      {/* Primary Above-the-Fold Grid (Desktop 7 / 5 split) */}
      <div className="relative z-10 grid grid-cols-1 md:grid-cols-12 gap-section items-start">
        {/* Left Column (Desktop 7 cols) */}
        <div className="md:col-span-7 flex flex-col gap-section">
          {/* Doom Hero Countdown Card with Arcane Effects */}
          <section
            aria-label="Doomsday Ticket Countdown"
            className={`relative rounded-xl overflow-hidden border border-primary/55 bg-surface-container-low ${
              fxEnabled ? 'doom-hero-glow' : ''
            }`}
          >
            {/* Base CSS fallback + Generated Doom Sovereign Backdrop */}
            <div className="absolute inset-0 doom-armor-bg" aria-hidden="true" />
            <img
              src={doomHeroImg}
              alt="Hooded iron mask surrounded by emerald arcane lightning"
              referrerPolicy="no-referrer"
              className={`absolute inset-0 w-full h-full object-cover object-center opacity-55 ${
                fxEnabled ? 'ken-burns' : ''
              }`}
            />

            {/* Measured contrast scrim for WCAG AA text legibility */}
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-t from-surface-dim via-surface-dim/80 to-surface-dim/40"
            />
            <div
              aria-hidden="true"
              className="absolute inset-0 bg-gradient-to-r from-surface-dim/90 via-surface-dim/45 to-transparent halftone-bg"
            />

            {/* Top Emerald Energy Sweep Beam */}
            {fxEnabled && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute top-0 inset-x-0 h-[2px] overflow-hidden"
              >
                <div className="w-1/2 h-full bg-gradient-to-r from-transparent via-primary to-transparent doom-energy-sweep" />
              </div>
            )}

            {/* Periodic Emerald Lightning Atmospheric Flash */}
            {fxEnabled && (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 doom-lightning"
                style={{
                  background:
                    'radial-gradient(ellipse at 65% 15%, rgba(99, 220, 166, 0.36) 0%, rgba(16, 185, 129, 0.12) 38%, transparent 70%)',
                }}
              />
            )}

            {/* Rotating Geometric Latverian Arcane Sigil */}
            <DoomArcaneSigil active={fxEnabled} />

            {/* Interactive Emerald Shockwave Ring on Surge */}
            {surgeKey > 0 && fxEnabled && (
              <div
                key={surgeKey}
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 flex items-center justify-center overflow-hidden"
              >
                <div className="w-48 h-48 rounded-full border-2 border-primary/80 shadow-[0_0_40px_rgba(99,220,166,0.6)] doom-shockwave" />
              </div>
            )}

            {/* Rising Emerald & Molten Gold Sparks */}
            {fxEnabled && (
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 overflow-hidden">
                {HERO_SPARKS.map((spark, idx) => (
                  <span
                    key={idx}
                    className="ember absolute rounded-full"
                    style={{
                      left: spark.left,
                      bottom: spark.bottom,
                      width: `${spark.size}px`,
                      height: `${spark.size}px`,
                      animationDelay: spark.delay,
                      animationDuration: spark.duration,
                      backgroundColor: spark.tone === 'gold' ? '#FFB95F' : '#63DCA6',
                      boxShadow:
                        spark.tone === 'gold'
                          ? '0 0 8px rgba(255, 185, 95, 0.9)'
                          : '0 0 8px rgba(99, 220, 166, 0.9)',
                    }}
                  />
                ))}
              </div>
            )}

            {/* Hero Foreground Content */}
            <div className="relative z-10 p-4 sm:p-5 md:p-6 flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-body-sm min-w-0">
                  <span className="font-label text-label-sm uppercase tracking-widest text-primary">
                    Avengers: Doomsday
                  </span>
                  <span aria-hidden="true" className="text-outline">
                    ·
                  </span>
                  <span role="status" className={`font-mono text-mono-sm ${paceTextClass}`}>
                    {stats.paceLabel}
                  </span>
                </div>

                {/* Working Atmosphere Controls */}
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={triggerArcaneSurge}
                    disabled={!fxEnabled}
                    className="min-h-[36px] px-3 py-1 rounded bg-surface-container-lowest/80 border border-primary/40 text-primary font-label text-xs hover:bg-primary/15 disabled:opacity-40 transition-colors whitespace-nowrap shrink-0"
                  >
                    Surge
                  </button>
                  <button
                    type="button"
                    onClick={() => setFxEnabled((v) => !v)}
                    aria-pressed={fxEnabled}
                    className={`min-h-[36px] px-3 py-1 rounded border font-label text-xs transition-colors whitespace-nowrap shrink-0 ${
                      fxEnabled
                        ? 'bg-primary/20 border-primary/60 text-primary'
                        : 'bg-surface-container-lowest/80 border-outline-variant text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    Doom FX {fxEnabled ? 'On' : 'Off'}
                  </button>
                </div>
              </div>

              <div className="flex flex-col gap-1.5 max-w-xl">
                <h1 className="font-headline text-display-lg-mobile md:text-display-lg text-on-surface text-balance leading-none">
                  THE FINAL RECKONING
                </h1>
                <p className="font-body text-body-sm md:text-body-md text-on-surface-variant text-pretty">
                  Every phase, post-credit thread, and watch session aligned to your opening-night seat.
                </p>
              </div>

              {/* Live Ticking Countdown Tiles */}
              <div className="grid grid-cols-4 gap-2 md:gap-3 text-center">
                <div className="rounded-md bg-surface-container-lowest/85 backdrop-blur-xs border border-primary/35 py-2.5 md:py-3.5 px-1 transition-colors">
                  <div className="font-mono text-mono-lg tabular-nums text-primary doom-digit-glow">
                    {String(tick.days).padStart(2, '0')}
                  </div>
                  <div className="font-label text-label-sm uppercase text-on-surface-variant">
                    Days
                  </div>
                </div>
                <div className="rounded-md bg-surface-container-lowest/85 backdrop-blur-xs border border-outline-variant py-2.5 md:py-3.5 px-1">
                  <div className="font-mono text-mono-lg tabular-nums text-on-surface">
                    {String(tick.hours).padStart(2, '0')}
                  </div>
                  <div className="font-label text-label-sm uppercase text-on-surface-variant">
                    Hrs
                  </div>
                </div>
                <div className="rounded-md bg-surface-container-lowest/85 backdrop-blur-xs border border-outline-variant py-2.5 md:py-3.5 px-1">
                  <div className="font-mono text-mono-lg tabular-nums text-on-surface">
                    {String(tick.minutes).padStart(2, '0')}
                  </div>
                  <div className="font-label text-label-sm uppercase text-on-surface-variant">
                    Min
                  </div>
                </div>
                <div className="rounded-md bg-surface-container-lowest/85 backdrop-blur-xs border border-tertiary/45 py-2.5 md:py-3.5 px-1">
                  <div className="font-mono text-mono-lg tabular-nums text-tertiary doom-digit-gold-glow">
                    {String(tick.seconds).padStart(2, '0')}
                  </div>
                  <div className="font-label text-label-sm uppercase text-on-surface-variant">
                    Sec
                  </div>
                </div>
              </div>

              {/* Marathon Energy Progress Bar inside Hero */}
              <div className="flex flex-col gap-1.5 pt-1">
                <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-0.5 text-xs text-on-surface-variant">
                  <span className="font-label text-on-surface">
                    Marathon Readiness · {stats.progressPct}%
                  </span>
                  <span className="font-mono tabular-nums">
                    {stats.watchedHours.toFixed(1)}h logged · {stats.remainingHours.toFixed(1)}h left
                  </span>
                </div>
                <div className="relative w-full h-2 rounded-full bg-surface-container-lowest/90 border border-outline-variant/60 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-primary-container via-primary to-tertiary transition-all duration-500"
                    style={{ width: `${Math.max(stats.progressPct, stats.total > 0 ? 2 : 0)}%` }}
                  />
                </div>
              </div>

              {/* Ticket Showtime & Theater Link */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline-variant/60 text-on-surface-variant">
                <button
                  type="button"
                  onClick={() => onNavigate('settings')}
                  className="min-h-[40px] flex items-center gap-2 hover:text-on-surface transition-colors text-left"
                >
                  <span className="material-symbols-outlined text-body-md text-primary" aria-hidden="true">
                    theaters
                  </span>
                  <span className="font-body text-body-sm">{formattedTicketLine}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('settings')}
                  className="min-h-[40px] font-label text-xs text-primary hover:underline whitespace-nowrap shrink-0"
                >
                  Edit Ticket →
                </button>
              </div>
            </div>
          </section>

          {/* Empty Catalog CTA (only shown if DB has 0 titles) */}
          {stats.total === 0 && (
            <section className="rounded-lg bg-surface-container-low border border-tertiary/50 p-4 flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="font-title text-title-md text-on-surface">Catalog is empty</p>
                <p className="font-body text-body-sm text-on-surface-variant">
                  Seed the chronological MCU database in Admin Console.
                </p>
              </div>
              <button
                type="button"
                onClick={() => (isAdmin ? onOpenAdmin() : onNavigate('auth'))}
                className="shrink-0 min-h-[44px] inline-flex items-center px-4 rounded bg-primary text-on-primary font-label text-label-sm uppercase tracking-wider whitespace-nowrap"
              >
                {isAdmin ? 'Open Admin' : 'Sign In'}
              </button>
            </section>
          )}

          {/* Streak at Risk Banner (Ticket-Adjusted Daily Goal) */}
          {!todayGoalDone && stats.leftCount > 0 && (
            <section
              aria-label="Streak Alert"
              className="rounded-lg bg-error-container/85 border border-error/50 p-3.5 md:p-4 flex items-center justify-between gap-3"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  className="material-symbols-outlined material-symbols-filled text-title-lg text-error shrink-0"
                  aria-hidden="true"
                >
                  warning
                </span>
                <div className="min-w-0">
                  <p className="font-title text-title-md text-on-error-container">
                    {watchedTodayCount > 0
                      ? `${watchedTodayCount}/${Math.max(1, todayTargetCount)} watched today`
                      : 'Streak at risk today'}
                  </p>
                  <p className="font-body text-body-sm text-on-error-container/90">
                    {streakStatusMessage || `${leftToday} left ${cutoffLabel} to log today's watch`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('streak')}
                className="shrink-0 min-h-[44px] inline-flex items-center px-4 rounded bg-error text-on-error font-label text-label-sm uppercase tracking-wider hover:brightness-110 transition-transform active:scale-95 whitespace-nowrap"
              >
                <span>Log Now</span>
              </button>
            </section>
          )}

          {/* Up Next Queue (Live Unwatched Catalog Rail) */}
          {stats.displayQueue.length > 0 && (
            <section aria-label="Upcoming Marathon Queue" className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h2 className="font-headline text-headline-md text-on-surface">
                    NEXT IN YOUR QUEUE
                  </h2>
                  <p className="font-body text-body-sm text-on-surface-variant">
                    Upcoming unwatched titles in chronological release order
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('timeline')}
                  className="min-h-[44px] inline-flex items-center font-label text-label-sm text-primary hover:underline whitespace-nowrap shrink-0"
                >
                  All {stats.total} Titles →
                </button>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {stats.displayQueue.map((item) => {
                  const isBusy = markingSlug === item.slug;
                  return (
                    <article
                      key={item.slug}
                      className="group rounded-lg bg-surface-container-low border border-outline-variant hover:border-primary/50 p-3 flex items-center gap-3 transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenTitle(item.slug)}
                        className="shrink-0 rounded overflow-hidden border border-outline-variant/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                      >
                        <MediaImage
                          pathOrUrl={item.images.posterPath}
                          size="w342"
                          alt={`${item.title} poster`}
                          theme={item.theme}
                          className="w-12 h-18 object-cover poster-tilt"
                        />
                      </button>

                      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                        <div className="flex items-center gap-1.5 text-xs font-mono tabular-nums text-on-surface-variant">
                          <span className="text-primary">#{String(item.order).padStart(2, '0')}</span>
                          <span aria-hidden="true">·</span>
                          <span>{item.releaseYear}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatRuntime(item.runtimeMinutes)}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenTitle(item.slug)}
                          className="text-left font-title text-title-md text-on-surface group-hover:text-primary transition-colors truncate"
                        >
                          {item.title}
                        </button>
                        <p className="font-body text-xs text-on-surface-variant truncate">
                          {item.saga}
                        </p>
                      </div>

                      <button
                        type="button"
                        disabled={isBusy}
                        aria-label={`Mark ${item.title} as watched`}
                        title="Mark watched"
                        onClick={() => void handleQuickMarkWatched(item.slug)}
                        className="shrink-0 w-11 h-11 rounded-md bg-surface-container-high border border-outline-variant hover:border-primary hover:text-primary text-on-surface-variant inline-flex items-center justify-center transition-colors disabled:opacity-50"
                      >
                        <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                          {isBusy ? 'hourglass_top' : 'check'}
                        </span>
                      </button>
                    </article>
                  );
                })}
              </div>
            </section>
          )}
        </div>

        {/* Right Column (Desktop 5 cols) */}
        <div className="md:col-span-5 flex flex-col gap-section">
          {/* Telemetry Grid: Titles Left + Active Streak */}
          <section aria-label="Marathon Telemetry" className="grid grid-cols-2 gap-gutter-md items-stretch">
            <article className="h-full rounded-lg bg-surface-container-low border border-outline-variant p-4 flex flex-col justify-between gap-2.5">
              <header className="flex items-center justify-between gap-1">
                <span className="font-label text-label-sm text-on-surface-variant">
                  Titles Left
                </span>
                <span className="material-symbols-outlined text-title-md text-primary" aria-hidden="true">
                  movie
                </span>
              </header>
              <div className="flex items-baseline gap-1.5">
                <span className="font-headline text-headline-lg-mobile tabular-nums text-on-surface">
                  {stats.leftCount}
                </span>
                <span className="font-body text-body-sm text-on-surface-variant">
                  / {stats.total} total
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-surface-container-highest overflow-hidden">
                <div
                  className="h-full bg-primary rounded-full transition-all duration-300"
                  style={{ width: `${stats.progressPct}%` }}
                />
              </div>
            </article>

            <article className="h-full rounded-lg bg-surface-container-low border border-outline-variant p-4 flex flex-col justify-between gap-2.5">
              <header className="flex items-center justify-between gap-1">
                <span className="font-label text-label-sm text-on-surface-variant">
                  Active Streak
                </span>
                <span
                  className="material-symbols-outlined material-symbols-filled text-title-md text-tertiary"
                  aria-hidden="true"
                >
                  local_fire_department
                </span>
              </header>
              <div className="flex items-baseline gap-1.5">
                <span className="font-headline text-headline-lg-mobile tabular-nums text-tertiary">
                  {currentStreak}
                </span>
                <span className="font-body text-body-sm text-on-surface-variant">Days</span>
              </div>
              <p className="font-body text-xs text-on-surface-variant tabular-nums">
                Today {watchedTodayCount}/{Math.max(1, todayTargetCount)} · Best {longestStreak}d
              </p>
            </article>
          </section>

          {/* Watch Next (Reads from Today's Ticket-Adjusted Battle Plan) */}
          <section aria-label="Watch Next" className="flex flex-col gap-gutter-sm">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="font-headline text-headline-md text-on-surface">
                  WATCH NEXT · TODAY&apos;S PLAN
                </h2>
                {todaySlateSlugs.length > 1 && (
                  <p className="font-mono text-[11px] text-primary">
                    {todaySlateSlugs.length} titles paced for today ({watchedTodayCount} done)
                  </p>
                )}
              </div>
              <button
                type="button"
                onClick={() => onNavigate('battle-plan')}
                className="min-h-[44px] inline-flex items-center font-label text-label-sm text-primary hover:underline whitespace-nowrap shrink-0"
              >
                Full Plan →
              </button>
            </div>

            {stats.watchNext ? (
              <article className="rounded-lg bg-surface-container border border-primary/50 p-4 flex flex-col gap-3.5">
                <div className="flex gap-3.5 items-start">
                  <button
                    type="button"
                    onClick={() => onOpenTitle(stats.watchNext!.slug)}
                    className="shrink-0 rounded overflow-hidden border border-tertiary/40 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                  >
                    <MediaImage
                      pathOrUrl={stats.watchNext.images.posterPath}
                      size="w342"
                      alt={`${stats.watchNext.title} poster`}
                      theme={stats.watchNext.theme}
                      className="w-16 h-24 rounded object-cover poster-tilt"
                    />
                  </button>
                  <div className="flex-1 min-w-0 flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-label text-tertiary truncate">
                        {stats.watchNext.progress?.status === 'watching' ? 'Watching Now' : 'Up Next'} · #
                        {String(stats.watchNext.order).padStart(2, '0')}
                      </span>
                      <span className="font-mono tabular-nums text-on-surface-variant shrink-0">
                        {formatRuntime(stats.watchNext.runtimeMinutes)}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => onOpenTitle(stats.watchNext!.slug)}
                      className="text-left font-title text-title-lg text-on-surface hover:text-primary transition-colors truncate"
                    >
                      {stats.watchNext.title}
                    </button>
                    <p className="font-body text-body-sm text-on-surface-variant text-pretty">
                      {stats.watchNext.saga} · Scheduled for Today&apos;s Battle Plan ({todayFormatted}).
                    </p>
                  </div>
                </div>

                <footer className="flex items-center gap-2 pt-2.5 border-t border-outline-variant">
                  {stats.watchNext.ottUrl ? (
                    <a
                      href={stats.watchNext.ottUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary font-label text-label-lg transition-transform hover:brightness-110 active:scale-95 whitespace-nowrap"
                    >
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        play_arrow
                      </span>
                      <span>{getOttButtonLabel(stats.watchNext.ottUrl)}</span>
                    </a>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onOpenTitle(stats.watchNext!.slug)}
                      className="flex-1 min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded bg-primary text-on-primary font-label text-label-lg transition-transform hover:brightness-110 active:scale-95 whitespace-nowrap"
                    >
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        play_arrow
                      </span>
                      <span>View Details</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onNavigate('streak')}
                    className="min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded bg-surface-container-high text-on-surface border border-outline-variant font-label text-label-lg transition-colors hover:bg-surface-bright whitespace-nowrap shrink-0"
                  >
                    <span
                      className="material-symbols-outlined text-title-md text-tertiary"
                      aria-hidden="true"
                    >
                      check_circle
                    </span>
                    <span>Check In</span>
                  </button>
                </footer>
              </article>
            ) : (
              <div className="rounded-lg bg-surface-container-low border border-outline-variant p-4 text-body-sm text-on-surface-variant">
                No titles queued yet. Seed the catalog in Admin Panel to populate Watch Next.
              </div>
            )}
          </section>

          {/* Pace Check */}
          <section aria-label="Pace Check">
            <article className="rounded-lg bg-surface-container-low border border-outline-variant p-4 flex flex-col gap-2.5">
              <header className="flex items-center justify-between gap-2">
                <h3 className="font-title text-title-lg text-on-surface">Pace Check</h3>
                <span className="font-mono text-mono-sm tabular-nums text-tertiary">
                  {stats.titlesPerDay.toFixed(1)} titles / day
                </span>
              </header>
              <p className="font-body text-body-md text-on-surface-variant text-pretty">
                You need <strong className="text-on-surface">{stats.neededPerDayHours.toFixed(1)}h/day</strong> to
                clear all {stats.leftCount} remaining titles ({stats.remainingHours.toFixed(1)}h) before
                your {prefs.bufferHours}h pre-ticket buffer
                {requiredStreakDays > 0 ? ` (${requiredStreakDays} watch days)` : ''}.
              </p>
              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline-variant/60 text-xs text-on-surface-variant">
                <span className="font-mono tabular-nums">
                  {autoAdjusted
                    ? `Auto-adjusted to showtime · ${leftToday} left ${cutoffLabel}`
                    : `Budget: ${prefs.weekdayBudgetHours}h wkday · ${prefs.weekendBudgetHours}h wkend`}
                </span>
                <button
                  type="button"
                  onClick={() => onNavigate('battle-plan')}
                  className="font-label text-primary hover:underline whitespace-nowrap shrink-0"
                >
                  Re-plan →
                </button>
              </div>
            </article>
          </section>

          {/* Quick Jump Strip */}
          <section aria-label="Quick Destinations" className="grid grid-cols-3 gap-2">
            {(
              [
                { id: 'battle-plan', label: 'Schedule', icon: 'calendar_month' },
                { id: 'timeline', label: 'Timeline', icon: 'movie' },
                { id: 'streak', label: 'Streak', icon: 'local_fire_department' },
              ] as const
            ).map((dest) => (
              <button
                key={dest.id}
                type="button"
                onClick={() => onNavigate(dest.id)}
                className="min-h-[52px] rounded-lg bg-surface-container-low border border-outline-variant hover:border-primary/50 px-2 py-2.5 flex flex-col items-center justify-center gap-1 transition-colors"
              >
                <span className="material-symbols-outlined text-title-md text-primary" aria-hidden="true">
                  {dest.icon}
                </span>
                <span className="font-label text-xs text-on-surface whitespace-nowrap">{dest.label}</span>
              </button>
            ))}
          </section>
        </div>
      </div>

      {/* Section 2: Phase Conquest Tracker (Live Saga Breakdown) */}
      {stats.phases.length > 0 && (
        <section aria-label="Phase Conquest Progress" className="relative z-10 flex flex-col gap-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 className="font-headline text-headline-md text-on-surface">
                ROAD THROUGH THE PHASES
              </h2>
              <p className="font-body text-body-sm text-on-surface-variant">
                {stats.completedPhases} of {stats.phases.length} phases cleared · Click any phase to jump to its next unwatched film
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('timeline')}
              className="min-h-[40px] inline-flex items-center font-label text-label-sm text-primary hover:underline whitespace-nowrap shrink-0"
            >
              Open Full Timeline →
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {stats.phases.map((phase) => {
              const pct = phase.total > 0 ? Math.round((phase.watched / phase.total) * 100) : 0;
              const isCleared = phase.total > 0 && phase.watched === phase.total;
              return (
                <button
                  key={phase.saga}
                  type="button"
                  onClick={() => {
                    if (phase.firstUnwatchedSlug) {
                      onOpenTitle(phase.firstUnwatchedSlug);
                    } else {
                      onOpenTitle(phase.firstSlug);
                    }
                  }}
                  className={`text-left rounded-lg p-4 border transition-colors flex flex-col gap-2.5 ${
                    isCleared
                      ? 'bg-primary-container/15 border-primary/50 hover:border-primary'
                      : 'bg-surface-container-low border-outline-variant hover:border-primary/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-title text-title-md text-on-surface truncate">
                      {phase.saga}
                    </span>
                    <span
                      className={`font-mono text-xs tabular-nums shrink-0 ${
                        isCleared ? 'text-primary' : 'text-on-surface-variant'
                      }`}
                    >
                      {phase.watched}/{phase.total}
                    </span>
                  </div>

                  <div className="w-full h-1.5 rounded-full bg-surface-container-highest overflow-hidden">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${
                        isCleared ? 'bg-primary' : 'bg-gradient-to-r from-primary-container to-primary'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>

                  <div className="flex items-center justify-between text-xs text-on-surface-variant">
                    <span>
                      {isCleared
                        ? 'Phase Cleared'
                        : `${formatRuntime(phase.remainingMinutes)} remaining`}
                    </span>
                    <span className="font-mono tabular-nums text-primary">{pct}%</span>
                  </div>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {/* Section 3: The Doomsday Incursion Dossier (Cinematic Showcase + Interactive Tabs) */}
      <section
        aria-label="Doomsday Incursion Dossier"
        className="relative z-10 rounded-xl overflow-hidden border border-primary/40 bg-surface-container-low"
      >
        <div className="absolute inset-0 doom-armor-bg" aria-hidden="true" />
        <img
          src={doomCitadelImg}
          alt="Emerald multiverse timelines converging over a dark citadel"
          referrerPolicy="no-referrer"
          className={`absolute inset-0 w-full h-full object-cover opacity-40 ${
            fxEnabled ? 'ken-burns' : ''
          }`}
        />
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-gradient-to-t from-surface-dim via-surface-dim/90 to-surface-dim/65"
        />

        {fxEnabled && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 inset-x-0 h-[2px] overflow-hidden"
          >
            <div className="w-1/3 h-full bg-gradient-to-r from-transparent via-primary to-transparent doom-energy-sweep" />
          </div>
        )}

        <div className="relative z-10 p-4 sm:p-5 md:p-6 flex flex-col gap-5">
          {/* Header + Interactive Segmented Tabs */}
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div className="flex flex-col gap-1 max-w-xl min-w-0">
              <span className="font-label text-label-sm uppercase tracking-widest text-primary">
                Latverian Intelligence
              </span>
              <h2 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface leading-none text-balance">
                THE INCURSION DOSSIER
              </h2>
              <p className="font-body text-body-sm text-on-surface-variant text-pretty">
                Track key multiverse convergence milestones, inspect late-saga threads, and unlock your marathon relics.
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Incursion Dossier Chapters"
              className="grid grid-cols-3 w-full md:w-auto md:inline-flex items-center gap-1 p-1 rounded-lg bg-surface-container-lowest/90 border border-outline-variant shrink-0"
            >
              {(
                [
                  { id: 'convergence', num: '01.', label: 'Convergence' },
                  { id: 'threads', num: '02.', label: 'Key Threads' },
                  { id: 'relics', num: '03.', label: `Relics (${stats.unlockedRelicsCount}/6)` },
                ] as const
              ).map((tab) => {
                const active = dossierTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    role="tab"
                    type="button"
                    aria-selected={active}
                    onClick={() => setDossierTab(tab.id)}
                    className={`min-h-[38px] px-1.5 sm:px-3 py-1.5 rounded-md font-label text-[11px] sm:text-xs leading-tight text-center inline-flex items-center justify-center gap-1 transition-colors min-w-0 ${
                      active
                        ? 'bg-primary text-on-primary'
                        : 'text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    <span className="hidden sm:inline">{tab.num}</span>
                    <span className="truncate">{tab.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Tab Panel 1: Multiverse Convergence Briefing */}
          {dossierTab === 'convergence' && (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="rounded-lg bg-surface-container-lowest/80 border border-outline-variant/80 p-4 flex flex-col gap-2">
                <span className="font-mono text-xs text-primary">01 · Timeline Scope</span>
                <h3 className="font-title text-title-md text-on-surface">
                  {stats.total} Films · {stats.totalHours.toFixed(1)} Hours Total
                </h3>
                <p className="font-body text-body-sm text-on-surface-variant text-pretty">
                  From the first arc reactor to the final pre-Doomsday incursion, every entry in your database stays synced to your Battle Plan.
                </p>
              </div>

              <div className="rounded-lg bg-surface-container-lowest/80 border border-outline-variant/80 p-4 flex flex-col gap-2">
                <span className="font-mono text-xs text-tertiary">02 · Countdown Window</span>
                <h3 className="font-title text-title-md text-on-surface">
                  {tick.totalDaysCeil} Days Until Showtime
                </h3>
                <p className="font-body text-body-sm text-on-surface-variant text-pretty">
                  Holding {stats.neededPerDayHours.toFixed(1)} hours per day clears all {stats.leftCount} remaining titles with a {prefs.bufferHours}h buffer before doors open.
                </p>
              </div>

              <div className="rounded-lg bg-surface-container-lowest/80 border border-outline-variant/80 p-4 flex flex-col justify-between gap-3">
                <div className="flex flex-col gap-2">
                  <span className="font-mono text-xs text-primary">03 · Next Command</span>
                  <h3 className="font-title text-title-md text-on-surface">
                    Protect Your Daily Streak
                  </h3>
                  <p className="font-body text-body-sm text-on-surface-variant text-pretty">
                    Check in after each watch session to lock your daily streak and rebalance the remaining schedule automatically.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('battle-plan')}
                  className="min-h-[42px] w-full rounded bg-primary text-on-primary font-label text-xs uppercase tracking-wider hover:brightness-110 transition-all"
                >
                  Open Battle Plan
                </button>
              </div>
            </div>
          )}

          {/* Tab Panel 2: Key Multiverse & Late-Saga Threads */}
          {dossierTab === 'threads' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              {stats.threadTitles.length > 0 ? (
                stats.threadTitles.map((t) => (
                  <button
                    key={t.slug}
                    type="button"
                    onClick={() => onOpenTitle(t.slug)}
                    className="group text-left rounded-lg bg-surface-container-lowest/85 border border-outline-variant hover:border-primary/60 overflow-hidden flex flex-col transition-colors"
                  >
                    <div className="relative aspect-[16/10] w-full bg-surface-container overflow-hidden">
                      <MediaImage
                        pathOrUrl={t.images.backdropPath || t.images.posterPath}
                        size="w780"
                        alt={t.title}
                        theme={t.theme}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-surface-dim via-surface-dim/25 to-transparent" />
                      <span className="absolute bottom-2 left-2.5 font-mono text-xs text-primary">
                        #{String(t.order).padStart(2, '0')} · {t.releaseYear}
                      </span>
                    </div>
                    <div className="p-3 flex flex-col gap-1">
                      <h3 className="font-title text-title-md text-on-surface group-hover:text-primary transition-colors truncate">
                        {t.title}
                      </h3>
                      <p className="font-body text-xs text-on-surface-variant truncate">
                        {t.saga} · {formatRuntime(t.runtimeMinutes)}
                      </p>
                      <span className="font-label text-xs text-primary pt-1">
                        Read Doomsday Breakdown →
                      </span>
                    </div>
                  </button>
                ))
              ) : (
                <div className="sm:col-span-2 lg:col-span-4 rounded-lg bg-surface-container-lowest/80 border border-outline-variant p-4 text-body-sm text-on-surface-variant">
                  Seed the MCU catalog to inspect key Doomsday narrative threads.
                </div>
              )}
            </div>
          )}

          {/* Tab Panel 3: Live Computed Marathon Relics */}
          {dossierTab === 'relics' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {stats.relics.map((relic) => (
                <button
                  key={relic.id}
                  type="button"
                  onClick={() => onNavigate('streak')}
                  className={`text-left rounded-lg p-3.5 border transition-colors flex items-start gap-3 ${
                    relic.unlocked
                      ? 'bg-primary-container/15 border-primary/55 hover:border-primary'
                      : 'bg-surface-container-lowest/80 border-outline-variant/80 hover:border-outline'
                  }`}
                >
                  <span
                    className={`w-10 h-10 rounded-md inline-flex items-center justify-center shrink-0 border ${
                      relic.unlocked
                        ? 'bg-primary/20 border-primary/60 text-primary'
                        : 'bg-surface-container-high border-outline-variant text-outline'
                    }`}
                  >
                    <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                      {relic.icon}
                    </span>
                  </span>
                  <div className="min-w-0 flex-1 flex flex-col gap-0.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-title text-title-md text-on-surface truncate">
                        {relic.name}
                      </span>
                      <span
                        className={`font-mono text-xs tabular-nums shrink-0 ${
                          relic.unlocked ? 'text-primary' : 'text-outline'
                        }`}
                      >
                        {relic.metric}
                      </span>
                    </div>
                    <p className="font-body text-xs text-on-surface-variant text-pretty">
                      {relic.requirement}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
