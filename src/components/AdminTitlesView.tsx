import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Lock,
  Search,
  Trash2,
  Unlock,
  X,
} from 'lucide-react';
import type {
  ResyncDiffResponse,
  TitleDetailResponse,
  TitleListItem,
  TmdbSearchCandidate,
} from '../../shared/types';
import {
  adminApplyResync,
  adminBulkDeleteTitles,
  adminChangeMatch,
  adminDeleteTitle,
  adminGetResyncDiff,
  adminReorderTitles,
  adminSearchTmdb,
  adminUpdateTitle,
  fetchTitleDetail,
  fetchTitles,
} from '../lib/apiClient';
import { formatRuntime } from '../lib/userPreferences';
import { MediaImage } from './MediaImage';

interface AdminTitlesViewProps {
  initialEditSlug?: string | null;
  onOpenAddTitle: () => void;
  onPreviewTitle?: (slug: string) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
  onCatalogMutated?: () => void;
}

export function AdminTitlesView({
  initialEditSlug,
  onOpenAddTitle,
  onPreviewTitle,
  onNotify,
  onCatalogMutated,
}: AdminTitlesViewProps) {
  const [titles, setTitles] = useState<TitleListItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [filterQ, setFilterQ] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | 'movie' | 'series' | 'special'>('all');
  const [busySlug, setBusySlug] = useState<string | null>(null);
  const [confirmDeleteSlug, setConfirmDeleteSlug] = useState<string | null>(null);
  const [selectedSlugs, setSelectedSlugs] = useState<Set<string>>(new Set());
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [confirmBulkMode, setConfirmBulkMode] = useState<'selected' | 'all' | null>(null);

  // Edit / Re-sync / Change Match panel state
  const [editingDetail, setEditingDetail] = useState<TitleDetailResponse | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editSaga, setEditSaga] = useState('');
  const [editRuntime, setEditRuntime] = useState(0);
  const [editOttUrl, setEditOttUrl] = useState('');
  const [editPostCredits, setEditPostCredits] = useState('');
  const [editAnalysis, setEditAnalysis] = useState('');
  const [resyncDiff, setResyncDiff] = useState<ResyncDiffResponse | null>(null);
  const [selectedDiffFields, setSelectedDiffFields] = useState<Set<string>>(new Set());
  const [diffLoading, setDiffLoading] = useState(false);

  // Change match search inside drawer
  const [changeQuery, setChangeQuery] = useState('');
  const [changeCandidates, setChangeCandidates] = useState<TmdbSearchCandidate[]>([]);
  const [searchingMatch, setSearchingMatch] = useState(false);

  async function loadCatalog() {
    setLoading(true);
    try {
      const res = await fetchTitles({ includeDrafts: true });
      setTitles(Array.isArray(res?.titles) ? res.titles : []);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load catalog', 'error');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadCatalog();
  }, []);

  useEffect(() => {
    if (initialEditSlug) {
      void openEditor(initialEditSlug);
    }
  }, [initialEditSlug]);

  async function openEditor(slug: string) {
    setBusySlug(slug);
    setResyncDiff(null);
    setChangeCandidates([]);
    try {
      const detail = await fetchTitleDetail(slug);
      setEditingDetail(detail);
      setEditTitle(detail.title);
      setEditSaga(detail.saga);
      setEditRuntime(detail.runtimeMinutes);
      setEditOttUrl(detail.ottUrl);
      setEditPostCredits(detail.postCreditNotes);
      setEditAnalysis(detail.manualAnalysis);
      setChangeQuery(detail.title.replace(/\s*\(Season\s+\d+\)\s*$/i, ''));
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not load title details', 'error');
    } finally {
      setBusySlug(null);
    }
  }

  async function handleSaveEdits(e: React.FormEvent) {
    e.preventDefault();
    if (!editingDetail) return;
    setBusySlug(editingDetail.slug);
    try {
      const res = await adminUpdateTitle(editingDetail.slug, {
        title: editTitle,
        saga: editSaga,
        runtimeMinutes: editRuntime,
        ottUrl: editOttUrl,
        postCreditNotes: editPostCredits,
        manualAnalysis: editAnalysis,
        markManualOverride: true,
      });
      onNotify(`Saved "${res.title.title}". Edited fields protected from TMDB re-sync.`, 'success');
      onCatalogMutated?.();
      await loadCatalog();
      await openEditor(editingDetail.slug);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to update title', 'error');
    } finally {
      setBusySlug(null);
    }
  }

  async function handleToggleLock(item: TitleListItem) {
    setBusySlug(item.slug);
    try {
      await adminUpdateTitle(item.slug, {
        locked: !item.locked,
        markManualOverride: false,
      });
      onNotify(
        `${item.title} ${!item.locked ? 'locked against auto-sync' : 'unlocked'}.`,
        'success'
      );
      onCatalogMutated?.();
      await loadCatalog();
      if (editingDetail?.slug === item.slug) {
        await openEditor(item.slug);
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to toggle lock', 'error');
    } finally {
      setBusySlug(null);
    }
  }

  async function handleMove(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= titles.length) return;
    const reordered = titles.slice();
    const [moved] = reordered.splice(index, 1);
    reordered.splice(target, 0, moved);
    setBusySlug(moved.slug);
    try {
      await adminReorderTitles(reordered.map((t) => t.slug));
      onNotify(`Moved "${moved.title}" to position #${target + 1}.`, 'success');
      onCatalogMutated?.();
      await loadCatalog();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to reorder titles', 'error');
    } finally {
      setBusySlug(null);
    }
  }

  async function handleConfirmDelete(slug: string) {
    setBusySlug(slug);
    try {
      const res = await adminDeleteTitle(slug);
      onNotify(`Deleted ${res.deletedSlug} and re-sequenced ${res.resequencedCount} titles.`, 'success');
      setConfirmDeleteSlug(null);
      setSelectedSlugs((prev) => {
        const next = new Set(prev);
        next.delete(slug);
        return next;
      });
      if (editingDetail?.slug === slug) setEditingDetail(null);
      onCatalogMutated?.();
      await loadCatalog();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to delete title', 'error');
    } finally {
      setBusySlug(null);
    }
  }

  async function handleBulkDelete(deleteAll: boolean) {
    setBulkDeleting(true);
    try {
      const slugsToDelete = deleteAll ? [] : Array.from(selectedSlugs);
      const res = await adminBulkDeleteTitles({ deleteAll, slugs: slugsToDelete });
      onNotify(
        deleteAll
          ? `Deleted all ${res.deletedCount} titles from the catalog.`
          : `Deleted ${res.deletedCount} selected titles (${res.remainingCount} remaining).`,
        'success'
      );
      setConfirmBulkMode(null);
      setSelectedSlugs(new Set());
      if (deleteAll || (editingDetail && slugsToDelete.includes(editingDetail.slug))) {
        setEditingDetail(null);
      }
      onCatalogMutated?.();
      await loadCatalog();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Bulk delete failed', 'error');
    } finally {
      setBulkDeleting(false);
    }
  }

  async function handlePreviewResyncDiff() {
    if (!editingDetail) return;
    setDiffLoading(true);
    try {
      const diff = await adminGetResyncDiff(editingDetail.slug);
      setResyncDiff(diff);
      setSelectedDiffFields(
        new Set(diff.diffs.filter((d) => d.willApplyByDefault).map((d) => d.field))
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not fetch TMDB diff', 'error');
    } finally {
      setDiffLoading(false);
    }
  }

  async function handleApplyResync() {
    if (!editingDetail || !resyncDiff) return;
    setDiffLoading(true);
    try {
      const applyFields = Array.from(selectedDiffFields);
      const overrideManualFields = applyFields.filter((f) =>
        editingDetail.manualOverrides.includes(f)
      );
      const res = await adminApplyResync(editingDetail.slug, {
        applyFields,
        overrideManualFields,
      });
      onNotify(
        `Applied ${res.appliedFields.length} TMDB fields (${res.skippedManualFields.length} manual fields preserved).`,
        'success'
      );
      setResyncDiff(null);
      onCatalogMutated?.();
      await loadCatalog();
      await openEditor(editingDetail.slug);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to apply TMDB re-sync', 'error');
    } finally {
      setDiffLoading(false);
    }
  }

  async function handleSearchNewMatch() {
    if (!changeQuery.trim()) return;
    setSearchingMatch(true);
    try {
      const res = await adminSearchTmdb({ q: changeQuery, type: 'all' });
      setChangeCandidates(Array.isArray(res?.candidates) ? res.candidates : []);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'TMDB search failed', 'error');
    } finally {
      setSearchingMatch(false);
    }
  }

  async function handleSelectNewMatch(c: TmdbSearchCandidate) {
    if (!editingDetail) return;
    setBusySlug(editingDetail.slug);
    try {
      const res = await adminChangeMatch(editingDetail.slug, {
        tmdbId: c.tmdbId,
        mediaType: c.mediaType,
        seasonNumber: c.mediaType === 'tv' ? editingDetail.seasonNumber ?? 1 : null,
        overwriteManualFields: false,
      });
      onNotify(`Re-linked to TMDB ${c.mediaType}:${c.tmdbId} (${res.title.title}).`, 'success');
      setChangeCandidates([]);
      onCatalogMutated?.();
      await loadCatalog();
      await openEditor(editingDetail.slug);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to change TMDB match', 'error');
    } finally {
      setBusySlug(null);
    }
  }

  const safeTitles = Array.isArray(titles) ? titles : [];

  const counts = useMemo(() => {
    const films = safeTitles.filter((t) => t.type === 'movie').length;
    const series = safeTitles.filter((t) => t.type === 'series').length;
    const specials = safeTitles.filter((t) => t.type === 'one-shot' || t.type === 'special').length;
    const totalMinutes = safeTitles.reduce((acc, t) => acc + (t.runtimeMinutes || 0), 0);
    return {
      all: safeTitles.length,
      films,
      series,
      specials,
      totalHours: (totalMinutes / 60).toFixed(1),
    };
  }, [safeTitles]);

  const visibleTitles = useMemo(() => {
    const q = filterQ.trim().toLowerCase();
    return safeTitles.filter((t) => {
      const matchesType =
        typeFilter === 'all'
          ? true
          : typeFilter === 'special'
            ? t.type === 'one-shot' || t.type === 'special'
            : t.type === typeFilter;
      if (!matchesType) return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.slug.toLowerCase().includes(q) ||
        t.saga.toLowerCase().includes(q)
      );
    });
  }, [safeTitles, filterQ, typeFilter]);

  return (
    <div className="flex flex-col gap-5">
      {/* Header Row (Exact Figma Match) */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="font-label text-label-sm uppercase tracking-widest text-primary block">
            CANONICAL MCU ORDER
          </span>
          <h1 className="font-headline text-headline-lg tracking-wider text-on-surface leading-tight">
            TITLES &amp; TIMELINE
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center px-3 py-1.5 rounded-full bg-primary-container/25 border border-primary/50 text-primary font-mono text-[11px] uppercase tracking-wider">
            {safeTitles.length} TITLES SEQUENCED (NO GAPS)
          </span>
          {safeTitles.length > 0 &&
            (confirmBulkMode === 'all' ? (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={bulkDeleting}
                  onClick={() => void handleBulkDelete(true)}
                  className="min-h-[40px] px-3.5 py-2 rounded bg-error text-on-error font-label text-label-sm uppercase tracking-wider disabled:opacity-50"
                >
                  {bulkDeleting ? 'Deleting...' : `Confirm Delete All (${safeTitles.length})`}
                </button>
                <button
                  type="button"
                  disabled={bulkDeleting}
                  onClick={() => setConfirmBulkMode(null)}
                  className="min-h-[40px] px-3 py-2 rounded bg-surface-container-high border border-outline-variant text-on-surface font-label text-label-sm uppercase"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={bulkDeleting}
                onClick={() => setConfirmBulkMode('all')}
                className="min-h-[40px] px-3.5 py-2 rounded bg-error-container/35 border border-error/60 text-error font-label text-label-sm uppercase tracking-wider inline-flex items-center gap-1.5 hover:bg-error-container/60 transition-colors disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete All
              </button>
            ))}
          <button
            type="button"
            onClick={onOpenAddTitle}
            className="min-h-[40px] px-4 py-2 rounded bg-primary text-on-primary font-label text-label-sm uppercase tracking-wider hover:brightness-110 transition-all"
          >
            ADD TITLE
          </button>
        </div>
      </header>

      {selectedSlugs.size > 0 && (
        <div className="rounded-lg bg-error-container/25 border border-error/50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <span className="font-mono text-xs text-on-surface">
            {selectedSlugs.size} title{selectedSlugs.size === 1 ? '' : 's'} selected
          </span>
          <div className="flex items-center gap-2">
            {confirmBulkMode === 'selected' ? (
              <>
                <button
                  type="button"
                  disabled={bulkDeleting}
                  onClick={() => void handleBulkDelete(false)}
                  className="min-h-[34px] px-3 py-1 rounded bg-error text-on-error font-label text-[11px] uppercase tracking-wider disabled:opacity-50"
                >
                  {bulkDeleting ? 'Deleting...' : `Confirm Delete (${selectedSlugs.size})`}
                </button>
                <button
                  type="button"
                  disabled={bulkDeleting}
                  onClick={() => setConfirmBulkMode(null)}
                  className="min-h-[34px] px-3 py-1 rounded bg-surface-container-high border border-outline-variant text-on-surface font-label text-[11px] uppercase"
                >
                  Cancel
                </button>
              </>
            ) : (
              <button
                type="button"
                disabled={bulkDeleting}
                onClick={() => setConfirmBulkMode('selected')}
                className="min-h-[34px] px-3 py-1 rounded bg-error text-on-error font-label text-[11px] uppercase tracking-wider inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                <Trash2 className="w-3.5 h-3.5" />
                Delete Selected ({selectedSlugs.size})
              </button>
            )}
            <button
              type="button"
              disabled={bulkDeleting}
              onClick={() => {
                setSelectedSlugs(new Set());
                setConfirmBulkMode(null);
              }}
              className="min-h-[34px] px-3 py-1 rounded bg-surface-container-high border border-outline-variant text-on-surface-variant hover:text-on-surface font-label text-[11px] uppercase"
            >
              Clear
            </button>
          </div>
        </div>
      )}

      {/* Filter Pills + Search + Total Runtime Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {(
            [
              { id: 'all', label: `ALL (${counts.all})` },
              { id: 'movie', label: `FILMS (${counts.films})` },
              { id: 'series', label: `SERIES (${counts.series})` },
              { id: 'special', label: `SPECIALS (${counts.specials})` },
            ] as const
          ).map((pill) => {
            const active = typeFilter === pill.id;
            return (
              <button
                key={pill.id}
                type="button"
                onClick={() => setTypeFilter(pill.id)}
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

          <div className="relative min-w-[200px] sm:w-56">
            <Search className="w-3.5 h-3.5 text-outline absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={filterQ}
              onChange={(e) => setFilterQ(e.target.value)}
              placeholder="Filter catalog..."
              className="w-full min-h-[36px] pl-8 pr-3 py-1.5 text-body-sm bg-surface-container-low text-on-surface placeholder-outline border border-outline-variant rounded-full focus:border-primary focus:outline-none"
            />
          </div>
        </div>

        <span className="font-mono text-mono-sm text-on-surface-variant">
          Total Runtime: {counts.totalHours}h
        </span>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div
          className={`${
            editingDetail ? 'lg:col-span-7' : 'lg:col-span-12'
          } bg-surface-container-low border border-outline-variant rounded-lg overflow-hidden`}
        >
          {loading ? (
            <div className="p-8 text-center text-body-sm text-on-surface-variant">Loading catalog...</div>
          ) : visibleTitles.length === 0 ? (
            <div className="p-10 text-center text-body-sm text-on-surface-variant">
              No titles found. Use ADD TITLE or Image Verification to seed the catalog.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-[680px] overflow-y-auto">
              <table className="w-full text-left border-collapse">
                <thead className="sticky top-0 z-10 bg-surface-container-lowest/90 backdrop-blur-sm border-b border-outline-variant text-[11px] font-label uppercase tracking-wider text-outline">
                  <tr>
                    <th className="py-3 pl-4 pr-2 w-10">
                      <input
                        type="checkbox"
                        aria-label="Select all visible titles"
                        checked={
                          visibleTitles.length > 0 &&
                          visibleTitles.every((t) => selectedSlugs.has(t.slug))
                        }
                        onChange={(e) => {
                          if (e.target.checked) {
                            setSelectedSlugs(new Set(visibleTitles.map((t) => t.slug)));
                          } else {
                            setSelectedSlugs(new Set());
                            setConfirmBulkMode(null);
                          }
                        }}
                        className="accent-primary cursor-pointer"
                      />
                    </th>
                    <th className="py-3 px-4 font-mono w-16">ORDER</th>
                    <th className="py-3 px-4">TITLE</th>
                    <th className="py-3 px-4">DATA SOURCE</th>
                    <th className="py-3 px-4 font-mono">RUNTIME</th>
                    <th className="py-3 px-4">OTT</th>
                    <th className="py-3 px-4 text-right">ACTIONS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-outline-variant/50 text-body-sm">
                  {visibleTitles.map((item) => {
                    const realIdx = safeTitles.findIndex((t) => t.slug === item.slug);
                    const isTmdb = item.dataSource === 'tmdb' || Boolean(item.tmdbId);
                    const hasOtt = Boolean(item.ottUrl);
                    const isSelected = selectedSlugs.has(item.slug);
                    return (
                      <tr
                        key={item.slug}
                        className={
                          editingDetail?.slug === item.slug
                            ? 'bg-primary/10'
                            : isSelected
                              ? 'bg-error-container/15'
                              : 'hover:bg-surface-container/60 transition-colors'
                        }
                      >
                        <td className="py-3.5 pl-4 pr-2">
                          <input
                            type="checkbox"
                            aria-label={`Select ${item.title}`}
                            checked={isSelected}
                            onChange={(e) => {
                              setSelectedSlugs((prev) => {
                                const next = new Set(prev);
                                if (e.target.checked) next.add(item.slug);
                                else next.delete(item.slug);
                                return next;
                              });
                              setConfirmBulkMode(null);
                            }}
                            className="accent-primary cursor-pointer"
                          />
                        </td>
                        <td className="py-3.5 px-4 font-mono text-primary tabular-nums font-semibold">
                          #{String(item.order).padStart(2, '0')}
                        </td>
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3">
                            <MediaImage
                              pathOrUrl={item.images.posterPath}
                              size="w342"
                              alt={item.title}
                              theme={item.theme}
                              className="w-7 h-10 rounded-sm shrink-0 border border-outline-variant"
                            />
                            <div className="min-w-0">
                              <button
                                type="button"
                                onClick={() => void openEditor(item.slug)}
                                className="font-title font-semibold text-on-surface hover:text-primary text-left truncate block max-w-[230px]"
                              >
                                {item.title}
                              </button>
                              <div className="text-on-surface-variant text-[11px] truncate">
                                {item.saga} • {item.type === 'movie' ? 'Film' : item.type === 'series' ? `Series${item.episodeCount ? ` (${item.episodeCount} ep)` : ''}` : 'Special'}
                              </div>
                            </div>
                          </div>
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full font-mono text-[10px] uppercase border ${
                              isTmdb
                                ? 'bg-primary-container/25 border-primary/50 text-primary'
                                : 'bg-tertiary-container/25 border-tertiary/50 text-tertiary'
                            }`}
                          >
                            {isTmdb ? 'TMDB' : 'MANUAL'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 font-mono text-on-surface tabular-nums whitespace-nowrap">
                          {formatRuntime(item.runtimeMinutes)}
                        </td>
                        <td className="py-3.5 px-4">
                          <span
                            className={`inline-flex px-2.5 py-0.5 rounded-full font-mono text-[10px] uppercase border whitespace-nowrap ${
                              hasOtt
                                ? 'bg-primary-container/25 border-primary/50 text-primary'
                                : 'bg-tertiary-container/25 border-tertiary/50 text-tertiary'
                            }`}
                          >
                            {hasOtt ? 'DISNEY+ OK' : 'UNASSIGNED'}
                          </span>
                        </td>
                        <td className="py-3.5 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            <button
                              type="button"
                              disabled={busySlug === item.slug || realIdx <= 0}
                              onClick={() => void handleMove(realIdx, -1)}
                              title="Move up"
                              className="p-1.5 text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high rounded disabled:opacity-30"
                            >
                              <ArrowUp className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busySlug === item.slug || realIdx >= safeTitles.length - 1}
                              onClick={() => void handleMove(realIdx, 1)}
                              title="Move down"
                              className="p-1.5 text-on-surface-variant hover:text-on-surface hover:bg-surface-container-high rounded disabled:opacity-30"
                            >
                              <ArrowDown className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              disabled={busySlug === item.slug}
                              onClick={() => void handleToggleLock(item)}
                              title={item.locked ? 'Unlock auto-sync' : 'Lock against auto-sync'}
                              className={`p-1.5 rounded hover:bg-surface-container-high ${
                                item.locked ? 'text-tertiary' : 'text-outline'
                              }`}
                            >
                              {item.locked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
                            </button>
                            {onPreviewTitle && (
                              <button
                                type="button"
                                onClick={() => onPreviewTitle(item.slug)}
                                className="px-2.5 py-1 text-[11px] font-label text-on-surface bg-surface-container-high border border-outline-variant rounded hover:bg-surface-bright whitespace-nowrap"
                              >
                                Preview as user
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void openEditor(item.slug)}
                              className="px-2.5 py-1 text-[11px] font-label text-on-surface bg-surface-container-high border border-outline-variant rounded hover:bg-surface-bright"
                            >
                              Edit
                            </button>
                            {confirmDeleteSlug === item.slug ? (
                              <button
                                type="button"
                                disabled={busySlug === item.slug}
                                onClick={() => void handleConfirmDelete(item.slug)}
                                className="px-2.5 py-1 text-[11px] font-label uppercase text-on-error bg-error rounded"
                              >
                                Confirm
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteSlug(item.slug)}
                                title="Delete title"
                                className="p-1.5 text-outline hover:text-error hover:bg-error-container/30 rounded"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        {editingDetail && (
          <div className="lg:col-span-5 bg-surface-container-low border border-outline-variant rounded-lg p-5 space-y-5">
            <div className="flex items-start justify-between gap-3 border-b border-outline-variant pb-3">
              <div>
                <h2 className="font-headline text-2xl text-on-surface leading-tight">
                  {editingDetail.title}
                </h2>
                <div className="text-xs text-primary font-mono">
                  #{String(editingDetail.order).padStart(2, '0')} · {editingDetail.slug} ·{' '}
                  {editingDetail.locked ? 'LOCKED' : 'UNLOCKED'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEditingDetail(null)}
                className="p-1.5 rounded bg-surface-container-high text-on-surface-variant hover:text-on-surface"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdits} className="space-y-3 text-xs">
              <div>
                <label className="block font-label uppercase text-on-surface-variant mb-1">Title</label>
                <input
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full min-h-[38px] px-3 py-1.5 bg-surface-container-lowest text-on-surface border border-outline-variant rounded"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-label uppercase text-on-surface-variant mb-1">Saga</label>
                  <input
                    value={editSaga}
                    onChange={(e) => setEditSaga(e.target.value)}
                    className="w-full min-h-[38px] px-3 py-1.5 bg-surface-container-lowest text-on-surface border border-outline-variant rounded"
                  />
                </div>
                <div>
                  <label className="block font-label uppercase text-on-surface-variant mb-1">Runtime (min)</label>
                  <input
                    type="number"
                    value={editRuntime}
                    onChange={(e) => setEditRuntime(Number(e.target.value))}
                    className="w-full min-h-[38px] px-3 py-1.5 bg-surface-container-lowest text-on-surface border border-outline-variant rounded font-mono"
                  />
                </div>
              </div>
              <div>
                <label className="block font-label uppercase text-on-surface-variant mb-1">
                  OTT URL (HTTPS allowlisted)
                </label>
                <input
                  value={editOttUrl}
                  onChange={(e) => setEditOttUrl(e.target.value)}
                  className="w-full min-h-[38px] px-3 py-1.5 bg-surface-container-lowest text-on-surface border border-outline-variant rounded font-mono"
                />
              </div>
              <div>
                <label className="block font-label uppercase text-on-surface-variant mb-1">Post-Credit Notes</label>
                <textarea
                  rows={2}
                  value={editPostCredits}
                  onChange={(e) => setEditPostCredits(e.target.value)}
                  className="w-full px-3 py-1.5 bg-surface-container-lowest text-on-surface border border-outline-variant rounded"
                />
              </div>
              <div>
                <label className="block font-label uppercase text-on-surface-variant mb-1">Manual Analysis</label>
                <textarea
                  rows={2}
                  value={editAnalysis}
                  onChange={(e) => setEditAnalysis(e.target.value)}
                  className="w-full px-3 py-1.5 bg-surface-container-lowest text-on-surface border border-outline-variant rounded"
                />
              </div>

              {(editingDetail.manualOverrides || []).length > 0 && (
                <div className="text-tertiary font-mono text-[11px]">
                  Protected manual edits: {(editingDetail.manualOverrides || []).join(', ')}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="submit"
                  disabled={busySlug === editingDetail.slug}
                  className="min-h-[40px] px-4 py-2 font-label font-semibold uppercase text-on-primary bg-primary rounded hover:brightness-110"
                >
                  Save Changes
                </button>
                <button
                  type="button"
                  disabled={!editingDetail.tmdbId || diffLoading}
                  onClick={() => void handlePreviewResyncDiff()}
                  className="min-h-[40px] px-3 py-2 font-label font-semibold uppercase text-on-surface bg-surface-container-high border border-outline-variant rounded hover:bg-surface-bright disabled:opacity-40"
                >
                  {diffLoading ? 'Fetching diff...' : 'Re-sync from TMDB'}
                </button>
              </div>
            </form>

            {resyncDiff && (
              <div className="border-t border-outline-variant pt-4 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-label uppercase font-semibold text-on-surface">
                    TMDB Re-Sync Diff ({resyncDiff.diffs.length} changed)
                  </div>
                  {resyncDiff.locked && (
                    <span className="text-xs text-tertiary font-semibold">Locked — unlock to apply</span>
                  )}
                </div>

                {resyncDiff.diffs.length === 0 ? (
                  <p className="text-xs text-primary">All fields are already up to date with TMDB.</p>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {resyncDiff.diffs.map((d) => (
                      <label
                        key={d.field}
                        className="flex items-start gap-2 p-2.5 bg-surface-container border border-outline-variant rounded text-xs cursor-pointer"
                      >
                        <input
                          type="checkbox"
                          checked={selectedDiffFields.has(d.field)}
                          onChange={(e) => {
                            const next = new Set(selectedDiffFields);
                            if (e.target.checked) next.add(d.field);
                            else next.delete(d.field);
                            setSelectedDiffFields(next);
                          }}
                          className="mt-0.5 accent-primary"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="font-mono font-semibold text-on-surface">
                            {d.field}{' '}
                            {d.isManualOverride && (
                              <span className="text-tertiary">(manually edited — skipped by default)</span>
                            )}
                          </div>
                          <div className="text-outline truncate">
                            Current: {JSON.stringify(d.currentValue ?? null).slice(0, 80)}
                          </div>
                          <div className="text-primary truncate">
                            TMDB: {JSON.stringify(d.incomingValue ?? null).slice(0, 80)}
                          </div>
                        </div>
                      </label>
                    ))}
                  </div>
                )}

                {resyncDiff.diffs.length > 0 && (
                  <button
                    type="button"
                    disabled={resyncDiff.locked || diffLoading || selectedDiffFields.size === 0}
                    onClick={() => void handleApplyResync()}
                    className="min-h-[38px] px-3.5 py-1.5 text-xs font-label font-semibold uppercase text-on-primary bg-primary rounded disabled:opacity-40"
                  >
                    Apply {selectedDiffFields.size} Selected Fields
                  </button>
                )}
              </div>
            )}

            <div className="border-t border-outline-variant pt-4 space-y-2">
              <div className="text-xs font-label uppercase font-semibold text-on-surface">
                Change TMDB Match
              </div>
              <div className="flex gap-2">
                <input
                  value={changeQuery}
                  onChange={(e) => setChangeQuery(e.target.value)}
                  placeholder="Search TMDB movie or TV..."
                  className="flex-1 min-h-[38px] px-2.5 py-1.5 text-xs bg-surface-container-lowest text-on-surface border border-outline-variant rounded"
                />
                <button
                  type="button"
                  disabled={searchingMatch}
                  onClick={() => void handleSearchNewMatch()}
                  className="px-3 py-1.5 text-xs font-label font-semibold uppercase text-on-surface bg-surface-container-high border border-outline-variant rounded hover:bg-surface-bright"
                >
                  {searchingMatch ? 'Searching...' : 'Search'}
                </button>
              </div>
              {changeCandidates.length > 0 && (
                <div className="space-y-1.5 max-h-44 overflow-y-auto pt-1">
                  {changeCandidates.map((c) => (
                    <div
                      key={`${c.mediaType}-${c.tmdbId}`}
                      className="flex items-center justify-between gap-2 p-2 bg-surface-container border border-outline-variant rounded text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-on-surface truncate">{c.title}</div>
                        <div className="text-outline font-mono">
                          {c.mediaType} · {c.year || '—'} · #{c.tmdbId}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleSelectNewMatch(c)}
                        className="px-2.5 py-1 font-label font-semibold uppercase text-on-primary bg-primary rounded shrink-0"
                      >
                        Link
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
