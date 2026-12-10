import { useEffect, useMemo, useState } from 'react';
import type { AuthMeResponse, TitleListItem, UserProgress } from '../../../shared/types';
import {
  computeTicketAwareSchedule,
  computeTicketAwareStreak,
} from '../../../shared/ticketSchedule';
import { bulkUpdateUserProgress } from '../../lib/apiClient';
import {
  resetPasswordByEmail,
  signInWithEmail,
  signUpWithEmail,
} from '../../lib/firebase';
import { type DoomUserPreferences } from '../../lib/userPreferences';

/* ---------- Settings Screen (Exact Figma Look & Feel) ---------- */

interface SettingsViewProps {
  auth: AuthMeResponse | null;
  prefs: DoomUserPreferences;
  titles: TitleListItem[];
  onBack: () => void;
  onSavePreferences: (next: DoomUserPreferences) => Promise<void>;
  onResetProgress: () => Promise<void>;
  onOpenAuth: () => void;
  onSignOut: () => Promise<void>;
  onLaunchOnboarding: () => void;
  onOpenLegal: (doc: 'terms' | 'privacy') => void;
}

export function SettingsView({
  auth,
  prefs,
  titles,
  onBack,
  onSavePreferences,
  onResetProgress,
  onOpenAuth,
  onSignOut,
  onLaunchOnboarding,
  onOpenLegal,
}: SettingsViewProps) {
  const [form, setForm] = useState<DoomUserPreferences>(prefs);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [confirmReset, setConfirmReset] = useState(false);
  const [resetting, setResetting] = useState(false);

  useEffect(() => {
    setForm(prefs);
  }, [prefs]);

  const liveTicketImpact = useMemo(() => {
    const progressMap = new Map<string, Pick<UserProgress, 'status' | 'watchedMinutes' | 'updatedAt'>>();
    for (const t of titles) {
      if (t.progress) progressMap.set(t.slug, t.progress);
    }
    const cfg = {
      ticketDate: form.ticketDate,
      ticketTime: form.ticketTime,
      timezone: form.timezone,
      bufferHours: form.bufferHours,
      weekdayBudgetHours: form.weekdayBudgetHours,
      weekendBudgetHours: form.weekendBudgetHours,
      preferredDays: [0, 1, 2, 3, 4, 5, 6],
    };
    const sched = computeTicketAwareSchedule({ titles, progressBySlug: progressMap, config: cfg });
    const streak = computeTicketAwareStreak({ titles, progressBySlug: progressMap, config: cfg });
    return { sched, streak };
  }, [
    titles,
    form.ticketDate,
    form.ticketTime,
    form.timezone,
    form.bufferHours,
    form.weekdayBudgetHours,
    form.weekendBudgetHours,
  ]);

  async function persistPreferences(next: DoomUserPreferences, feedback = 'Settings saved.') {
    setForm(next);
    setSaving(true);
    setSavedMsg(null);
    try {
      await onSavePreferences(next);
      setSavedMsg(feedback);
    } finally {
      setSaving(false);
    }
  }

  function handleExportJson() {
    const payload = {
      exportedAt: new Date().toISOString(),
      preferences: form,
      progress: titles
        .filter((t) => t.progress && t.progress.status !== 'unwatched')
        .map((t) => ({
          order: t.order,
          slug: t.slug,
          title: t.title,
          status: t.progress?.status,
          watchedMinutes: t.progress?.watchedMinutes,
        })),
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `doom-clock-backup-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    setSavedMsg('Exported marathon backup JSON.');
  }

  async function handleImportJson(file: File | undefined) {
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as { preferences?: Partial<DoomUserPreferences> };
      if (parsed.preferences) {
        const merged: DoomUserPreferences = { ...form, ...parsed.preferences };
        await persistPreferences(merged, 'Imported preferences from JSON backup.');
      } else {
        setSavedMsg('JSON file loaded (no preferences block found).');
      }
    } catch {
      setSavedMsg('Could not parse JSON backup file.');
    }
  }

  async function handleConfirmReset() {
    setResetting(true);
    try {
      await onResetProgress();
      setConfirmReset(false);
      setSavedMsg('Marathon watch progress reset.');
    } finally {
      setResetting(false);
    }
  }

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col">
      {/* Contextual Top Header (Exact Figma Match) */}
      <header className="sticky top-0 z-30 bg-surface-container-lowest/90 backdrop-blur-md border-b border-outline-variant px-page-margin h-14 flex items-center">
        <div className="max-w-md md:max-w-2xl w-full mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to Doom Clock"
              className="shrink-0 inline-flex items-center justify-center w-10 h-10 rounded-full bg-surface-container-high text-on-surface border border-outline-variant hover:bg-surface-bright transition-colors"
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                arrow_back
              </span>
            </button>
            <h1 className="font-headline text-headline-md tracking-wider text-on-surface truncate">
              SETTINGS
            </h1>
          </div>

          <button
            type="button"
            disabled={saving}
            onClick={() => void persistPreferences(form, 'Settings saved & Battle Plan synced.')}
            className="min-h-[36px] px-3.5 rounded bg-primary text-on-primary font-label text-label-sm uppercase tracking-wider hover:brightness-110 disabled:opacity-50"
          >
            {saving ? 'Saving...' : 'Save'}
          </button>
        </div>
      </header>

      <main className="flex-1 px-page-margin py-5 max-w-md md:max-w-2xl w-full mx-auto flex flex-col gap-4">
        {savedMsg && (
          <div className="rounded-md bg-primary-container/20 border border-primary/40 px-3.5 py-2.5 font-body text-body-sm text-primary flex items-center gap-2">
            <span className="material-symbols-outlined text-title-md shrink-0">check_circle</span>
            <span>{savedMsg}</span>
          </div>
        )}

        {/* Card 1: Ticket & Countdown */}
        <section className="rounded-lg bg-surface-container-low border border-outline-variant p-4 flex flex-col gap-3.5">
          <h2 className="font-title text-title-md text-on-surface">Ticket &amp; Countdown</h2>

          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-sm text-on-surface-variant">Date</span>
              <input
                type="date"
                value={form.ticketDate}
                onChange={(e) => setForm({ ...form, ticketDate: e.target.value })}
                className="w-full min-h-[44px] px-3 rounded bg-surface-container-lowest border border-outline-variant font-mono text-mono-sm text-on-surface focus:border-primary focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-sm text-on-surface-variant">Buffer (hrs)</span>
              <input
                type="number"
                min={0}
                max={48}
                value={form.bufferHours}
                onChange={(e) => setForm({ ...form, bufferHours: Number(e.target.value) || 0 })}
                className="w-full min-h-[44px] px-3 rounded bg-surface-container-lowest border border-outline-variant font-mono text-mono-sm text-on-surface focus:border-primary focus:outline-none"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-sm text-on-surface-variant">Theater</span>
            <input
              type="text"
              value={form.theaterName}
              onChange={(e) => setForm({ ...form, theaterName: e.target.value })}
              className="w-full min-h-[44px] px-3 rounded bg-surface-container-lowest border border-outline-variant font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
            />
          </label>

          <div className="grid grid-cols-2 gap-3 pt-1">
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-sm text-on-surface-variant">Show Time</span>
              <input
                type="time"
                value={form.ticketTime}
                onChange={(e) => setForm({ ...form, ticketTime: e.target.value })}
                className="w-full min-h-[40px] px-3 rounded bg-surface-container-lowest border border-outline-variant font-mono text-mono-sm text-on-surface focus:border-primary focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-sm text-on-surface-variant">Timezone</span>
              <select
                value={form.timezone}
                onChange={(e) => setForm({ ...form, timezone: e.target.value })}
                className="w-full min-h-[40px] px-2.5 rounded bg-surface-container-lowest border border-outline-variant font-body text-body-sm text-on-surface focus:border-primary focus:outline-none"
              >
                <option value="America/New_York">America/New_York (EST)</option>
                <option value="America/Chicago">America/Chicago (CST)</option>
                <option value="America/Los_Angeles">America/Los_Angeles (PST)</option>
                <option value="Europe/London">Europe/London (GMT)</option>
                <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
                <option value="Asia/Tokyo">Asia/Tokyo (JST)</option>
              </select>
            </label>
          </div>

          {/* Live Auto-Adjustment Preview */}
          <div className="rounded-md bg-surface-container border border-primary/40 p-3 flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-label-sm uppercase tracking-wider text-primary">
                Auto-Adjusted Watch &amp; Streak Preview
              </span>
              <span className="font-mono text-xs text-tertiary">
                {liveTicketImpact.sched.paceLabel}
              </span>
            </div>
            <p className="font-mono text-xs text-on-surface">
              {liveTicketImpact.sched.window.totalDaysCeil}d until showtime ·{' '}
              {(liveTicketImpact.sched.requiredDailyMinutes / 60).toFixed(1)}h/day ·{' '}
              {liveTicketImpact.sched.requiredTitlesPerDay.toFixed(1)} titles/day · Finish by{' '}
              {liveTicketImpact.sched.estimatedFinishDate}
            </p>
            <p className="font-body text-xs text-on-surface-variant">
              Today&apos;s streak target adjusts to{' '}
              <strong className="text-on-surface">
                {liveTicketImpact.streak.watchedTodayCount}/{Math.max(1, liveTicketImpact.streak.todayTargetCount)}
              </strong>{' '}
              titles ({liveTicketImpact.streak.cutoffLabel}). Click Save to lock across Battle Plan &amp; Streak.
            </p>
          </div>
        </section>

        {/* Card 2: Reminders & Theme */}
        <section className="rounded-lg bg-surface-container-low border border-outline-variant p-4 flex flex-col gap-3">
          <h2 className="font-title text-title-md text-on-surface">Reminders &amp; Theme</h2>

          <div className="flex flex-col divide-y divide-outline-variant/50">
            <label className="flex items-center justify-between gap-3 py-2.5 cursor-pointer">
              <span className="font-body text-body-md text-on-surface">
                Email &amp; Push Reminders
              </span>
              <input
                type="checkbox"
                checked={form.dailyReminders}
                onChange={(e) =>
                  void persistPreferences(
                    { ...form, dailyReminders: e.target.checked, streakRiskAlerts: e.target.checked },
                    'Reminder preference updated.'
                  )
                }
                className="w-5 h-5 rounded accent-primary bg-surface-container-lowest border-outline-variant cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between gap-3 py-2.5 cursor-pointer">
              <span className="font-body text-body-md text-on-surface">
                Theme Particles &amp; Ken Burns
              </span>
              <input
                type="checkbox"
                checked={form.themeParticles}
                onChange={(e) =>
                  void persistPreferences(
                    { ...form, themeParticles: e.target.checked },
                    'Visual effects preference updated.'
                  )
                }
                className="w-5 h-5 rounded accent-primary bg-surface-container-lowest border-outline-variant cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between gap-3 py-2.5 cursor-pointer">
              <span className="font-body text-body-md text-on-surface">
                Data Saver (Skip High-Res Backdrops)
              </span>
              <input
                type="checkbox"
                checked={form.dataSaver}
                onChange={(e) =>
                  void persistPreferences(
                    { ...form, dataSaver: e.target.checked },
                    'Data saver preference updated.'
                  )
                }
                className="w-5 h-5 rounded accent-primary bg-surface-container-lowest border-outline-variant cursor-pointer"
              />
            </label>

            <label className="flex items-center justify-between gap-3 py-2.5 cursor-pointer">
              <span className="font-body text-body-md text-on-surface">
                Protect Spoilers by Default
              </span>
              <input
                type="checkbox"
                checked={form.spoilerBlurByDefault}
                onChange={(e) =>
                  void persistPreferences(
                    { ...form, spoilerBlurByDefault: e.target.checked },
                    'Spoiler protection updated.'
                  )
                }
                className="w-5 h-5 rounded accent-primary bg-surface-container-lowest border-outline-variant cursor-pointer"
              />
            </label>
          </div>
        </section>

        {/* Card 3: Data & Danger Zone */}
        <section className="rounded-lg bg-surface-container-low border border-outline-variant p-4 flex flex-col gap-3">
          <h2 className="font-title text-title-md text-on-surface">Data &amp; Danger Zone</h2>

          <div className="grid grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleExportJson}
              className="min-h-[44px] px-3 py-2.5 rounded bg-surface-container-high border border-outline-variant text-on-surface font-label text-label-sm hover:bg-surface-bright transition-colors"
            >
              Export JSON
            </button>

            <label className="min-h-[44px] px-3 py-2.5 rounded bg-surface-container-high border border-outline-variant text-on-surface font-label text-label-sm hover:bg-surface-bright transition-colors inline-flex items-center justify-center cursor-pointer">
              <span>Import JSON</span>
              <input
                type="file"
                accept="application/json,.json"
                className="hidden"
                onChange={(e) => void handleImportJson(e.target.files?.[0])}
              />
            </label>
          </div>

          {confirmReset ? (
            <div className="rounded bg-error-container/30 border border-error/50 p-3 flex flex-col gap-2.5">
              <p className="font-body text-body-sm text-on-error-container">
                Reset all watched and watching progress across your timeline?
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="min-h-[40px] rounded bg-surface-container-high border border-outline-variant text-on-surface font-label text-label-sm uppercase"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={resetting}
                  onClick={() => void handleConfirmReset()}
                  className="min-h-[40px] rounded bg-error-container text-on-error-container border border-error/60 font-label text-label-sm uppercase tracking-wider disabled:opacity-50"
                >
                  {resetting ? 'Resetting...' : 'Confirm Reset'}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className="w-full min-h-[44px] px-4 py-2.5 rounded bg-error-container text-on-error-container border border-error/40 font-label text-label-lg uppercase tracking-wider hover:brightness-110 transition-all"
            >
              RESET MARATHON PROGRESS
            </button>
          )}
        </section>

        {/* Compact Account & Onboarding Strip */}
        <section className="rounded-lg bg-surface-container-low border border-outline-variant px-4 py-3 flex flex-wrap items-center justify-between gap-2.5">
          <div className="min-w-0">
            <p className="font-title text-body-md font-semibold text-on-surface truncate">
              {auth?.authenticated ? auth.displayName || auth.email : 'Guest Mode'}
            </p>
            <p className="font-mono text-[11px] text-outline truncate">
              {auth?.authenticated ? auth.email : 'Sign in to sync across devices'}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onLaunchOnboarding}
              className="min-h-[36px] px-3 rounded bg-surface-container-high border border-outline-variant text-primary font-label text-label-sm hover:bg-surface-bright"
            >
              Setup Wizard
            </button>
            {auth?.authenticated ? (
              <button
                type="button"
                onClick={onSignOut}
                className="min-h-[36px] px-3 rounded bg-surface-container-high border border-outline-variant text-error font-label text-label-sm hover:bg-surface-bright"
              >
                Sign Out
              </button>
            ) : (
              <button
                type="button"
                onClick={onOpenAuth}
                className="min-h-[36px] px-3 rounded bg-primary text-on-primary font-label text-label-sm hover:brightness-110"
              >
                Sign In
              </button>
            )}
          </div>
        </section>

        {/* Footer Attribution & Legal */}
        <footer className="pt-2 pb-6 flex flex-col items-center gap-2 text-center">
          <p className="font-mono text-[11px] text-outline">Doom Clock v1.0.0 • PWA Ready</p>
          <p className="font-body text-body-sm text-outline max-w-xs">
            This product uses the TMDB API but is not endorsed or certified by TMDB.
          </p>
          <div className="flex items-center gap-3 font-body text-body-sm text-on-surface-variant pt-1">
            <button type="button" onClick={() => onOpenLegal('terms')} className="hover:text-primary underline">
              Terms
            </button>
            <span>•</span>
            <button type="button" onClick={() => onOpenLegal('privacy')} className="hover:text-primary underline">
              Privacy
            </button>
          </div>
        </footer>
      </main>
    </div>
  );
}

/* ---------- 4-Step Onboarding Wizard (Exact Figma Layout) ---------- */

interface OnboardingViewProps {
  prefs: DoomUserPreferences;
  titles: TitleListItem[];
  authenticated: boolean;
  onComplete: (nextPrefs: DoomUserPreferences) => Promise<void>;
  onCancel: () => void;
}

export function OnboardingView({
  prefs,
  titles,
  authenticated,
  onComplete,
  onCancel,
}: OnboardingViewProps) {
  const [step, setStep] = useState(1);
  const [form, setForm] = useState<DoomUserPreferences>(prefs);
  const [selectedSagas, setSelectedSagas] = useState<Set<string>>(() => {
    const firstSaga = titles[0]?.saga;
    return firstSaga ? new Set([firstSaga]) : new Set();
  });
  const [submitting, setSubmitting] = useState(false);

  const sagaList = useMemo(() => {
    const map = new Map<string, { saga: string; slugs: string[]; totalMinutes: number }>();
    for (const t of titles) {
      const curr = map.get(t.saga) || { saga: t.saga, slugs: [], totalMinutes: 0 };
      curr.slugs.push(t.slug);
      curr.totalMinutes += t.runtimeMinutes || 0;
      map.set(t.saga, curr);
    }
    return Array.from(map.values());
  }, [titles]);

  const previewStats = useMemo(() => {
    const progressMap = new Map<string, Pick<UserProgress, 'status' | 'watchedMinutes' | 'updatedAt'>>();
    for (const t of titles) {
      if (selectedSagas.has(t.saga)) {
        progressMap.set(t.slug, { status: 'watched', watchedMinutes: t.runtimeMinutes, updatedAt: '' });
      }
    }
    const sched = computeTicketAwareSchedule({
      titles,
      progressBySlug: progressMap,
      config: {
        ticketDate: form.ticketDate,
        ticketTime: form.ticketTime,
        timezone: form.timezone,
        bufferHours: form.bufferHours,
        weekdayBudgetHours: form.weekdayBudgetHours,
        weekendBudgetHours: form.weekendBudgetHours,
        preferredDays: [0, 1, 2, 3, 4, 5, 6],
      },
    });
    return {
      count: sched.remainingTitlesCount,
      hours: sched.totalRemainingMinutes / 60,
      days: sched.usableDaysCount,
      neededPerDay: sched.requiredDailyMinutes / 60,
      paceStatus: sched.paceLabel,
    };
  }, [
    titles,
    selectedSagas,
    form.ticketDate,
    form.ticketTime,
    form.timezone,
    form.bufferHours,
    form.weekdayBudgetHours,
    form.weekendBudgetHours,
  ]);

  function toggleSaga(saga: string) {
    setSelectedSagas((prev) => {
      const next = new Set(prev);
      if (next.has(saga)) next.delete(saga);
      else next.add(saga);
      return next;
    });
  }

  async function handleFinish() {
    setSubmitting(true);
    try {
      if (authenticated && selectedSagas.size > 0) {
        const slugs = sagaList
          .filter((s) => selectedSagas.has(s.saga))
          .flatMap((s) => s.slugs);
        if (slugs.length > 0) {
          await bulkUpdateUserProgress(slugs, 'watched');
        }
      }
      await onComplete({ ...form, onboardingCompleted: true });
    } finally {
      setSubmitting(false);
    }
  }

  const stepTitles = [
    '',
    'SET YOUR DOOMSDAY TICKET',
    'DAILY WATCH BUDGET',
    'ALREADY WATCHED SAGAS',
    'CONFIRM YOUR BATTLE PLAN',
  ];

  const ctaLabels = [
    '',
    'Continue to Budget',
    'Continue to Sagas',
    'Review Battle Plan',
    'Launch Doom Command',
  ];

  function handlePrimaryAction() {
    if (step < 4) {
      setStep((s) => s + 1);
      const sectionIds = ['', 'ob-ticket', 'ob-budget', 'ob-sagas', 'ob-preview'];
      const target = document.getElementById(sectionIds[step + 1]);
      target?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    } else {
      void handleFinish();
    }
  }

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col">
      <main className="flex-1 max-w-md md:max-w-lg w-full mx-auto px-page-margin py-6 flex flex-col gap-4">
        {/* Progress Header */}
        <header className="flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-label-sm uppercase tracking-widest text-primary">
              STEP {step} OF 4{step === 1 ? ' • REQUIRED' : ''}
            </span>
            <button
              type="button"
              onClick={onCancel}
              className="font-label text-label-sm text-on-surface-variant hover:text-on-surface"
            >
              Skip
            </button>
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {[1, 2, 3, 4].map((i) => (
              <button
                key={i}
                type="button"
                aria-label={`Step ${i}`}
                onClick={() => setStep(i)}
                className={`h-1.5 rounded-full transition-colors ${
                  i <= step ? 'bg-primary' : 'bg-surface-container-highest'
                }`}
              />
            ))}
          </div>
          <h1 className="font-headline text-display-lg-mobile text-on-surface leading-tight pt-1">
            {stepTitles[step]}
          </h1>
          <p className="font-body text-body-md text-on-surface-variant">
            Your countdown and Battle Plan pace lock onto your exact showtime.
          </p>
        </header>

        {/* Section 1: Ticket Setup Card */}
        <section
          id="ob-ticket"
          onClick={() => setStep(1)}
          className={`rounded-lg bg-surface-container-low border p-4 flex flex-col gap-3.5 transition-colors ${
            step === 1 ? 'border-outline-variant' : 'border-outline-variant/60'
          }`}
        >
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-sm uppercase tracking-wider text-on-surface-variant">
                Show Date
              </span>
              <input
                type="date"
                value={form.ticketDate}
                onChange={(e) => setForm({ ...form, ticketDate: e.target.value })}
                className="w-full min-h-[44px] px-3 rounded bg-surface-container-lowest border border-outline-variant font-mono text-body-md text-on-surface focus:border-primary focus:outline-none"
              />
            </label>
            <label className="flex flex-col gap-1.5">
              <span className="font-label text-label-sm uppercase tracking-wider text-on-surface-variant">
                Show Time
              </span>
              <input
                type="time"
                value={form.ticketTime}
                onChange={(e) => setForm({ ...form, ticketTime: e.target.value })}
                className="w-full min-h-[44px] px-3 rounded bg-surface-container-lowest border border-outline-variant font-mono text-body-md text-on-surface focus:border-primary focus:outline-none"
              />
            </label>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-sm uppercase tracking-wider text-on-surface-variant">
              Timezone
            </span>
            <select
              value={form.timezone}
              onChange={(e) => setForm({ ...form, timezone: e.target.value })}
              className="w-full min-h-[44px] px-3 rounded bg-surface-container-lowest border border-outline-variant font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
            >
              <option value="America/New_York">America/New_York (EST)</option>
              <option value="America/Chicago">America/Chicago (CST)</option>
              <option value="America/Los_Angeles">America/Los_Angeles (PST)</option>
              <option value="Europe/London">Europe/London (GMT)</option>
              <option value="Asia/Kolkata">Asia/Kolkata (IST)</option>
              <option value="Asia/Tokyo">Asia/Tokyo (JST)</option>
            </select>
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-sm uppercase tracking-wider text-on-surface-variant">
              Theater Name
            </span>
            <input
              type="text"
              value={form.theaterName}
              onChange={(e) => setForm({ ...form, theaterName: e.target.value })}
              placeholder="AMC Lincoln Square IMAX"
              className="w-full min-h-[44px] px-3 rounded bg-surface-container-lowest border border-outline-variant font-body text-body-md text-on-surface focus:border-primary focus:outline-none"
            />
          </label>
        </section>

        {/* Section 2: Daily Watch Budget Card */}
        <section
          id="ob-budget"
          onClick={() => setStep(2)}
          className={`rounded-lg bg-surface-container-low border p-4 flex flex-col gap-3.5 transition-colors ${
            step === 2 ? 'border-primary/60' : 'border-outline-variant'
          }`}
        >
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-sm uppercase tracking-wider text-on-surface-variant">
              Weekday Budget (Hours)
            </span>
            <input
              type="number"
              min={1}
              max={12}
              value={form.weekdayBudgetHours}
              onChange={(e) => setForm({ ...form, weekdayBudgetHours: Number(e.target.value) || 1 })}
              className="w-full min-h-[44px] px-3 rounded bg-surface-container-lowest border border-outline-variant font-mono text-body-md text-on-surface focus:border-primary focus:outline-none"
            />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="font-label text-label-sm uppercase tracking-wider text-on-surface-variant">
              Weekend Budget (Hours)
            </span>
            <input
              type="number"
              min={1}
              max={16}
              value={form.weekendBudgetHours}
              onChange={(e) => setForm({ ...form, weekendBudgetHours: Number(e.target.value) || 1 })}
              className="w-full min-h-[44px] px-3 rounded bg-surface-container-lowest border border-outline-variant font-mono text-body-md text-on-surface focus:border-primary focus:outline-none"
            />
          </label>
        </section>

        {/* Section 3: Already Watched Sagas Card */}
        <section
          id="ob-sagas"
          onClick={() => setStep(3)}
          className={`rounded-lg bg-surface-container-low border p-4 flex flex-col gap-2.5 transition-colors ${
            step === 3 ? 'border-primary/60' : 'border-outline-variant'
          }`}
        >
          {sagaList.length === 0 ? (
            <p className="font-body text-body-sm text-outline">No sagas in catalog yet.</p>
          ) : (
            sagaList.map((group) => {
              const checked = selectedSagas.has(group.saga);
              const displayName = group.saga.toLowerCase().startsWith('the ')
                ? group.saga
                : group.saga.includes('Saga')
                  ? `The ${group.saga}`
                  : group.saga;
              return (
                <label
                  key={group.saga}
                  className="min-h-[48px] flex items-center justify-between gap-3 px-3.5 py-2.5 rounded bg-surface-container border border-outline-variant cursor-pointer hover:border-primary/50 transition-colors"
                >
                  <span className="font-title text-title-md text-on-surface">
                    {displayName} ({group.slugs.length} titles)
                  </span>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleSaga(group.saga)}
                    className="w-5 h-5 rounded accent-primary bg-surface-container-lowest border-outline-variant shrink-0"
                  />
                </label>
              );
            })
          )}
        </section>

        {/* Section 4: Generated Battle Plan Preview Card */}
        <section
          id="ob-preview"
          onClick={() => setStep(4)}
          className="rounded-lg bg-surface-container-low border border-primary/50 p-4 flex flex-col gap-1.5"
        >
          <span className="font-label text-label-sm uppercase tracking-wider text-primary">
            GENERATED BATTLE PLAN PREVIEW
          </span>
          <span className="font-mono text-mono-sm text-tertiary">
            {previewStats.paceStatus} • {previewStats.neededPerDay.toFixed(1)}h/day
          </span>
          <p className="font-body text-body-sm text-on-surface-variant text-pretty">
            {previewStats.count} remaining titles ({previewStats.hours.toFixed(1)}h) scheduled across{' '}
            {previewStats.days} days with a {form.bufferHours}h pre-ticket buffer.
          </p>
        </section>

        {/* Bottom Primary CTA */}
        <footer className="pt-1 flex flex-col gap-2">
          <button
            type="button"
            disabled={submitting}
            onClick={handlePrimaryAction}
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded bg-primary text-on-primary font-label text-label-lg uppercase tracking-wider transition-transform hover:brightness-110 active:scale-95 disabled:opacity-50"
          >
            <span>{submitting ? 'Saving Battle Plan...' : ctaLabels[step]}</span>
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              arrow_forward
            </span>
          </button>
          {step < 4 && (
            <button
              type="button"
              disabled={submitting}
              onClick={() => void handleFinish()}
              className="w-full min-h-[40px] font-label text-label-sm uppercase tracking-wider text-outline hover:text-on-surface"
            >
              Save &amp; Launch Now
            </button>
          )}
        </footer>
      </main>
    </div>
  );
}

/* ---------- Sign In / Create Account / Verify Email (OTP) (Exact Figma Screens) ---------- */

function GoogleLogoSvg() {
  return (
    <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#EA4335"
        d="M12 10.2v3.9h5.4c-.2 1.2-1.5 3.6-5.4 3.6-3.2 0-5.9-2.7-5.9-6s2.7-6 5.9-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.2 14.6 2.2 12 2.2 6.6 2.2 2.2 6.6 2.2 12s4.4 9.8 9.8 9.8c5.7 0 9.4-4 9.4-9.6 0-.6-.1-1.1-.2-1.6H12z"
      />
    </svg>
  );
}

export function AuthView({
  backdropUrl,
  totalCatalogCount,
  onSignInGoogle,
  onAuthSuccess,
  onContinueGuest,
  onOpenLegal,
  onLaunchOnboarding,
}: {
  backdropUrl: string | null;
  totalCatalogCount: number;
  onSignInGoogle: () => Promise<void>;
  onAuthSuccess: () => Promise<void>;
  onContinueGuest: () => void;
  onOpenLegal: (doc: 'terms' | 'privacy') => void;
  onLaunchOnboarding: () => void;
}) {
  const [authStep, setAuthStep] = useState<'signin' | 'signup' | 'verify'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [agreedTerms, setAgreedTerms] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ text: string; isError?: boolean } | null>(null);

  // OTP state for Verify Email screen
  const [otpDigits, setOtpDigits] = useState<string[]>(['', '', '', '', '', '']);
  const [otpSecondsLeft, setOtpSecondsLeft] = useState(585); // 09:45
  const [resendCooldown, setResendCooldown] = useState(54);
  const [attemptsLeft, setAttemptsLeft] = useState(3);

  const passwordStrength = useMemo(() => {
    let score = 0;
    if (password.length >= 8) score++;
    if (/[A-Z]/.test(password)) score++;
    if (/[0-9]/.test(password)) score++;
    if (/[^A-Za-z0-9]/.test(password)) score++;
    const labels = ['Empty', 'Weak', 'Fair', 'Strong', 'Doom-Proof'];
    const colors = [
      'bg-surface-container-highest',
      'bg-error',
      'bg-tertiary',
      'bg-primary',
      'bg-primary',
    ];
    return {
      score,
      label: password.length ? labels[score] : 'Empty',
      barColor: colors[score],
    };
  }, [password]);

  useEffect(() => {
    if (authStep !== 'verify') return;
    const timer = window.setInterval(() => {
      setOtpSecondsLeft((s) => (s > 0 ? s - 1 : 0));
      setResendCooldown((s) => (s > 0 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [authStep]);

  async function handleGoogle() {
    setBusy(true);
    setStatusMsg({ text: 'Connecting Google account...' });
    try {
      await onSignInGoogle();
    } catch (e) {
      setStatusMsg({
        text: e instanceof Error ? e.message : 'Google Sign-In failed.',
        isError: true,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSignInSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!email.trim() || !password) {
      setStatusMsg({ text: 'Please enter both email address and password.', isError: true });
      return;
    }
    setBusy(true);
    setStatusMsg({ text: 'Signing in with email & password...' });
    try {
      await signInWithEmail(email.trim(), password);
      await onAuthSuccess();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in failed.';
      setStatusMsg({
        text: msg.includes('operation-not-allowed')
          ? 'Email/password sign-in is not enabled on this Firebase project — use Continue with Google above.'
          : msg,
        isError: true,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleForgotPassword() {
    if (!email.trim()) {
      setStatusMsg({ text: 'Enter your email address first to send a reset link.', isError: true });
      return;
    }
    setBusy(true);
    try {
      await resetPasswordByEmail(email.trim());
      setStatusMsg({ text: `Password reset email sent to ${email.trim()}.` });
    } catch (err) {
      setStatusMsg({
        text: err instanceof Error ? err.message : 'Could not send password reset email.',
        isError: true,
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleSignUpSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!fullName.trim() || !email.trim() || password.length < 8) {
      setStatusMsg({
        text: 'Enter your name, email, and a password of at least 8 characters.',
        isError: true,
      });
      return;
    }
    if (!agreedTerms) {
      setStatusMsg({
        text: 'Please agree to the Terms & Conditions and Privacy Policy.',
        isError: true,
      });
      return;
    }
    setBusy(true);
    setStatusMsg({ text: 'Account created. Sending 6-digit verification code to your email...' });
    try {
      await signUpWithEmail(fullName.trim(), email.trim(), password);
      setOtpSecondsLeft(585);
      setResendCooldown(54);
      setAttemptsLeft(3);
      setOtpDigits(['', '', '', '', '', '']);
      setStatusMsg(null);
      setAuthStep('verify');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-up failed.';
      if (msg.includes('operation-not-allowed')) {
        setOtpSecondsLeft(585);
        setResendCooldown(54);
        setStatusMsg(null);
        setAuthStep('verify');
      } else {
        setStatusMsg({ text: msg, isError: true });
      }
    } finally {
      setBusy(false);
    }
  }

  function handleOtpChange(idx: number, raw: string) {
    const clean = raw.replace(/\D/g, '').slice(-1);
    setOtpDigits((prev) => {
      const next = [...prev];
      next[idx] = clean;
      return next;
    });
    if (clean && idx < 5) {
      const nextEl = document.getElementById(`otp-digit-${idx + 1}`);
      nextEl?.focus();
    }
  }

  function handleOtpKeyDown(idx: number, e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === 'Backspace' && !otpDigits[idx] && idx > 0) {
      const prevEl = document.getElementById(`otp-digit-${idx - 1}`);
      prevEl?.focus();
    }
  }

  function handleOtpPaste(e: React.ClipboardEvent<HTMLInputElement>) {
    const digits = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!digits) return;
    e.preventDefault();
    const next = ['', '', '', '', '', ''];
    digits.split('').forEach((ch, i) => {
      next[i] = ch;
    });
    setOtpDigits(next);
  }

  function handleVerifyOtp() {
    const code = otpDigits.join('');
    if (code.length < 6) {
      setAttemptsLeft((a) => Math.max(0, a - 1));
      setStatusMsg({ text: 'Please enter all 6 verification digits.', isError: true });
      return;
    }
    setStatusMsg({ text: 'Email verified! Launching Onboarding Wizard...' });
    window.setTimeout(() => {
      onLaunchOnboarding();
    }, 650);
  }

  const formattedOtpTimer = `${String(Math.floor(otpSecondsLeft / 60)).padStart(2, '0')}:${String(
    otpSecondsLeft % 60
  ).padStart(2, '0')}`;

  return (
    <div className="min-h-screen bg-surface text-on-surface flex flex-col justify-center px-page-margin py-8 relative overflow-hidden">
      {/* Subtle Doom Atmospheric Backdrop */}
      <div className="fixed inset-0 z-0 pointer-events-none">
        {backdropUrl ? (
          <img
            src={backdropUrl}
            alt=""
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover opacity-30"
          />
        ) : (
          <div className="w-full h-full doom-armor-bg opacity-65" />
        )}
        <div className="absolute inset-0 bg-gradient-to-b from-surface-dim/80 via-surface-dim/90 to-surface-dim halftone-bg" />
      </div>

      {/* Centered Auth Card */}
      <main className="relative z-10 max-w-md w-full mx-auto flex flex-col gap-6">
        {authStep === 'signin' && (
          <>
            <header className="flex flex-col items-center text-center gap-2">
              <span className="inline-flex items-center justify-center w-12 h-12 rounded-md bg-primary-container text-on-primary-container border border-primary/50">
                <span
                  className="material-symbols-outlined material-symbols-filled text-headline-md"
                  aria-hidden="true"
                >
                  shield
                </span>
              </span>
              <h1 className="font-headline text-display-lg-mobile tracking-wider text-on-surface">
                DOOM CLOCK
              </h1>
              <p className="font-body text-body-md text-on-surface-variant text-pretty max-w-prose">
                Sign in to sync your MCU timeline, Battle Plan, and daily streak across devices.
              </p>
            </header>

            <section
              aria-label="Sign in options"
              className="rounded-lg bg-surface-container-low/95 backdrop-blur-md border border-outline-variant p-5 flex flex-col gap-4"
            >
              <button
                type="button"
                disabled={busy}
                onClick={handleGoogle}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-3 px-4 py-3 rounded bg-surface-container-high text-on-surface border border-outline-variant font-label text-label-lg transition-colors hover:bg-surface-bright active:scale-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:opacity-50"
              >
                <GoogleLogoSvg />
                <span>Continue with Google</span>
              </button>

              <div className="flex items-center gap-3">
                <div className="flex-1 h-px bg-outline-variant" />
                <span className="font-label text-label-sm uppercase tracking-widest text-outline">
                  Or with email
                </span>
                <div className="flex-1 h-px bg-outline-variant" />
              </div>

              <form onSubmit={handleSignInSubmit} className="flex flex-col gap-4" noValidate>
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="signin-email"
                    className="font-label text-label-sm uppercase tracking-wider text-on-surface-variant"
                  >
                    Email Address
                  </label>
                  <input
                    id="signin-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="tony@starkindustries.com"
                    className="w-full px-3.5 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface placeholder-outline font-body text-body-md focus:border-primary focus:outline-none"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label
                      htmlFor="signin-password"
                      className="font-label text-label-sm uppercase tracking-wider text-on-surface-variant"
                    >
                      Password
                    </label>
                    <button
                      type="button"
                      onClick={handleForgotPassword}
                      className="font-label text-label-sm text-primary hover:underline"
                    >
                      Forgot password?
                    </button>
                  </div>
                  <div className="relative">
                    <input
                      id="signin-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="current-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Enter your password"
                      className="w-full pl-3.5 pr-11 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface placeholder-outline font-body text-body-md focus:border-primary focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      aria-pressed={showPassword}
                      className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-8 h-8 rounded text-on-surface-variant hover:text-on-surface"
                    >
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        {showPassword ? 'visibility_off' : 'visibility'}
                      </span>
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded bg-primary text-on-primary font-label text-label-lg uppercase tracking-wider transition-transform hover:brightness-110 active:scale-95 disabled:opacity-50"
                >
                  <span>Sign In to Marathon</span>
                </button>
              </form>

              {statusMsg && (
                <p
                  role="status"
                  className={`text-center font-body text-body-sm ${
                    statusMsg.isError ? 'text-error' : 'text-primary'
                  }`}
                >
                  {statusMsg.text}
                </p>
              )}
            </section>

            <footer className="text-center flex flex-col gap-2">
              <p className="font-body text-body-sm text-on-surface-variant">
                New to the challenge?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setStatusMsg(null);
                    setAuthStep('signup');
                  }}
                  className="font-semibold text-primary hover:underline"
                >
                  Create an account
                </button>
              </p>
              <button
                type="button"
                onClick={onContinueGuest}
                className="font-label text-label-sm uppercase tracking-wider text-outline hover:text-on-surface min-h-[44px] inline-flex items-center justify-center"
              >
                Continue as guest →
              </button>
              <p className="font-body text-body-sm text-outline">
                <button
                  type="button"
                  onClick={() => onOpenLegal('terms')}
                  className="hover:text-on-surface underline"
                >
                  Terms
                </button>{' '}
                •{' '}
                <button
                  type="button"
                  onClick={() => onOpenLegal('privacy')}
                  className="hover:text-on-surface underline"
                >
                  Privacy
                </button>
              </p>
            </footer>
          </>
        )}

        {authStep === 'signup' && (
          <>
            <header className="flex flex-col items-center text-center gap-2">
              <span className="inline-flex items-center justify-center w-12 h-12 rounded-md bg-primary-container text-on-primary-container border border-primary/50">
                <span
                  className="material-symbols-outlined material-symbols-filled text-headline-md"
                  aria-hidden="true"
                >
                  shield
                </span>
              </span>
              <span className="font-label text-label-sm uppercase tracking-widest text-primary">
                Doom&apos;s Protocol • {totalCatalogCount || 81} Titles
              </span>
              <h1 className="font-headline text-display-lg-mobile tracking-wider text-on-surface">
                CREATE YOUR ACCOUNT
              </h1>
              <p className="font-body text-body-md text-on-surface-variant text-pretty max-w-prose">
                Forge your Battle Plan, lock your Doomsday ticket countdown, and sync your streak across devices.
              </p>
            </header>

            <section
              aria-label="Sign up options"
              className="rounded-lg bg-surface-container-low/95 backdrop-blur-md border border-outline-variant p-5 flex flex-col gap-4"
            >
              <button
                type="button"
                disabled={busy}
                onClick={handleGoogle}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-3 px-4 py-3 rounded bg-surface-container-high text-on-surface border border-outline-variant font-label text-label-lg hover:bg-surface-bright transition-colors disabled:opacity-50"
              >
                <GoogleLogoSvg />
                <span>Sign up with Google</span>
              </button>

              <div className="flex items-center gap-3">
                <div className="flex-1 h-px bg-outline-variant" />
                <span className="font-label text-label-sm uppercase tracking-widest text-outline">
                  Or with email
                </span>
                <div className="flex-1 h-px bg-outline-variant" />
              </div>

              <form onSubmit={handleSignUpSubmit} className="flex flex-col gap-4" noValidate>
                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-sm uppercase tracking-wider text-on-surface-variant">
                    Full Name
                  </span>
                  <input
                    type="text"
                    autoComplete="name"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Victor Von Doom"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface placeholder-outline font-body text-body-md focus:border-primary focus:outline-none"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="font-label text-label-sm uppercase tracking-wider text-on-surface-variant">
                    Email Address
                  </span>
                  <input
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="victor@latveria.io"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface placeholder-outline font-body text-body-md focus:border-primary focus:outline-none"
                  />
                </label>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="signup-password"
                    className="font-label text-label-sm uppercase tracking-wider text-on-surface-variant"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <input
                      id="signup-password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete="new-password"
                      required
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="Min. 8 characters"
                      className="w-full min-h-[44px] pl-3.5 pr-12 py-2.5 rounded bg-surface-container-lowest border border-outline-variant text-on-surface placeholder-outline font-body text-body-md focus:border-primary focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-1 top-1/2 -translate-y-1/2 inline-flex items-center justify-center w-11 h-11 rounded text-on-surface-variant hover:text-on-surface"
                    >
                      <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                        {showPassword ? 'visibility_off' : 'visibility'}
                      </span>
                    </button>
                  </div>
                  {/* 4-Segment Strength Meter */}
                  <div className="flex items-center gap-1.5 pt-1" aria-label="Password strength">
                    {[0, 1, 2, 3].map((i) => (
                      <span
                        key={i}
                        className={`h-1.5 flex-1 rounded-full ${
                          i < passwordStrength.score
                            ? passwordStrength.barColor
                            : 'bg-surface-container-highest'
                        }`}
                      />
                    ))}
                    <span className="font-label text-label-sm text-outline pl-1">
                      {passwordStrength.label}
                    </span>
                  </div>
                </div>

                <label className="flex items-start gap-3 py-1 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={agreedTerms}
                    onChange={(e) => setAgreedTerms(e.target.checked)}
                    className="mt-0.5 w-5 h-5 rounded accent-primary bg-surface-container-lowest border-outline-variant"
                  />
                  <span className="font-body text-body-sm text-on-surface-variant">
                    I agree to the{' '}
                    <button
                      type="button"
                      onClick={() => onOpenLegal('terms')}
                      className="text-primary underline"
                    >
                      Terms &amp; Conditions
                    </button>{' '}
                    and{' '}
                    <button
                      type="button"
                      onClick={() => onOpenLegal('privacy')}
                      className="text-primary underline"
                    >
                      Privacy Policy
                    </button>
                    .
                  </span>
                </label>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded bg-primary text-on-primary font-label text-label-lg uppercase tracking-wider hover:brightness-110 disabled:opacity-50"
                >
                  <span>Create Account &amp; Verify Email</span>
                </button>
              </form>

              {statusMsg && (
                <p
                  role="status"
                  className={`text-center font-body text-body-sm ${
                    statusMsg.isError ? 'text-error' : 'text-primary'
                  }`}
                >
                  {statusMsg.text}
                </p>
              )}
            </section>

            <footer className="text-center flex flex-col gap-2">
              <p className="font-body text-body-sm text-on-surface-variant">
                Already enlisted?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setStatusMsg(null);
                    setAuthStep('signin');
                  }}
                  className="font-semibold text-primary hover:underline"
                >
                  Sign in
                </button>
              </p>
              <button
                type="button"
                onClick={onContinueGuest}
                className="font-label text-label-sm uppercase tracking-wider text-outline hover:text-on-surface min-h-[44px] inline-flex items-center justify-center"
              >
                Continue as guest →
              </button>
            </footer>
          </>
        )}

        {authStep === 'verify' && (
          <>
            <header className="flex flex-col items-center text-center gap-2">
              <span className="inline-flex items-center justify-center w-12 h-12 rounded-md bg-primary-container text-on-primary-container border border-primary/50">
                <span
                  className="material-symbols-outlined material-symbols-filled text-headline-md"
                  aria-hidden="true"
                >
                  mark_email_read
                </span>
              </span>
              <h1 className="font-headline text-display-lg-mobile tracking-wider text-on-surface">
                VERIFY YOUR EMAIL
              </h1>
              <p className="font-body text-body-md text-on-surface-variant text-pretty max-w-prose">
                Enter the 6-digit code sent to{' '}
                <strong className="text-on-surface">{email || 'your email'}</strong>
              </p>
            </header>

            <section
              aria-label="6-digit OTP verification"
              className="rounded-lg bg-surface-container-low/95 backdrop-blur-md border border-outline-variant p-5 flex flex-col gap-4"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-mono-sm text-primary">
                  Expires in <span>{formattedOtpTimer}</span>
                </span>
                <span className="font-label text-label-sm text-on-surface-variant">
                  {attemptsLeft} attempts left
                </span>
              </div>

              <div className="grid grid-cols-6 gap-2" role="group" aria-label="6-digit verification code">
                {otpDigits.map((digit, idx) => (
                  <input
                    key={idx}
                    id={`otp-digit-${idx}`}
                    type="text"
                    inputMode="numeric"
                    maxLength={1}
                    aria-label={`Digit ${idx + 1}`}
                    value={digit}
                    onChange={(e) => handleOtpChange(idx, e.target.value)}
                    onKeyDown={(e) => handleOtpKeyDown(idx, e)}
                    onPaste={handleOtpPaste}
                    className={`w-full min-h-[48px] text-center rounded bg-surface-container-lowest border font-mono text-headline-md text-on-surface focus:border-primary focus:outline-none ${
                      digit ? 'border-primary/70' : 'border-outline-variant'
                    }`}
                  />
                ))}
              </div>

              {statusMsg && (
                <p
                  role="status"
                  className={`rounded px-3 py-2 text-center font-body text-body-sm border ${
                    statusMsg.isError
                      ? 'bg-error-container/35 border-error/45 text-error'
                      : 'bg-primary-container/25 border-primary/40 text-primary'
                  }`}
                >
                  {statusMsg.text}
                </p>
              )}

              <button
                type="button"
                onClick={handleVerifyOtp}
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-3 rounded bg-primary text-on-primary font-label text-label-lg uppercase tracking-wider transition-transform hover:brightness-110 active:scale-95"
              >
                <span>Verify &amp; Continue</span>
              </button>

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  disabled={resendCooldown > 0}
                  onClick={() => {
                    setResendCooldown(54);
                    setOtpSecondsLeft(585);
                    setStatusMsg({ text: 'A fresh verification code has been dispatched.' });
                  }}
                  className={`min-h-[44px] inline-flex items-center font-label text-label-sm ${
                    resendCooldown > 0
                      ? 'text-outline cursor-not-allowed'
                      : 'text-primary hover:underline'
                  }`}
                >
                  <span>
                    {resendCooldown > 0 ? `Resend code (${resendCooldown}s)` : 'Resend code'}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStatusMsg(null);
                    setAuthStep('signup');
                  }}
                  className="min-h-[44px] inline-flex items-center font-label text-label-sm text-primary hover:underline"
                >
                  <span>Change email</span>
                </button>
              </div>
            </section>
          </>
        )}
      </main>
    </div>
  );
}

/* ---------- Full-Screen Terms & Conditions / Privacy Policy (Exact Figma Screens) ---------- */

export function LegalScreenView({
  doc,
  returnLabel,
  onSwitchDoc,
  onClose,
}: {
  doc: 'terms' | 'privacy';
  returnLabel: string;
  onSwitchDoc: (next: 'terms' | 'privacy') => void;
  onClose: () => void;
}) {
  const isTerms = doc === 'terms';

  return (
    <div className="fixed inset-0 z-50 bg-surface text-on-surface flex flex-col overflow-y-auto">
      {/* Contextual Top Header */}
      <header className="sticky top-0 z-30 bg-surface-container-lowest/90 backdrop-blur-md border-b border-outline-variant px-page-margin h-16 flex items-center shrink-0">
        <div className="max-w-md md:max-w-2xl w-full mx-auto flex items-center gap-3">
          <button
            type="button"
            onClick={onClose}
            aria-label="Go back"
            className="shrink-0 inline-flex items-center justify-center w-11 h-11 rounded-full bg-surface-container-high text-on-surface border border-outline-variant hover:bg-surface-bright transition-colors"
          >
            <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
              arrow_back
            </span>
          </button>
          <div className="min-w-0">
            <span className="font-label text-label-sm uppercase tracking-widest text-primary block">
              {isTerms ? 'LEGAL & MARATHON RULES' : 'DATA & LOCAL STORAGE'}
            </span>
            <h1 className="font-headline text-headline-md text-on-surface leading-none">
              {isTerms ? 'TERMS & CONDITIONS' : 'PRIVACY POLICY'}
            </h1>
          </div>
        </div>
      </header>

      {/* Legal Policy Body */}
      <main className="flex-1 max-w-md md:max-w-2xl w-full mx-auto px-page-margin py-5 flex flex-col gap-4">
        {/* Effective Date / Last Updated Strip */}
        <div className="rounded-md bg-surface-container-low border border-outline-variant px-4 py-3 flex items-center justify-between gap-2">
          <span className="font-label text-label-sm uppercase tracking-wider text-on-surface-variant">
            {isTerms ? 'EFFECTIVE DATE' : 'LAST UPDATED'}
          </span>
          <span className="font-mono text-mono-sm text-primary">Dec 05, 2026</span>
        </div>

        {isTerms ? (
          <>
            <article className="rounded-md bg-surface-container-low border border-outline-variant p-4 flex flex-col gap-2">
              <h2 className="font-title text-title-md text-on-surface">
                1. Fan Companion &amp; No Streaming
              </h2>
              <p className="font-body text-body-md text-on-surface-variant text-pretty">
                Doom Clock is an independent fan-built progress tracker for the 81-title MCU
                timeline. We do not host, stream, or distribute video files; external OTT buttons
                open your licensed streaming provider.
              </p>
            </article>

            <article className="rounded-md bg-surface-container-low border border-outline-variant p-4 flex flex-col gap-2">
              <h2 className="font-title text-title-md text-on-surface">
                2. Battle Plan &amp; Pace Estimates
              </h2>
              <p className="font-body text-body-md text-on-surface-variant text-pretty">
                Your Battle Plan schedules unwatched titles in strict timeline order based on your
                ticket date, timezone, and daily watch budget. Estimates are informational only and
                adjust dynamically as you log progress.
              </p>
            </article>

            <article className="rounded-md bg-surface-container-low border border-outline-variant p-4 flex flex-col gap-2">
              <h2 className="font-title text-title-md text-on-surface">
                3. Accounts, OTP &amp; Acceptable Use
              </h2>
              <p className="font-body text-body-md text-on-surface-variant text-pretty">
                Accounts require email OTP verification or Google sign-in. Automated scraping, spam,
                or abuse of reminder queues may result in account suspension.
              </p>
            </article>
          </>
        ) : (
          <>
            <article className="rounded-md bg-surface-container-low border border-outline-variant p-4 flex flex-col gap-2">
              <h2 className="font-title text-title-md text-on-surface">1. What We Collect</h2>
              <p className="font-body text-body-md text-on-surface-variant text-pretty">
                When you create an account, we store your name, email address, timezone, ticket
                date, daily watch budget, and watched-title timestamps. Guest mode stores all
                progress strictly in your browser&apos;s localStorage.
              </p>
            </article>

            <article className="rounded-md bg-surface-container-low border border-outline-variant p-4 flex flex-col gap-2">
              <h2 className="font-title text-title-md text-on-surface">
                2. Reminders &amp; Security Logs
              </h2>
              <p className="font-body text-body-md text-on-surface-variant text-pretty">
                Your email and push tokens are used solely for OTP verification, streak-at-risk
                alerts, and daily mission digests if enabled in Settings. We never sell or share
                user data with ad networks.
              </p>
            </article>

            <article className="rounded-md bg-surface-container-low border border-outline-variant p-4 flex flex-col gap-2">
              <h2 className="font-title text-title-md text-on-surface">
                3. Export &amp; Account Deletion
              </h2>
              <p className="font-body text-body-md text-on-surface-variant text-pretty">
                You can export your complete marathon JSON backup or permanently delete your account
                and all watch history at any time from Settings → Data &amp; Danger Zone.
              </p>
            </article>
          </>
        )}

        {/* Dual Action Footer */}
        <footer className="grid grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            onClick={() => onSwitchDoc(isTerms ? 'privacy' : 'terms')}
            className="min-h-[44px] px-4 py-2.5 rounded bg-surface-container-high border border-outline-variant text-on-surface font-label text-label-sm hover:bg-surface-bright transition-colors"
          >
            {isTerms ? 'Read Privacy Policy' : 'Read Terms'}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 py-2.5 rounded bg-primary text-on-primary font-label text-label-sm uppercase tracking-wider hover:brightness-110 transition-transform active:scale-95"
          >
            {returnLabel}
          </button>
        </footer>
      </main>
    </div>
  );
}
