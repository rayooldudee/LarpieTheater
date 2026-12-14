import { authorizedSources, managedSources } from './authorized-sources.js';

const blenderSource = (id, height) => ({
  label: `Blender Studio · ${height}p`,
  url: `https://video.blender.org/download/web-videos/${id}-${height}.mp4`
});

const commonsSource = (directory, filename, height) => ({
  label: `Wikimedia Commons · ${height}p`,
  url: `https://upload.wikimedia.org/wikipedia/commons/transcoded/${directory}/${filename}/${filename}.${height}p.vp9.webm`,
  forceDownload: true
});

const blenderCredit = (url, version, name = '© Blender Foundation') => ({
  name, url, license: `CC BY ${version}`, licenseUrl: `https://creativecommons.org/licenses/by/${version}/`
});

export const openMovies = [
  {
    id: 'tt1254207', catalogId: '10378', title: 'Big Buck Bunny', year: '2008',
    overview: 'A gentle giant rabbit has had enough of three woodland troublemakers.',
    poster: '/i9jJzvoXET4D9pOkoEwncSdNNER.jpg', backdrop: '/xtdybjRRZ15mCrPOvEld305myys.jpg',
    credit: blenderCredit('https://peach.blender.org/about/', '3.0'),
    sources: [
      blenderSource('bf1f3fb5-b119-4f9f-9930-8e20e892b898', 720),
      commonsSource('c/c0', 'Big_Buck_Bunny_4K.webm', 720),
      commonsSource('c/c0', 'Big_Buck_Bunny_4K.webm', 480)
    ]
  },
  {
    id: 'tt1727587', catalogId: '45745', title: 'Sintel', year: '2010',
    overview: 'A young traveler searches for a dragon she once rescued.',
    poster: '/l98Zns4oQe1BSvbF4hJ8oL6VSf0.jpg', backdrop: '/msqeiEyIRpPAtrCeRGFNZQ9tkJL.jpg',
    credit: blenderCredit('https://durian.blender.org/sharing/', '3.0'),
    sources: [
      blenderSource('0eb052d0-fd51-43e6-aa33-ecdbf77a5d40', 720),
      commonsSource('f/f1', 'Sintel_movie_4K.webm', 720),
      commonsSource('f/f1', 'Sintel_movie_4K.webm', 480)
    ]
  },
  {
    id: 'tt2284560', catalogId: '133701', title: 'Tears of Steel', year: '2012',
    overview: 'A group of warriors and scientists tries to save Amsterdam from robots.',
    poster: '/8qy3jRmaHR7f8VZh3iXCqCWfFsH.jpg', backdrop: '/fOy6SL5Zs2PFcNXwqEPIDPrLB1q.jpg',
    credit: blenderCredit('https://mango.blender.org/about/', '3.0'),
    sources: [
      blenderSource('8533ea43-4271-4a57-9694-e9d0b35e1aa1', 720),
      commonsSource('1/10', 'Tears_of_Steel_in_4k_-_Official_Blender_Foundation_release.webm', 720),
      commonsSource('1/10', 'Tears_of_Steel_in_4k_-_Official_Blender_Foundation_release.webm', 480)
    ]
  },
  {
    id: 'tt42577669', catalogId: '1687677', title: 'Singularity', year: '2026', runtime: 7,
    overview: 'A small creature searches for a new home after a cosmic event swallows its world.',
    poster: '/tsTGGB6NGVzHMuNXEV328jU0Eyx.jpg', backdrop: '/kO1leUeopPmJRTeRxThR0eo15GE.jpg',
    credit: blenderCredit('https://studio.blender.org/projects/singularity/pages/licensing/', '4.0'),
    genres: [12, 16, 878],
    sources: [
      commonsSource('f/f2', 'SINGULARITY_-_Blender_Open_Movie-full_movie.webm', 1080),
      commonsSource('f/f2', 'SINGULARITY_-_Blender_Open_Movie-full_movie.webm', 480)
    ]
  },
  {
    id: 'tt29100749', catalogId: '1177628', title: 'Wing It!', year: '2023', runtime: 4,
    overview: 'A space engineer and an aspiring pilot get more than they bargained for aboard a runaway shuttle.',
    poster: '/kVRGAgqUC2u75pLsXgDj14tOsRJ.jpg', backdrop: '/o2G1kW9pCcRo7NmiZhJBm5LcVpH.jpg',
    credit: blenderCredit('https://studio.blender.org/projects/wing-it/pages/licensing/', '4.0'),
    genres: [16, 35],
    sources: [
      blenderSource('bd0084a5-1d26-4816-ab5e-1bad9e2fb990', 1080),
      blenderSource('bd0084a5-1d26-4816-ab5e-1bad9e2fb990', 480),
      commonsSource('3/38', 'WING_IT%21_-_Blender_Open_Movie-full_movie.webm', 720)
    ]
  },
  {
    id: 'tt24787066', catalogId: '1062079', title: 'Charge', year: '2022', runtime: 4,
    overview: 'In a future where electricity is scarce, an old man breaks into a power plant and faces its security robot.',
    poster: '/nei66j5yYOsXzX71BUSnzv9kFlZ.jpg', backdrop: '/6ffNzFFj63zrxFUBM9rvvfJ4Qoz.jpg',
    credit: blenderCredit('https://studio.blender.org/projects/charge/pages/credits/', '4.0'),
    genres: [16, 28, 878],
    sources: [
      blenderSource('04da454b-9893-4184-98f3-248d00625efe', 720),
      blenderSource('04da454b-9893-4184-98f3-248d00625efe', 1080),
      commonsSource('7/7a', 'Charge_-_Blender_Open_Movie-full_movie.webm', 480)
    ]
  },
  {
    id: 'tt15804252', catalogId: '891761', title: 'Sprite Fright', year: '2021', runtime: 11,
    overview: 'Teenagers camping in a British forest discover that its tiny mushroom inhabitants can defend themselves.',
    poster: '/AjWJQOogG4Irpff6K49tzrUTb1s.jpg', backdrop: '/aCMT1okuiKFnyKHdCOez66rJKyT.jpg',
    credit: blenderCredit('https://commons.wikimedia.org/wiki/File:Sprite_Fright_-_Blender_Open_Movie-full_movie.webm', '4.0'),
    genres: [16, 27, 35],
    sources: [
      commonsSource('7/76', 'Sprite_Fright_-_Blender_Open_Movie-full_movie.webm', 720),
      commonsSource('7/76', 'Sprite_Fright_-_Blender_Open_Movie-full_movie.webm', 480)
    ]
  },
  {
    id: 'tt9249278', catalogId: '593048', title: 'Spring', year: '2019', runtime: 8,
    overview: 'A shepherd and her dog wake ancient spirits to bring spring back to their mountain valley.',
    poster: '/g5dSJtpoXYCSVx70srSAc3wqNFc.jpg', backdrop: '/lL04DVOu1b64Xoj1EuWHZdtcfaZ.jpg',
    credit: blenderCredit('https://studio.blender.org/projects/spring/pages/about/', '4.0'),
    genres: [12, 14, 16],
    sources: [
      commonsSource('a/a5', 'Spring_-_Blender_Open_Movie.webm', 720),
      commonsSource('a/a5', 'Spring_-_Blender_Open_Movie.webm', 480)
    ]
  },
  {
    id: 'tt13716914', catalogId: '717986', title: 'Coffee Run', year: '2020', runtime: 3,
    overview: 'A rush of coffee sends a woman running through memories of a past relationship.',
    poster: '/tFaE5KZOzTTTaNAEDD8CY1ZBjei.jpg', backdrop: '/pUHJzzq6fUowt8NrfDL5JAfjbqR.jpg',
    credit: blenderCredit('https://studio.blender.org/projects/coffee-run/pages/licensing/', '4.0'),
    genres: [16, 18],
    sources: [
      blenderSource('ff8fe61b-026f-4f07-b66b-2a790d6f6ab1', 720),
      blenderSource('ff8fe61b-026f-4f07-b66b-2a790d6f6ab1', 480),
      commonsSource('3/3f', 'Coffee_Run_-_Blender_Open_Movie-full_movie.webm', 720)
    ]
  },
  {
    id: 'tt0807840', catalogId: '9761', title: 'Elephants Dream', year: '2006', runtime: 11,
    overview: 'Two travelers explore an immense machine as the younger one begins to doubt his guide.',
    poster: '/9zROtU9TkpZQrOuEaMAp68FOWLK.jpg', backdrop: '/9bJDwuhza19HQcYA99FeslLYmUm.jpg',
    credit: blenderCredit('https://orange.blender.org/blog/creative-commons-license-2/', '2.5', '© Blender Foundation / Netherlands Media Art Institute'),
    genres: [16, 878],
    sources: [
      blenderSource('cccc3e60-0291-4ecc-aa56-39b2e2c7d0d5', 720),
      blenderSource('cccc3e60-0291-4ecc-aa56-39b2e2c7d0d5', 480),
      commonsSource('2/28', 'Elephants_Dream_%282006%29_1080p24.webm', 720)
    ]
  },
  {
    id: 'tt1172203', catalogId: '20529', title: 'Sita Sings the Blues', year: '2008', runtime: 82,
    overview: 'Nina Paley retells the story of Sita from the Ramayana alongside a modern breakup, set to jazz recordings by Annette Hanshaw.',
    poster: '/hrtW78FNfwFSiIetgey0cR8AT0g.jpg', backdrop: '/u1zRxIN8FLmdXTcGkl2Gt64tREA.jpg',
    credit: {
      name: 'Nina Paley',
      url: 'https://www.sitasingstheblues.com/',
      license: 'CC0 1.0',
      licenseUrl: 'https://creativecommons.org/publicdomain/zero/1.0/'
    },
    genres: [16, 18, 10402, 10749, 14],
    sources: [
      {
        label: 'Wikimedia Commons · 720p',
        url: 'https://upload.wikimedia.org/wikipedia/commons/e/e4/Sita_Sings_the_Blues.webm',
        forceDownload: true
      },
      commonsSource('e/e4', 'Sita_Sings_the_Blues.webm', 480)
    ]
  }
].map(movie => ({ type: 'movie', episode: [], genres: [], ...movie }));

const openFilmById = new Map(openMovies.map(movie => [movie.id, movie]));
export const openFilmSources = item => openFilmById.get(item?.id)?.sources || [];
export const openFilmCredit = item => openFilmById.get(item?.id)?.credit;

export const genres = [
  [28,10759,'Action','M2 15 13 2l-2 8h11L10 23l2-8Z'],
  [12,10759,'Adventure','M12 2 22 22H2ZM12 8l-4 9h8Z'],
  [16,16,'Animation','M4 4h12v12H4ZM8 20h12V8h-2v10H8Z M7 7v6l6-3Z'],
  [35,35,'Comedy','M2 7c7 4 13 4 20 0v4c0 6-5 11-10 11S2 17 2 11Zm5 6c1 3 3 5 5 5s4-2 5-5Z'],
  [80,80,'Crime','M7 2h10v4h3v14H4V6h3Zm2 4v2h6V6Zm0 8h6v-2H9Z'],
  [99,99,'Documentary','M3 4h18v16H3Zm3 3v10h12V7Zm3 2h6v2H9Zm0 4h6v2H9Z'],
  [18,18,'Drama','M2 5h20v5c0 7-5 12-10 12S2 17 2 10Zm4 4 4 2V8Zm8 2 4-2-4-1Zm-5 6h6l-3-3Z'],
  [10751,10751,'Family','M3 7h4V3h4v4h2V3h4v4h4v12h-5v-5H8v5H3Z'],
  [14,10765,'Fantasy','M12 1l3 7 8 4-8 3-3 8-4-8-7-3 7-4Zm0 6-2 3-3 2 3 1 2 4 1-4 4-1-4-2Z'],
  [27,0,'Horror','M3 8c0-4 4-7 9-7s9 3 9 7v15l-4-3-5 3-5-3-4 3Zm4 1v4h3V9Zm7 0v4h3V9Z'],
  [10402,0,'Music','M9 4 21 1v15c0 2-2 4-5 4-2 0-4-1-4-3s2-4 5-4h1V6l-6 2v11c0 2-2 4-5 4-2 0-4-1-4-3s2-4 5-4h1Z'],
  [9648,9648,'Mystery','M9 2a7 7 0 0 1 6 11l7 7-2 2-7-7A7 7 0 1 1 9 2Zm0 3a4 4 0 1 0 0 8 4 4 0 0 0 0-8Z'],
  [10749,0,'Romance','M12 22 3 13C-3 6 6 0 12 6c6-6 15 0 9 7Z'],
  [878,10765,'Sci-fi','M12 2c5 0 8 3 8 6l3 3v4l-4 4H5l-4-4v-4l3-3c0-3 3-6 8-6Zm0 3c-3 0-5 2-5 4h10c0-2-2-4-5-4Zm-7 7v2h14v-2Z'],
  [53,0,'Thriller','M12 1 23 21H1Zm-1 7v6h2V8Zm0 8v2h2v-2Z'],
  [10752,10768,'War','M3 4h18v12h-6l-3 5-3-5H3Zm4 4v2h10V8Zm0 4v2h6v-2Z'],
  [37,37,'Western','M2 13h20v5H2Zm4-2 2-7 4 2 4-2 2 7Z'],
  [0,10763,'News','M2 3h20v18H2Zm3 3v6h6V6Zm9 0v2h5V6Zm0 4v2h5v-2ZM5 15v2h14v-2Z'],
  [0,10764,'Reality','M2 5h15v14H2Zm17 4 4-3v12l-4-3ZM7 8v8l6-4Z'],
  [0,10766,'Soap','M3 8h7l2-5 2 5h7v13H3Zm3 3v7h12v-7Z'],
  [0,10767,'Talk','M3 3h18v13h-7l-6 5v-5H3Zm4 5v2h10V8Zm0 4v2h7v-2Z'],
  [0,10762,'Kids','M12 1l3 7h8l-6 5 2 8-7-4-7 4 2-8-6-5h8Z'],
  [10770,0,'TV movie','M2 5h20v15H2Zm3 3v9h14V8Zm4 1v7l6-3.5Z']
];

export const liveSources = [
  ['Live TV','PBS','Your local public television livestream','https://www.pbs.org/livestream/'],
  ['Live TV','NASA+','Live launches and mission coverage','https://plus.nasa.gov/'],
  ['Sports','FIFA+','Live football schedule and match replays','https://www.plus.fifa.com/en/live-schedule'],
  ['Sports','Red Bull TV','Live action sports and event replays','https://www.redbull.com/us-en/live-events']
];

for (const source of liveSources) {
  source.push(({ PBS: 'Public TV', 'NASA+': 'Science', 'FIFA+': 'Soccer', 'Red Bull TV': 'Action sports' })[source[1]]);
}
liveSources.push(
  ['Live TV', 'Pluto TV', 'Free channels, including news and entertainment', 'https://pluto.tv/us/live-tv', 'Entertainment'],
  ['Live TV', 'Tubi', 'US live channel guide', 'https://tubitv.com/live', 'Entertainment'],
  ['Sports', 'Tubi Sports', 'Live channels from FOX, beIN, and other networks', 'https://tubitv.com/explore/live-tv/live-sports-channels', 'Multi-sport'],
  ['Sports', 'CBS Sports Golazo', 'Free live soccer and studio coverage', 'https://www.cbssports.com/watch/cbs-sports-golazo-network', 'Soccer'],
  ['Sports', 'ESPN', 'Live and upcoming events. Some require a subscription.', 'https://www.espn.com/watch/', 'Multi-sport'],
  ['Sports', 'Kayo Sports', 'Australian sports broadcaster. Subscription and region apply.', 'https://kayosports.com.au/', 'Multi-sport']
);

liveSources.push(
  ['Live TV', 'FRANCE 24 English', 'International news and rolling coverage', 'https://www.france24.com/en/live', 'News', 'France'],
  ['Live TV', 'NASA • International Space Station', 'Live views from the International Space Station', 'https://www.youtube.com/watch?v=0P41gTF-Nl4', 'Science', 'United States', '0P41gTF-Nl4'],
  ['Sports', 'Red Bull Rampage', 'Official full-event replay from Red Bull Bike', 'https://www.youtube.com/watch?v=cyB9p2hs-JY', 'Action sports', 'United States', 'cyB9p2hs-JY']
);

export const animeServices = [
  ['Crunchyroll', 'Current simulcasts and English dubs', 'https://www.crunchyroll.com/simulcasts'],
  ['HIDIVE', 'Seasonal series and exclusive anime', 'https://www.hidive.com/'],
  ['Tubi', 'Free, ad-supported anime', 'https://tubitv.com/category/anime'],
  ['RetroCrush', 'Classic anime', 'https://www.retrocrush.tv/'],
  ['Gundam Channel INTL', 'Official full seasons with subtitles', 'https://en.gundam-official.com/feature/gwoy/'],
  ['TMS Entertainment', 'Official weekly episodes and films', 'https://tmsanime.com/anime-on-tms-official-channel'],
  ['Pokémon TV', 'Official full episodes', 'https://www.youtube.com/@OfficialPokemonTV']
];

export const officialAnime = [{
  id: '60572', tmdb: '60572', title: 'Pokémon', type: 'tv', language: 'ja', genres: [16], year: '1997',
  episode: [1, 1], provider: 'Pokémon TV', audio: 'Dub', overview: 'Ash and Pikachu begin their journey through Kanto.',
  episodes: [
    ['Pokémon, I Choose You!', 'z3hMX65Khtg'],
    ['Pokémon Emergency!', 'h6LFdBPjbf4'],
    ['Ash Catches a Pokémon', 'ObtS79k2NM4']
  ]
}, {
  id: '35442', tmdb: '35442', title: 'Cardfight!! Vanguard', type: 'tv', language: 'ja', genres: [16], year: '2011',
  provider: 'Bushiroad · CARDFIGHT Vanguard', audio: 'Dub', episodes: [
    ['Episode 1', 'W-UQsVW4-MU']
  ]
}];

const tmsPlaylists = {
  '10926': 'PLj2Ugc-vxcWGJbICmPjp8DADICabaURqC',
  '22310': 'PLj2Ugc-vxcWGDWFMIlD5i-gz3u2s4tMa-',
  '80448': 'PLj2Ugc-vxcWHnPJDXLZMmBqVm37XnI06x'
};

const crunchyrollTitles = [
  ['The Apothecary Diaries', 'G3KHEVDJ7/the-apothecary-diaries', ['Sub', 'Dub']],
  ['Overgeared', 'GT00384004/overgeared', ['Sub', 'Dub']],
  ['A Tale of the Secret Saint', 'GT00371633/a-tale-of-the-secret-saint', ['Sub']]
];
const gundamUntil = '2027-03-31T23:59:59Z';
const gundam = [
  { id: '196400', title: 'Mobile Suit Gundam: The Witch from Mercury', video: '2B_njMCRCvU', playlist: 'PLWjd5-5xOmvw', name: 'The Witch from Mercury · Episode 1' },
  { id: '67524', title: 'Mobile Suit Gundam Unicorn RE:0096', video: 'a6TYcRGvLGE', playlist: 'PLAKqAsKfNksU', name: 'Departure 0096' }
];
const normalizeTitle = name => (name || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const gundamFor = item => new Date() <= new Date(gundamUntil)
  ? gundam.find(series => series.id === (item.tmdb || item.id) || normalizeTitle(series.title) === normalizeTitle(item.title))
  : null;
export const isAnimeTitle = item => Boolean(item?.officialOnly || (
  item?.language === 'ja' && item?.genres?.includes(16)
));

export function officialAnimePrograms() {
  const gundamPrograms = new Date() <= new Date(gundamUntil) ? gundam.map(series => ({
    id: series.id, tmdb: series.id, type: 'tv', title: series.title, language: 'ja', genres: [16],
    episodes: [[series.name, series.video]]
  })) : [];
  return [...officialAnime, ...gundamPrograms];
}

export function officialAnimeEpisode(item) {
  if (item?.type !== 'tv') return null;
  const series = officialAnime.find(entry => entry.id === (item.tmdb || item.id));
  const [season, episode] = item.episode?.length ? item.episode : [1, 1];
  if (season !== 1) return null;
  const officialEpisode = series?.episodes[episode - 1];
  if (officialEpisode) return { title: officialEpisode[0], id: officialEpisode[1], provider: series.provider, audio: series.audio };
  const official = episode === 1 && gundamFor(item);
  return official ? { title: official.name, id: official.video, provider: 'Gundam Channel INTL', audio: 'Sub' } : null;
}

export function animeViewingOptions(item) {
  const options = [];
  const embedded = officialAnimeEpisode(item);
  if (embedded) options.push({ label: embedded.provider, audio: [embedded.audio],
    url: 'https://www.youtube.com/watch?v=' + embedded.id, embedded: true });
  const release = crunchyrollTitles.find(([name]) => normalizeTitle(name) === normalizeTitle(item.title));
  if (release) options.push({ label: 'Crunchyroll', audio: release[2], url: 'https://www.crunchyroll.com/series/' + release[1] });
  const playlist = tmsPlaylists[item.tmdb || item.id];
  if (playlist) options.push({ label: 'Anime! On TMS · Official playlist', audio: [], url: 'https://www.youtube.com/playlist?list=' + playlist });
  const official = gundamFor(item);
  if (official) options.push({ label: 'Gundam Channel INTL · Full season', audio: ['Sub'],
    url: 'https://www.youtube.com/playlist?list=' + official.playlist });
  if (item.watchLink && /^https:\/\/www\.themoviedb\.org\//.test(item.watchLink)) {
    options.push({ label: 'US streaming availability', audio: [], url: item.watchLink });
  }
  return options;
}

// Different encodes may contain different cuts. Only switch between sources
// in a room when their timeline has been verified as interchangeable.
export function playbackSources(item, inRoom) {
  if (!item) return [];
  const configured=managedSources(item).filter(source=>source.kind==='direct'||(!inRoom&&source.kind==='embed'));
  const sources = [...openFilmSources(item), ...authorizedSources(item), ...configured];
  if (inRoom) {
    const first=sources[0];
    return first?sources.filter((source,index)=>index===0||(source.kind!=='embed'&&first.timeline&&source.timeline===first.timeline)):[];
  }
  return sources;
}
