import { useMemo, useState } from 'react';
import type { ProgressStatus, TitleListItem, TitleType } from '../../../shared/types';
import { formatRuntime } from '../../lib/userPreferences';
import { MediaImage } from '../MediaImage';

interface TimelineViewProps {
  titles: TitleListItem[];
  loading: boolean;
  onOpenTitle: (slug: string) => void;
  onUpdateProgress: (slug: string, status: ProgressStatus) => Promise<void>;
}

const TYPE_FILTERS: { id: 'all' | TitleType; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'movie', label: 'Movies' },
  { id: 'series', label: 'Series' },
  { id: 'one-shot', label: 'One-Shots' },
  { id: 'special', label: 'Specials' },
];

export function TimelineView({
  titles,
  loading,
  onOpenTitle,
  onUpdateProgress,
}: TimelineViewProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<'all' | TitleType>('all');
  const [busySlug, setBusySlug] = useState<string | null>(null);

  const watchedCount = useMemo(
    () => titles.filter((t) => t.progress?.status === 'watched').length,
    [titles]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return titles.filter((t) => {
      if (typeFilter !== 'all' && t.type !== typeFilter) return false;
      if (q) {
        const hay = `${t.order} ${t.title} ${t.originalTitle} ${t.saga} ${t.releaseYear}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [titles, search, typeFilter]);

  const sagaGroups = useMemo(() => {
    const groups: { saga: string; items: TitleListItem[]; watched: number }[] = [];
    const indexBySaga = new Map<string, number>();
    for (const item of filtered) {
      const idx = indexBySaga.get(item.saga);
      if (idx === undefined) {
        indexBySaga.set(item.saga, groups.length);
        groups.push({
          saga: item.saga,
          items: [item],
          watched: item.progress?.status === 'watched' ? 1 : 0,
        });
      } else {
        groups[idx].items.push(item);
        if (item.progress?.status === 'watched') groups[idx].watched += 1;
      }
    }
    return groups;
  }, [filtered]);

  async function cycleStatus(title: TitleListItem) {
    const curr: ProgressStatus = title.progress?.status || 'unwatched';
    const next: ProgressStatus = curr === 'watched' ? 'unwatched' : 'watched';
    setBusySlug(title.slug);
    try {
      await onUpdateProgress(title.slug, next);
    } finally {
      setBusySlug(null);
    }
  }

  return (
    <div className="flex flex-col gap-section max-w-md md:max-w-4xl w-full mx-auto">
      {/* Header */}
      <div className="flex items-center justify-between">
        <h1 className="font-headline text-headline-lg-mobile md:text-headline-lg text-on-surface">
          MCU TIMELINE
        </h1>
        <span className="font-mono text-mono-sm text-primary">
          {watchedCount} / {titles.length} Watched
        </span>
      </div>

      {/* Search & Filters */}
      <section aria-label="Timeline Filters" className="flex flex-col gap-2.5">
        <div className="relative">
          <span
            className="material-symbols-outlined text-title-md text-outline absolute left-3 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          >
            search
          </span>
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search MCU titles"
            placeholder={`Search ${titles.length || 81} MCU titles...`}
            className="w-full min-h-[44px] pl-10 pr-3 py-2.5 rounded-md bg-surface-container-low border border-outline-variant text-on-surface placeholder-outline font-body text-body-md focus:border-primary focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-2 overflow-x-auto pb-1">
          {TYPE_FILTERS.map((chip) => {
            const active = typeFilter === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                aria-pressed={active}
                onClick={() => setTypeFilter(chip.id)}
                className={`shrink-0 min-h-[44px] inline-flex items-center px-4 py-2 rounded-full font-label text-label-sm uppercase transition-colors ${
                  active
                    ? 'bg-primary text-on-primary'
                    : 'bg-surface-container-high text-on-surface border border-outline-variant hover:bg-surface-bright'
                }`}
              >
                <span>{chip.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Collapsible Sagas */}
      {loading && titles.length === 0 ? (
        <div className="flex flex-col gap-2.5 animate-pulse">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="h-20 rounded-md bg-surface-container-low border border-outline-variant" />
          ))}
        </div>
      ) : sagaGroups.length === 0 ? (
        <div className="rounded-md bg-surface-container-low border border-outline-variant p-6 text-center">
          <span className="material-symbols-outlined text-headline-lg text-outline">movie_filter</span>
          <p className="font-title text-title-md text-on-surface mt-2">No matching titles found</p>
          <p className="font-body text-body-sm text-on-surface-variant mt-1">
            {titles.length === 0
              ? 'Catalog is currently empty. Seed the 81 MCU titles from the Admin Console.'
              : 'Try adjusting your search or clearing filters.'}
          </p>
        </div>
      ) : (
        <div className="flex flex-col gap-section">
          {sagaGroups.map((group, groupIdx) => {
            const allWatched = group.watched === group.items.length && group.items.length > 0;
            return (
              <details key={group.saga} open className="group flex flex-col gap-2">
                <summary className="list-none cursor-pointer min-h-[44px] flex items-center justify-between py-2 border-b border-outline-variant">
                  <div className="flex items-center gap-2">
                    <span
                      className={`material-symbols-outlined text-title-md transition-transform group-open:rotate-0 -rotate-90 ${
                        groupIdx === 0 ? 'text-tertiary' : 'text-primary'
                      }`}
                      aria-hidden="true"
                    >
                      expand_more
                    </span>
                    <h2 className="font-headline text-headline-md text-on-surface uppercase">
                      {group.saga.toLowerCase().startsWith('the ') ? group.saga : `THE ${group.saga}`}
                    </h2>
                  </div>
                  <span
                    className={`font-mono text-mono-sm ${
                      allWatched ? 'text-primary' : 'text-on-surface-variant'
                    }`}
                  >
                    {group.watched} / {group.items.length}
                  </span>
                </summary>

                <div className="flex flex-col md:grid md:grid-cols-2 gap-2.5 pt-2">
                  {group.items.map((item) => {
                    const status: ProgressStatus = item.progress?.status || 'unwatched';
                    const orderColor =
                      status === 'watched'
                        ? 'text-primary'
                        : status === 'watching'
                          ? 'text-tertiary'
                          : 'text-outline';
                    const badgeStyle =
                      status === 'watched'
                        ? 'bg-primary-container text-on-primary-container'
                        : status === 'watching'
                          ? 'bg-tertiary-container text-on-tertiary-container'
                          : 'bg-surface-container-high text-on-surface-variant';
                    const statusLabel =
                      status === 'watched' ? 'Watched' : status === 'watching' ? 'Watching' : 'To Watch';
                    const typeDisplay = item.type.charAt(0).toUpperCase() + item.type.slice(1);

                    return (
                      <article
                        key={item.slug}
                        className={`rounded-md p-3 flex items-center gap-3 border transition-colors ${
                          status === 'watching'
                            ? 'bg-surface-container border-primary/60'
                            : 'bg-surface-container-low border-outline-variant/60'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => onOpenTitle(item.slug)}
                          className="shrink-0 rounded-sm overflow-hidden border border-outline-variant focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
                        >
                          <MediaImage
                            pathOrUrl={item.images.posterPath}
                            size="w342"
                            alt={`${item.title} thumbnail`}
                            theme={item.theme}
                            className="w-12 h-16 object-cover"
                          />
                        </button>

                        <button
                          type="button"
                          onClick={() => onOpenTitle(item.slug)}
                          className="flex-1 min-w-0 text-left"
                        >
                          <div className="flex items-center gap-2">
                            <span className={`font-mono text-mono-sm ${orderColor}`}>
                              #{String(item.order).padStart(2, '0')}
                            </span>
                            <span
                              className={`px-2 py-0.5 rounded-full font-label text-label-sm uppercase ${badgeStyle}`}
                            >
                              {statusLabel}
                            </span>
                          </div>
                          <h3 className="font-title text-title-md text-on-surface truncate hover:text-primary transition-colors">
                            {item.title}
                          </h3>
                          <p className="font-body text-body-sm text-on-surface-variant truncate">
                            {typeDisplay}
                            {item.episodeCount ? ` • ${item.episodeCount} eps` : ''} •{' '}
                            {formatRuntime(item.runtimeMinutes)}
                          </p>
                        </button>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {item.ottUrl ? (
                            <a
                              href={item.ottUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              aria-label={`Watch ${item.title} on Hotstar`}
                              className="inline-flex items-center justify-center w-11 h-11 rounded bg-surface-container-high border border-outline-variant text-primary hover:bg-surface-bright transition-colors"
                            >
                              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                                open_in_new
                              </span>
                            </a>
                          ) : (
                            <button
                              type="button"
                              onClick={() => onOpenTitle(item.slug)}
                              aria-label={`Open ${item.title} details`}
                              className="inline-flex items-center justify-center w-11 h-11 rounded bg-surface-container-high border border-outline-variant text-primary hover:bg-surface-bright transition-colors"
                            >
                              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                                open_in_new
                              </span>
                            </button>
                          )}

                          <button
                            type="button"
                            disabled={busySlug === item.slug}
                            onClick={() => cycleStatus(item)}
                            aria-label={`Toggle watched status for ${item.title}`}
                            className={`inline-flex items-center justify-center w-11 h-11 rounded transition-transform active:scale-90 ${
                              status === 'watched'
                                ? 'bg-primary-container text-on-primary-container'
                                : status === 'watching'
                                  ? 'bg-primary text-on-primary'
                                  : 'bg-surface-container-high border border-outline-variant text-on-surface-variant hover:text-primary'
                            }`}
                          >
                            <span
                              className={`material-symbols-outlined text-title-md ${
                                status === 'watched' ? 'material-symbols-filled' : ''
                              }`}
                              aria-hidden="true"
                            >
                              {status === 'watched'
                                ? 'check_circle'
                                : status === 'watching'
                                  ? 'check'
                                  : 'radio_button_unchecked'}
                            </span>
                          </button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </details>
            );
          })}
        </div>
      )}
    </div>
  );
}
