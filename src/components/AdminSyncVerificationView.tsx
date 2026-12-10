import { useEffect, useState } from 'react';
import { Search, Upload } from 'lucide-react';
import type {
  BulkSyncReport,
  ImageSlot,
  TitleListItem,
  TmdbSearchCandidate,
} from '../../shared/types';
import {
  adminBulkSync,
  adminGetImageVerification,
  adminResolveVerification,
  adminSearchTmdb,
  adminSeed81,
  adminUploadImage,
  fetchTitles,
} from '../lib/apiClient';
import { MediaImage } from './MediaImage';

interface AdminSyncVerificationViewProps {
  tmdbConfigured: boolean;
  onPreviewTitle?: (slug: string) => void;
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
  onCatalogMutated?: () => void;
}

export function AdminSyncVerificationView({
  tmdbConfigured,
  onPreviewTitle,
  onNotify,
  onCatalogMutated,
}: AdminSyncVerificationViewProps) {
  const [seeding, setSeeding] = useState(false);
  const [bulkSyncing, setBulkSyncing] = useState(false);
  const [batchLimit, setBatchLimit] = useState(18);
  const [lastReport, setLastReport] = useState<BulkSyncReport | null>(null);

  const [loadingQueue, setLoadingQueue] = useState(false);
  const [viewMode, setViewMode] = useState<'all' | 'queue'>('all');
  const [summary, setSummary] = useState({
    totalCatalog: 0,
    verifiedCount: 0,
    needsReviewCount: 0,
    unmatchedCount: 0,
    missingArtworkCount: 0,
  });
  const [queueItems, setQueueItems] = useState<TitleListItem[]>([]);
  const [allItems, setAllItems] = useState<TitleListItem[]>([]);

  const [activeSlug, setActiveSlug] = useState<string | null>(null);
  const [searchQ, setSearchQ] = useState('');
  const [candidates, setCandidates] = useState<TmdbSearchCandidate[]>([]);
  const [searching, setSearching] = useState(false);
  const [linkingKey, setLinkingKey] = useState<string | null>(null);
  const [approvingSlug, setApprovingSlug] = useState<string | null>(null);
  const [uploadingSlot, setUploadingSlot] = useState<ImageSlot | null>(null);

  async function loadQueue() {
    setLoadingQueue(true);
    try {
      const [verRes, allRes] = await Promise.all([
        adminGetImageVerification(),
        fetchTitles({ includeDrafts: true }),
      ]);
      setSummary(verRes.summary);
      setQueueItems(verRes.items);
      setAllItems(allRes.titles);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load verification queue', 'error');
    } finally {
      setLoadingQueue(false);
    }
  }

  useEffect(() => {
    void loadQueue();
  }, []);

  async function handleSeed81() {
    setSeeding(true);
    try {
      const res = await adminSeed81();
      onNotify(
        `Synced 18-title Doomsday catalog (${res.inserted} inserted, ${res.updated ?? 0} updated, ${res.removed ?? 0} removed, ${res.total} total).`,
        'success'
      );
      onCatalogMutated?.();
      await loadQueue();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Seed failed', 'error');
    } finally {
      setSeeding(false);
    }
  }

  async function handleBulkSync() {
    setBulkSyncing(true);
    try {
      const res = await adminBulkSync({ limit: batchLimit, onlyUnmatched: true });
      setLastReport(res.report);
      onNotify(
        `Bulk sync processed ${res.report.processed}: ${res.report.syncedHighConfidence} verified, ${res.report.flaggedForReview} flagged, ${res.report.unmatched} unmatched.`,
        'success'
      );
      onCatalogMutated?.();
      await loadQueue();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Bulk TMDB sync failed', 'error');
    } finally {
      setBulkSyncing(false);
    }
  }

  async function handleApprove(slug: string) {
    setApprovingSlug(slug);
    try {
      await adminResolveVerification(slug, { action: 'approve' });
      onNotify(`Approved ${slug} as verified.`, 'success');
      onCatalogMutated?.();
      await loadQueue();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to approve title', 'error');
    } finally {
      setApprovingSlug(null);
    }
  }

  async function handleRematchSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!searchQ.trim()) return;
    setSearching(true);
    try {
      const res = await adminSearchTmdb({ q: searchQ, type: 'all' });
      setCandidates(res.candidates);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'TMDB search failed', 'error');
    } finally {
      setSearching(false);
    }
  }

  async function handleApplyRematch(slug: string, c: TmdbSearchCandidate) {
    const key = `${slug}:${c.mediaType}:${c.tmdbId}`;
    setLinkingKey(key);
    try {
      await adminResolveVerification(slug, {
        action: 'rematch',
        tmdbId: c.tmdbId,
        mediaType: c.mediaType,
      });
      onNotify(`Linked ${slug} to TMDB ${c.mediaType}:${c.tmdbId}.`, 'success');
      setActiveSlug(null);
      setCandidates([]);
      onCatalogMutated?.();
      await loadQueue();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Rematch failed', 'error');
    } finally {
      setLinkingKey(null);
    }
  }

  async function handleManualUpload(item: TitleListItem, slot: ImageSlot, file: File | undefined) {
    if (!file) return;
    setUploadingSlot(slot);
    try {
      const uploaded = await adminUploadImage(file, slot);
      const nextImages = { ...item.images };
      if (slot === 'poster') {
        nextImages.posterPath = uploaded.url;
        nextImages.posterSource = 'upload';
      } else if (slot === 'backdrop') {
        nextImages.backdropPath = uploaded.url;
        nextImages.backdropSource = 'upload';
        if (!nextImages.streakBackdrops.includes(uploaded.url)) {
          nextImages.streakBackdrops = [uploaded.url, ...nextImages.streakBackdrops].slice(0, 12);
        }
      } else {
        nextImages.logoPath = uploaded.url;
        nextImages.logoSource = 'upload';
      }
      await adminResolveVerification(item.slug, {
        action: 'manual',
        images: nextImages,
      });
      onNotify(`Uploaded ${slot} and verified ${item.title}.`, 'success');
      onCatalogMutated?.();
      await loadQueue();
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Manual upload failed', 'error');
    } finally {
      setUploadingSlot(null);
    }
  }

  const displayedItems = viewMode === 'queue' ? queueItems : allItems;

  return (
    <div className="flex flex-col gap-5">
      {/* Header Row (Exact Figma Match) */}
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <span className="font-label text-label-sm uppercase tracking-widest text-primary block">
            POSTER &amp; BACKDROP QA
          </span>
          <h1 className="font-headline text-headline-lg tracking-wider text-on-surface leading-tight">
            IMAGE VERIFICATION
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span className="inline-flex items-center px-3 py-1.5 rounded-full bg-primary-container/25 border border-primary/50 text-primary font-mono text-[11px] uppercase tracking-wider">
            {summary.verifiedCount} / {summary.totalCatalog} VERIFIED
          </span>
          <button
            type="button"
            disabled={bulkSyncing}
            onClick={() => void handleBulkSync()}
            className="min-h-[40px] px-4 py-2 rounded bg-primary text-on-primary font-label text-label-sm uppercase tracking-wider hover:brightness-110 disabled:opacity-50 transition-all"
          >
            {bulkSyncing ? 'SYNCING...' : 'RUN TMDB SYNC'}
          </button>
        </div>
      </header>

      {/* Compact Controls & Filter Bar */}
      <div className="rounded-lg bg-surface-container-low border border-outline-variant p-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setViewMode('all')}
            className={`min-h-[34px] px-3.5 py-1 rounded-full font-label text-[11px] uppercase tracking-wider border transition-colors ${
              viewMode === 'all'
                ? 'bg-primary text-on-primary border-primary'
                : 'bg-surface-container text-on-surface-variant border-outline-variant hover:text-on-surface'
            }`}
          >
            All Artwork ({allItems.length})
          </button>
          <button
            type="button"
            onClick={() => setViewMode('queue')}
            className={`min-h-[34px] px-3.5 py-1 rounded-full font-label text-[11px] uppercase tracking-wider border transition-colors ${
              viewMode === 'queue'
                ? 'bg-tertiary text-on-tertiary border-tertiary'
                : 'bg-surface-container text-on-surface-variant border-outline-variant hover:text-on-surface'
            }`}
          >
            Needs Review ({queueItems.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={batchLimit}
            onChange={(e) => setBatchLimit(Number(e.target.value))}
            aria-label="Sync batch size"
            className="min-h-[34px] px-2.5 py-1 text-xs border border-outline-variant rounded bg-surface-container-lowest text-on-surface font-mono"
          >
            <option value={10}>Batch: 10</option>
            <option value={18}>Batch: 18</option>
            <option value={30}>Batch: 30</option>
          </select>
          <button
            type="button"
            disabled={seeding}
            onClick={() => void handleSeed81()}
            className="min-h-[34px] px-3 py-1 rounded bg-surface-container-high border border-outline-variant text-on-surface font-label text-[11px] uppercase hover:bg-surface-bright disabled:opacity-50"
          >
            {seeding ? 'Syncing...' : 'Sync 18 Titles'}
          </button>
        </div>
      </div>

      {!tmdbConfigured && (
        <div className="rounded-md bg-tertiary-container/20 border border-tertiary/40 px-3.5 py-2.5 text-body-sm text-tertiary">
          TMDB_API_KEY is not set in server secrets yet. Add it to run live TMDB sync, or upload custom artwork manually on any card below.
        </div>
      )}

      {lastReport && (
        <div className="rounded-md bg-primary-container/15 border border-primary/40 px-3.5 py-2 text-xs font-mono text-primary">
          Last Sync: Processed {lastReport.processed} • Verified {lastReport.syncedHighConfidence} • Review{' '}
          {lastReport.flaggedForReview} • Unmatched {lastReport.unmatched}
        </div>
      )}

      {/* 3-Column Artwork QA Card Grid (Exact Figma Layout) */}
      {loadingQueue ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4 animate-pulse">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-72 rounded-lg bg-surface-container-low border border-outline-variant" />
          ))}
        </div>
      ) : displayedItems.length === 0 ? (
        <div className="rounded-lg bg-surface-container-low border border-outline-variant p-10 text-center text-body-sm text-primary">
          All catalog titles are verified with poster and backdrop artwork.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {displayedItems.map((item) => {
            const isVerified = item.verificationStatus === 'verified';
            const isExpanded = activeSlug === item.slug;
            const previewArt = item.images.backdropPath || item.images.posterPath;

            return (
              <article
                key={item.slug}
                className="rounded-lg bg-surface-container-low border border-outline-variant overflow-hidden flex flex-col"
              >
                {/* 16:10 Artwork Preview */}
                <div className="relative aspect-[16/10] bg-surface-container-lowest border-b border-outline-variant overflow-hidden">
                  <MediaImage
                    pathOrUrl={previewArt}
                    size="w780"
                    alt={item.title}
                    theme={item.theme}
                    className="w-full h-full object-cover"
                  />
                </div>

                {/* Card Content */}
                <div className="p-4 flex flex-col gap-3 flex-1 justify-between">
                  <div className="flex flex-col gap-1">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-title text-title-md text-on-surface truncate">
                        #{String(item.order).padStart(2, '0')} {item.title}
                      </h2>
                      <span
                        className={`shrink-0 px-2 py-0.5 rounded-full font-mono text-[10px] uppercase border ${
                          isVerified
                            ? 'bg-primary-container/25 border-primary/50 text-primary'
                            : 'bg-tertiary-container/25 border-tertiary/50 text-tertiary'
                        }`}
                      >
                        {isVerified ? 'TMDB' : 'MANUAL'}
                      </span>
                    </div>
                    <p className="font-body text-[11px] text-on-surface-variant">
                      Backdrop: {item.images.backdropSource} • Poster: {item.images.posterSource} •{' '}
                      {isVerified ? 'Verified OK' : 'Needs review'}
                    </p>
                  </div>

                  {/* Card Actions (Preview as user + Approve) */}
                  <div className="flex flex-col gap-2 pt-1">
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          if (onPreviewTitle) onPreviewTitle(item.slug);
                        }}
                        className="min-h-[38px] px-3 py-1.5 rounded bg-surface-container-high border border-outline-variant text-on-surface font-label text-[11px] hover:bg-surface-bright transition-colors"
                      >
                        Preview as user
                      </button>

                      <button
                        type="button"
                        disabled={approvingSlug === item.slug}
                        onClick={() => void handleApprove(item.slug)}
                        className={`min-h-[38px] px-3 py-1.5 rounded font-label text-[11px] uppercase tracking-wider disabled:opacity-50 transition-all ${
                          isVerified
                            ? 'bg-surface-container-high border border-outline-variant text-on-surface hover:bg-surface-bright'
                            : 'bg-primary text-on-primary hover:brightness-110'
                        }`}
                      >
                        {approvingSlug === item.slug ? 'SAVING...' : isVerified ? 'Approve' : 'APPROVE'}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (isExpanded) {
                          setActiveSlug(null);
                        } else {
                          setActiveSlug(item.slug);
                          setSearchQ(
                            item.title
                              .replace(/\s*[–—-]\s*Season\s+\d+\s*$/i, '')
                              .replace(/\s*\(Season\s+\d+\)\s*$/i, '')
                          );
                          setCandidates([]);
                        }
                      }}
                      className="w-full min-h-[32px] rounded bg-surface-container border border-outline-variant/60 text-on-surface-variant hover:text-on-surface font-label text-[11px]"
                    >
                      {isExpanded ? 'Close Rematch / Upload' : 'Rematch TMDB or Upload Art'}
                    </button>
                  </div>

                  {/* Expandable Rematch / Manual Upload Panel */}
                  {isExpanded && (
                    <div className="mt-1 pt-3 border-t border-outline-variant/70 flex flex-col gap-3">
                      <form onSubmit={handleRematchSearch} className="flex gap-1.5">
                        <input
                          value={searchQ}
                          onChange={(e) => setSearchQ(e.target.value)}
                          placeholder="Search TMDB..."
                          className="flex-1 min-w-0 min-h-[34px] px-2.5 text-xs bg-surface-container-lowest text-on-surface border border-outline-variant rounded"
                        />
                        <button
                          type="submit"
                          disabled={searching}
                          className="inline-flex items-center gap-1 px-2.5 text-[11px] font-label uppercase text-on-primary bg-primary rounded shrink-0"
                        >
                          <Search className="w-3 h-3" />
                          {searching ? '...' : 'Go'}
                        </button>
                      </form>

                      {candidates.length > 0 && (
                        <div className="flex flex-col gap-1.5 max-h-40 overflow-y-auto">
                          {candidates.slice(0, 4).map((c) => (
                            <div
                              key={`${c.mediaType}-${c.tmdbId}`}
                              className="flex items-center justify-between gap-2 p-2 bg-surface-container border border-outline-variant rounded text-[11px]"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-on-surface truncate">{c.title}</div>
                                <div className="font-mono text-outline">
                                  {c.mediaType} • {c.year || '—'}
                                </div>
                              </div>
                              <button
                                type="button"
                                disabled={linkingKey !== null}
                                onClick={() => void handleApplyRematch(item.slug, c)}
                                className="px-2 py-1 font-label uppercase text-on-primary bg-primary rounded shrink-0 disabled:opacity-50"
                              >
                                {linkingKey === `${item.slug}:${c.mediaType}:${c.tmdbId}` ? '...' : 'Link'}
                              </button>
                            </div>
                          ))}
                        </div>
                      )}

                      <div className="grid grid-cols-3 gap-1.5">
                        {(['poster', 'backdrop', 'logo'] as const).map((slot) => (
                          <label
                            key={slot}
                            className="inline-flex items-center justify-center gap-1 py-1.5 px-2 bg-surface-container-high border border-outline-variant rounded cursor-pointer hover:bg-surface-bright font-label text-[10px] uppercase text-on-surface"
                          >
                            <Upload className="w-3 h-3 text-primary" />
                            <span>{uploadingSlot === slot ? '...' : slot}</span>
                            <input
                              type="file"
                              accept="image/jpeg,image/png,image/webp"
                              className="hidden"
                              onChange={(e) => void handleManualUpload(item, slot, e.target.files?.[0])}
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
