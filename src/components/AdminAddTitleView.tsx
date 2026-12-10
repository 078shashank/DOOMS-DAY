import { useEffect, useState } from 'react';
import { Search, Upload } from 'lucide-react';
import type {
  ImageSlot,
  MediaType,
  TitleImages,
  TitleListItem,
  TitleType,
  TmdbPreviewPayload,
  TmdbSearchCandidate,
} from '../../shared/types';
import {
  adminCreateTitle,
  adminFetchTmdbSeason,
  adminPreviewTmdb,
  adminSearchTmdb,
  adminUploadImage,
  ApiError,
  fetchTitles,
} from '../lib/apiClient';
import { MediaImage } from './MediaImage';

interface AdminAddTitleViewProps {
  onNotify: (msg: string, tone?: 'success' | 'error') => void;
  onCreated: () => void;
}

export function AdminAddTitleView({ onNotify, onCreated }: AdminAddTitleViewProps) {
  const [mode, setMode] = useState<'tmdb' | 'manual'>('tmdb');
  const [existingTitles, setExistingTitles] = useState<TitleListItem[]>([]);

  // TMDB Search state
  const [searchQ, setSearchQ] = useState('');
  const [searchYear, setSearchYear] = useState('');
  const [searchType, setSearchType] = useState<'all' | 'movie' | 'tv'>('all');
  const [searching, setSearching] = useState(false);
  const [candidates, setCandidates] = useState<TmdbSearchCandidate[]>([]);
  const [tmdbWarning, setTmdbWarning] = useState<string | null>(null);

  // Preview state
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [preview, setPreview] = useState<TmdbPreviewPayload | null>(null);
  const [selectedSeasonNum, setSelectedSeasonNum] = useState<number | null>(null);

  // Unified form fields
  const [title, setTitle] = useState('');
  const [originalTitle, setOriginalTitle] = useState('');
  const [releaseYear, setReleaseYear] = useState(new Date().getFullYear());
  const [releaseDate, setReleaseDate] = useState('');
  const [runtimeMinutes, setRuntimeMinutes] = useState(120);
  const [overview, setOverview] = useState('');
  const [tagline, setTagline] = useState('');
  const [genresText, setGenresText] = useState('');
  const [status, setStatus] = useState('Released');
  const [ageRating, setAgeRating] = useState('PG-13');
  const [studio, setStudio] = useState('Marvel Studios');
  const [trailerKey, setTrailerKey] = useState('');
  const [mediaType, setMediaType] = useState<MediaType>('movie');
  const [episodeCount, setEpisodeCount] = useState<number | null>(null);
  const [episodeRuntimes, setEpisodeRuntimes] = useState<number[]>([]);

  const [images, setImages] = useState<TitleImages>({
    posterPath: '',
    backdropPath: '',
    logoPath: '',
    streakBackdrops: [],
    posterSource: 'none',
    backdropSource: 'none',
    logoSource: 'none',
  });
  const [uploadingSlot, setUploadingSlot] = useState<ImageSlot | null>(null);

  // Custom fields TMDB doesn't know
  const [positionMode, setPositionMode] = useState<'end' | 'start' | 'before' | 'after' | 'exact'>('end');
  const [anchorSlug, setAnchorSlug] = useState('');
  const [targetOrder, setTargetOrder] = useState(1);
  const [saga, setSaga] = useState('Multiverse Saga');
  const [entryType, setEntryType] = useState<TitleType>('movie');
  const [ottUrl, setOttUrl] = useState('');
  const [primaryAccent, setPrimaryAccent] = useState('#63DCA6');
  const [secondaryAccent, setSecondaryAccent] = useState('#FFB95F');
  const [particleStyle, setParticleStyle] = useState('embers');
  const [emblem, setEmblem] = useState('shield');
  const [postCreditNotes, setPostCreditNotes] = useState('');
  const [manualAnalysis, setManualAnalysis] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  useEffect(() => {
    void fetchTitles({ includeDrafts: true })
      .then((res) => {
        setExistingTitles(res.titles);
        if (res.titles.length > 0) setAnchorSlug(res.titles[0].slug);
      })
      .catch(() => {});
  }, []);

  async function handleTmdbSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!searchQ.trim()) return;
    setSearching(true);
    setTmdbWarning(null);
    setPreview(null);
    try {
      const res = await adminSearchTmdb({
        q: searchQ,
        year: searchYear || undefined,
        type: searchType,
      });
      setCandidates(res.candidates);
      if (res.candidates.length === 0) {
        setTmdbWarning('No TMDB matches found. You can switch to Create Manually.');
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'TMDB search failed.';
      setTmdbWarning(msg);
      if (err instanceof ApiError && err.manualFallbackAvailable) {
        onNotify('TMDB unavailable — manual creation fallback is ready.', 'error');
      }
    } finally {
      setSearching(false);
    }
  }

  function applyPreviewToForm(p: TmdbPreviewPayload) {
    const season = p.selectedSeason;
    setMediaType(p.mediaType);
    setEntryType(p.mediaType === 'tv' ? 'series' : 'movie');
    setTitle(season ? `${p.title} (Season ${season.seasonNumber})` : p.title);
    setOriginalTitle(p.originalTitle);
    setReleaseDate(season?.airDate || p.releaseDate);
    setReleaseYear(
      season?.airDate ? Number(season.airDate.slice(0, 4)) || p.releaseYear : p.releaseYear
    );
    setRuntimeMinutes(
      season && season.totalRuntimeMinutes > 0 ? season.totalRuntimeMinutes : p.runtimeMinutes
    );
    setOverview(season?.overview || p.overview);
    setTagline(p.tagline);
    setGenresText(p.genres.join(', '));
    setStatus(p.status);
    setAgeRating(p.ageRating);
    setStudio(p.studio);
    setTrailerKey(p.videos.officialTrailerKey);
    setSelectedSeasonNum(season ? season.seasonNumber : null);
    setEpisodeCount(season ? season.episodeCount : null);
    setEpisodeRuntimes(season ? season.episodeRuntimes : []);

    const defaultPoster = season?.posterPath || p.images.posters[0]?.filePath || '';
    const defaultBackdrop = p.images.backdrops[0]?.filePath || '';
    const defaultLogo = p.images.logos[0]?.filePath || '';
    setImages({
      posterPath: defaultPoster,
      backdropPath: defaultBackdrop,
      logoPath: defaultLogo,
      streakBackdrops: p.images.backdrops.slice(0, 3).map((b) => b.filePath),
      posterSource: defaultPoster ? 'tmdb' : 'none',
      backdropSource: defaultBackdrop ? 'tmdb' : 'none',
      logoSource: defaultLogo ? 'tmdb' : 'none',
    });
  }

  async function handleSelectCandidate(c: TmdbSearchCandidate) {
    setLoadingPreview(true);
    try {
      const p = await adminPreviewTmdb(c.mediaType, c.tmdbId);
      setPreview(p);
      applyPreviewToForm(p);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load TMDB preview', 'error');
    } finally {
      setLoadingPreview(false);
    }
  }

  async function handleSeasonChange(seasonNumber: number) {
    if (!preview) return;
    setLoadingPreview(true);
    try {
      const season = await adminFetchTmdbSeason(preview.tmdbId, seasonNumber);
      const updated: TmdbPreviewPayload = {
        ...preview,
        selectedSeason: season,
        runtimeMinutes: season.totalRuntimeMinutes || preview.runtimeMinutes,
        releaseDate: season.airDate || preview.releaseDate,
      };
      setPreview(updated);
      applyPreviewToForm(updated);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to load season details', 'error');
    } finally {
      setLoadingPreview(false);
    }
  }

  async function handleUploadFile(slot: ImageSlot, file: File | undefined) {
    if (!file) return;
    setUploadingSlot(slot);
    try {
      const uploaded = await adminUploadImage(file, slot);
      setImages((prev) => {
        if (slot === 'poster') return { ...prev, posterPath: uploaded.url, posterSource: 'upload' };
        if (slot === 'backdrop') {
          const streak = prev.streakBackdrops.includes(uploaded.url)
            ? prev.streakBackdrops
            : [uploaded.url, ...prev.streakBackdrops].slice(0, 12);
          return { ...prev, backdropPath: uploaded.url, backdropSource: 'upload', streakBackdrops: streak };
        }
        return { ...prev, logoPath: uploaded.url, logoSource: 'upload' };
      });
      onNotify(
        `Uploaded ${slot} (${uploaded.width}x${uploaded.height}) via ${uploaded.storage}.`,
        'success'
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : `Failed to upload ${slot}`, 'error');
    } finally {
      setUploadingSlot(null);
    }
  }

  function toggleStreakBackdrop(path: string) {
    setImages((prev) => {
      const exists = prev.streakBackdrops.includes(path);
      const next = exists
        ? prev.streakBackdrops.filter((p) => p !== path)
        : [...prev.streakBackdrops, path].slice(0, 12);
      return { ...prev, streakBackdrops: next };
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setSubmitError(null);
    try {
      const hasUpload =
        images.posterSource === 'upload' ||
        images.backdropSource === 'upload' ||
        images.logoSource === 'upload';
      const dataSource =
        mode === 'manual' || !preview ? 'manual' : hasUpload ? 'mixed' : 'tmdb';

      const payload = {
        title: title.trim(),
        originalTitle: (originalTitle || title).trim().slice(0, 200),
        releaseYear: Math.round(Number(releaseYear) || new Date().getFullYear()),
        releaseDate: (releaseDate || '').trim().slice(0, 32),
        saga: (saga || 'Multiverse Saga').trim().slice(0, 100),
        type: entryType,
        mediaType,
        visibility: 'public',
        runtimeMinutes: Math.max(0, Math.round(Number(runtimeMinutes) || 0)),
        overview: overview.slice(0, 4000),
        tagline: tagline.slice(0, 400),
        genres: genresText
          .split(',')
          .map((g) => g.trim().slice(0, 60))
          .filter(Boolean)
          .slice(0, 12),
        status: (status || 'Released').trim().slice(0, 64),
        ageRating: (ageRating || '').trim().slice(0, 32),
        studio: (studio || 'Marvel Studios').trim().slice(0, 200),
        ottUrl: ottUrl.trim(),
        trailerKey: trailerKey.trim().slice(0, 64),
        postCreditNotes: postCreditNotes.slice(0, 2000),
        manualAnalysis: manualAnalysis.slice(0, 6000),
        images: {
          ...images,
          streakBackdrops: images.streakBackdrops.filter(Boolean).slice(0, 12),
        },
        theme: {
          primaryAccent,
          secondaryAccent,
          particleStyle,
          emblem,
        },
        detailsSnapshot: preview
          ? {
              cast: preview.credits.cast.slice(0, 20),
              directors: preview.credits.directors.slice(0, 10),
              creators: preview.credits.creators.slice(0, 10),
              availablePosters: preview.images.posters.slice(0, 20),
              availableBackdrops: preview.images.backdrops.slice(0, 20),
              availableLogos: preview.images.logos.slice(0, 12),
              episodesSummary: (preview.selectedSeason?.episodesSummary || []).slice(0, 60),
            }
          : {
              cast: [],
              directors: [],
              creators: [],
              availablePosters: [],
              availableBackdrops: [],
              availableLogos: [],
              episodesSummary: [],
            },
        tmdbId: preview?.tmdbId ?? null,
        seasonNumber:
          mediaType === 'tv' && selectedSeasonNum !== null ? Math.round(selectedSeasonNum) : null,
        episodeCount:
          mediaType === 'tv' && episodeCount !== null ? Math.round(episodeCount) : null,
        episodeRuntimes:
          mediaType === 'tv'
            ? episodeRuntimes.slice(0, 100).map((r) => Math.max(0, Math.round(Number(r) || 0)))
            : [],
        dataSource,
        positionMode,
        anchorSlug: positionMode === 'before' || positionMode === 'after' ? anchorSlug : undefined,
        targetOrder: positionMode === 'exact' ? targetOrder : undefined,
      };

      const res = await adminCreateTitle(payload);
      onNotify(
        `Saved "${res.title.title}" at #${res.title.order} (${res.resequencedCount} titles re-sequenced atomically).`,
        'success'
      );
      onCreated();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create title';
      const detail =
        err instanceof ApiError && err.diagnosticLine ? `${msg} — ${err.diagnosticLine}` : msg;
      setSubmitError(detail);
      onNotify(msg, 'error');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-headline text-3xl md:text-4xl tracking-wide text-on-surface">
            ADD TITLE TO TIMELINE
          </h1>
          <p className="text-xs md:text-sm text-on-surface-variant">
            Import via server-side TMDB proxy, create manually, or combine TMDB metadata with uploaded artwork overrides.
          </p>
        </div>
        <div className="inline-flex items-center gap-1 p-1 bg-surface-container-low border border-outline-variant rounded-md">
          <button
            type="button"
            onClick={() => setMode('tmdb')}
            className={`px-3.5 py-2 text-xs font-label font-semibold uppercase rounded transition-colors ${
              mode === 'tmdb' ? 'bg-primary text-on-primary' : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            TMDB Search &amp; Match
          </button>
          <button
            type="button"
            onClick={() => {
              setMode('manual');
              setPreview(null);
            }}
            className={`px-3.5 py-2 text-xs font-label font-semibold uppercase rounded transition-colors ${
              mode === 'manual' ? 'bg-primary text-on-primary' : 'text-on-surface-variant hover:text-on-surface'
            }`}
          >
            Create Manually
          </button>
        </div>
      </div>

      {mode === 'tmdb' && (
        <div className="bg-surface-container-low border border-outline-variant rounded-lg p-5 space-y-4">
          <form onSubmit={handleTmdbSearch} className="flex flex-wrap items-end gap-3">
            <div className="flex-1 min-w-[220px]">
              <label className="block text-xs font-label uppercase text-on-surface-variant mb-1">
                Title Name
              </label>
              <input
                value={searchQ}
                onChange={(e) => setSearchQ(e.target.value)}
                placeholder="e.g. Iron Man, Loki, Thunderbolts"
                className="w-full min-h-[42px] px-3 py-2 text-sm bg-surface-container-lowest text-on-surface border border-outline-variant rounded focus:border-primary focus:outline-none"
              />
            </div>
            <div className="w-28">
              <label className="block text-xs font-label uppercase text-on-surface-variant mb-1">Year</label>
              <input
                type="number"
                value={searchYear}
                onChange={(e) => setSearchYear(e.target.value)}
                placeholder="Optional"
                className="w-full min-h-[42px] px-3 py-2 text-sm bg-surface-container-lowest text-on-surface border border-outline-variant rounded font-mono"
              />
            </div>
            <div className="w-32">
              <label className="block text-xs font-label uppercase text-on-surface-variant mb-1">Type</label>
              <select
                value={searchType}
                onChange={(e) => setSearchType(e.target.value as 'all' | 'movie' | 'tv')}
                className="w-full min-h-[42px] px-3 py-2 text-sm bg-surface-container-lowest text-on-surface border border-outline-variant rounded"
              >
                <option value="all">Movie + TV</option>
                <option value="movie">Movie</option>
                <option value="tv">TV</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={searching}
              className="min-h-[42px] inline-flex items-center gap-1.5 px-4 py-2 text-xs font-label font-semibold uppercase tracking-wider text-on-primary bg-primary rounded hover:brightness-110 whitespace-nowrap"
            >
              <Search className="w-4 h-4" />
              {searching ? 'Searching...' : 'Search TMDB'}
            </button>
          </form>

          {tmdbWarning && (
            <div className="p-3 text-xs text-tertiary bg-tertiary-container/20 border border-tertiary/40 rounded flex items-center justify-between gap-3">
              <span>{tmdbWarning}</span>
              <button
                type="button"
                onClick={() => setMode('manual')}
                className="px-2.5 py-1 font-label uppercase bg-surface-container-high border border-outline-variant rounded text-on-surface whitespace-nowrap"
              >
                Switch to Manual
              </button>
            </div>
          )}

          {candidates.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
              {candidates.map((c) => (
                <button
                  key={`${c.mediaType}-${c.tmdbId}`}
                  type="button"
                  onClick={() => void handleSelectCandidate(c)}
                  className={`flex items-start gap-3 p-3 text-left border rounded-md transition-colors ${
                    preview?.tmdbId === c.tmdbId
                      ? 'border-primary bg-primary/10'
                      : 'border-outline-variant bg-surface-container hover:border-outline'
                  }`}
                >
                  <MediaImage
                    pathOrUrl={c.posterPath}
                    size="w342"
                    alt={c.title}
                    className="w-12 h-18 rounded-sm shrink-0 border border-outline-variant"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-title font-semibold text-on-surface truncate">{c.title}</div>
                    <div className="text-xs font-mono text-primary">
                      {c.mediaType.toUpperCase()} · {c.year || '—'} · TMDB #{c.tmdbId}
                    </div>
                    <p className="text-xs text-on-surface-variant line-clamp-2 mt-1">{c.overviewSnippet}</p>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {loadingPreview && (
        <div className="p-6 text-center text-sm text-primary bg-surface-container-low border border-outline-variant rounded-lg">
          Fetching details, credits, image gallery, trailers, and season episodes from TMDB...
        </div>
      )}

      {preview && mode === 'tmdb' && (
        <div className="bg-surface-container-low border border-primary/50 rounded-lg p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant pb-3">
            <div>
              <h3 className="font-headline text-2xl text-on-surface">TMDB PREVIEW: {preview.title}</h3>
              <div className="text-xs text-on-surface-variant font-mono">
                {preview.mediaType} #{preview.tmdbId} · {preview.credits.cast.length} cast ·{' '}
                {preview.images.posters.length} posters · {preview.images.backdrops.length} backdrops ·{' '}
                {preview.images.logos.length} logos
              </div>
            </div>

            {preview.mediaType === 'tv' && preview.seasons.length > 0 && (
              <div className="flex items-center gap-2">
                <label className="text-xs font-label uppercase text-on-surface-variant">Represent Season:</label>
                <select
                  value={selectedSeasonNum ?? 1}
                  onChange={(e) => void handleSeasonChange(Number(e.target.value))}
                  className="min-h-[38px] px-2.5 py-1.5 text-xs border border-outline-variant rounded bg-surface-container-lowest text-on-surface font-mono"
                >
                  {preview.seasons.map((s) => (
                    <option key={s.seasonNumber} value={s.seasonNumber}>
                      Season {s.seasonNumber} ({s.episodeCount} eps)
                    </option>
                  ))}
                </select>
              </div>
            )}
          </div>

          {preview.images.posters.length > 0 && (
            <div>
              <div className="text-xs font-label uppercase text-on-surface-variant mb-2">
                Select Primary Poster
              </div>
              <div className="flex gap-2 overflow-x-auto pb-2">
                {preview.images.posters.slice(0, 12).map((p) => (
                  <button
                    key={p.filePath}
                    type="button"
                    onClick={() =>
                      setImages((prev) => ({
                        ...prev,
                        posterPath: p.filePath,
                        posterSource: 'tmdb',
                      }))
                    }
                    className={`shrink-0 p-1 border rounded ${
                      images.posterPath === p.filePath
                        ? 'border-primary bg-primary/15'
                        : 'border-outline-variant bg-surface-container'
                    }`}
                  >
                    <MediaImage
                      pathOrUrl={p.filePath}
                      size="w342"
                      alt="Poster option"
                      className="w-16 h-24 rounded-sm"
                    />
                    <div className="text-[10px] font-mono text-on-surface-variant mt-1 text-center">
                      {p.language || 'und'} · {p.width}×{p.height}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {preview.images.backdrops.length > 0 && (
            <div>
              <div className="text-xs font-label uppercase text-on-surface-variant mb-2">
                Select Primary Backdrop &amp; Streak Rotation ({images.streakBackdrops.length} selected for Streak)
              </div>
              <div className="flex gap-2 overflow-x-auto pb-2">
                {preview.images.backdrops.slice(0, 12).map((b) => {
                  const inStreak = images.streakBackdrops.includes(b.filePath);
                  return (
                    <div
                      key={b.filePath}
                      className={`shrink-0 p-1.5 border rounded space-y-1 ${
                        images.backdropPath === b.filePath
                          ? 'border-primary bg-primary/15'
                          : 'border-outline-variant bg-surface-container'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() =>
                          setImages((prev) => ({
                            ...prev,
                            backdropPath: b.filePath,
                            backdropSource: 'tmdb',
                          }))
                        }
                        className="block"
                      >
                        <MediaImage
                          pathOrUrl={b.filePath}
                          size="w780"
                          alt="Backdrop option"
                          className="w-32 h-18 rounded-sm"
                        />
                      </button>
                      <div className="flex items-center justify-between text-[10px] font-mono text-on-surface-variant">
                        <span>{b.width}×{b.height}</span>
                        <button
                          type="button"
                          onClick={() => toggleStreakBackdrop(b.filePath)}
                          className={`underline ${inStreak ? 'text-primary font-semibold' : ''}`}
                        >
                          {inStreak ? 'In Streak' : '+ Streak'}
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {preview.images.logos.length > 0 && (
            <div>
              <div className="text-xs font-label uppercase text-on-surface-variant mb-2">Select Title Logo</div>
              <div className="flex gap-2 overflow-x-auto pb-2">
                {preview.images.logos.slice(0, 8).map((l) => (
                  <button
                    key={l.filePath}
                    type="button"
                    onClick={() =>
                      setImages((prev) => ({
                        ...prev,
                        logoPath: l.filePath,
                        logoSource: 'tmdb',
                      }))
                    }
                    className={`shrink-0 p-2 border rounded bg-surface-container-lowest ${
                      images.logoPath === l.filePath ? 'border-tertiary' : 'border-outline-variant'
                    }`}
                  >
                    <MediaImage
                      pathOrUrl={l.filePath}
                      size="w342"
                      alt="Logo option"
                      objectFit="contain"
                      className="w-28 h-10"
                    />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <form
        onSubmit={handleSubmit}
        className="bg-surface-container-low border border-outline-variant rounded-lg p-5 sm:p-6 space-y-6"
      >
        <div className="border-b border-outline-variant pb-3">
          <h3 className="font-headline text-2xl text-on-surface">
            METADATA, CUSTOM UPLOADS &amp; TIMELINE PLACEMENT
          </h3>
          <p className="text-xs text-on-surface-variant">
            Saves atomically in one Firestore transaction with gapless order re-sequencing and immutable audit logging.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div>
            <label className="block font-label uppercase text-on-surface-variant mb-1">Display Title *</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full min-h-[40px] px-3 py-2 bg-surface-container-lowest text-on-surface border border-outline-variant rounded"
            />
          </div>
          <div>
            <label className="block font-label uppercase text-on-surface-variant mb-1">Release Year *</label>
            <input
              required
              type="number"
              value={releaseYear}
              onChange={(e) => setReleaseYear(Number(e.target.value))}
              className="w-full min-h-[40px] px-3 py-2 bg-surface-container-lowest text-on-surface border border-outline-variant rounded font-mono"
            />
          </div>
          <div>
            <label className="block font-label uppercase text-on-surface-variant mb-1">Total Runtime (min)</label>
            <input
              type="number"
              min={0}
              value={runtimeMinutes}
              onChange={(e) => setRuntimeMinutes(Number(e.target.value))}
              className="w-full min-h-[40px] px-3 py-2 bg-surface-container-lowest text-on-surface border border-outline-variant rounded font-mono"
            />
          </div>

          <div>
            <label className="block font-label uppercase text-on-surface-variant mb-1">Timeline Position</label>
            <select
              value={positionMode}
              onChange={(e) => setPositionMode(e.target.value as typeof positionMode)}
              className="w-full min-h-[40px] px-3 py-2 bg-surface-container-lowest text-on-surface border border-outline-variant rounded"
            >
              <option value="end">Append at end</option>
              <option value="start">Insert at start (#1)</option>
              <option value="before">Insert before title...</option>
              <option value="after">Insert after title...</option>
              <option value="exact">Exact order number</option>
            </select>
          </div>

          {(positionMode === 'before' || positionMode === 'after') && (
            <div>
              <label className="block font-label uppercase text-on-surface-variant mb-1">Anchor Title</label>
              <select
                value={anchorSlug}
                onChange={(e) => setAnchorSlug(e.target.value)}
                className="w-full min-h-[40px] px-3 py-2 bg-surface-container-lowest text-on-surface border border-outline-variant rounded"
              >
                {existingTitles.map((t) => (
                  <option key={t.slug} value={t.slug}>
                    #{t.order} {t.title}
                  </option>
                ))}
              </select>
            </div>
          )}

          {positionMode === 'exact' && (
            <div>
              <label className="block font-label uppercase text-on-surface-variant mb-1">Target Order #</label>
              <input
                type="number"
                min={1}
                value={targetOrder}
                onChange={(e) => setTargetOrder(Number(e.target.value))}
                className="w-full min-h-[40px] px-3 py-2 bg-surface-container-lowest text-on-surface border border-outline-variant rounded font-mono"
              />
            </div>
          )}

          <div>
            <label className="block font-label uppercase text-on-surface-variant mb-1">Saga</label>
            <input
              value={saga}
              onChange={(e) => setSaga(e.target.value)}
              className="w-full min-h-[40px] px-3 py-2 bg-surface-container-lowest text-on-surface border border-outline-variant rounded"
            />
          </div>

          <div>
            <label className="block font-label uppercase text-on-surface-variant mb-1">Catalog Type</label>
            <select
              value={entryType}
              onChange={(e) => {
                const nextType = e.target.value as TitleType;
                setEntryType(nextType);
                if (mode === 'manual') setMediaType(nextType === 'series' ? 'tv' : 'movie');
              }}
              className="w-full min-h-[40px] px-3 py-2 bg-surface-container-lowest text-on-surface border border-outline-variant rounded"
            >
              <option value="movie">Movie</option>
              <option value="series">Series (Season)</option>
              <option value="one-shot">One-Shot</option>
              <option value="special">Special</option>
            </select>
          </div>

          <div className="md:col-span-2">
            <label className="block font-label uppercase text-on-surface-variant mb-1">
              OTT URL (HTTPS allowlisted streaming host)
            </label>
            <input
              value={ottUrl}
              onChange={(e) => setOttUrl(e.target.value)}
              placeholder="https://www.hotstar.com/in/movies/iron-man/1660000038"
              className="w-full min-h-[40px] px-3 py-2 bg-surface-container-lowest text-on-surface border border-outline-variant rounded font-mono"
            />
          </div>

          <div>
            <label className="block font-label uppercase text-on-surface-variant mb-1">YouTube Trailer Key</label>
            <input
              value={trailerKey}
              onChange={(e) => setTrailerKey(e.target.value)}
              placeholder="e.g. dQw4w9WgXcQ"
              className="w-full min-h-[40px] px-3 py-2 bg-surface-container-lowest text-on-surface border border-outline-variant rounded font-mono"
            />
          </div>

          <div>
            <label className="block font-label uppercase text-on-surface-variant mb-1">Primary Accent</label>
            <input
              type="color"
              value={primaryAccent}
              onChange={(e) => setPrimaryAccent(e.target.value)}
              className="w-full h-10 p-1 bg-surface-container-lowest border border-outline-variant rounded"
            />
          </div>
          <div>
            <label className="block font-label uppercase text-on-surface-variant mb-1">Secondary Accent</label>
            <input
              type="color"
              value={secondaryAccent}
              onChange={(e) => setSecondaryAccent(e.target.value)}
              className="w-full h-10 p-1 bg-surface-container-lowest border border-outline-variant rounded"
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="block font-label uppercase text-on-surface-variant mb-1">Particles</label>
              <input
                value={particleStyle}
                onChange={(e) => setParticleStyle(e.target.value)}
                className="w-full min-h-[40px] px-2.5 py-2 bg-surface-container-lowest text-on-surface border border-outline-variant rounded"
              />
            </div>
            <div>
              <label className="block font-label uppercase text-on-surface-variant mb-1">Emblem</label>
              <input
                value={emblem}
                onChange={(e) => setEmblem(e.target.value)}
                className="w-full min-h-[40px] px-2.5 py-2 bg-surface-container-lowest text-on-surface border border-outline-variant rounded"
              />
            </div>
          </div>

          <div className="md:col-span-3">
            <label className="block font-label uppercase text-on-surface-variant mb-1">Overview</label>
            <textarea
              rows={2}
              value={overview}
              onChange={(e) => setOverview(e.target.value)}
              className="w-full px-3 py-2 bg-surface-container-lowest text-on-surface border border-outline-variant rounded"
            />
          </div>

          <div className="md:col-span-3 grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block font-label uppercase text-on-surface-variant mb-1">Post-Credit Notes</label>
              <textarea
                rows={2}
                value={postCreditNotes}
                onChange={(e) => setPostCreditNotes(e.target.value)}
                className="w-full px-3 py-2 bg-surface-container-lowest text-on-surface border border-outline-variant rounded"
              />
            </div>
            <div>
              <label className="block font-label uppercase text-on-surface-variant mb-1">
                Optional Manual Analysis
              </label>
              <textarea
                rows={2}
                value={manualAnalysis}
                onChange={(e) => setManualAnalysis(e.target.value)}
                className="w-full px-3 py-2 bg-surface-container-lowest text-on-surface border border-outline-variant rounded"
              />
            </div>
          </div>
        </div>

        {/* Image Upload Overrides */}
        <div className="border-t border-outline-variant pt-4 space-y-3">
          <div className="text-xs font-label uppercase font-semibold text-on-surface">
            Artwork Upload Overrides (JPG / PNG / WebP · Max 5 MB · Validated Dimensions)
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            {(['poster', 'backdrop', 'logo'] as const).map((slot) => {
              const currentPath =
                slot === 'poster'
                  ? images.posterPath
                  : slot === 'backdrop'
                    ? images.backdropPath
                    : images.logoPath;
              return (
                <div
                  key={slot}
                  className="bg-surface-container border border-outline-variant rounded-md p-3 space-y-2"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-label uppercase text-on-surface">{slot}</span>
                    <span className="font-mono text-primary">
                      {slot === 'poster'
                        ? images.posterSource
                        : slot === 'backdrop'
                          ? images.backdropSource
                          : images.logoSource}
                    </span>
                  </div>
                  <MediaImage
                    pathOrUrl={currentPath}
                    size="w342"
                    alt={`${slot} preview`}
                    theme={{ primaryAccent, secondaryAccent, particleStyle, emblem }}
                    objectFit={slot === 'logo' ? 'contain' : 'cover'}
                    className="w-full h-24 rounded-sm"
                  />
                  <label className="flex items-center justify-center gap-1.5 px-3 py-2 bg-surface-container-high border border-outline-variant rounded cursor-pointer hover:bg-surface-bright font-label font-semibold uppercase text-on-surface">
                    <Upload className="w-3.5 h-3.5 text-primary" />
                    {uploadingSlot === slot ? 'Uploading...' : `Upload ${slot}`}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      className="hidden"
                      onChange={(e) => void handleUploadFile(slot, e.target.files?.[0])}
                    />
                  </label>
                </div>
              );
            })}
          </div>
        </div>

        {submitError && (
          <div className="p-3 text-xs text-error bg-error-container/20 border border-error/40 rounded font-mono break-all">
            {submitError}
          </div>
        )}

        <div className="flex items-center justify-end gap-3 pt-2 border-t border-outline-variant">
          <button
            type="submit"
            disabled={submitting || !title.trim()}
            className="min-h-[44px] px-6 py-2 text-xs font-label font-semibold uppercase tracking-wider text-on-primary bg-primary rounded hover:brightness-110 disabled:opacity-40"
          >
            {submitting ? 'Saving Transaction...' : 'Save Title Atomically'}
          </button>
        </div>
      </form>
    </div>
  );
}
