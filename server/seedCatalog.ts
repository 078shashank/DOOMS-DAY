import type { MediaType, TitleTheme, TitleType } from '../shared/types.js';
import { resolveDirectOttUrl } from '../shared/ottLinks.js';

export interface SeedTitleEntry {
  slug: string;
  order: number;
  title: string;
  tmdbSearchQuery?: string;
  releaseYear: number;
  releaseDate: string;
  saga: string;
  type: TitleType;
  mediaType: MediaType;
  seasonNumber: number | null;
  episodeCount: number | null;
  runtimeMinutes: number;
  status: string;
  ottUrl: string;
  theme: TitleTheme;
  postCreditNotes: string;
  notes: string;
}

const THEME_XMEN: TitleTheme = { primaryAccent: '#EAB308', secondaryAccent: '#1D4ED8', particleStyle: 'sparks', emblem: 'xmen' };
const THEME_CAP: TitleTheme = { primaryAccent: '#1D4ED8', secondaryAccent: '#DC2626', particleStyle: 'sparks', emblem: 'shield' };
const THEME_AVENGERS: TitleTheme = { primaryAccent: '#B91C1C', secondaryAccent: '#F59E0B', particleStyle: 'arc-glow', emblem: 'avengers' };
const THEME_WANDA: TitleTheme = { primaryAccent: '#BE123C', secondaryAccent: '#F43F5E', particleStyle: 'chaos', emblem: 'scarlet' };
const THEME_MULTIVERSE: TitleTheme = { primaryAccent: '#10B981', secondaryAccent: '#FBBF24', particleStyle: 'timelines', emblem: 'tva' };
const THEME_SHANGCHI: TitleTheme = { primaryAccent: '#DC2626', secondaryAccent: '#F59E0B', particleStyle: 'rings', emblem: 'rings' };
const THEME_SPIDEY: TitleTheme = { primaryAccent: '#E11D48', secondaryAccent: '#2563EB', particleStyle: 'sparks', emblem: 'web' };
const THEME_MYSTIC: TitleTheme = { primaryAccent: '#D97706', secondaryAccent: '#0F766E', particleStyle: 'runes', emblem: 'sanctum' };
const THEME_WAKANDA: TitleTheme = { primaryAccent: '#6D28D9', secondaryAccent: '#C084FC', particleStyle: 'vibranium', emblem: 'panther' };
const THEME_DEADPOOL: TitleTheme = { primaryAccent: '#DC2626', secondaryAccent: '#EAB308', particleStyle: 'sparks', emblem: 'claws' };
const THEME_THUNDERBOLTS: TitleTheme = { primaryAccent: '#334155', secondaryAccent: '#EAB308', particleStyle: 'embers', emblem: 'star' };
const THEME_F4: TitleTheme = { primaryAccent: '#0284C7', secondaryAccent: '#E2E8F0', particleStyle: 'cosmic', emblem: 'four' };
const THEME_VISION: TitleTheme = { primaryAccent: '#06B6D4', secondaryAccent: '#A855F7', particleStyle: 'quantum', emblem: 'mind' };

interface RawSeedTuple {
  slug: string;
  title: string;
  tmdbSearchQuery?: string;
  year: number;
  releaseDate: string;
  saga: string;
  type: TitleType;
  mediaType: MediaType;
  seasonNumber?: number | null;
  episodeCount?: number | null;
  runtime: number;
  status?: string;
  ottUrl?: string;
  theme: TitleTheme;
  notes: string;
  postCredit: string;
}

/**
 * Curated 18-title Road to Doomsday essential marathon catalog
 * covering Fox X-Men origins, core Infinity Saga Avengers pillars, and essential Multiverse Saga chapters.
 */
const RAW_MCU_18: RawSeedTuple[] = [
  {
    slug: 'x-men',
    title: 'X-Men',
    tmdbSearchQuery: 'X-Men',
    year: 2000,
    releaseDate: '2000-07-14',
    saga: 'X-Men Universe',
    type: 'movie',
    mediaType: 'movie',
    runtime: 104,
    theme: THEME_XMEN,
    notes: 'Establishes the classic Fox X-Men universe—Professor Charles Xavier, Magneto, Cyclops, Jean Grey, Storm, Mystique, and Wolverine—whose surviving universe converges with the MCU ahead of Avengers: Doomsday.',
    postCredit: 'Mid-Credit Scene: None.\nPost-Credit Scene: None.',
  },
  {
    slug: 'x2-x-men-united',
    title: 'X2: X-Men United',
    tmdbSearchQuery: 'X2',
    year: 2003,
    releaseDate: '2003-05-02',
    saga: 'X-Men Universe',
    type: 'movie',
    mediaType: 'movie',
    runtime: 134,
    theme: THEME_XMEN,
    notes: 'Introduces Nightcrawler, expands Weapon X and Wolverine’s past, and deepens the mutant alliance between Xavier’s X-Men and Magneto’s Brotherhood—key legacy characters returning for Doomsday.',
    postCredit: 'Mid-Credit Scene: None.\nPost-Credit Scene: None (ends with the Phoenix silhouette rising beneath Alkali Lake just before the credits).',
  },
  {
    slug: 'captain-america-the-first-avenger',
    title: 'Captain America: The First Avenger',
    year: 2011,
    releaseDate: '2011-07-22',
    saga: 'Phase 1',
    type: 'movie',
    mediaType: 'movie',
    runtime: 124,
    theme: THEME_CAP,
    notes: 'Introduces Steve Rogers, Bucky Barnes, Peggy Carter, and the Tesseract (Space Stone), laying the emotional and thematic foundation of the Avengers.',
    postCredit:
      'Mid-Credit Scene: None.\nPost-Credit Scene: Steve Rogers punches through a heavy bag in a gym when Nick Fury arrives to recruit him for a mission to save the world, followed by the first teaser montage for The Avengers.',
  },
  {
    slug: 'the-avengers',
    title: 'The Avengers',
    tmdbSearchQuery: 'The Avengers',
    year: 2012,
    releaseDate: '2012-05-04',
    saga: 'Phase 1',
    type: 'movie',
    mediaType: 'movie',
    runtime: 143,
    theme: THEME_AVENGERS,
    notes: 'Assembles Earth’s Mightiest Heroes for the Battle of New York against Loki and the Chitauri, creating the pivotal 2012 branch timeline revisited in Endgame and Loki.',
    postCredit:
      'Mid-Credit Scene: The Other reports to his master that Earth’s humans are unruly and to challenge them is to court Death—as Thanos turns and smiles.\nPost-Credit Scene: The exhausted Avengers sit silently eating shawarma together in a wrecked restaurant.',
  },
  {
    slug: 'avengers-infinity-war',
    title: 'Avengers: Infinity War',
    year: 2018,
    releaseDate: '2018-04-27',
    saga: 'Phase 3',
    type: 'movie',
    mediaType: 'movie',
    runtime: 149,
    theme: THEME_AVENGERS,
    notes: 'Thanos collects all six Infinity Stones, kills Vision and Loki, and erases half of all life in the universe, setting up the time-heist fallout that fractures the multiverse.',
    postCredit:
      'Mid-Credit Scene: None.\nPost-Credit Scene: As people begin turning to dust in the streets, Maria Hill disintegrates and Nick Fury triggers an emergency cosmic pager before turning to dust—displaying Captain Marvel’s insignia.',
  },
  {
    slug: 'avengers-endgame',
    title: 'Avengers: Endgame',
    year: 2019,
    releaseDate: '2019-04-26',
    saga: 'Phase 3',
    type: 'movie',
    mediaType: 'movie',
    runtime: 181,
    theme: THEME_AVENGERS,
    notes: 'The Time Heist restores the universe, Tony Stark makes the ultimate sacrifice, Steve Rogers passes the shield to Sam Wilson, and a 2012 variant of Loki escapes with the Tesseract.',
    postCredit:
      'Mid-Credit Scene: None.\nPost-Credit Scene: No visual scene—at the very end of the credits, the metallic clanging sound of Tony Stark forging the Mark I armor in Iron Man echoes in tribute.',
  },
  {
    slug: 'wandavision-season-1',
    title: 'WandaVision',
    tmdbSearchQuery: 'WandaVision',
    year: 2021,
    releaseDate: '2021-01-15',
    saga: 'Phase 4',
    type: 'series',
    mediaType: 'tv',
    seasonNumber: 1,
    episodeCount: 9,
    runtime: 350,
    theme: THEME_WANDA,
    notes: 'Wanda Maximoff awakens as the Scarlet Witch, acquires the Darkhold, and restores the memories of White Vision—leading directly into Multiverse of Madness and VisionQuest.',
    postCredit:
      'Episode 9 Mid-Credit Scene: A Skrull agent summons Monica Rambeau to a theater and points skyward, telling her an old friend of her mother wants to meet her up in space.\nEpisode 9 Post-Credit Scene: In a remote mountain cabin, Wanda’s astral form studies the Darkhold until she hears Billy and Tommy crying out for help across the multiverse.',
  },
  {
    slug: 'loki-season-1',
    title: 'Loki – Season 1',
    tmdbSearchQuery: 'Loki',
    year: 2021,
    releaseDate: '2021-06-09',
    saga: 'Phase 4',
    type: 'series',
    mediaType: 'tv',
    seasonNumber: 1,
    episodeCount: 6,
    runtime: 285,
    theme: THEME_MULTIVERSE,
    notes: 'Introduces the Time Variance Authority (TVA), pruned variants, and He Who Remains; Sylvie’s kill unleashes the Multiverse and infinite branching timelines.',
    postCredit:
      'Episode 4 Mid-Credit Scene: After being pruned, Loki wakes up in the Void surrounded by four Loki variants.\nEpisode 6 Mid-Credit Scene: A TVA file is stamped confirming "Loki will return in Season 2."',
  },
  {
    slug: 'shang-chi-and-the-legend-of-the-ten-rings',
    title: 'Shang-Chi and the Legend of the Ten Rings',
    year: 2021,
    releaseDate: '2021-09-03',
    saga: 'Phase 4',
    type: 'movie',
    mediaType: 'movie',
    runtime: 132,
    theme: THEME_SHANGCHI,
    notes: 'Introduces Shang-Chi and the Ten Rings—ancient artifacts older than recorded history that emit a mysterious multiversal beacon.',
    postCredit:
      'Mid-Credit Scene: Wong brings Shang-Chi and Katy to Kamar-Taj to meet Bruce Banner and Carol Danvers via hologram; they discover the Ten Rings are broadcasting an unknown cosmic beacon.\nPost-Credit Scene: Xialing assumes leadership of the Ten Rings organization and rebuilds it into a new global force.',
  },
  {
    slug: 'spider-man-no-way-home',
    title: 'Spider-Man: No Way Home',
    year: 2021,
    releaseDate: '2021-12-17',
    saga: 'Phase 4',
    type: 'movie',
    mediaType: 'movie',
    runtime: 148,
    theme: THEME_SPIDEY,
    notes: 'Doctor Strange’s botched memory spell tears open the multiverse, uniting three Spider-Men and showing how fragile dimensional walls have become.',
    postCredit:
      'Mid-Credit Scene: Eddie Brock and Venom are pulled back to their own universe, leaving behind a small piece of the Venom symbiote on the bar counter in Earth-616.\nPost-Credit Scene: Full teaser preview for Doctor Strange in the Multiverse of Madness.',
  },
  {
    slug: 'doctor-strange-in-the-multiverse-of-madness',
    title: 'Doctor Strange in the Multiverse of Madness',
    year: 2022,
    releaseDate: '2022-05-06',
    saga: 'Phase 4',
    type: 'movie',
    mediaType: 'movie',
    runtime: 126,
    theme: THEME_MYSTIC,
    notes: 'Defines Incursions—catastrophic collisions between two universes caused by dreamwalking and multiversal interference—and introduces Earth-838’s Illuminati.',
    postCredit:
      'Mid-Credit Scene: Clea opens a rift into the Dark Dimension in front of Stephen Strange, tells him he caused an Incursion, and recruits him to help fix it as Strange’s third eye opens.\nPost-Credit Scene: Earth-838’s Pizza Poppa finally stops punching himself and declares "It’s over!"',
  },
  {
    slug: 'black-panther-wakanda-forever',
    title: 'Black Panther: Wakanda Forever',
    year: 2022,
    releaseDate: '2022-11-11',
    saga: 'Phase 4',
    type: 'movie',
    mediaType: 'movie',
    runtime: 161,
    theme: THEME_WAKANDA,
    notes: 'Shuri takes up the Black Panther mantle and establishes a tense geopolitical alliance with Namor and Talokan—both key factions returning in Avengers: Doomsday.',
    postCredit:
      'Mid-Credit Scene: In Haiti, Nakia introduces Shuri to T’Challa’s young son, Toussaint, whose Wakandan name is Prince T’Challa.\nPost-Credit Scene: None.',
  },
  {
    slug: 'loki-season-2',
    title: 'Loki – Season 2',
    tmdbSearchQuery: 'Loki',
    year: 2023,
    releaseDate: '2023-10-05',
    saga: 'Phase 5',
    type: 'series',
    mediaType: 'tv',
    seasonNumber: 2,
    episodeCount: 6,
    runtime: 295,
    theme: THEME_MULTIVERSE,
    notes: 'Loki destroys the Temporal Loom and ascends to the throne at the End of Time as the God of Stories, physically weaving and sustaining the Multiverse Tree.',
    postCredit:
      'Episode 1 Post-Credit Scene: Sylvie steps through a Timedoor to 1982 Broxton, Oklahoma and visits a McDonald’s.\nSeason 2 Finale: No post-credit scene—closes on Loki holding the glowing World Tree of timelines at the End of Time.',
  },
  {
    slug: 'deadpool-and-wolverine',
    title: 'Deadpool & Wolverine',
    year: 2024,
    releaseDate: '2024-07-26',
    saga: 'Phase 5',
    type: 'movie',
    mediaType: 'movie',
    runtime: 128,
    theme: THEME_DEADPOOL,
    notes: 'Introduces Anchor Beings, links the Fox X-Men timeline (Earth-10005) directly to the TVA and the Void, and brings Deadpool, Wolverine, and X-23 into MCU continuity.',
    postCredit:
      'Mid-Credit Scene: Behind-the-scenes tribute montage celebrating 20th Century Fox’s Marvel legacy.\nPost-Credit Scene: Deadpool plays TVA security footage proving Johnny Storm really did deliver the profanity-laced rant about Cassandra Nova.',
  },
  {
    slug: 'captain-america-brave-new-world',
    title: 'Captain America: Brave New World',
    year: 2025,
    releaseDate: '2025-02-14',
    saga: 'Phase 5',
    type: 'movie',
    mediaType: 'movie',
    runtime: 118,
    theme: THEME_CAP,
    notes: 'Sam Wilson steps up to rebuild the Avengers while global powers fight over Celestial Island’s Adamantium and Samuel Sterns warns of impending multiversal threats.',
    postCredit:
      'Mid-Credit Scene: None.\nPost-Credit Scene: At the Raft, Samuel Sterns warns Sam Wilson that his probabilities predict an imminent attack from "the others"—beings from other worlds across the multiverse.',
  },
  {
    slug: 'thunderbolts',
    title: 'Thunderbolts* (The New Avengers)',
    tmdbSearchQuery: 'Thunderbolts*',
    year: 2025,
    releaseDate: '2025-05-02',
    saga: 'Phase 5',
    type: 'movie',
    mediaType: 'movie',
    runtime: 127,
    theme: THEME_THUNDERBOLTS,
    notes: 'Yelena Belova, Bucky Barnes, Red Guardian, Ghost, U.S. Agent, and Bob/Sentry are publicly unveiled as the New Avengers—establishing the Watchtower team right before the Fantastic Four arrive.',
    postCredit:
      'Mid-Credit Scene: Red Guardian pitches his Wheaties box branding to a shopper in a supermarket.\nPost-Credit Scene: Fourteen months later at the Watchtower, the New Avengers detect an extra-dimensional spacecraft entering Earth-616’s atmosphere—revealing the Fantastic Four’s ship with the giant "4" emblem.',
  },
  {
    slug: 'the-fantastic-four-first-steps',
    title: 'The Fantastic Four: First Steps',
    tmdbSearchQuery: 'The Fantastic Four: First Steps',
    year: 2025,
    releaseDate: '2025-07-25',
    saga: 'Phase 6',
    type: 'movie',
    mediaType: 'movie',
    runtime: 115,
    theme: THEME_F4,
    notes: 'Introduces Reed Richards, Sue Storm, Johnny Storm, Ben Grimm, and Franklin Richards on retro-futuristic Earth-828, directly teeing up Doctor Doom’s arrival in Avengers: Doomsday.',
    postCredit:
      'Mid-Credit Scene: Four years later inside the Baxter Building, Sue Storm returns to find a hooded, green-cloaked figure holding a metallic mask—Victor von Doom—kneeling beside young Franklin Richards.\nPost-Credit Scene: Retro 1960s animated Fantastic Four TV cartoon intro bumper.',
  },
  {
    slug: 'visionquest-season-1',
    title: 'VisionQuest',
    tmdbSearchQuery: 'VisionQuest',
    year: 2026,
    releaseDate: '2026-10-01',
    saga: 'Phase 6',
    type: 'series',
    mediaType: 'tv',
    seasonNumber: 1,
    episodeCount: 8,
    runtime: 360,
    status: 'Upcoming',
    theme: THEME_VISION,
    notes: 'Follows White Vision after WandaVision as he attempts to reconcile his restored memories, humanity, and legacy AI programs (Ultron, J.A.R.V.I.S., F.R.I.D.A.Y.) ahead of Avengers: Doomsday.',
    postCredit: 'Upcoming Phase 6 Disney+ / JioHotstar series (2026) — post-credit scene details will be updated upon premiere.',
  },
];

export const MCU_SEED_18: SeedTitleEntry[] = RAW_MCU_18.map((item, idx) => ({
  slug: item.slug,
  order: idx + 1,
  title: item.title,
  tmdbSearchQuery: item.tmdbSearchQuery,
  releaseYear: item.year,
  releaseDate: item.releaseDate,
  saga: item.saga,
  type: item.type,
  mediaType: item.mediaType,
  seasonNumber: item.seasonNumber ?? null,
  episodeCount: item.episodeCount ?? null,
  runtimeMinutes: item.runtime,
  status: item.status || 'Released',
  ottUrl: resolveDirectOttUrl(item.slug, item.title, item.ottUrl),
  theme: item.theme,
  postCreditNotes: item.postCredit,
  notes: item.notes,
}));

export const MCU_SEED_56 = MCU_SEED_18;
export const MCU_SEED_38 = MCU_SEED_18;
