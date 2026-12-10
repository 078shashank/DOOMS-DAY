/**
 * Verified direct JioHotstar movie URLs for MCU catalog entries and smart OTT resolver.
 * Never falls back to a generic brand/homepage hub when a specific movie URL or title search can be used.
 */

export const HOTSTAR_DIRECT_MOVIE_URLS: Record<string, string> = {
  // X-Men Universe
  'x-men': 'https://www.hotstar.com/in/explore?search_query=X-Men%202000',
  'x2-x-men-united': 'https://www.hotstar.com/in/explore?search_query=X-Men%20United',

  // Phase 1
  'iron-man': 'https://www.hotstar.com/in/movies/iron-man/1660000038',
  'the-incredible-hulk': 'https://www.hotstar.com/in/movies/the-incredible-hulk/1000046231',
  'iron-man-2': 'https://www.hotstar.com/in/movies/iron-man-2/1660000039',
  thor: 'https://www.hotstar.com/in/movies/thor/1660000044',
  'captain-america-the-first-avenger':
    'https://www.hotstar.com/in/movies/captain-america-the-first-avenger/1660000034',
  'the-avengers': 'https://www.hotstar.com/in/movies/marvels-the-avengers/1660000015',

  // Phase 2
  'iron-man-3': 'https://www.hotstar.com/in/movies/iron-man-3/1660000042',
  'thor-the-dark-world': 'https://www.hotstar.com/in/movies/thor-the-dark-world/1260018142',
  'captain-america-the-winter-soldier':
    'https://www.hotstar.com/in/movies/captain-america-the-winter-soldier/1260016410',
  'guardians-of-the-galaxy': 'https://www.hotstar.com/in/movies/guardians-of-the-galaxy/1260018294',
  'avengers-age-of-ultron': 'https://www.hotstar.com/in/movies/marvels-avengers-age-of-ultron/1260018315',
  'daredevil-season-1': 'https://www.hotstar.com/in/shows/marvels-daredevil/1260091261',
  'ant-man': 'https://www.hotstar.com/in/movies/ant-man/1260018141',

  // Phase 3
  'daredevil-season-2': 'https://www.hotstar.com/in/shows/marvels-daredevil/1260091261',
  'captain-america-civil-war': 'https://www.hotstar.com/in/movies/captain-america-civil-war/1260016768',
  'doctor-strange': 'https://www.hotstar.com/in/movies/doctor-strange/1260018179',
  'guardians-of-the-galaxy-vol-2':
    'https://www.hotstar.com/in/movies/guardians-of-the-galaxy-vol-2/1260018295',
  'spider-man-homecoming': 'https://www.hotstar.com/in/movies/spider-man-homecoming/1271667616',
  'thor-ragnarok': 'https://www.hotstar.com/in/movies/thor-ragnarok/1660010577',
  'black-panther': 'https://www.hotstar.com/in/movies/black-panther/1660010672',
  'avengers-infinity-war': 'https://www.hotstar.com/in/movies/avengers-infinity-war/1660010677',
  'ant-man-and-the-wasp': 'https://www.hotstar.com/in/movies/ant-man-and-the-wasp/1660010696',
  'daredevil-season-3': 'https://www.hotstar.com/in/shows/marvels-daredevil/1260091261',
  'captain-marvel': 'https://www.hotstar.com/in/movies/captain-marvel/1260014878',
  'avengers-endgame': 'https://www.hotstar.com/in/movies/avengers-endgame/1260013556',
  'spider-man-far-from-home': 'https://www.hotstar.com/in/movies/spider-man-far-from-home/1271663449',

  // Phase 4
  'wandavision-season-1': 'https://www.hotstar.com/in/shows/wandavision/1260051344',
  'the-falcon-and-the-winter-soldier-season-1':
    'https://www.hotstar.com/in/shows/the-falcon-and-the-winter-soldier/1260055670',
  'loki-season-1': 'https://www.hotstar.com/in/shows/loki/1260063451',
  'black-widow': 'https://www.hotstar.com/in/movies/black-widow/1260067485',
  'what-if-season-1': 'https://www.hotstar.com/in/shows/what-if/1260066057',
  'shang-chi-and-the-legend-of-the-ten-rings':
    'https://www.hotstar.com/in/movies/shangchi-and-the-legend-of-the-ten-rings/1260072682',
  eternals: 'https://www.hotstar.com/in/movies/eternals/1260077949',
  'hawkeye-season-1': 'https://www.hotstar.com/in/shows/hawkeye/1260073683',
  'spider-man-no-way-home': 'https://www.hotstar.com/in/movies/spider-man-no-way-home/1271661204',
  'moon-knight-season-1': 'https://www.hotstar.com/in/shows/moon-knight/1260089681',
  'doctor-strange-in-the-multiverse-of-madness':
    'https://www.hotstar.com/in/movies/doctor-strange-in-the-multiverse-of-madness/1260103761',
  'ms-marvel-season-1': 'https://www.hotstar.com/in/shows/ms-marvel/1260098459',
  'thor-love-and-thunder': 'https://www.hotstar.com/in/movies/thor-love-and-thunder/1260110008',
  'werewolf-by-night': 'https://www.hotstar.com/in/movies/werewolf-by-night/1260111093',
  'black-panther-wakanda-forever':
    'https://www.hotstar.com/in/movies/black-panther-wakanda-forever/1260118821',
  'the-guardians-of-the-galaxy-holiday-special':
    'https://www.hotstar.com/in/movies/the-guardians-of-the-galaxy-holiday-special/1260111097',

  // Phase 5
  'ant-man-and-the-wasp-quantumania':
    'https://www.hotstar.com/in/movies/ant-man-and-the-wasp-quantumania/1260140795',
  'guardians-of-the-galaxy-vol-3':
    'https://www.hotstar.com/in/movies/guardians-of-the-galaxy-vol-3/1260143699',
  'loki-season-2': 'https://www.hotstar.com/in/shows/loki/1260063451',
  'the-marvels': 'https://www.hotstar.com/in/movies/the-marvels/1260167860',
  'what-if-season-2': 'https://www.hotstar.com/in/shows/what-if/1260066057',
  'deadpool-and-wolverine': 'https://www.hotstar.com/in/movies/deadpool-and-wolverine/1271305185',
  'what-if-season-3': 'https://www.hotstar.com/in/shows/what-if/1260066057',
  'captain-america-brave-new-world':
    'https://www.hotstar.com/in/movies/captain-america-brave-new-world/1271337438',
  thunderbolts: 'https://www.hotstar.com/in/explore?search_query=Thunderbolts',
  'daredevil-born-again-season-1': 'https://www.hotstar.com/in/shows/daredevil-born-again/1271337449',

  // Phase 6
  'the-fantastic-four-first-steps':
    'https://www.hotstar.com/in/movies/the-fantastic-four-first-steps/1271406275',
  'wonder-man-season-1': 'https://www.hotstar.com/in/shows/wonder-man/1271460125',
  'daredevil-born-again-season-2': 'https://www.hotstar.com/in/shows/daredevil-born-again/1271337449',
  'visionquest-season-1': 'https://www.hotstar.com/in/explore?search_query=VisionQuest',
  'avengers-doomsday': 'https://www.hotstar.com/in/explore?search_query=Avengers%20Doomsday',
};

/**
 * Returns true if a URL points to a generic streaming homepage / brand hub instead of a specific movie.
 */
export function isGenericHubOttUrl(rawUrl: string): boolean {
  const trimmed = rawUrl.trim();
  if (!trimmed) return true;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    const path = parsed.pathname.toLowerCase().replace(/\/+$/, '');

    if (host.includes('disneyplus.com')) {
      return !path || path === '/home' || path.startsWith('/brand/') || path === '/movies';
    }
    if (host.includes('hotstar.com')) {
      const hasSearch = Boolean(parsed.searchParams.get('search_query'));
      if (hasSearch) return false;
      const isSpecificMovieOrShow =
        /^\/(?:[a-z]{2}\/)?(?:movies|shows)\/[^/]+\/\d+/.test(path);
      return !isSpecificMovieOrShow;
    }
    if (host.includes('sonypictures.com') && path === '/movies/spiderman') {
      return true;
    }
    return false;
  } catch {
    return true;
  }
}

/**
 * Resolves the direct movie-specific OTT URL for a title.
 * Preserves any explicit movie-specific admin URL; upgrades generic brand/hub URLs to the direct Hotstar movie page.
 */
export function resolveDirectOttUrl(
  slug: string,
  title: string,
  storedOttUrl?: string | null
): string {
  const cleaned = String(storedOttUrl || '').trim();
  if (cleaned && !isGenericHubOttUrl(cleaned)) {
    return cleaned;
  }

  const direct = HOTSTAR_DIRECT_MOVIE_URLS[slug];
  if (direct) {
    return direct;
  }

  const queryTitle = (title || slug.replace(/-/g, ' ')).trim();
  return `https://www.hotstar.com/in/explore?search_query=${encodeURIComponent(queryTitle)}`;
}

export function getOttButtonLabel(ottUrl: string): string {
  const lower = (ottUrl || '').toLowerCase();
  if (lower.includes('hotstar.com')) return 'Open on Hotstar';
  if (lower.includes('disneyplus.com')) return 'Open on Disney+';
  if (lower.includes('primevideo.com') || lower.includes('amazon.com')) return 'Open on Prime Video';
  if (lower.includes('netflix.com')) return 'Open on Netflix';
  if (lower.includes('tv.apple.com')) return 'Open on Apple TV';
  if (lower.includes('hulu.com')) return 'Open on Hulu';
  if (lower.includes('max.com')) return 'Open on Max';
  return 'Watch Movie';
}
