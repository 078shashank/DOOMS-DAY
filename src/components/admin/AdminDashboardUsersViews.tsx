import { useEffect, useMemo, useState } from 'react';
import type {
  AdminDashboardSummary,
  AdminUserSummary,
  TitleDetailResponse,
  TitleListItem,
} from '../../../shared/types';
import {
  adminGetDashboard,
  adminGetUsers,
  adminSeed81,
  adminUpdateTitle,
  fetchTitleDetail,
  fetchTitles,
} from '../../lib/apiClient';
import { formatRuntime } from '../../lib/userPreferences';

/* ---------- 1. Admin Dashboard (Exact Figma Look & Feel) ---------- */

export function AdminDashboardView({
  tmdbConfigured,
  blobConfigured,
  onNavigateAdmin,
  onNotify,
  onCatalogMutated,
}: {
  tmdbConfigured: boolean;
  blobConfigured: boolean;
  onNavigateAdmin: (section: string) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
  onCatalogMutated: () => void;
}) {
  const [data, setData] = useState<AdminDashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [seeding, setSeeding] = useState(false);
  const [broadcastOpen, setBroadcastOpen] = useState(false);
  const [broadcastText, setBroadcastText] = useState('');

  async function load() {
    setLoading(true);
    try {
      const res = await adminGetDashboard();
      setData(res);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load dashboard metrics', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  async function handleQuickSeed() {
    setSeeding(true);
    try {
      const res = await adminSeed81();
      onNotify(
        `Synced 18-title Doomsday catalog (${res.inserted} inserted, ${res.updated ?? 0} updated, ${res.removed ?? 0} removed, ${res.total} total).`,
        'success'
      );
      onCatalogMutated();
      await load();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Seed failed', 'error');
    } finally {
      setSeeding(false);
    }
  }

  if (loading && !data) {
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4 animate-pulse">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-28 rounded-lg bg-surface-container-low border border-outline-variant" />
        ))}
      </div>
    );
  }

  const cat = data?.catalog;
  const totalTitles = cat?.total ?? 0;
  const verifiedPct = totalTitles > 0 ? Math.round(((cat?.verifiedCount ?? 0) / totalTitles) * 100) : 0;
  const analysisPct =
    totalTitles > 0 ? Math.round(((cat?.analysisPopulatedCount ?? 0) / totalTitles) * 100) : 0;
  const reviewQueueCount = (cat?.needsReviewCount ?? 0) + (cat?.unmatchedCount ?? 0);

  const lastJobTime = data?.recentReplanJobs?.[0]?.createdAt
    ? new Date(data.recentReplanJobs[0].createdAt).toLocaleString()
    : 'Ready';

  const cronRows = [
    {
      name: 'tmdb-image-sync',
      sub: tmdbConfigured
        ? `Live TMDB proxy connected • ${cat?.verifiedCount ?? 0}/${totalTitles} verified`
        : 'TMDB_API_KEY missing • manual uploads enabled',
      ok: tmdbConfigured,
      badge: tmdbConfigured ? 'OK' : 'CFG',
    },
    {
      name: 'battle-plan-replan',
      sub: `Last run ${lastJobTime} • ${data?.recentReplanJobs.length ?? 0} recorded jobs`,
      ok: true,
      badge: 'OK',
    },
    {
      name: 'storage-asset-pipeline',
      sub: blobConfigured
        ? 'Vercel Blob storage active • CDN ready'
        : 'Local upload fallback active • Firestore synced',
      ok: true,
      badge: 'OK',
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      {/* Header Row */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="font-label text-label-sm uppercase tracking-widest text-primary block">
            OPERATIONS TELEMETRY
          </span>
          <h1 className="font-headline text-headline-lg tracking-wider text-on-surface leading-tight">
            ADMIN DASHBOARD
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center px-3 py-1.5 rounded-full bg-primary-container/25 border border-primary/50 text-primary font-mono text-[11px] uppercase tracking-wider">
            CRON HEALTHY
          </span>
          <button
            type="button"
            disabled={seeding}
            onClick={() => void handleQuickSeed()}
            className="min-h-[38px] px-3.5 py-2 rounded bg-surface-container-high border border-outline-variant text-on-surface font-label text-label-sm hover:bg-surface-bright disabled:opacity-50 transition-colors"
          >
            {seeding ? 'Syncing...' : 'Sync 18 Doomsday Titles'}
          </button>
          <button
            type="button"
            onClick={() => setBroadcastOpen((v) => !v)}
            className="min-h-[38px] px-3.5 py-2 rounded bg-surface-container-high border border-outline-variant text-on-surface font-label text-label-sm hover:bg-surface-bright transition-colors"
          >
            Broadcast Alert
          </button>
        </div>
      </header>

      {/* Optional Broadcast Drawer */}
      {broadcastOpen && (
        <div className="rounded-lg bg-surface-container-low border border-primary/50 p-4 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
          <input
            type="text"
            value={broadcastText}
            onChange={(e) => setBroadcastText(e.target.value)}
            placeholder="Enter announcement banner for marathon runners..."
            className="flex-1 min-h-[40px] px-3 rounded bg-surface-container-lowest border border-outline-variant text-body-sm text-on-surface placeholder-outline focus:border-primary focus:outline-none"
          />
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                if (!broadcastText.trim()) return;
                onNotify(`Broadcast queued: "${broadcastText.trim()}"`, 'success');
                setBroadcastText('');
                setBroadcastOpen(false);
              }}
              className="min-h-[40px] px-4 rounded bg-primary text-on-primary font-label text-label-sm uppercase tracking-wider hover:brightness-110"
            >
              Send
            </button>
            <button
              type="button"
              onClick={() => setBroadcastOpen(false)}
              className="min-h-[40px] px-3 rounded bg-surface-container-high border border-outline-variant text-on-surface-variant font-label text-label-sm"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* 4-Column KPI Grid */}
      <section className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <article className="rounded-lg bg-surface-container-low border border-outline-variant p-4 flex flex-col gap-1">
          <span className="font-label text-[11px] uppercase tracking-wider text-on-surface-variant">
            TOTAL USERS
          </span>
          <div className="font-mono text-2xl xl:text-3xl font-bold tabular-nums text-on-surface mt-0.5">
            {(data?.usersCount ?? 0).toLocaleString()}
          </div>
          <span className="font-mono text-[11px] text-primary">
            Firestore accounts synced
          </span>
        </article>

        <article className="rounded-lg bg-surface-container-low border border-outline-variant p-4 flex flex-col gap-1">
          <span className="font-label text-[11px] uppercase tracking-wider text-on-surface-variant">
            CATALOG / VERIFIED
          </span>
          <div className="font-mono text-2xl xl:text-3xl font-bold tabular-nums text-on-surface mt-0.5">
            {cat?.verifiedCount ?? 0} / {totalTitles}
          </div>
          <span className="font-mono text-[11px] text-on-surface-variant">
            {verifiedPct}% verified • {formatRuntime(cat?.totalRuntimeMinutes || 0)}
          </span>
        </article>

        <article className="rounded-lg bg-surface-container-low border border-outline-variant p-4 flex flex-col gap-1">
          <span className="font-label text-[11px] uppercase tracking-wider text-on-surface-variant">
            IMAGE REVIEW QUEUE
          </span>
          <div className="font-mono text-2xl xl:text-3xl font-bold tabular-nums text-on-surface mt-0.5">
            {reviewQueueCount}
          </div>
          <span className="font-mono text-[11px] text-tertiary">
            {cat?.needsReviewCount ?? 0} review • {cat?.missingArtworkCount ?? 0} missing art
          </span>
        </article>

        <article className="rounded-lg bg-surface-container-low border border-outline-variant p-4 flex flex-col gap-1">
          <span className="font-label text-[11px] uppercase tracking-wider text-on-surface-variant">
            ANALYSIS COVERAGE
          </span>
          <div className="font-mono text-2xl xl:text-3xl font-bold tabular-nums text-tertiary mt-0.5">
            {cat?.analysisPopulatedCount ?? 0}
          </div>
          <span className="font-mono text-[11px] text-on-surface-variant">
            {analysisPct}% titles w/ lore notes
          </span>
        </article>
      </section>

      {/* Mid 2-Column Section: Cron Job Health + Verification Funnel */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        <section className="xl:col-span-7 rounded-lg bg-surface-container-low border border-outline-variant p-5 flex flex-col gap-3.5">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-title text-title-md text-on-surface">Cron Job Health</h2>
            <button
              type="button"
              onClick={() => onNavigateAdmin('jobs')}
              className="font-mono text-[11px] text-primary hover:underline"
            >
              All {cronRows.length} active
            </button>
          </div>

          <div className="flex flex-col gap-2.5">
            {cronRows.map((job) => (
              <div
                key={job.name}
                className="rounded-md bg-surface-container border border-outline-variant/60 px-3.5 py-3 flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="font-mono text-mono-sm text-on-surface truncate">{job.name}</div>
                  <div className="font-body text-[11px] text-on-surface-variant truncate mt-0.5">
                    {job.sub}
                  </div>
                </div>
                <span
                  className={`shrink-0 px-2.5 py-0.5 rounded-full font-mono text-[10px] uppercase border ${
                    job.ok
                      ? 'bg-primary-container/25 border-primary/50 text-primary'
                      : 'bg-tertiary-container/25 border-tertiary/50 text-tertiary'
                  }`}
                >
                  {job.badge}
                </span>
              </div>
            ))}
          </div>
        </section>

        <section className="xl:col-span-5 rounded-lg bg-surface-container-low border border-outline-variant p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-title text-title-md text-on-surface">Catalog Verification Funnel</h2>
            <span className="font-mono text-[11px] text-on-surface-variant">
              {totalTitles} titles
            </span>
          </div>

          {cat && cat.sagas.length > 0 ? (
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between text-body-sm">
                  <span className="text-on-surface-variant">Artwork Verified Overall</span>
                  <span className="font-mono text-mono-sm text-on-surface">{verifiedPct}%</span>
                </div>
                <div className="h-2 rounded-full bg-surface-container-highest overflow-hidden">
                  <div className="h-full bg-primary rounded-full" style={{ width: `${verifiedPct}%` }} />
                </div>
              </div>

              {cat.sagas.slice(0, 4).map((s) => {
                const pct = s.count > 0 ? Math.round((s.verified / s.count) * 100) : 0;
                return (
                  <div key={s.saga} className="flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-body-sm">
                      <span className="text-on-surface-variant truncate pr-2">
                        {s.saga} ({s.count})
                      </span>
                      <span className="font-mono text-mono-sm text-on-surface shrink-0">{pct}%</span>
                    </div>
                    <div className="h-2 rounded-full bg-surface-container-highest overflow-hidden">
                      <div className="h-full bg-primary rounded-full" style={{ width: `${pct}%` }} />
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="py-4 flex flex-col gap-3">
              <p className="font-body text-body-sm text-on-surface-variant">
                Catalog is empty. Click Seed Catalog to populate Firestore.
              </p>
              <button
                type="button"
                onClick={() => onNavigateAdmin('images')}
                className="self-start min-h-[36px] px-3.5 rounded bg-primary text-on-primary font-label text-label-sm uppercase"
              >
                Open Image Verification
              </button>
            </div>
          )}
        </section>
      </div>

      {/* Recent Audit Activity */}
      <section className="rounded-lg bg-surface-container-low border border-outline-variant overflow-hidden">
        <div className="px-5 py-3.5 border-b border-outline-variant flex items-center justify-between gap-2">
          <h2 className="font-title text-title-md text-on-surface">Recent Audit Activity</h2>
          <button
            type="button"
            onClick={() => onNavigateAdmin('audit')}
            className="font-mono text-[11px] uppercase text-primary hover:underline"
          >
            View All Logs →
          </button>
        </div>
        {data && data.recentAuditLogs.length > 0 ? (
          <div className="divide-y divide-outline-variant/50">
            {data.recentAuditLogs.slice(0, 5).map((log) => (
              <div
                key={log.id}
                className="px-5 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-body-sm"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <span className="px-2 py-0.5 rounded-full bg-primary-container/20 border border-primary/40 font-mono text-[10px] uppercase text-primary shrink-0">
                    {log.action}
                  </span>
                  <span className="text-on-surface truncate">{log.summary}</span>
                </div>
                <span className="font-mono text-[11px] text-outline shrink-0">
                  {log.actorEmail} • {log.createdAt ? new Date(log.createdAt).toLocaleString() : '—'}
                </span>
              </div>
            ))}
          </div>
        ) : (
          <div className="p-6 text-center text-body-sm text-on-surface-variant">
            No audit entries logged yet.
          </div>
        )}
      </section>
    </div>
  );
}

/* ---------- 2. Admin Users Directory (Exact Figma Look & Feel) ---------- */

export function AdminUsersView({
  catalogTotal,
  onNotify,
}: {
  catalogTotal: number;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}) {
  const [users, setUsers] = useState<AdminUserSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'completed' | 'idle'>('all');
  const [inspectedUser, setInspectedUser] = useState<AdminUserSummary | null>(null);

  async function load() {
    setLoading(true);
    try {
      const res = await adminGetUsers();
      setUsers(res.users);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load users', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void load();
  }, []);

  const denom = Math.max(1, catalogTotal);

  const counts = useMemo(() => {
    let active = 0;
    let completed = 0;
    let idle = 0;
    for (const u of users) {
      if (u.watchedCount >= denom && catalogTotal > 0) completed++;
      else if (u.watchedCount > 0 || u.watchingCount > 0) active++;
      else idle++;
    }
    return { all: users.length, active, completed, idle };
  }, [users, denom, catalogTotal]);

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    return users.filter((u) => {
      const matchesStatus =
        statusFilter === 'all'
          ? true
          : statusFilter === 'completed'
            ? u.watchedCount >= denom && catalogTotal > 0
            : statusFilter === 'active'
              ? (u.watchedCount > 0 || u.watchingCount > 0) && !(u.watchedCount >= denom && catalogTotal > 0)
              : u.watchedCount === 0 && u.watchingCount === 0;
      if (!matchesStatus) return false;
      if (!query) return true;
      return (
        u.displayName.toLowerCase().includes(query) ||
        u.email.toLowerCase().includes(query) ||
        u.role.toLowerCase().includes(query) ||
        u.uid.toLowerCase().includes(query)
      );
    });
  }, [users, q, statusFilter, denom, catalogTotal]);

  function handleExportCsv() {
    const header = ['UID', 'Email', 'Display Name', 'Role', 'Watched', 'Watching', 'Daily Budget (min)', 'Est Finish'];
    const rows = filtered.map((u) => [
      u.uid,
      `"${(u.email || '').replace(/"/g, '""')}"`,
      `"${(u.displayName || '').replace(/"/g, '""')}"`,
      u.role,
      String(u.watchedCount),
      String(u.watchingCount),
      String(u.dailyMinutesBudget || 0),
      u.estimatedFinishDate || '',
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `doom-clock-users-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    onNotify(`Exported ${filtered.length} user records to CSV.`, 'success');
  }

  return (
    <div className="flex flex-col gap-5">
      {/* Header Row */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="font-label text-label-sm uppercase tracking-widest text-primary block">
            ACCOUNT DIRECTORY
          </span>
          <h1 className="font-headline text-headline-lg tracking-wider text-on-surface leading-tight">
            USER MANAGEMENT
          </h1>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-mono text-mono-sm uppercase text-on-surface-variant">
            {users.length.toLocaleString()} ACCOUNTS
          </span>
          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[40px] px-4 py-2 rounded bg-primary text-on-primary font-label text-label-sm uppercase tracking-wider hover:brightness-110 transition-all"
          >
            EXPORT USER CSV
          </button>
        </div>
      </header>

      {/* Search + Filter Pills */}
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[240px] max-w-md">
          <span className="material-symbols-outlined text-title-md text-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none">
            search
          </span>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search by name, email, or user ID..."
            className="w-full min-h-[40px] pl-10 pr-3 rounded-md bg-surface-container-low border border-outline-variant text-body-sm text-on-surface placeholder-outline focus:border-primary focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', label: `ALL (${counts.all})` },
              { id: 'active', label: `ACTIVE (${counts.active})` },
              { id: 'completed', label: `COMPLETED (${counts.completed})` },
              { id: 'idle', label: `IDLE (${counts.idle})` },
            ] as const
          ).map((pill) => {
            const active = statusFilter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setStatusFilter(pill.id)}
                className={`min-h-[36px] px-3.5 py-1.5 rounded-full font-label text-[11px] uppercase tracking-wider transition-colors border ${
                  active
                    ? 'bg-primary text-on-primary border-primary'
                    : 'bg-surface-container-low text-on-surface-variant border-outline-variant hover:text-on-surface'
                }`}
              >
                {pill.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Inline User Inspector Banner */}
      {inspectedUser && (
        <div className="rounded-lg bg-surface-container-low border border-primary/50 p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-col gap-1">
            <span className="font-label text-[11px] uppercase tracking-widest text-primary">
              ACCOUNT INSPECTOR
            </span>
            <p className="font-title text-title-md text-on-surface">
              {inspectedUser.displayName}{' '}
              <span className="font-mono text-[11px] text-outline">({inspectedUser.uid})</span>
            </p>
            <p className="font-mono text-mono-sm text-on-surface-variant">
              Watched: {inspectedUser.watchedCount}/{catalogTotal} • Watching:{' '}
              {inspectedUser.watchingCount} • Budget:{' '}
              {inspectedUser.dailyMinutesBudget
                ? formatRuntime(inspectedUser.dailyMinutesBudget)
                : 'Default'}{' '}
              • Est. Finish: {inspectedUser.estimatedFinishDate || 'Not scheduled'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setInspectedUser(null)}
            className="min-h-[36px] px-3.5 rounded bg-surface-container-high border border-outline-variant text-on-surface font-label text-label-sm"
          >
            Close
          </button>
        </div>
      )}

      {/* Users Table */}
      <div className="rounded-lg bg-surface-container-low border border-outline-variant overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-body-sm text-on-surface-variant">
            Loading accounts...
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-body-sm text-on-surface-variant">
            No matching user profiles recorded in Firestore yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface-container-lowest/60 border-b border-outline-variant text-[11px] font-label uppercase tracking-wider text-outline">
                <tr>
                  <th className="py-3 px-4">USER</th>
                  <th className="py-3 px-4">DB ROLE</th>
                  <th className="py-3 px-4">STATUS</th>
                  <th className="py-3 px-4 font-mono">PROGRESS</th>
                  <th className="py-3 px-4 font-mono">BUDGET</th>
                  <th className="py-3 px-4 font-mono">EST. FINISH</th>
                  <th className="py-3 px-4 text-right">ACTIONS</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/50 text-body-sm">
                {filtered.map((u) => {
                  const isCompleted = u.watchedCount >= denom && catalogTotal > 0;
                  const isActive = u.watchedCount > 0 || u.watchingCount > 0;
                  return (
                    <tr key={u.uid} className="hover:bg-surface-container/60 transition-colors">
                      <td className="py-3.5 px-4">
                        <div className="font-title font-semibold text-on-surface">{u.displayName}</div>
                        <div className="font-mono text-[11px] text-outline">
                          {u.email ? `${u.email} • ${u.uid}` : u.uid}
                        </div>
                      </td>
                      <td className="py-3.5 px-4">
                        {u.role === 'admin' ? (
                          <span className="inline-flex px-2.5 py-0.5 rounded-full bg-primary-container/30 border border-primary text-primary font-mono text-[10px] uppercase tracking-wider">
                            ADMIN
                          </span>
                        ) : (
                          <span className="inline-flex px-2.5 py-0.5 rounded-full bg-surface-container-high border border-outline-variant text-on-surface-variant font-mono text-[10px] uppercase tracking-wider">
                            USER
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4">
                        {isCompleted ? (
                          <span className="inline-flex px-2.5 py-0.5 rounded-full bg-primary-container/25 border border-primary/50 text-primary font-mono text-[10px] uppercase">
                            COMPLETED
                          </span>
                        ) : isActive ? (
                          <span className="inline-flex px-2.5 py-0.5 rounded-full bg-primary-container/25 border border-primary/50 text-primary font-mono text-[10px] uppercase">
                            VERIFIED
                          </span>
                        ) : (
                          <span className="inline-flex px-2.5 py-0.5 rounded-full bg-tertiary-container/25 border border-tertiary/50 text-tertiary font-mono text-[10px] uppercase">
                            NEW / IDLE
                          </span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-on-surface tabular-nums">
                        {u.watchedCount} / {catalogTotal}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-tertiary tabular-nums">
                        {u.dailyMinutesBudget ? formatRuntime(u.dailyMinutesBudget) : 'Default'}
                      </td>
                      <td className="py-3.5 px-4 font-mono text-on-surface-variant">
                        {u.estimatedFinishDate || '—'}
                      </td>
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => setInspectedUser(u)}
                          className="min-h-[32px] px-3 py-1 rounded bg-surface-container-high border border-outline-variant text-on-surface font-label text-[11px] hover:bg-surface-bright transition-colors"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

/* ---------- 3. Admin Analysis Content Editor (Exact Figma Look & Feel) ---------- */

export function AdminAnalysisView({
  onPreviewTitle,
  onNotify,
}: {
  onPreviewTitle?: (slug: string) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
}) {
  const [titles, setTitles] = useState<TitleListItem[]>([]);
  const [selectedSlug, setSelectedSlug] = useState<string | null>(null);
  const [detail, setDetail] = useState<TitleDetailResponse | null>(null);
  const [analysisText, setAnalysisText] = useState('');
  const [postCreditsText, setPostCreditsText] = useState('');
  const [filter, setFilter] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  async function loadTitles() {
    setLoading(true);
    try {
      const res = await fetchTitles({ includeDrafts: true });
      setTitles(res.titles);
      if (!selectedSlug && res.titles[0]) {
        void selectTitle(res.titles[0].slug);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load titles', 'error');
    } finally {
      setLoading(false);
    }
  }

  async function selectTitle(slug: string) {
    setSelectedSlug(slug);
    try {
      const d = await fetchTitleDetail(slug);
      setDetail(d);
      setAnalysisText(d.manualAnalysis || '');
      setPostCreditsText(d.postCreditNotes || '');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not load title detail', 'error');
    }
  }

  useEffect(() => {
    void loadTitles();
  }, []);

  async function handleSave(e?: React.FormEvent) {
    e?.preventDefault();
    if (!detail) return;
    setSaving(true);
    try {
      const res = await adminUpdateTitle(detail.slug, {
        manualAnalysis: analysisText,
        postCreditNotes: postCreditsText,
        markManualOverride: true,
      });
      onNotify(`Published Doomsday breakdown for "${res.title.title}".`, 'success');
      await loadTitles();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save analysis', 'error');
    } finally {
      setSaving(false);
    }
  }

  const filtered = titles.filter((t) =>
    !filter.trim()
      ? true
      : t.title.toLowerCase().includes(filter.toLowerCase()) ||
        t.saga.toLowerCase().includes(filter.toLowerCase())
  );

  return (
    <div className="flex flex-col gap-5">
      {/* Header Row */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="font-label text-label-sm uppercase tracking-widest text-primary block">
            LORE &amp; SPOILER EDITORIAL
          </span>
          <h1 className="font-headline text-headline-lg tracking-wider text-on-surface leading-tight">
            ANALYSIS CONTENT
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {detail && onPreviewTitle && (
            <button
              type="button"
              onClick={() => onPreviewTitle(detail.slug)}
              className="min-h-[40px] px-3.5 py-2 rounded bg-surface-container-high border border-outline-variant text-on-surface font-label text-label-sm hover:bg-surface-bright transition-colors"
            >
              Preview as user
            </button>
          )}
          <button
            type="button"
            disabled={saving || !detail}
            onClick={() => void handleSave()}
            className="min-h-[40px] px-4 py-2 rounded bg-primary text-on-primary font-label text-label-sm uppercase tracking-wider hover:brightness-110 disabled:opacity-50 transition-all"
          >
            {saving ? 'PUBLISHING...' : 'PUBLISH CHANGES'}
          </button>
        </div>
      </header>

      {/* 2-Column Editorial Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Breakdown Queue */}
        <section className="lg:col-span-5 rounded-lg bg-surface-container-low border border-outline-variant p-4 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-title text-title-md text-on-surface">Breakdown Queue</h2>
            <span className="font-mono text-[11px] text-outline">{filtered.length} titles</span>
          </div>

          <input
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter catalog titles..."
            className="w-full min-h-[38px] px-3 rounded bg-surface-container-lowest border border-outline-variant text-body-sm text-on-surface placeholder-outline focus:border-primary focus:outline-none"
          />

          <div className="flex flex-col gap-2.5 max-h-[540px] overflow-y-auto pr-0.5">
            {loading ? (
              <div className="p-6 text-center text-body-sm text-on-surface-variant">
                Loading catalog...
              </div>
            ) : (
              filtered.map((t) => {
                const active = selectedSlug === t.slug;
                const isPublished = t.verificationStatus === 'verified' || t.dataSource === 'manual';
                return (
                  <button
                    key={t.slug}
                    type="button"
                    onClick={() => void selectTitle(t.slug)}
                    className={`w-full text-left rounded-md p-3 border transition-colors ${
                      active
                        ? 'bg-surface-container border-primary/60'
                        : 'bg-surface-container-lowest/60 border-outline-variant hover:bg-surface-container'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-title text-body-sm font-semibold text-on-surface truncate">
                        #{String(t.order).padStart(2, '0')} {t.title}
                      </span>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-full font-mono text-[10px] uppercase border ${
                          isPublished
                            ? 'bg-primary-container/25 border-primary/50 text-primary'
                            : 'bg-tertiary-container/25 border-tertiary/50 text-tertiary'
                        }`}
                      >
                        {isPublished ? 'PUBLISHED' : 'IN REVIEW'}
                      </span>
                    </div>
                    <p className="font-body text-[11px] text-on-surface-variant truncate mt-1">
                      {t.saga} • Spoiler mask enabled
                    </p>
                  </button>
                );
              })
            )}
          </div>
        </section>

        {/* Right: Active Breakdown Editor */}
        <section className="lg:col-span-7 rounded-lg bg-surface-container-low border border-outline-variant p-5">
          {detail ? (
            <form onSubmit={handleSave} className="flex flex-col gap-4">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-outline-variant/80">
                <h2 className="font-title text-title-md text-on-surface">
                  #{String(detail.order).padStart(2, '0')} {detail.title} Breakdown
                </h2>
                <span className="px-2.5 py-0.5 rounded-full bg-primary-container/25 border border-primary/50 text-primary font-mono text-[10px] uppercase">
                  SPOILER MASK ON
                </span>
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-[11px] uppercase tracking-wider text-on-surface-variant">
                  WHY IT MATTERS FOR DOOMSDAY
                </span>
                <textarea
                  rows={6}
                  value={analysisText}
                  onChange={(e) => setAnalysisText(e.target.value)}
                  placeholder="Write spoiler-masked Doomsday lore links, character arcs, and multiversal stakes..."
                  className="w-full p-3.5 rounded-md bg-surface-container-lowest border border-outline-variant text-body-md text-on-surface placeholder-outline focus:border-primary focus:outline-none leading-relaxed"
                />
              </label>

              <label className="flex flex-col gap-1.5">
                <span className="font-label text-[11px] uppercase tracking-wider text-on-surface-variant">
                  POST-CREDITS &amp; EASTER EGGS
                </span>
                <textarea
                  rows={4}
                  value={postCreditsText}
                  onChange={(e) => setPostCreditsText(e.target.value)}
                  placeholder="Mid-credit and end-credit stinger notes..."
                  className="w-full p-3.5 rounded-md bg-surface-container-lowest border border-outline-variant text-body-md text-on-surface placeholder-outline focus:border-primary focus:outline-none leading-relaxed"
                />
              </label>

              <div className="flex items-center justify-between gap-2 pt-1">
                <span className="font-mono text-[11px] text-outline">
                  Protected from TMDB auto-sync
                </span>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[40px] px-4 py-2 rounded bg-primary text-on-primary font-label text-label-sm uppercase tracking-wider hover:brightness-110 disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Breakdown'}
                </button>
              </div>
            </form>
          ) : (
            <div className="p-8 text-center text-body-sm text-on-surface-variant">
              Select a title from the Breakdown Queue to edit its Doomsday Analysis &amp; Post-Credit notes.
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
