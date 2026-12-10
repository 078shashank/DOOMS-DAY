import { useCallback, useEffect, useState } from 'react';
import type {
  AuthMeResponse,
  BattlePlanScheduleItem,
  ProgressStatus,
  StreakEntry,
  TitleListItem,
} from '../shared/types';
import {
  bulkUpdateUserProgress,
  fetchAuthMe,
  fetchBattlePlan,
  fetchStreak,
  fetchTitles,
  updateBattlePlanSettings,
  updateUserProgress,
} from './lib/apiClient';
import {
  auth as firebaseAuth,
  onFirebaseAuthChanged,
  signInWithGoogle,
  signOutUser,
  testConnection,
} from './lib/firebase';
import {
  loadUserPreferences,
  saveUserPreferences,
  type DoomUserPreferences,
} from './lib/userPreferences';
import { ErrorBoundary } from './components/ErrorBoundary';
import { HomeDoomView } from './components/consumer/HomeDoomView';
import { BattlePlanView } from './components/consumer/BattlePlanView';
import { TimelineView } from './components/consumer/TimelineView';
import { TitleDetailView } from './components/consumer/TitleDetailView';
import { StreakChallengeView } from './components/consumer/StreakChallengeView';
import {
  AuthView,
  LegalScreenView,
  OnboardingView,
  SettingsView,
} from './components/consumer/SettingsAuthViews';
import {
  AdminAnalysisView,
  AdminDashboardView,
  AdminUsersView,
} from './components/admin/AdminDashboardUsersViews';
import {
  AdminAuditView,
  AdminFlagsView,
  AdminJobsView,
} from './components/admin/AdminOpsFlagsViews';
import { AdminTitlesView } from './components/AdminTitlesView';
import { AdminAddTitleView } from './components/AdminAddTitleView';
import { AdminSyncVerificationView } from './components/AdminSyncVerificationView';

type ConsumerScreen =
  | 'home'
  | 'battle-plan'
  | 'timeline'
  | 'streak'
  | 'detail'
  | 'settings'
  | 'onboarding'
  | 'auth';

type AdminScreen =
  | 'dashboard'
  | 'users'
  | 'titles'
  | 'add-title'
  | 'images'
  | 'analysis'
  | 'jobs'
  | 'audit'
  | 'flags';

const ADMIN_NAV: { id: AdminScreen; label: string; icon: string }[] = [
  { id: 'dashboard', label: 'Dashboard', icon: 'dashboard' },
  { id: 'users', label: 'Users', icon: 'group' },
  { id: 'titles', label: 'Titles & Timeline', icon: 'movie' },
  { id: 'images', label: 'Image Verification', icon: 'image_search' },
  { id: 'analysis', label: 'Analysis Content', icon: 'article' },
  { id: 'jobs', label: 'Jobs & Monitoring', icon: 'schedule' },
  { id: 'audit', label: 'Audit Log', icon: 'history' },
  { id: 'flags', label: 'System & Flags', icon: 'tune' },
];

export default function App() {
  const [auth, setAuth] = useState<AuthMeResponse | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [mode, setMode] = useState<'consumer' | 'admin'>('consumer');
  const [consumerScreen, setConsumerScreen] = useState<ConsumerScreen>('home');
  const [adminScreen, setAdminScreen] = useState<AdminScreen>('dashboard');
  const [adminDrawerOpen, setAdminDrawerOpen] = useState(false);
  const [adminQuickJump, setAdminQuickJump] = useState('');
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [adminEditSlug, setAdminEditSlug] = useState<string | null>(null);
  const [legalDoc, setLegalDoc] = useState<'terms' | 'privacy' | null>(null);
  const [notifOpen, setNotifOpen] = useState(false);
  const [toast, setToast] = useState<{ msg: string; tone: 'success' | 'error' } | null>(null);

  // Live API Data (zero hardcoded titles or images)
  const [titles, setTitles] = useState<TitleListItem[]>([]);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [scheduleItems, setScheduleItems] = useState<BattlePlanScheduleItem[]>([]);
  const [totalRemainingMinutes, setTotalRemainingMinutes] = useState(0);
  const [streakEntries, setStreakEntries] = useState<StreakEntry[]>([]);
  const [streakActiveTitle, setStreakActiveTitle] = useState<StreakEntry | null>(null);
  const [streakStats, setStreakStats] = useState({
    watchedCount: 0,
    totalCount: 0,
    currentStreak: 0,
    longestStreak: 0,
    watchedTodayCount: 0,
  });

  const [prefs, setPrefs] = useState<DoomUserPreferences>(() => loadUserPreferences(null));

  const notify = useCallback((msg: string, tone: 'success' | 'error' = 'success') => {
    setToast({ msg, tone });
    window.setTimeout(() => {
      setToast((prev) => (prev?.msg === msg ? null : prev));
    }, 4500);
  }, []);

  const refreshPublicData = useCallback(async () => {
    setLoadingCatalog(true);
    try {
      const [titlesRes, planRes, streakRes] = await Promise.all([
        fetchTitles(),
        fetchBattlePlan(),
        fetchStreak(),
      ]);
      setTitles(titlesRes.titles);
      setScheduleItems(planRes.scheduleItems);
      setTotalRemainingMinutes(planRes.totalRemainingMinutes);
      setStreakEntries(streakRes.entries);
      setStreakActiveTitle(streakRes.activeTitle);
      setStreakStats({
        watchedCount: streakRes.watchedCount,
        totalCount: streakRes.totalCount,
        currentStreak: streakRes.currentStreak,
        longestStreak: streakRes.longestStreak,
        watchedTodayCount: streakRes.watchedTodayCount,
      });
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not load catalog from API', 'error');
    } finally {
      setLoadingCatalog(false);
    }
  }, [notify]);

  const refreshAuthAndData = useCallback(async () => {
    try {
      const me = await fetchAuthMe();
      setAuth(me);
      setPrefs(loadUserPreferences(me.uid));
      if (!me.isAdmin) {
        setMode('consumer');
      }
    } catch {
      const fbUser = firebaseAuth.currentUser;
      if (fbUser) {
        setAuth({
          authenticated: true,
          uid: fbUser.uid,
          email: fbUser.email ?? null,
          emailVerified: fbUser.emailVerified,
          displayName: fbUser.displayName ?? fbUser.email?.split('@')[0] ?? 'User',
          role: 'user',
          isAdmin: false,
          serverConfig: {
            tmdbConfigured: false,
            blobConfigured: false,
            projectId: '',
            databaseId: '',
          },
        });
        setPrefs(loadUserPreferences(fbUser.uid));
      } else {
        setAuth(null);
      }
      setMode('consumer');
    } finally {
      setAuthReady(true);
    }
    await refreshPublicData();
  }, [refreshPublicData]);

  useEffect(() => {
    void testConnection();
    const unsub = onFirebaseAuthChanged(() => {
      void refreshAuthAndData();
    });
    return () => unsub();
  }, [refreshAuthAndData]);

  async function handleSignInGoogle() {
    try {
      await signInWithGoogle();
      await refreshAuthAndData();
      setConsumerScreen('home');
      notify('Signed in with Google.', 'success');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Google Sign-In failed', 'error');
      throw err;
    }
  }

  async function handleSignOut() {
    await signOutUser();
    setMode('consumer');
    setConsumerScreen('home');
    await refreshAuthAndData();
    notify('Signed out.', 'success');
  }

  async function handleSavePreferences(next: DoomUserPreferences) {
    saveUserPreferences(auth?.uid ?? null, next);
    setPrefs(next);
    if (auth?.authenticated) {
      const avgDailyMinutes = Math.max(
        15,
        Math.min(720, Math.round(((next.weekdayBudgetHours * 5 + next.weekendBudgetHours * 2) / 7) * 60))
      );
      await updateBattlePlanSettings({
        dailyMinutesBudget: avgDailyMinutes,
        startDate: new Date().toISOString().slice(0, 10),
        preferredDays: [0, 1, 2, 3, 4, 5, 6],
      });
      await refreshPublicData();
    }
  }

  async function handleUpdateProgress(slug: string, status: ProgressStatus) {
    if (!auth?.authenticated) {
      // Optimistic guest-mode local update (prompts sign-in for Firestore persistence)
      setTitles((prev) =>
        prev.map((t) =>
          t.slug === slug
            ? {
                ...t,
                progress: {
                  userId: 'guest',
                  titleId: slug,
                  status,
                  watchedMinutes: status === 'watched' ? t.runtimeMinutes : 0,
                  completedEpisodes: status === 'watched' ? t.episodeCount || 0 : 0,
                  rating: 0,
                  createdAt: new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
              }
            : t
        )
      );
      if (status === 'watched') {
        setStreakStats((prev) => ({
          ...prev,
          watchedCount: prev.watchedCount + 1,
          watchedTodayCount: prev.watchedTodayCount + 1,
          currentStreak: Math.max(1, prev.currentStreak),
          longestStreak: Math.max(1, prev.longestStreak),
        }));
      }
      notify('Updated in Guest Preview — sign in with Google to persist to Firestore.', 'success');
      return;
    }

    try {
      await updateUserProgress(slug, { status });
      await refreshPublicData();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Could not save watch progress', 'error');
    }
  }

  async function handleResetProgress() {
    const trackedSlugs = titles
      .filter((t) => t.progress && t.progress.status !== 'unwatched')
      .map((t) => t.slug);
    if (!auth?.authenticated) {
      setTitles((prev) => prev.map((t) => ({ ...t, progress: null })));
      setStreakStats((prev) => ({
        ...prev,
        watchedCount: 0,
        watchedTodayCount: 0,
        currentStreak: 0,
      }));
      notify('Cleared local Guest Preview watch progress.', 'success');
      return;
    }
    if (trackedSlugs.length > 0) {
      await bulkUpdateUserProgress(trackedSlugs, 'unwatched');
      await refreshPublicData();
    }
    notify('Marathon watch progress reset.', 'success');
  }

  function openTitleDetail(slug: string) {
    setSelectedSlug(slug);
    setMode('consumer');
    setConsumerScreen('detail');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function openAdminSection(section: string, editSlug?: string) {
    if (!auth?.isAdmin) {
      notify('Admin role required.', 'error');
      return;
    }
    if (editSlug) setAdminEditSlug(editSlug);
    setAdminScreen(section as AdminScreen);
    setMode('admin');
    setAdminDrawerOpen(false);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  const isAdmin = Boolean(auth?.isAdmin);
  const showMobileBottomNav =
    mode === 'consumer' &&
    consumerScreen !== 'auth' &&
    consumerScreen !== 'onboarding';

  return (
    <ErrorBoundary>
      <div className="min-h-screen bg-surface text-on-surface flex flex-col">
        {/* Toast Banner */}
        {toast && (
          <div className="fixed bottom-20 md:bottom-6 right-4 z-50 max-w-sm rounded-lg border px-4 py-3 text-xs font-medium shadow-2xl flex items-center gap-2.5 bg-surface-container-lowest/95 backdrop-blur-md border-primary/60 text-on-surface">
            <span
              className={`material-symbols-outlined text-lg ${
                toast.tone === 'error' ? 'text-error' : 'text-primary'
              }`}
            >
              {toast.tone === 'error' ? 'error' : 'check_circle'}
            </span>
            <span className="flex-1">{toast.msg}</span>
            <button
              type="button"
              onClick={() => setToast(null)}
              className="text-outline hover:text-on-surface"
            >
              <span className="material-symbols-outlined text-base">close</span>
            </button>
          </div>
        )}

        {/* CONSUMER MODE SHELL */}
        {mode === 'consumer' || !isAdmin ? (
          consumerScreen === 'auth' ? (
            <AuthView
              backdropUrl={
                streakActiveTitle?.rotationBackdrops?.[0] ||
                titles.find((t) => t.images.backdropPath)?.images.backdropPath ||
                null
              }
              totalCatalogCount={titles.length}
              onSignInGoogle={handleSignInGoogle}
              onAuthSuccess={async () => {
                await refreshAuthAndData();
                setConsumerScreen('home');
                notify('Signed in to Doom Clock.', 'success');
              }}
              onContinueGuest={() => setConsumerScreen('home')}
              onOpenLegal={(doc) => setLegalDoc(doc)}
              onLaunchOnboarding={() => {
                void refreshAuthAndData();
                setConsumerScreen('onboarding');
              }}
            />
          ) : consumerScreen === 'onboarding' ? (
            <OnboardingView
              prefs={prefs}
              titles={titles}
              authenticated={Boolean(auth?.authenticated)}
              onComplete={async (nextPrefs) => {
                await handleSavePreferences(nextPrefs);
                await refreshPublicData();
                setConsumerScreen('home');
                notify('Doomsday Battle Plan configured!', 'success');
              }}
              onCancel={() => setConsumerScreen('home')}
            />
          ) : consumerScreen === 'settings' ? (
            <SettingsView
              auth={auth}
              prefs={prefs}
              titles={titles}
              onBack={() => setConsumerScreen('home')}
              onSavePreferences={handleSavePreferences}
              onResetProgress={handleResetProgress}
              onOpenAuth={() => setConsumerScreen('auth')}
              onSignOut={handleSignOut}
              onLaunchOnboarding={() => setConsumerScreen('onboarding')}
              onOpenLegal={(doc) => setLegalDoc(doc)}
            />
          ) : (
            <div className="min-h-screen bg-surface text-on-surface flex flex-col pb-24 md:pb-12 relative">
              {/* Shared App Header (hidden on Title Detail which uses its own contextual sticky bar) */}
              {consumerScreen !== 'detail' && (
              <header
                className={`sticky top-0 z-30 ${
                  consumerScreen === 'streak'
                    ? 'bg-surface-container-lowest/85'
                    : 'bg-surface-container-lowest/90'
                } backdrop-blur-md border-b border-outline-variant px-page-margin h-14 flex items-center`}
              >
                <div className="max-w-md md:max-w-5xl w-full mx-auto flex items-center justify-between gap-4">
                  <button
                    type="button"
                    onClick={() => setConsumerScreen('home')}
                    className="flex items-center gap-2.5 shrink-0 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary rounded"
                  >
                    <span className="inline-flex items-center justify-center w-8 h-8 rounded bg-primary-container text-on-primary-container">
                      <span
                        className="material-symbols-outlined material-symbols-filled text-title-lg"
                        aria-hidden="true"
                      >
                        shield
                      </span>
                    </span>
                    <span className="font-headline text-headline-md tracking-wider text-on-surface">
                      DOOM CLOCK
                    </span>
                  </button>

                  {/* Desktop Inline Nav */}
                  <nav aria-label="Desktop Navigation" className="hidden md:flex items-center gap-6">
                    {(
                      [
                        { id: 'home', label: 'Home' },
                        { id: 'battle-plan', label: 'Battle Plan' },
                        { id: 'timeline', label: 'Timeline' },
                        { id: 'streak', label: 'Streak' },
                      ] as const
                    ).map((item) => {
                      const active = consumerScreen === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          aria-current={active ? 'page' : undefined}
                          onClick={() => setConsumerScreen(item.id)}
                          className={`font-label text-label-lg transition-colors ${
                            active
                              ? 'text-primary'
                              : 'text-on-surface-variant hover:text-on-surface'
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </nav>

                  {/* Header Right Actions */}
                  <div className="flex items-center gap-2">
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => openAdminSection('dashboard')}
                        aria-label="Admin Console"
                        className="min-h-[40px] px-3 py-1.5 rounded-full bg-primary/15 border border-primary/50 text-primary font-label text-label-sm uppercase inline-flex items-center gap-1.5 hover:bg-primary/25 transition-colors"
                      >
                        <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                          admin_panel_settings
                        </span>
                        <span className="hidden sm:inline">Admin</span>
                      </button>
                    )}

                    {!auth?.authenticated && authReady && (
                      <button
                        type="button"
                        onClick={() => setConsumerScreen('auth')}
                        className="hidden md:inline-flex min-h-[40px] items-center px-3.5 rounded-full bg-surface-container-high text-primary border border-outline-variant font-label text-label-sm uppercase tracking-wider hover:bg-surface-bright transition-colors"
                      >
                        Sign In
                      </button>
                    )}

                    {/* Notifications Icon Button */}
                    <div className="relative">
                      <button
                        type="button"
                        aria-label="Notifications"
                        onClick={() => setNotifOpen((v) => !v)}
                        className="relative inline-flex items-center justify-center w-11 h-11 rounded-full bg-surface-container-high text-on-surface border border-outline-variant transition-colors hover:bg-surface-bright focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                      >
                        <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                          notifications
                        </span>
                        {streakStats.watchedTodayCount === 0 && (
                          <span
                            role="status"
                            aria-label="Unread alerts"
                            className="absolute top-2.5 right-2.5 inline-block w-2.5 h-2.5 rounded-full bg-secondary-container"
                          />
                        )}
                      </button>
                      {notifOpen && (
                        <div className="absolute right-0 mt-2 w-72 rounded-lg bg-surface-container-low border border-outline-variant shadow-2xl p-3.5 z-40 flex flex-col gap-2.5 text-body-sm">
                          <div className="flex items-center justify-between">
                            <span className="font-headline text-headline-md text-on-surface">
                              ALERTS
                            </span>
                            <button
                              type="button"
                              onClick={() => setNotifOpen(false)}
                              className="text-outline hover:text-on-surface font-label text-label-sm"
                            >
                              Close
                            </button>
                          </div>
                          {titles.length === 0 ? (
                            <p className="text-on-surface-variant">
                              Catalog has 0 titles.{' '}
                              {isAdmin
                                ? 'Open Admin to seed the MCU catalog.'
                                : 'Catalog updates will appear here once published.'}
                            </p>
                          ) : streakStats.watchedTodayCount === 0 ? (
                            <div className="p-2.5 rounded bg-error-container/45 border border-error/50 text-on-error-container">
                              Streak at risk today — log at least one watch before midnight.
                            </div>
                          ) : (
                            <p className="text-primary">Today’s streak goal is complete!</p>
                          )}
                          {!auth?.authenticated && (
                            <button
                              type="button"
                              onClick={() => {
                                setNotifOpen(false);
                                setConsumerScreen('auth');
                              }}
                              className="w-full min-h-[40px] rounded bg-primary text-on-primary font-label text-label-sm uppercase tracking-wider"
                            >
                              Sign In / Create Account
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Settings Icon Button */}
                    <button
                      type="button"
                      aria-label="Settings"
                      onClick={() => setConsumerScreen('settings')}
                      className="inline-flex items-center justify-center w-11 h-11 rounded-full border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary bg-surface-container-high text-on-surface border-outline-variant hover:bg-surface-bright"
                    >
                      <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                        settings
                      </span>
                    </button>
                  </div>
                </div>
              </header>
              )}

              {/* Main Consumer Canvas */}
              <main
                className={
                  consumerScreen === 'detail'
                    ? 'relative z-10 flex-1 w-full flex flex-col'
                    : `relative z-10 flex-1 px-page-margin pt-4 flex flex-col gap-section w-full mx-auto ${
                        consumerScreen === 'streak'
                          ? 'max-w-md md:max-w-3xl'
                          : 'max-w-md md:max-w-5xl'
                      }`
                }
              >
                {consumerScreen === 'home' && (
                  <HomeDoomView
                    titles={titles}
                    loading={loadingCatalog}
                    isAdmin={isAdmin}
                    prefs={prefs}
                    currentStreak={streakStats.currentStreak}
                    longestStreak={streakStats.longestStreak}
                    watchedTodayCount={streakStats.watchedTodayCount}
                    scheduleItems={scheduleItems}
                    onOpenTitle={openTitleDetail}
                    onUpdateProgress={handleUpdateProgress}
                    onNavigate={(tab) => setConsumerScreen(tab)}
                    onOpenAdmin={() => openAdminSection('images')}
                  />
                )}

                {consumerScreen === 'battle-plan' && (
                  <BattlePlanView
                    titles={titles}
                    scheduleItems={scheduleItems}
                    totalRemainingMinutes={totalRemainingMinutes}
                    prefs={prefs}
                    onSavePreferences={handleSavePreferences}
                    onOpenTitle={openTitleDetail}
                    onOpenStreak={() => setConsumerScreen('streak')}
                    onUpdateProgress={handleUpdateProgress}
                  />
                )}

                {consumerScreen === 'timeline' && (
                  <TimelineView
                    titles={titles}
                    loading={loadingCatalog}
                    onOpenTitle={openTitleDetail}
                    onUpdateProgress={handleUpdateProgress}
                  />
                )}

                {consumerScreen === 'detail' && selectedSlug && (
                  <TitleDetailView
                    slug={selectedSlug}
                    allTitles={titles}
                    spoilerBlurDefault={prefs.spoilerBlurByDefault}
                    isAdmin={isAdmin}
                    onBack={() => setConsumerScreen('timeline')}
                    onOpenTitle={openTitleDetail}
                    onOpenAdminEdit={(slug) => openAdminSection('titles', slug)}
                    onUpdateProgress={handleUpdateProgress}
                  />
                )}

                {consumerScreen === 'streak' && (
                  <StreakChallengeView
                    entries={streakEntries}
                    activeTitle={streakActiveTitle}
                    watchedCount={streakStats.watchedCount}
                    totalCount={streakStats.totalCount}
                    currentStreak={streakStats.currentStreak}
                    longestStreak={streakStats.longestStreak}
                    watchedTodayCount={streakStats.watchedTodayCount}
                    onOpenTitle={openTitleDetail}
                    onUpdateProgress={handleUpdateProgress}
                  />
                )}

              </main>

              {/* Shared Bottom Navigation (Mobile Only) */}
              {showMobileBottomNav && (
                <nav
                  aria-label="Primary Navigation"
                  className="md:hidden fixed bottom-0 inset-x-0 z-40 h-16 bg-surface-container-lowest/95 backdrop-blur-md border-t border-outline-variant"
                >
                  <div className="max-w-md mx-auto h-full grid grid-cols-4">
                    {(
                      [
                        { id: 'home', label: 'Home', icon: 'home' },
                        { id: 'battle-plan', label: 'Battle Plan', icon: 'calendar_month' },
                        { id: 'timeline', label: 'Timeline', icon: 'movie' },
                        { id: 'streak', label: 'Streak', icon: 'local_fire_department' },
                      ] as const
                    ).map((item) => {
                      const active =
                        consumerScreen === item.id ||
                        (item.id === 'timeline' && consumerScreen === 'detail');
                      return (
                        <button
                          key={item.id}
                          type="button"
                          aria-current={active ? 'page' : undefined}
                          onClick={() => setConsumerScreen(item.id)}
                          className={`flex flex-col items-center justify-center gap-0.5 ${
                            active
                              ? 'text-primary'
                              : 'text-on-surface-variant hover:text-on-surface'
                          }`}
                        >
                          <span
                            className={`material-symbols-outlined text-title-lg ${
                              active ? 'material-symbols-filled' : ''
                            }`}
                            aria-hidden="true"
                          >
                            {item.icon}
                          </span>
                          <span className="font-label text-label-sm">{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </nav>
              )}
            </div>
          )
        ) : (
          /* ADMIN PANEL SHELL (Exact Figma Desktop Sidebar + Mobile Drawer) */
          <div className="min-h-screen bg-surface text-on-surface flex flex-col lg:flex-row">
            {/* Mobile Admin Top Header */}
            <header className="lg:hidden sticky top-0 z-30 h-14 px-4 bg-surface-container-lowest/95 backdrop-blur-md border-b border-outline-variant flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  aria-label="Open Admin Menu"
                  onClick={() => setAdminDrawerOpen(true)}
                  className="w-10 h-10 rounded bg-surface-container-high border border-outline-variant inline-flex items-center justify-center"
                >
                  <span className="material-symbols-outlined">menu</span>
                </button>
                <span className="font-headline text-headline-md tracking-wider text-on-surface">
                  DOOM CLOCK ADMIN
                </span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setMode('consumer');
                  void refreshPublicData();
                }}
                className="min-h-[36px] px-3 rounded bg-surface-container-high border border-outline-variant font-label text-label-sm uppercase text-primary"
              >
                Exit
              </button>
            </header>

            {/* Mobile Drawer Backdrop */}
            {adminDrawerOpen && (
              <div
                onClick={() => setAdminDrawerOpen(false)}
                className="lg:hidden fixed inset-0 z-40 bg-black/70 backdrop-blur-xs"
              />
            )}

            {/* Admin Sidebar (Exact Figma Look: Shield + DOOM CLOCK ADMIN + 2FA VERIFIED + Quick Jump + 8 Nav Links + Bottom Admin Profile) */}
            <aside
              className={`fixed lg:sticky top-0 left-0 z-50 lg:z-20 h-screen w-64 shrink-0 bg-surface-container-lowest border-r border-outline-variant flex flex-col transition-transform duration-200 ${
                adminDrawerOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
              }`}
            >
              {/* Brand Header */}
              <div className="px-4 pt-4 pb-3 border-b border-outline-variant/80 flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <span className="inline-flex items-center justify-center w-8 h-8 rounded bg-primary-container text-on-primary-container shrink-0">
                    <span className="material-symbols-outlined material-symbols-filled text-title-lg">
                      admin_panel_settings
                    </span>
                  </span>
                  <div className="min-w-0">
                    <span className="font-headline text-headline-md tracking-wider text-on-surface block leading-none">
                      DOOM CLOCK ADMIN
                    </span>
                    <span className="font-mono text-[10px] tracking-wider text-primary uppercase block mt-0.5">
                      2FA VERIFIED
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAdminDrawerOpen(false)}
                  aria-label="Close Admin Menu"
                  className="lg:hidden text-on-surface-variant hover:text-on-surface"
                >
                  <span className="material-symbols-outlined">close</span>
                </button>
              </div>

              {/* Quick Jump Search */}
              <div className="px-3 pt-3 pb-2">
                <div className="relative flex items-center">
                  <span className="material-symbols-outlined text-body-md text-outline absolute left-2.5 pointer-events-none">
                    search
                  </span>
                  <input
                    type="text"
                    value={adminQuickJump}
                    onChange={(e) => setAdminQuickJump(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && adminQuickJump.trim()) {
                        const match = ADMIN_NAV.find((n) =>
                          n.label.toLowerCase().includes(adminQuickJump.trim().toLowerCase())
                        );
                        if (match) {
                          setAdminScreen(match.id);
                          setAdminQuickJump('');
                          setAdminDrawerOpen(false);
                        }
                      }
                    }}
                    placeholder="Quick jump"
                    aria-label="Quick jump to admin section"
                    className="w-full min-h-[36px] pl-8 pr-10 py-1.5 rounded bg-surface-container-low border border-outline-variant text-body-sm text-on-surface placeholder-outline focus:border-primary focus:outline-none"
                  />
                  <span className="absolute right-2 px-1.5 py-0.5 rounded bg-surface-container-high border border-outline-variant font-mono text-[10px] text-on-surface-variant pointer-events-none">
                    ⌘K
                  </span>
                </div>
              </div>

              {/* Navigation Links */}
              <nav aria-label="Admin Navigation" className="flex-1 overflow-y-auto px-3 py-2 flex flex-col gap-1">
                {ADMIN_NAV.filter((item) =>
                  !adminQuickJump.trim()
                    ? true
                    : item.label.toLowerCase().includes(adminQuickJump.trim().toLowerCase())
                ).map((item) => {
                  const active =
                    adminScreen === item.id ||
                    (item.id === 'titles' && adminScreen === 'add-title');
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setAdminScreen(item.id);
                        setAdminQuickJump('');
                        setAdminDrawerOpen(false);
                      }}
                      className={`min-h-[40px] px-3 py-2 rounded-md flex items-center gap-2.5 text-left font-body text-body-sm font-medium transition-colors border ${
                        active
                          ? 'bg-primary-container/20 border-primary/50 text-primary'
                          : 'border-transparent text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
                      }`}
                    >
                      <span
                        className={`material-symbols-outlined text-title-md ${
                          active ? 'text-primary' : 'text-outline'
                        }`}
                      >
                        {item.icon}
                      </span>
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </nav>

              {/* Bottom Admin Profile & Exit Card */}
              <div className="p-3 border-t border-outline-variant/80">
                <div className="rounded-md bg-surface-container-low border border-outline-variant p-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-title text-body-sm font-semibold text-on-surface truncate">
                      {auth?.displayName || auth?.email?.split('@')[0] || 'Admin'}
                    </div>
                    <div className="font-mono text-[10px] text-primary">Super Admin</div>
                  </div>
                  <button
                    type="button"
                    title="Exit Admin to Doom Clock"
                    aria-label="Exit Admin to Doom Clock"
                    onClick={() => {
                      setMode('consumer');
                      void refreshPublicData();
                    }}
                    className="w-8 h-8 rounded bg-surface-container-high border border-outline-variant text-on-surface-variant hover:text-on-surface hover:bg-surface-bright inline-flex items-center justify-center shrink-0 transition-colors"
                  >
                    <span className="material-symbols-outlined text-body-md">logout</span>
                  </button>
                </div>
              </div>
            </aside>

            {/* Admin Content Canvas */}
            <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
              {adminScreen === 'dashboard' && (
                <AdminDashboardView
                  tmdbConfigured={Boolean(auth?.serverConfig.tmdbConfigured)}
                  blobConfigured={Boolean(auth?.serverConfig.blobConfigured)}
                  onNavigateAdmin={(sec) => setAdminScreen(sec as AdminScreen)}
                  onNotify={notify}
                  onCatalogMutated={() => void refreshPublicData()}
                />
              )}
              {adminScreen === 'users' && (
                <AdminUsersView catalogTotal={titles.length} onNotify={notify} />
              )}
              {adminScreen === 'titles' && (
                <AdminTitlesView
                  initialEditSlug={adminEditSlug}
                  onOpenAddTitle={() => setAdminScreen('add-title')}
                  onPreviewTitle={(slug) => openTitleDetail(slug)}
                  onNotify={notify}
                  onCatalogMutated={() => void refreshPublicData()}
                />
              )}
              {adminScreen === 'add-title' && (
                <AdminAddTitleView
                  onNotify={notify}
                  onCreated={() => {
                    void refreshPublicData();
                    setAdminScreen('titles');
                  }}
                />
              )}
              {adminScreen === 'images' && (
                <AdminSyncVerificationView
                  tmdbConfigured={Boolean(auth?.serverConfig.tmdbConfigured)}
                  onPreviewTitle={(slug) => openTitleDetail(slug)}
                  onNotify={notify}
                  onCatalogMutated={() => void refreshPublicData()}
                />
              )}
              {adminScreen === 'analysis' && (
                <AdminAnalysisView
                  onPreviewTitle={(slug) => openTitleDetail(slug)}
                  onNotify={notify}
                />
              )}
              {adminScreen === 'jobs' && <AdminJobsView onNotify={notify} />}
              {adminScreen === 'audit' && <AdminAuditView onNotify={notify} />}
              {adminScreen === 'flags' && <AdminFlagsView auth={auth} onNotify={notify} />}
            </main>
          </div>
        )}

        {/* Full-Screen Legal View (Terms & Conditions / Privacy Policy) */}
        {legalDoc && (
          <LegalScreenView
            doc={legalDoc}
            returnLabel={consumerScreen === 'auth' ? 'Back to Sign Up' : 'Back to Settings'}
            onSwitchDoc={(next) => setLegalDoc(next)}
            onClose={() => setLegalDoc(null)}
          />
        )}
      </div>
    </ErrorBoundary>
  );
}
