import { useEffect, useMemo, useState } from 'react';
import type { ProgressStatus, TitleDetailResponse, TitleListItem } from '../../../shared/types';
import { getOttButtonLabel } from '../../../shared/ottLinks';
import { fetchTitleDetail } from '../../lib/apiClient';
import { formatRuntime } from '../../lib/userPreferences';
import { MediaImage } from '../MediaImage';

interface TitleDetailViewProps {
  slug: string;
  allTitles: TitleListItem[];
  spoilerBlurDefault: boolean;
  isAdmin: boolean;
  onBack: () => void;
  onOpenTitle: (slug: string) => void;
  onOpenAdminEdit?: (slug: string) => void;
  onUpdateProgress: (slug: string, status: ProgressStatus) => Promise<void>;
}

type EditorialTab = 'doomsday' | 'recap' | 'moments' | 'cast';

const SKIPPED_STORAGE_KEY = 'doom_clock_skipped_slugs_v1';

function loadSkippedSet(): Set<string> {
  try {
    const raw = window.localStorage.getItem(SKIPPED_STORAGE_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? new Set(parsed) : new Set();
  } catch {
    return new Set();
  }
}

function saveSkippedSet(set: Set<string>) {
  try {
    window.localStorage.setItem(SKIPPED_STORAGE_KEY, JSON.stringify(Array.from(set)));
  } catch {
    // ignore storage quota errors
  }
}

export function TitleDetailView({
  slug,
  allTitles,
  spoilerBlurDefault,
  isAdmin,
  onBack,
  onOpenTitle,
  onOpenAdminEdit,
  onUpdateProgress,
}: TitleDetailViewProps) {
  const [detail, setDetail] = useState<TitleDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<EditorialTab>('doomsday');
  const [spoilerRevealed, setSpoilerRevealed] = useState(!spoilerBlurDefault);
  const [savingStatus, setSavingStatus] = useState(false);
  const [skippedSlugs, setSkippedSlugs] = useState<Set<string>>(() => loadSkippedSet());

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    setTab('doomsday');
    setSpoilerRevealed(!spoilerBlurDefault);

    fetchTitleDetail(slug)
      .then((res) => {
        if (!active) return;
        setDetail(res);
      })
      .catch((err) => {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Failed to load title details.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [slug, spoilerBlurDefault]);

  const { prevTitle, nextTitle } = useMemo(() => {
    const idx = allTitles.findIndex((t) => t.slug === slug);
    return {
      prevTitle: idx > 0 ? allTitles[idx - 1] : null,
      nextTitle: idx >= 0 && idx < allTitles.length - 1 ? allTitles[idx + 1] : null,
    };
  }, [allTitles, slug]);

  const listMatch = useMemo(() => allTitles.find((t) => t.slug === slug) || null, [allTitles, slug]);
  const currentStatus: ProgressStatus =
    listMatch?.progress?.status || detail?.progress?.status || 'unwatched';
  const isSkipped = skippedSlugs.has(slug) && currentStatus === 'unwatched';

  async function handleStatusSelect(choice: ProgressStatus | 'skip') {
    setSavingStatus(true);
    try {
      const nextSkipped = new Set(skippedSlugs);
      if (choice === 'skip') {
        nextSkipped.add(slug);
        setSkippedSlugs(nextSkipped);
        saveSkippedSet(nextSkipped);
        if (currentStatus !== 'unwatched') {
          await onUpdateProgress(slug, 'unwatched');
        }
      } else {
        nextSkipped.delete(slug);
        setSkippedSlugs(nextSkipped);
        saveSkippedSet(nextSkipped);
        await onUpdateProgress(slug, choice);
        setDetail((prev) =>
          prev
            ? {
                ...prev,
                progress: {
                  userId: prev.progress?.userId || 'local',
                  titleId: slug,
                  status: choice,
                  watchedMinutes: choice === 'watched' ? prev.runtimeMinutes : 0,
                  completedEpisodes: choice === 'watched' ? prev.episodeCount || 0 : 0,
                  rating: prev.progress?.rating || 0,
                  createdAt: prev.progress?.createdAt || new Date().toISOString(),
                  updatedAt: new Date().toISOString(),
                },
              }
            : prev
        );
      }
    } finally {
      setSavingStatus(false);
    }
  }

  const galleryPaths = useMemo(() => {
    if (!detail) return [];
    return Array.from(
      new Set(
        [
          detail.images.backdropPath,
          ...detail.images.streakBackdrops,
          ...detail.detailsSnapshot.availableBackdrops.slice(0, 6).map((b) => b.filePath),
        ].filter(Boolean)
      )
    );
  }, [detail]);

  const headerTitle = detail
    ? `#${String(detail.order).padStart(2, '0')} ${detail.title}`
    : listMatch
      ? `#${String(listMatch.order).padStart(2, '0')} ${listMatch.title}`
      : 'TITLE DETAIL';

  return (
    <div className="flex flex-col min-h-[calc(100vh-4rem)]">
      {/* Contextual Top Bar (Exact Figma Spec) */}
      <header className="sticky top-0 z-30 bg-surface-container-lowest/90 backdrop-blur-md border-b border-outline-variant px-page-margin h-14 flex items-center">
        <div className="max-w-md md:max-w-3xl w-full mx-auto flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <button
              type="button"
              onClick={onBack}
              aria-label="Back to Timeline"
              className="shrink-0 inline-flex items-center justify-center w-10 h-10 rounded-full bg-surface-container-high text-on-surface border border-outline-variant hover:bg-surface-bright transition-colors"
            >
              <span className="material-symbols-outlined text-title-lg" aria-hidden="true">
                arrow_back
              </span>
            </button>
            <h1 className="font-headline text-headline-md tracking-wider text-on-surface uppercase truncate">
              {headerTitle}
            </h1>
          </div>

          {isAdmin && onOpenAdminEdit && detail ? (
            <button
              type="button"
              onClick={() => onOpenAdminEdit(detail.slug)}
              aria-label="Edit in Admin"
              title="Edit in Admin"
              className="shrink-0 inline-flex items-center justify-center w-10 h-10 rounded-full bg-surface-container-high text-primary border border-outline-variant hover:bg-surface-bright transition-colors"
            >
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                edit_note
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleStatusSelect(currentStatus === 'watched' ? 'unwatched' : 'watched')}
              aria-label="Quick toggle watched"
              className="shrink-0 inline-flex items-center justify-center w-10 h-10 rounded-full bg-surface-container-high text-primary border border-outline-variant hover:bg-surface-bright transition-colors"
            >
              <span
                className={`material-symbols-outlined text-title-md ${
                  currentStatus === 'watched' ? 'material-symbols-filled' : ''
                }`}
                aria-hidden="true"
              >
                {currentStatus === 'watched' ? 'bookmark_added' : 'bookmark_add'}
              </span>
            </button>
          )}
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1 max-w-md md:max-w-3xl w-full mx-auto px-page-margin pt-4 pb-6 flex flex-col gap-4">
        {loading ? (
          <div className="flex flex-col gap-4 animate-pulse">
            <div className="h-56 rounded-lg bg-surface-container-low border border-outline-variant" />
            <div className="h-11 rounded bg-surface-container-low border border-outline-variant" />
            <div className="h-40 rounded-md bg-surface-container-low border border-outline-variant" />
          </div>
        ) : error || !detail ? (
          <div className="rounded-lg bg-surface-container-low border border-error/40 p-5 flex flex-col gap-3">
            <p className="font-body text-body-md text-error">{error || 'Title not found.'}</p>
            <button
              type="button"
              onClick={onBack}
              className="self-start min-h-[44px] px-4 py-2 rounded bg-surface-container-high border border-outline-variant font-label text-label-sm uppercase"
            >
              Back to Timeline
            </button>
          </div>
        ) : (
          <>
            {/* Integrated Backdrop + Floating Poster Hero Card (Exact Figma Layout) */}
            <section className="relative rounded-lg overflow-hidden border border-primary/40 bg-surface-container-low">
              <div className="relative h-56 sm:h-64 w-full overflow-hidden">
                <MediaImage
                  pathOrUrl={detail.images.backdropPath || detail.images.posterPath}
                  size="w1280"
                  alt={`${detail.title} backdrop`}
                  theme={detail.theme}
                  className="w-full h-full object-cover opacity-75"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-surface-dim via-surface-dim/70 to-transparent" />
              </div>

              <div className="absolute inset-x-0 bottom-0 p-3.5 sm:p-5 flex items-end gap-3.5">
                <div className="shrink-0 w-16 sm:w-20 rounded-sm overflow-hidden border border-tertiary/60 shadow-2xl bg-surface-container-lowest">
                  <MediaImage
                    pathOrUrl={detail.images.posterPath}
                    size="w342"
                    alt={`${detail.title} poster`}
                    theme={detail.theme}
                    className="w-full aspect-[2/3] object-cover"
                  />
                </div>
                <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                  <span className="font-label text-label-sm uppercase tracking-wider text-tertiary truncate">
                    {detail.saga} • {detail.type}
                  </span>
                  <h2 className="font-headline text-headline-lg-mobile sm:text-headline-lg text-on-surface uppercase leading-none truncate">
                    {detail.title}
                  </h2>
                  <p className="font-mono text-mono-sm text-on-surface-variant">
                    {detail.episodeCount ? `${detail.episodeCount} eps • ` : ''}
                    {formatRuntime(detail.runtimeMinutes)} • {detail.releaseYear}
                  </p>
                </div>
              </div>
            </section>

            {/* 4-Button Status Strip: To Watch / Watching / Watched / Skip */}
            <section aria-label="Watch Status" className="grid grid-cols-4 gap-2">
              {(
                [
                  { id: 'unwatched', label: 'To Watch' },
                  { id: 'watching', label: 'Watching' },
                  { id: 'watched', label: 'Watched' },
                  { id: 'skip', label: 'Skip' },
                ] as const
              ).map((opt) => {
                const active =
                  opt.id === 'skip'
                    ? isSkipped
                    : !isSkipped && currentStatus === opt.id;

                let activeClass = 'bg-surface-container-high border-outline-variant text-on-surface';
                if (active && opt.id === 'watching') {
                  activeClass = 'bg-tertiary-container border-tertiary text-on-tertiary-container';
                } else if (active && opt.id === 'watched') {
                  activeClass = 'bg-primary-container border-primary text-on-primary-container';
                } else if (active && opt.id === 'skip') {
                  activeClass = 'bg-error-container border-error text-on-error-container';
                } else if (active && opt.id === 'unwatched') {
                  activeClass = 'bg-surface-bright border-primary/70 text-on-surface';
                } else {
                  activeClass =
                    'bg-surface-container-high border-outline-variant text-on-surface-variant hover:text-on-surface';
                }

                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={savingStatus}
                    onClick={() => void handleStatusSelect(opt.id)}
                    className={`min-h-[44px] px-2 rounded border font-label text-label-sm transition-colors ${activeClass}`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </section>

            {/* Primary OTT Streaming CTA */}
            {detail.ottUrl ? (
              <a
                href={detail.ottUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded bg-primary text-on-primary font-label text-label-lg uppercase tracking-wider hover:brightness-110 transition-transform active:scale-95"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  play_arrow
                </span>
                <span>{getOttButtonLabel(detail.ottUrl)}</span>
              </a>
            ) : detail.trailerKey ? (
              <a
                href={`https://www.youtube.com/watch?v=${encodeURIComponent(detail.trailerKey)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-4 py-3 rounded bg-primary text-on-primary font-label text-label-lg uppercase tracking-wider hover:brightness-110 transition-transform active:scale-95"
              >
                <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                  play_arrow
                </span>
                <span>Watch Official Trailer</span>
              </a>
            ) : null}

            {/* Editorial Pill Tabs */}
            <section className="flex flex-col gap-3">
              <div className="flex items-center gap-2 overflow-x-auto pb-0.5" role="tablist">
                {(
                  [
                    { id: 'doomsday', label: 'Doomsday Link' },
                    { id: 'moments', label: 'End & Post-Credits' },
                    { id: 'recap', label: 'Recap' },
                    ...(detail.detailsSnapshot.cast.length > 0 || galleryPaths.length > 0
                      ? [{ id: 'cast' as const, label: 'Cast & Gallery' }]
                      : []),
                  ] as { id: EditorialTab; label: string }[]
                ).map((t) => {
                  const active = tab === t.id;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setTab(t.id)}
                      className={`shrink-0 min-h-[40px] px-4 py-2 rounded-full font-label text-label-sm uppercase transition-colors ${
                        active
                          ? 'bg-primary text-on-primary'
                          : 'bg-surface-container-high border border-outline-variant text-on-surface hover:bg-surface-bright'
                      }`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>

              {/* Tab Content Card */}
              <article className="rounded-md bg-surface-container-low border border-outline-variant p-4 flex flex-col gap-3">
                {tab === 'doomsday' && (
                  <>
                    <h3 className="font-title text-title-md text-on-surface">
                      Why It Matters for Doomsday
                    </h3>
                    <button
                      type="button"
                      onClick={() => setSpoilerRevealed((v) => !v)}
                      className="self-start min-h-[40px] px-3.5 py-1.5 rounded bg-surface-container-high border border-outline-variant font-label text-label-sm text-on-surface hover:bg-surface-bright transition-colors"
                    >
                      {spoilerRevealed ? 'Hide Spoiler' : 'Reveal Spoiler'}
                    </button>
                    {spoilerRevealed ? (
                      <div className="flex flex-col gap-2.5">
                        <p className="font-body text-body-md text-on-surface-variant leading-relaxed whitespace-pre-line">
                          {detail.manualAnalysis ||
                            detail.overview ||
                            'No Doomsday analysis authored yet. Add editorial notes in Admin > Analysis Content.'}
                        </p>
                        {detail.postCreditNotes && (
                          <div className="pt-2.5 border-t border-outline-variant/60 flex flex-col gap-2">
                            <span className="font-label text-label-sm uppercase tracking-wider text-tertiary block">
                              End-Credit &amp; Post-Credit Scenes
                            </span>
                            <div className="flex flex-col gap-2">
                              {detail.postCreditNotes.split('\n').filter(Boolean).map((line, i) => {
                                const colonIdx = line.indexOf(':');
                                const hasHeading = colonIdx > 0 && colonIdx < 42;
                                return (
                                  <div
                                    key={i}
                                    className="rounded bg-surface-container border border-outline-variant/60 px-3 py-2 text-body-sm text-on-surface-variant leading-relaxed"
                                  >
                                    {hasHeading ? (
                                      <>
                                        <span className="font-label text-label-sm uppercase tracking-wide text-primary mr-1.5">
                                          {line.slice(0, colonIdx + 1)}
                                        </span>
                                        <span>{line.slice(colonIdx + 1).trim()}</span>
                                      </>
                                    ) : (
                                      line
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    ) : (
                      <p className="font-body text-body-sm text-outline">
                        Spoiler hidden. Tap &ldquo;Reveal Spoiler&rdquo; to read the Doomsday lore
                        breakdown.
                      </p>
                    )}
                  </>
                )}

                {tab === 'recap' && (
                  <div className="flex flex-col gap-3">
                    {detail.tagline && (
                      <p className="font-body text-body-sm italic text-tertiary">
                        &ldquo;{detail.tagline}&rdquo;
                      </p>
                    )}
                    <p className="font-body text-body-md text-on-surface-variant leading-relaxed">
                      {detail.overview ||
                        'No overview synced yet. Run TMDB sync or edit manually in Admin.'}
                    </p>
                    <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3 pt-2 border-t border-outline-variant/60 text-body-sm">
                      <div>
                        <dt className="font-label text-label-sm uppercase text-outline">Release</dt>
                        <dd className="font-mono text-mono-sm text-on-surface mt-0.5">
                          {detail.releaseDate || detail.releaseYear}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-label text-label-sm uppercase text-outline">Rating</dt>
                        <dd className="font-mono text-mono-sm text-on-surface mt-0.5">
                          {detail.ageRating || 'PG-13'}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-label text-label-sm uppercase text-outline">Studio</dt>
                        <dd className="font-body text-body-sm text-on-surface mt-0.5">
                          {detail.studio || 'Marvel Studios'}
                        </dd>
                      </div>
                    </dl>
                    {detail.trailerKey && detail.ottUrl && (
                      <a
                        href={`https://www.youtube.com/watch?v=${encodeURIComponent(detail.trailerKey)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="self-start min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 rounded bg-surface-container-high border border-outline-variant font-label text-label-sm text-primary hover:bg-surface-bright"
                      >
                        <span className="material-symbols-outlined text-title-md">smart_display</span>
                        <span>Watch YouTube Trailer</span>
                      </a>
                    )}
                  </div>
                )}

                {tab === 'moments' && (
                  <div className="flex flex-col gap-3">
                    <h3 className="font-title text-title-md text-on-surface">
                      End-Credit &amp; Post-Credit Scenes
                    </h3>
                    {detail.postCreditNotes ? (
                      <div className="flex flex-col gap-2.5">
                        {detail.postCreditNotes.split('\n').filter(Boolean).map((line, i) => {
                          const colonIdx = line.indexOf(':');
                          const hasHeading = colonIdx > 0 && colonIdx < 42;
                          return (
                            <div
                              key={i}
                              className="rounded-md bg-surface-container border border-outline-variant/70 px-3.5 py-2.5 text-body-md text-on-surface-variant leading-relaxed"
                            >
                              {hasHeading ? (
                                <>
                                  <span className="font-label text-label-sm uppercase tracking-wider text-tertiary block mb-1">
                                    {line.slice(0, colonIdx)}
                                  </span>
                                  <span>{line.slice(colonIdx + 1).trim()}</span>
                                </>
                              ) : (
                                line
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="font-body text-body-md text-on-surface-variant">
                        No end-credit or post-credit scene notes stored for this title yet.
                      </p>
                    )}
                    {detail.detailsSnapshot.episodesSummary.length > 0 && (
                      <div className="flex flex-col gap-1.5 pt-2 border-t border-outline-variant/60 max-h-64 overflow-y-auto">
                        {detail.detailsSnapshot.episodesSummary.map((ep) => (
                          <div
                            key={ep.episodeNumber}
                            className="rounded bg-surface-container border border-outline-variant/60 px-3 py-2 flex items-center justify-between gap-2 text-body-sm"
                          >
                            <div className="min-w-0 truncate">
                              <span className="font-mono text-mono-sm text-primary mr-2">
                                E{String(ep.episodeNumber).padStart(2, '0')}
                              </span>
                              <span className="text-on-surface">{ep.name}</span>
                            </div>
                            <span className="font-mono text-mono-sm text-on-surface-variant shrink-0">
                              {ep.runtime ? `${ep.runtime}m` : '—'}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {tab === 'cast' && (
                  <div className="flex flex-col gap-4">
                    {detail.detailsSnapshot.cast.length > 0 && (
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        {detail.detailsSnapshot.cast.slice(0, 8).map((actor, idx) => (
                          <div
                            key={`${actor.name}-${idx}`}
                            className="rounded bg-surface-container border border-outline-variant/70 overflow-hidden flex flex-col"
                          >
                            <MediaImage
                              pathOrUrl={actor.profilePath}
                              size="w342"
                              alt={actor.name}
                              theme={detail.theme}
                              className="w-full aspect-[3/4] object-cover"
                            />
                            <div className="p-2">
                              <p className="font-title text-body-sm font-semibold text-on-surface truncate">
                                {actor.name}
                              </p>
                              <p className="font-body text-[11px] text-on-surface-variant truncate">
                                {actor.character}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                    {galleryPaths.length > 0 && (
                      <div className="grid grid-cols-2 gap-2">
                        {galleryPaths.slice(0, 4).map((path, idx) => (
                          <div
                            key={`${path}-${idx}`}
                            className="rounded overflow-hidden border border-outline-variant/70 aspect-video bg-surface-container-lowest"
                          >
                            <MediaImage
                              pathOrUrl={path}
                              size="w780"
                              alt={`${detail.title} backdrop ${idx + 1}`}
                              theme={detail.theme}
                              className="w-full h-full object-cover"
                            />
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </article>
            </section>

            {/* Bottom Prev / Next Timeline Navigation */}
            <nav aria-label="Adjacent Titles" className="grid grid-cols-2 gap-3 pt-1">
              {prevTitle ? (
                <button
                  type="button"
                  onClick={() => onOpenTitle(prevTitle.slug)}
                  className="min-h-[46px] rounded-md bg-surface-container-low border border-outline-variant px-3 py-2 flex items-center gap-1.5 text-on-surface-variant hover:text-on-surface hover:border-primary/60 text-left transition-colors"
                >
                  <span className="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">
                    chevron_left
                  </span>
                  <span className="font-label text-label-sm truncate">
                    #{String(prevTitle.order).padStart(2, '0')} {prevTitle.title}
                  </span>
                </button>
              ) : (
                <div />
              )}
              {nextTitle ? (
                <button
                  type="button"
                  onClick={() => onOpenTitle(nextTitle.slug)}
                  className="min-h-[46px] rounded-md bg-surface-container-low border border-outline-variant px-3 py-2 flex items-center justify-end gap-1.5 text-on-surface-variant hover:text-on-surface hover:border-primary/60 text-right transition-colors"
                >
                  <span className="font-label text-label-sm truncate">
                    #{String(nextTitle.order).padStart(2, '0')} {nextTitle.title}
                  </span>
                  <span className="material-symbols-outlined text-title-md shrink-0" aria-hidden="true">
                    chevron_right
                  </span>
                </button>
              ) : (
                <div />
              )}
            </nav>
          </>
        )}
      </div>
    </div>
  );
}
