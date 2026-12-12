import { icon } from './icons.js';
import { initProfileCrop, profileCrops } from './crop.js';
import { genres, liveSources, openMovies, openFilmSources, openFilmCredit, officialAnimePrograms, officialAnimeEpisode, animeServices, animeViewingOptions, isAnimeTitle } from './program.js?v=screening-room-3';
import { providerTitleId } from './provider-sources.js?v=screening-room-3';
import { parseWatchPath } from './watch-route.js?v=screening-room-3';

const get = id => document.getElementById(id);
const paths = { home: '/', movies: '/movies', shows: '/tv', anime: '/anime', live: '/live-tv', sports: '/sports', following: '/following' };
const locationPage = () => Object.keys(paths).find(key => paths[key] === (location.pathname.replace(/\/$/, '') || '/')) || 'home';
const locationCatalog = () => {
  const view = new URLSearchParams(location.search).get('view');
  return view === 'popular' ? 'popular' : view === 'all' ? 'all' : '';
};
const sectionIcons = {
  play: 'M8 5v14l12-7Z',
  details: 'M12 2a10 10 0 1 0 0 20 10 10 0 0 0 0-20Zm0 2a8 8 0 1 1 0 16 8 8 0 0 1 0-16Zm-1 6h2v7h-2Zm0-3h2v2h-2Z',
  film: 'M3 4h18v16H3Zm2 2v3h3V6Zm5 0v12h4V6Zm6 0v3h3V6ZM5 11v2h3v-2Zm11 0v2h3v-2ZM5 15v3h3v-3Zm11 0v3h3v-3Z',
  calendar: 'M6 2h2v2h8V2h2v2h3v17H3V4h3Zm-1 8v9h14v-9Zm2 2h3v2H7Zm5 0h3v2h-3Zm-5 4h3v2H7Z',
  trend: 'M15 4h7v7h-2V7.4l-6.5 6.5-4-4L3.4 16 2 14.6l7.5-7.5 4 4L18.6 6H15Z',
  history: 'M11 2a10 10 0 1 1-8.6 15l1.7-1a8 8 0 1 0 .5-8.7H8v2H2V3h2v2.1A10 10 0 0 1 11 2Zm1 5v5h4v2h-6V7Z'
};
const keyOf = item => item.type + ':' + (item.tmdb || item.id);
const openFilm = item => item.type === 'movie' && openMovies.find(movie => movie.id === item.id || movie.catalogId === (item.tmdb || item.id));
const officialSeries = item => item.type === 'tv' && officialAnimePrograms().find(series => series.id === (item.tmdb || item.id));
const matchingFilms = term => openMovies.filter(item => term.toLowerCase().split(/\s+/).every(word => item.title.toLowerCase().includes(word)));
const artwork = (path, size = 'w342') => /^\/[a-zA-Z0-9_.-]+$/.test(path || '') ? 'https://image.tmdb.org/t/p/' + size + path : '';
const metadata = item => [item.type === 'tv' ? 'TV series' : 'Movie', item.year,
  item.episode?.length ? 'S' + item.episode[0] + ' E' + item.episode[1] : ''].filter(Boolean).join(' · ');
const dateFormat = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
function playbackStatus(item) {
  const release = item.episodeInfo?.date || item.releaseDate || item.date;
  if (/^\d{4}-\d{2}-\d{2}$/.test(release || '') && release > new Date().toISOString().slice(0, 10)) {
    const date = new Date(release + 'T12:00:00Z');
    if (Number.isFinite(+date)) return { kind: 'upcoming', label: 'Upcoming', date: dateFormat.format(date) };
  }
  if (openFilm(item) || officialAnimeEpisode(item)) return { kind: 'direct', label: 'Plays on Larpie' };
  const options = isAnimeTitle(item) ? animeViewingOptions(item) : [];
  const provider = options.find(source => source.label === 'Crunchyroll');
  if (options.length || item.providers?.length || item.watchLink) {
    return { kind: 'provider', label: provider ? provider.label + ' listing' : 'Provider listings' };
  }
  return { kind: 'catalog', label: 'Title details' };
}
const canWatch = status => status.kind === 'direct';
const reaction = rating => rating >= 9 ? 10 : rating >= 6 ? 8 : rating >= 1 ? 2 : 0;
const reactionLabels = { 10: 'Loved', 8: 'Liked', 2: 'Disliked' };
const thumbs = 'M3 10h3v11H3a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1ZM8 10l4-7a2 2 0 0 1 3 1.7L14 9h5.8a2 2 0 0 1 2 2.4l-1.6 7.9a2 2 0 0 1-2 1.7H8V10Z';
const listNames = { watching: 'Currently Larping', want: 'Wants to Larp', watched: 'Larped' };

function el(tag, text, className) {
  const node = document.createElement(tag);
  if (text != null) node.textContent = text;
  if (className) node.className = className;
  return node;
}
function button(text, fn, className) {
  const node = el('button', text, className);
  node.type = 'button';
  node.onclick = fn;
  return node;
}
function link(text, url, className = 'button') {
  const node = el('a', text, className);
  node.href = url;
  node.target = '_blank';
  node.rel = 'noopener noreferrer';
  return node;
}
function img(src, alt = '') {
  const node = el('img');
  node.src = src;
  node.alt = alt;
  node.draggable = false;
  node.loading = 'lazy';
  return node;
}
function mark(shape) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', shape);
  path.setAttribute('fill', 'currentColor');
  path.setAttribute('fill-rule', 'evenodd');
  svg.append(path);
  return svg;
}

function scoreRing(value, className) {
  const score = Math.min(10, Math.max(0, value));
  const root = el('span', null, className + ' score-ring');
  root.dataset.score = score >= 7 ? 'high' : score >= 5 ? 'medium' : 'low';
  root.setAttribute('aria-label', score.toFixed(1) + ' out of 10');
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('viewBox', '0 0 40 40');
  svg.setAttribute('aria-hidden', 'true');
  for (const type of ['track', 'value']) {
    const circle = document.createElementNS(ns, 'circle');
    circle.setAttribute('class', 'score-' + type);
    circle.setAttribute('cx', '20');
    circle.setAttribute('cy', '20');
    circle.setAttribute('r', '17');
    circle.setAttribute('pathLength', '100');
    if (type === 'value') circle.setAttribute('stroke-dasharray', (score * 10).toFixed(1) + ' 100');
    svg.append(circle);
  }
  root.append(svg, el('b', score.toFixed(1)));
  return root;
}

function dragRail(rail) {
  let press;
  let draggedAt = 0;
  rail.addEventListener('pointerdown', event => {
    if (event.button !== 0 || event.pointerType === 'touch' || event.target.closest('.tile-menu')) return;
    press = { id: event.pointerId, x: event.clientX, left: rail.scrollLeft, moved: false };
  });
  rail.addEventListener('pointermove', event => {
    if (press?.id !== event.pointerId) return;
    const delta = event.clientX - press.x;
    if (!press.moved) {
      if (Math.abs(delta) < 7 || !event.buttons) return;
      rail.setPointerCapture(event.pointerId);
      rail.classList.add('rail-dragging');
      press.moved = true;
    }
    rail.scrollLeft = press.left - delta;
    event.preventDefault();
  });
  function end() {
    if (press?.moved) draggedAt = Date.now();
    press = null;
    rail.classList.remove('rail-dragging');
  }
  rail.addEventListener('pointerup', end);
  rail.addEventListener('pointercancel', end);
  rail.addEventListener('lostpointercapture', end);
  rail.addEventListener('pointerleave', () => { if (!press?.moved) end(); });
  rail.addEventListener('click', event => {
    if (!event.detail || Date.now() - draggedAt > 350) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  }, true);
}

export function theater({ api, play, requireAccount, inRoom, openFriends, onBrowse = () => {} }) {
  initProfileCrop();
  let page = locationPage();
  let feed = page === 'shows' ? 'shows' : 'movies';
  let filtersOpen = false;
  let catalogView = locationCatalog();
  let filter;
  let query = (new URLSearchParams(location.search).get('q') || '').slice(0, 120);
  let animeMode = 'popular';
  let browseOptions = {};
  const animeRequests = new Map();
  const openedDiscussions = new Set();
  let animeSpotlightIndex = 0;
  let animeLetter = '';
  let animeRanking = 'week';
  let animeScheduleDate = new Date().toISOString().slice(0, 10);
  let animeGenre;
  let holidayInfo;
  const readAnime = path => {
    const cached = animeRequests.get(path);
    if (cached && Date.now() - cached.at < 5 * 60 * 1000) return cached.promise;
    const entry = { at: Date.now(), promise: null };
    entry.promise = api(path).catch(error => {
      if (animeRequests.get(path) === entry) animeRequests.delete(path);
      throw error;
    });
    animeRequests.set(path, entry);
    return entry.promise;
  };
  const animeModes = { popular: 'Home', airing: 'Airing this week', new: 'New this season', rated: 'Top rated', completed: 'Completed', upcoming: 'Upcoming', films: 'Movies', az: 'A–Z' };
  const seasonCache = new Map();
  let next = 1;
  let generation = 0;
  let profileGeneration = 0;
  let detailGeneration = 0;
  let account = null;
  let mine;
  let featured = [];
  let featureRequest = 0;
  let featuredAt = 0;
  let selectedHero;
  let rotationPaused = true;
  let rotationTimer;
  let profileName;
  let activeDetail;
  let detailReturn = null;
  let followSelection;
  let recommendationKey;
  let recommendations;
  let pendingRecommendation;
  const lastSave = new Map();
  let pendingPlayback;
  const watchedInPlayer = new Set();
  let mutations = Promise.resolve();
  const detailCache = new Map();
  const entryFor = item => mine?.entries.find(entry => entry.key === keyOf(item));
  const following = (kind, id) => mine?.follows.some(entry => entry.kind === kind && Number(entry.id) === Number(id));

  const animePlaybackCache = new Map();
  async function resolveWatch(route, hint) {
    const item = await resolveWatchItem(route, hint);
    if (!item || !isAnimeTitle(item)) return item;
    const [season, episode] = route.type === 'movie' ? [1, 1] : route.episode;
    const key = [route.type, item.tmdb || item.id, season, episode].join('/');
    if (!animePlaybackCache.has(key)) {
      if (animePlaybackCache.size >= 200) animePlaybackCache.delete(animePlaybackCache.keys().next().value);
      animePlaybackCache.set(key, api('/api/media/anime/resolve/' + key).catch(error => {
        animePlaybackCache.delete(key);
        throw error;
      }));
    }
    try {
      const result = await animePlaybackCache.get(key);
      return { ...item, officialOnly: true, animePlayback: result.mapping, animeMetadata: result.metadata, animeMappingError: result.error };
    } catch {
      return { ...item, officialOnly: true, animePlayback: null, animeMappingError: 'Anime metadata is temporarily unavailable. Retry in a moment.' };
    }
  }

  function resolveWatchItem({ type, id, episode }, hint) {
    if (type === 'movie') {
      const film = openFilm({ type, id });
      if (film) return { ...film, episode: [] };
    }
    const series = officialSeries({ type, id });
    if (series) {
      const { episodes, ...metadata } = series;
      const item = { ...metadata, tmdb: id, episode, officialOnly: true };
      const official = officialAnimeEpisode(item);
      if (official) return { ...item, episodeInfo: { season: episode[0], number: episode[1], title: official.title } };
    }
    if (hint?.title && providerTitleId(hint) && (type === 'movie' || hint.episodeInfo?.date || hint.seasonList || episode.join('/') === '1/1')) {
      const item = { ...hint, id: providerTitleId(hint), tmdb: providerTitleId(hint), episode };
      return canWatch(playbackStatus(item)) ? item : null;
    }
    return resolveCatalogWatch(type, id, episode, hint);
  }

  async function resolveCatalogWatch(type, id, episode, hint) {
    let tmdb = providerTitleId({ id });
    if (!tmdb) tmdb = (await api('/api/media/find/' + type + '/' + id)).id;
    if (!providerTitleId({ id: tmdb })) return null;
    const detail = await titleDetails(type, tmdb);
    const item = { ...hint, ...detail, episode };
    if (type === 'tv') {
      const [season, number] = episode;
      if (!detail.seasonList?.some(entry => entry.number === season && entry.count >= number)) return null;
      const data = await seasonDetails(tmdb, season);
      const selected = data.episodes.find(entry => entry.number === number);
      if (!selected?.aired) return null;
      item.episodeInfo = selected;
    }
    return canWatch(playbackStatus(item)) ? item : null;
  }

  function watchPosition(item, timestamp = false) {
    const saved = entryFor(item);
    if (!saved || (saved.item.episode || []).join('/') !== (item.episode || []).join('/')) return 0;
    if (timestamp) return saved.changed || 0;
    return saved.state === 'watching' ? saved.position || 0 : 0;
  }

  function start(item, opener, resume = false) {
    const previous = resume ? entryFor(item) : null;
    const saved = previous?.state === 'watching' && canWatch(playbackStatus(previous.item)) ? previous : null;
    const target = saved ? { ...item, ...saved.item, start: saved.position } : { ...item, start: watchPosition(item) };
    const film = openFilm(target);
    if (film) target.id = film.id;
    else if (providerTitleId(target)) target.id = providerTitleId(target);
    target.episode = target.episode || [];
    target.officialOnly = isAnimeTitle(item) || isAnimeTitle(saved?.item);
    if (canWatch(playbackStatus(target))) play(target, opener);
  }

  function tile(item, resume = false, landscape = false, badge = '', viewingEntry = null) {
    const film = openFilm(item);
    if (film?.id === item.id) item = { ...item, ...film };
    const wide = resume || landscape;
    const status = playbackStatus(item);
    const plays = (resume || landscape) && canWatch(status);
    const node = button('', () => plays ? start(item, node, resume) : openTitle(item, node),
      'media-tile' + (wide ? ' landscape-tile' : ' poster-tile'));
    const info = item.episodeInfo;
    const art = artwork(wide ? info?.still || item.backdrop || item.poster : item.poster, wide ? 'w780' : 'w342');
    const box = el('span', null, wide ? 'resume-image' : 'poster-box');
    const details = info ? 'S' + info.season + ' E' + info.number + (info.title ? ' · ' + info.title : '') : metadata(item);
    function missingArt() {
      box.classList.add('art-missing');
      box.prepend(el('strong', item.title || 'Untitled'));
    }
    if (art) {
      const image = img(art);
      image.onerror = () => { image.remove(); missingArt(); };
      box.append(image);
    } else missingArt();
    if (item.score > 0 && !wide) {
      const rating = scoreRing(item.score, 'tile-score');
      rating.setAttribute('aria-hidden', 'true');
      box.append(rating);
    }
    if (badge) box.append(el('span', badge, 'tile-reaction'));
    const caption = el('span', null, 'tile-caption');
    caption.append(el('span', item.title, 'tile-title'));
    const episode = item.episode || [];
    const subtitle = (resume || viewingEntry) && episode.length ? 'Season ' + episode[0] + ' · Episode ' + episode[1] : details;
    if (subtitle) caption.append(el('small', subtitle));
    if (!resume && status.kind !== 'catalog' && status.kind !== 'embed' && !badge) {
      const badge = el('span', status.label, 'playable-badge');
      badge.dataset.kind = status.kind;
      box.append(badge);
    }
    if (resume || viewingEntry) {
      const saved = viewingEntry || entryFor(item);
      if (saved && saved.duration > 0) {
        const bar = el('progress');
        bar.max = saved.duration;
        bar.value = Math.min(saved.position || 0, bar.max);
        bar.setAttribute('aria-label', 'Watch progress: ' + Math.round(100 * bar.value / bar.max) + '%');
        const clock = value => {
          const seconds = Math.max(0, Math.floor(value || 0));
          return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
        };
        caption.append(bar, el('small', clock(saved.position) + ' / ' + clock(saved.duration) + ' watched'));
      } else if (saved?.state === 'watching') {
        caption.append(el('small', 'Episode opened · timestamp unavailable', 'quiet'));
      }
    }
    if (viewingEntry?.changed > 0) {
      const updated = el('time', 'Updated ' + new Date(viewingEntry.changed).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), 'quiet');
      updated.dateTime = new Date(viewingEntry.changed).toISOString();
      caption.append(updated);
    }
    if (!wide) {
      const affordance = el('span', null, 'tile-affordance');
      affordance.append(mark(sectionIcons.details));
      box.append(affordance);
    }
    if (wide) box.append(caption);
    node.append(box);
    if (!wide) node.append(caption);
    node.setAttribute('aria-label', [resume ? 'Continue ' + item.title : item.title, subtitle, badge,
      status.kind !== 'player' && status.label, item.score > 0 ? item.score.toFixed(1) + ' out of 10' : ''].filter(Boolean).join(' · '));
    return node;
  }

  function row(heading, items, { resume = false, description = '', viewAll, ranked = false, landscape = false, manage = resume, ratings, viewingEntries } = {}) {
    const section = el('section', null, 'media-section');
    const header = el('div', null, 'section-head rail-heading');
    const title = el('h2', heading);
    title.prepend(mark(resume ? sectionIcons.history : /upcoming/i.test(heading) ? sectionIcons.calendar :
      /top|rank/i.test(heading) ? sectionIcons.trend : sectionIcons.film));
    const rail = el('div', null, (resume || landscape ? 'resume-rail' : 'poster-rail') + (ranked ? ' ranked-rail' : ''));
    const actions = el('div', null, 'actions rail-actions');
    const controls = [-1, 1].map(direction => {
      const control = button(direction < 0 ? '‹' : '›', () => {
        rail.scrollBy({ left: Math.round(rail.clientWidth * .78) * direction, behavior: 'smooth' });
      }, 'rail-arrow');
      control.setAttribute('aria-label', (direction < 0 ? 'Previous titles in ' : 'More titles in ') + heading);
      return control;
    });
    const state = () => {
      controls[0].disabled = rail.scrollLeft < 2;
      controls[1].disabled = rail.scrollLeft + rail.clientWidth >= rail.scrollWidth - 2;
    };
    if (viewAll) header.append(title, button('View all', viewAll, 'view-all'));
    else header.append(title);
    actions.append(...controls);
    header.append(actions);
    section.append(header);
    if (description) section.append(el('p', description, 'quiet'));
    if (items.length) {
      rail.append(...items.map((item, index) => {
        const card = tile(item, resume, landscape, ratings?.get(keyOf(item)), viewingEntries?.get(keyOf(item)));
        if (manage) {
          const wrap = el('div', null, 'managed-tile');
          const menu = button('', () => libraryMenu(item, menu), 'tile-menu');
          menu.setAttribute('aria-label', 'Manage ' + item.title);
          menu.append(icon('more'));
          wrap.append(card, menu);
          return wrap;
        }
        if (ranked) card.prepend(el('span', String(index + 1), 'rank-number'));
        return card;
      }));
      section.append(rail);
      rail.addEventListener('scroll', state, { passive: true });
      dragRail(rail);
      requestAnimationFrame(state);
    } else {
      actions.hidden = true;
      section.append(el('p', 'No titles yet.', 'quiet'));
    }
    return section;
  }

  function setHero(item) {
    selectedHero = item;
    const art = artwork(item.backdrop, 'w1280');
    const hero = get('hero-image');
    hero.hidden = !art;
    if (art) {
      hero.onerror = () => { hero.hidden = true; };
      hero.src = art;
      get('hero-mobile').srcset = artwork(item.backdrop || item.poster, 'w780');
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) hero.animate([{ opacity: .42 }, { opacity: 1 }], { duration: 360 });
    }
    get('hero-kicker').hidden = false;
    get('hero-kicker').textContent = item.feature || 'Featured';
    const logo = artwork(item.logo, 'w500');
    const title = get('hero-title');
    title.textContent = item.title;
    if (logo) {
      const image = img(logo, item.title);
      image.loading = 'eager';
      image.onerror = () => image.replaceWith(document.createTextNode(item.title));
      title.replaceChildren(image);
    }
    const score = item.score > 0 ? el('span', '★ ' + item.score.toFixed(1), 'hero-score') : null;
    const genre = genres.find(entry => entry[item.type === 'tv' ? 1 : 0] === item.genres?.[0])?.[2];
    const length = item.runtime ? Math.floor(item.runtime / 60) + 'h ' + (item.runtime % 60) + 'm' :
      item.seasons ? item.seasons + (item.seasons === 1 ? ' season' : ' seasons') : item.year;
    get('hero-meta').replaceChildren(...[score, item.type && el('span', item.type === 'tv' ? 'TV series' : 'Movie'), item.year && el('span', item.year), length && length !== item.year && el('span', length), genre && el('span', genre)].filter(Boolean));
    const status = playbackStatus(item);
    const play = get('hero-play');
    play.classList.remove('round-play');
    play.classList.add('hero-watch');
    play.setAttribute('aria-label', 'Watch');
    play.replaceChildren(mark(sectionIcons.play), document.createTextNode('Watch'));
    play.hidden = status.kind !== 'direct';
    get('hero-details').classList.toggle('primary', status.kind !== 'direct');
    get('hero-details').classList.toggle('secondary', status.kind === 'direct');
    get('hero-details').replaceChildren(mark(sectionIcons.details), document.createTextNode(status.kind === 'upcoming' ? 'Release details' : status.kind === 'direct' ? 'More details' : 'Explore title'));
    get('hero-overview').textContent = item.overview || '';
    get('hero-actions').hidden = false;
    const pool = visibleFeatures();
    const lineup = get('hero-select');
    const oldScroll = lineup.scrollTop;
    const oldLeft = lineup.scrollLeft;
    const prevFocus = lineup.contains(document.activeElement);
    lineup.replaceChildren(...pool.map((entry, index) => {
      const control = button('', () => {
        setHero(entry);
        restartRotation();
      });
      control.setAttribute('aria-label', 'Feature ' + entry.title);
      control.setAttribute('aria-pressed', String(entry === item));
      const thumb = artwork(entry.backdrop || entry.poster, 'w300');
      const image = el('span', null, 'lineup-art');
      if (thumb) {
        const photo = img(thumb);
        photo.onerror = () => photo.remove();
        image.append(photo);
      }
      const copy = el('span', null, 'lineup-copy');
      copy.append(el('strong', entry.title), el('small', [entry.type === 'tv' ? 'TV' : 'Film', entry.year].filter(Boolean).join(' · ')));
      control.append(el('span', String(index + 1).padStart(2, '0'), 'lineup-index'), image, copy);
      return control;
    }));
    lineup.scrollTop = oldScroll;
    lineup.scrollLeft = oldLeft;
    const active = lineup.querySelector('[aria-pressed="true"]');
    if (active && prevFocus) active.focus({ preventScroll: true });
    if (active && !lineup.matches(':hover, :focus-within')) {
      // Reveal the active item without scrolling the whole document.
      if (lineup.scrollHeight > lineup.clientHeight) {
        const top = active.offsetTop - lineup.offsetTop;
        if (top < lineup.scrollTop || top + active.offsetHeight > lineup.scrollTop + lineup.clientHeight) lineup.scrollTop = top;
      }
      if (lineup.scrollWidth > lineup.clientWidth) {
        const left = active.offsetLeft - lineup.offsetLeft;
        if (left < lineup.scrollLeft || left + active.offsetWidth > lineup.scrollLeft + lineup.clientWidth) lineup.scrollLeft = left;
      }
    }
    get('feature-count').textContent = String(pool.indexOf(item) + 1).padStart(2, '0') + ' / ' + String(pool.length).padStart(2, '0');

  }
  function emptyFeature() {
    selectedHero = null;
    const hero = get('hero-image');
    hero.hidden = true;
    hero.removeAttribute('src');
    get('hero-mobile').removeAttribute('srcset');
    get('hero-kicker').hidden = true;
    get('hero-meta').replaceChildren();
    get('hero-title').textContent = 'Featured titles';
    get('hero-overview').textContent = 'No featured titles for this category right now. Explore the catalog below.';
    get('hero-actions').hidden = true;
    get('hero-select').replaceChildren();
    get('feature-count').textContent = '—';
    get('feature-pause').hidden = true;
  }
  function visibleFeatures() {
    const type = page === 'movies' ? 'movie' : page === 'shows' ? 'tv' : '';
    return type ? featured.filter(item => item.type === type) : featured;
  }
  function restartRotation() {
    clearInterval(rotationTimer);
    if (rotationPaused || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    rotationTimer = setInterval(() => {
      const hero = get('home-view');
      if (document.hidden || hero.hidden || get('hero-actions').matches(':hover, :focus-within') || get('hero-select').matches(':hover, :focus-within') || document.querySelector('dialog[open]') || visibleFeatures().length < 2) return;
      const pool = visibleFeatures();
      setHero(pool[(pool.indexOf(selectedHero) + 1) % pool.length]);
    }, 10000);
  }
  get('feature-pause').textContent = rotationPaused ? '▷' : 'Ⅱ';
  get('feature-pause').setAttribute('aria-label', rotationPaused ? 'Play featured rotation' : 'Pause featured rotation');
  get('feature-pause').onclick = () => {
    rotationPaused = !rotationPaused;
    get('feature-pause').textContent = rotationPaused ? '▷' : 'Ⅱ';
    get('feature-pause').setAttribute('aria-label', rotationPaused ? 'Play featured rotation' : 'Pause featured rotation');
    restartRotation();
  };
  const updateProgramDate = () => {
    const date = new Date();
    get('program-date').dateTime = date.toISOString();
    get('program-date').textContent = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(date);
  };
  updateProgramDate();
  const refresh = get('program-refresh');
  async function initHero() {
    const request = ++featureRequest;
    refresh.disabled = true;
    refresh.setAttribute('aria-busy', 'true');
    try {
      const data = await api('/api/media/spotlight?layout=6');
      if (request !== featureRequest) return;
      const items = (data.items || []).filter(item => item.backdrop && item.title).slice(0, 10);
      if (!items.length) throw new Error('No featured titles');
      featured = items;
      featuredAt = Date.now();
      updateProgramDate();
      const pool = visibleFeatures();
      if (pool.length) setHero(pool.find(entry => keyOf(entry) === keyOf(selectedHero || {})) || pool[0]);
      else emptyFeature();
      if (get('home-status').textContent.startsWith('Featured titles')) get('home-status').textContent = '';
      get('feature-pause').hidden = pool.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches;
      restartRotation();
    } catch {
      if (request !== featureRequest) return;
      if (!featured.length) {
        featured = openMovies.map(item => ({ ...item, type: 'movie', feature: 'Open cinema' }));
        const pool = visibleFeatures();
        if (pool.length) setHero(pool[0]); else emptyFeature();
        get('home-status').textContent = 'Live catalog is unavailable. Showing credited open films.';
      } else get('home-status').textContent = 'Featured titles could not refresh. Showing the previous lineup.';
    } finally {
      if (request === featureRequest) {
        refresh.disabled = false;
        refresh.removeAttribute('aria-busy');
      }
    }
  }
  refresh.onclick = initHero;
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !get('home-view').hidden && Date.now() - featuredAt > 15 * 60 * 1000) initHero();
  });
  const spotlight = get('home-view');
  let swipeStart;
  spotlight.addEventListener('pointerdown', event => {
    if (event.pointerType === 'touch' && !event.target.closest('button')) swipeStart = [event.clientX, event.clientY];
  });
  spotlight.addEventListener('pointercancel', () => { swipeStart = null; });
  spotlight.addEventListener('pointerup', event => {
    if (!swipeStart) return;
    const [x, y] = swipeStart;
    swipeStart = null;
    const dx = event.clientX - x;
    const pool = visibleFeatures();
    if (pool.length < 2 || Math.abs(dx) < 45 || Math.abs(event.clientY - y) * 1.5 > Math.abs(dx)) return;
    setHero(pool[(pool.indexOf(selectedHero) + (dx < 0 ? 1 : -1) + pool.length) % pool.length]);
    restartRotation();
  });
  get('hero-play').onclick = () => {
    if (!selectedHero) return;
    const opener = get('hero-play');
    if (canWatch(playbackStatus(selectedHero))) start(selectedHero, opener, true);
  };
  get('hero-details').onclick = () => { if (selectedHero) openTitle(selectedHero, get('hero-details')); };

  function pickGenre(item) {
    filter = item;
    query = '';
    get('query').value = '';
    page = 'genre';
    updatePage();
  }
  function genreSection() {
    const section = el('section');
    section.append(el('h2', 'Explore by genre'));
    const strip = el('div', null, 'genre-strip quiet');
    strip.append(...genres.map(entry => {
      const control = button('', () => pickGenre(entry), 'genre');
      control.append(icon(entry[2].toLowerCase()), el('span', entry[2]));
      return control;
    }));
    section.append(strip);
    return section;
  }
  function liveSection(kind) {
    const wrapper = el('div', null, kind === 'Live TV' ? 'live-directory' : 'sports-directory');
    const section = el('section');
    section.append(el('h2', kind));
    const sources = liveSources.filter(entry => entry[0] === kind);
    const liveTv = kind === 'Live TV';
    const bucket = entry => liveTv ? entry[5] || 'United States' : entry[4];
    const filter = el('select');
    filter.setAttribute('aria-label', liveTv ? 'Filter by country' : 'Filter by sport');
    filter.add(new Option(liveTv ? 'All countries' : 'All sports', ''));
    for (const category of new Set(sources.map(bucket))) filter.add(new Option(category, category));
    const format = el('select');
    format.setAttribute('aria-label', 'Filter by coverage');
    for (const [value, label] of [['', 'All coverage'], ['live', 'Live and schedules'], ['replay', 'Replays']]) format.add(new Option(label, value));
    const channels = el('select');
    channels.setAttribute('aria-label', liveTv ? 'Select a channel' : 'Select a sports source');
    const chooser = el('div', null, 'actions stream-chooser');
    chooser.append(filter, liveTv ? channels : format);
    const screen = el('div', null, 'live-screen');
    const list = el('div', null, 'stream-grid');
    function channelPanel(entry) {
      const [, name, desc, url, , , video] = entry;
      const provider = el('div', null, 'provider-panel');
      if (video) {
        const player = el('iframe');
        player.className = 'preview-video';
        player.src = 'https://www.youtube-nocookie.com/embed/' + video;
        player.title = name + ' player';
        player.allow = 'encrypted-media; fullscreen; picture-in-picture';
        player.referrerPolicy = 'strict-origin-when-cross-origin';
        provider.append(player);
      }
      provider.append(el('p', desc, 'quiet'), link('Open broadcaster ↗', url));
      return provider;
    }
    function show(entry) {
      if (!liveTv && entry) { showExtra(entry[1], channelPanel(entry)); return; }
      screen.replaceChildren();
      if (!entry) {
        const prompt = el('div', null, 'live-prompt');
        prompt.append(mark(sectionIcons.film), el('p', 'Select a country and channel to start watching.'));
        screen.append(prompt);
        return;
      }
      screen.append(channelPanel(entry));
    }
    function draw() {
      const matches = sources.filter(entry => (!filter.value || bucket(entry) === filter.value) &&
        (!format.value || (format.value === 'replay' ? /replay/i.test(entry[2]) : !entry[6] || /live/i.test(entry[2]))));
      channels.replaceChildren(new Option(liveTv ? 'Select a channel' : 'Select a source', ''),
        ...matches.map(entry => new Option(entry[1], entry[1])));
      show();
      list.replaceChildren(...matches.map(entry => {
        const [, name, desc, , category, , video] = entry;
        const card = button('', () => show(entry), 'stream-card');
        const art = el('span', null, 'stream-card-art');
        art.append(mark(sectionIcons.trend), el('span', name));
        if (video) art.append(el('small', 'In-page replay', 'stream-card-label'));
        const meta = el('span', null, 'stream-card-meta');
        meta.append(el('strong', name), el('small', category), el('span', desc));
        card.append(art, meta);
        return card;
      }));
      if (!matches.length && !liveTv) list.append(el('p', 'No sources match these filters.', 'quiet'));
    }
    filter.onchange = format.onchange = draw;
    channels.onchange = () => show(sources.find(entry => entry[1] === channels.value));
    draw();
    section.append(chooser, liveTv ? screen : list);
    wrapper.append(section);
    if (liveTv) wrapper.append(row('Open films', openMovies, { landscape: true }));
    return wrapper;
  }

  get('quick-library').onclick = () => requireAccount(() => {
    profileShelf = 'want';
    return showProfile(account);
  });
  get('quick-party').onclick = () => get('party-nav').click();
  get('quick-open-films').onclick = () => {
    const section = document.getElementById('licensed-film-shelf');
    if (section) { section.scrollIntoView({block:'start'}); section.querySelector('button')?.focus({preventScroll:true}); }
    else navigate('movies');
  };

  function renderHome() {
    const host = get('dynamic-sections');
    host.replaceChildren();
    const resume = mine?.entries.filter(entry => entry.state === 'watching' && (page === 'home' || entry.item.type === (page === 'shows' ? 'tv' : 'movie')) && (entry.duration > 0 || entry.position > 0 || entry.item.episode?.length)).slice(0, 15) || [];
    if (resume.length) host.append(row('Continue Larping', resume.map(entry => entry.item), { resume: true }));
    const saved = mine?.entries.filter(entry => entry.state === 'want' && (page === 'home' || entry.item.type === (page === 'shows' ? 'tv' : 'movie'))).slice(0,15) || [];
    if (saved.length) host.append(row('Wants to Larp', saved.map(entry => entry.item), { viewAll: () => { profileShelf = 'want'; showProfile(account); } }));
    const television = page === 'shows';
    const type = television ? 'tv' : 'movie';
    const picks = recommendations?.filter(item => page === 'home' || item.type === type).slice(0, 24);
    if (picks?.length) host.append(row('Recommended for You', picks));
    const catalogPage = television ? 'shows' : 'movies';
    const used = new Set([...resume.map(entry => keyOf(entry.item)), ...saved.map(entry => keyOf(entry.item)), ...(picks || []).map(keyOf)]);
    const addShelf = (heading, options) => {
      const slot = el('div');
      const state = el('p', 'Loading ' + heading.toLowerCase() + '…', 'quiet');
      state.setAttribute('role', 'status');
      slot.append(state);
      host.append(slot);
      return items => {
        if (!slot.isConnected) return;
        if (!items.length) {
          slot.replaceWith(row(heading, [], { ...options, description: 'No titles returned. Try refreshing later.' })); return;
        }
        const visible = items.slice(0, 18);
        visible.forEach(item => used.add(keyOf(item)));
        slot.replaceWith(row(heading, visible, options));
      };
    };
    const viewAll = () => navigate(catalogPage, { view: 'all' });
    const populateRecent = addShelf(television ? 'On the air' : 'Recent movies', { viewAll });
    const recent = readAnime('/api/titles?feed=' + catalogPage).then(data => populateRecent(data.items.filter(item => !used.has(keyOf(item)))))
      .catch(() => populateRecent([]));
    if (television || page === 'home') {
      const latest = addShelf('Latest episodes', { landscape: true });
      readAnime('/api/titles?feed=episodes').then(data => latest(data.items)).catch(() => latest([]));
    }
    if (!picks?.length) {
      const populatePopular = addShelf(television ? 'Popular on TV' : 'Popular movies', {
        viewAll: () => navigate(catalogPage, { view: 'popular' })
      });
      const endpoint = '/api/media/browse?type=' + type;
      Promise.all([recent, readAnime(endpoint)]).then(async ([, first]) => {
        const items = new Map();
        const collect = entries => entries.forEach(item => {
          const key = keyOf(item);
          if (!used.has(key) && !items.has(key)) items.set(key, item);
        });
        collect(first.items);
        if (items.size < 12 && first.more) {
          const next = await readAnime(endpoint + '&page=2').catch(() => null);
          if (next) collect(next.items);
        }
        populatePopular([...items.values()]);
      }).catch(() => populatePopular([]));
    }
    if (page === 'home') {
      const populateShows = addShelf('Recent TV shows', { viewAll: () => navigate('shows', { view: 'all' }) });
      readAnime('/api/titles?feed=shows').then(data => populateShows(data.items.filter(item => !used.has(keyOf(item)))))
        .catch(() => populateShows([]));
    }
    if (page === 'home') {
      const anime = addShelf('Explore anime', { viewAll: () => navigate('anime') });
      readAnime('/api/media/browse?type=tv&section=anime').then(data => anime(data.items)).catch(() => anime([]));
    }
    if (!television) {
      const films = row('Open films', openMovies, { landscape: true, description: 'Openly licensed films you can play directly in Larpie.' });
      films.id = 'licensed-film-shelf';
      host.append(films);
    }
    if (!get('genre-shelf').hasChildNodes()) get('genre-shelf').append(genreSection());
    get('quick-open-films').hidden = television;
  }

  async function loadRecommendations() {
    const owner = account;
    if (!owner || !mine) return;
    const seeds = mine.entries.filter(entry => entry.item.tmdb &&
      (reaction(entry.rating) >= 8 || (entry.state === 'watched' && !entry.rating)))
      .sort((a, b) => reaction(b.rating) - reaction(a.rating) || b.changed - a.changed).slice(0, 4);
    const interests = mine.follows.slice(0, 4);
    const excluded = mine.entries.filter(entry => entry.state || entry.rating);
    const nextKey = JSON.stringify([owner, seeds.map(entry => [entry.key, entry.rating]),
      interests.map(entry => [entry.kind, entry.id]), excluded.map(entry => [entry.key, reaction(entry.rating)]).sort()]);
    if (recommendationKey === nextKey || pendingRecommendation === nextKey) return;
    pendingRecommendation = nextKey;
    const requests = seeds.map(({ item, rating }) => ({
      path: '/api/media/recommendations/' + item.type + '/' + item.tmdb,
      field: 'items', weight: reaction(rating) === 10 ? 5 : reaction(rating) === 8 ? 3 : 2
    }));
    for (const entry of interests) {
      if (entry.kind === 'genre') {
        const ids = followedGenreId(entry);
        for (const type of ['movie', 'tv']) if (ids[type]) requests.push({
          path: '/api/media/genre?id=' + ids[type] + '&type=' + type, field: 'items', weight: 1.4
        });
      } else {
        requests.push({ path: '/api/media/follow/' + entry.kind + '/' + entry.id, field: 'items', weight: 2.2 });
      }
    }
    const results = await Promise.allSettled(requests.map(async ({ path, field, weight }) => ({
      items: (await api(path))[field] || [], weight
    })));
    if (account !== owner || pendingRecommendation !== nextKey) return;
    pendingRecommendation = null;
    if (requests.length && results.every(result => result.status === 'rejected')) return;
    const seen = new Set(excluded.flatMap(entry => {
      const film = openFilm(entry.item);
      return film ? [entry.key, 'movie:' + film.catalogId, keyOf(film)] : [entry.key];
    }));
    const today = new Date().toISOString().slice(0, 10);
    const disliked = new Map();
    for (const { item, rating } of excluded) {
      if (reaction(rating) !== 2) continue;
      for (const genre of item.genres || []) {
        const key = item.type + ':' + genre;
        disliked.set(key, (disliked.get(key) || 0) + 1);
      }
    }
    const scores = new Map();
    for (const result of results) {
      if (result.status !== 'fulfilled') continue;
      const { items, weight } = result.value;
      items.slice(0, 18).forEach((item, index) => {
        const key = keyOf(item);
        if (seen.has(key) || !item.poster || (item.releaseDate && item.releaseDate > today)) return;
        const previous = scores.get(key)?.score || 0;
        scores.set(key, { item, score: previous + weight / (1 + index / 8) });
      });
    }
    if (results.every(result => result.status === 'fulfilled')) recommendationKey = nextKey;
    const rank = ({ item, score }) => {
      const misses = Math.max(0, ...(item.genres || []).map(genre => disliked.get(item.type + ':' + genre) || 0));
      return score / (1 + .18 * Math.min(4, misses));
    };
    recommendations = [...scores.values()].sort((a, b) => rank(b) - rank(a)).map(entry => entry.item);
    if (['home', 'movies', 'shows'].includes(page) && !get('home-view').hidden) renderHome();
  }

  function followedGenreId(entry) {
    const match = genres.find(genre => genre[2] === entry.label);
    return match ? { movie: match[0], tv: match[1] } : { movie: entry.id, tv: 0 };
  }
  async function renderFollowing() {
    const host = get('dynamic-sections');
    host.replaceChildren(el('h2','Following'));
    if (!account) {
      host.append(el('p','Sign in to follow genres, casts, directors, and collections.', 'quiet'),
        button('Sign in', () => requireAccount(() => renderFollowing())));
      return;
    }
    if (!mine) {
      host.append(el('p','Loading your follows…', 'quiet'));
      return;
    }
    if (!mine.follows.length) {
      host.append(el('p','Follow a genre here, or follow people and collections from a title’s details.', 'quiet'), genreSection());
      return;
    }
    const strip = el('div', null, 'follow-strip');
    const selection = mine.follows.find(entry => entry.kind + ':' + entry.id === followSelection) || mine.follows[0];
    const current = selection.kind + ':' + selection.id;
    strip.append(...mine.follows.map(entry => {
      const control = button(entry.label, () => { followSelection = entry.kind + ':' + entry.id; renderFollowing(); });
      control.setAttribute('aria-pressed', String(entry.kind + ':' + entry.id === current));
      return control;
    }));
    const status = el('p', 'Loading titles…', 'quiet');
    host.append(strip, button('Unfollow ' + selection.label, () => saveFollow(selection.kind, selection.id, selection.label, true).catch(error => {
      status.textContent = error.message;
    })), status);
    try {
      let items;
      if (selection.kind === 'genre') {
        const ids = followedGenreId(selection);
        const responses = await Promise.allSettled(Object.entries(ids).filter(([, id]) => id).map(([type, id]) =>
          api('/api/media/genre?id=' + id + '&type=' + type)));
        if (responses.every(response => response.status === 'rejected')) throw new Error('This genre is unavailable.');
        items = responses.flatMap(response => response.status === 'fulfilled' ? response.value.items : []);
      } else items = (await api('/api/media/follow/' + selection.kind + '/' + selection.id)).items;
      if (status.isConnected) status.replaceWith(row(selection.label, items.slice(0, 32)));
    } catch (error) { if (status.isConnected) status.textContent = error.message; }
  }

  function animeBrowse(mode, options = {}) {
    animeMode = mode;
    animeLetter = options.letter || '';
    animeGenre = options.genre || null;
    browseOptions = options.genre ? { genre: String(options.genre[1]) } : {};
    query = '';
    get('query').value = '';
    if (!inRoom()) {
      const params = new URLSearchParams();
      if (mode !== 'popular') params.set('view', mode);
      if (animeLetter) params.set('letter', animeLetter);
      history.pushState(null, '', '/anime' + (params.size ? '?' + params : ''));
    }
    updatePage();
    (get('catalog-filters').hidden ? get('dynamic-sections') : get('catalog-filters')).scrollIntoView({ block: 'start' });
  }

  function animeShelf(host, title, mode, extra = '') {
    const loading = el('section', null, 'anime-loading');
    loading.append(el('h2', title), el('p', 'Loading titles…', 'quiet'));
    host.append(loading);
    const type = mode === 'films' ? 'movie' : 'tv';
    readAnime('/api/media/browse?section=anime&type=' + type + '&mode=' + mode + extra).then(data => {
      if (!loading.isConnected) return;
      loading.replaceWith(row(title, data.items.slice(0, 12).map(item => ({ ...item, officialOnly: true })),
        { viewAll: () => animeBrowse(mode) }));
    }).catch(() => {
      loading.lastChild.textContent = 'Titles are temporarily unavailable.';
    });
  }

  function animeCalendar(host) {
    const section = el('section', null, 'anime-calendar');
    const heading = el('div', null, 'section-head');
    const days = el('div', null, 'anime-days');
    const list = el('div', null, 'calendar-list');
    const label = el('p', 'Dates listed by TMDB · UTC', 'quiet');
    heading.append(el('h2', 'Episode calendar'), label);
    section.append(heading, days, list);
    host.append(section);
    list.textContent = 'Loading episode dates…';
    return readAnime('/api/media/anime/schedule').then(data => {
      if (!section.isConnected) return data;
      const controls = [];
      const draw = () => {
        for (const control of controls) control.setAttribute('aria-pressed', String(control.dataset.date === animeScheduleDate));
        list.replaceChildren();
        const entries = data.items.filter(item => item.episodeInfo.date === animeScheduleDate);
        if (!entries.length) list.append(el('p', 'No episode dates listed for this day.', 'quiet'));
        for (const item of entries) {
          const control = button('', () => openTitle(item, control), 'calendar-entry');
          control.append(el('strong', item.title), el('span', 'S' + item.episodeInfo.season + ' E' + item.episodeInfo.number));
          list.append(control);
        }
      };
      const format = new Intl.DateTimeFormat(undefined, { weekday: 'short', timeZone: 'UTC' });
      for (let offset = -3; offset <= 6; offset++) {
        const date = new Date(Date.now() + offset * 86400000);
        const iso = date.toISOString().slice(0, 10);
        const control = button('', () => { animeScheduleDate = iso; draw(); });
        control.dataset.date = iso;
        control.append(el('small', offset === 0 ? 'Today' : format.format(date)), el('strong', iso.slice(5).replace('-', '/')));
        controls.push(control);
        days.append(control);
      }
      draw();
      const selected = days.querySelector('[aria-pressed="true"]');
      if (selected) days.scrollLeft = Math.max(0, selected.offsetLeft - days.offsetLeft - days.clientWidth / 2);
      return data;
    }).catch(() => {
      list.textContent = 'Episode dates are temporarily unavailable.';
      return null;
    });
  }

  function animeRanks(host) {
    const section = el('section', null, 'anime-ranks');
    const header = el('div', null, 'section-head');
    const tabs = el('div', null, 'actions');
    const contents = el('div');
    header.append(el('h2', 'Top 10'), tabs);
    section.append(header, contents);
    host.append(section);
    function draw() {
      const period = animeRanking;
      for (const tab of tabs.children) tab.setAttribute('aria-pressed', String(tab.dataset.period === period));
      contents.textContent = 'Loading rankings…';
      readAnime('/api/media/anime/ranked?period=' + period).then(data => {
        if (animeRanking !== period || !section.isConnected) return;
        const shelf = row('Anime rankings', data.items, { ranked: true });
        shelf.querySelector('h2').classList.add('visually-hidden');
        contents.replaceChildren(shelf);
      }).catch(() => { if (animeRanking === period) contents.textContent = 'Rankings are temporarily unavailable.'; });
    }
    for (const [value, title] of [['day', 'Today'], ['week', 'This week'], ['season', 'This season']]) {
      const tab = button(title, () => { animeRanking = value; draw(); });
      tab.dataset.period = value;
      tabs.append(tab);
    }
    draw();
  }

  function animeAlphabet(host) {
    const section = el('section', null, 'anime-alphabet');
    section.append(el('h2', 'A–Z index'));
    const keys = el('div', null, 'actions');
    for (const letter of ['', '#', ...'ABCDEFGHIJKLMNOPQRSTUVWXYZ']) {
      const control = button(letter || 'All', () => animeBrowse('az', { letter }));
      control.setAttribute('aria-pressed', String(animeMode === 'az' && animeLetter === letter));
      keys.append(control);
    }
    section.append(keys);
    host.append(section);
  }

  function animeHub(host) {
    const isHome = animeMode === 'popular' && !query && !Object.keys(browseOptions).length && !filtersOpen;
    if (isHome) {
      const hero = el('section', null, 'anime-hero');
      const copy = el('div', null, 'anime-hero-copy');
      copy.append(el('h1', 'Larpie Anime'));
      hero.append(copy);
      host.append(hero);
      readAnime('/api/media/browse?section=anime&type=tv&mode=airing').then(data => {
        const items = data.items.filter(item => artwork(item.backdrop)).slice(0, 10);
        if (!items.length || !hero.isConnected) return;
        const art = img('', '');
        art.loading = 'eager';
        const tabs = el('nav', null, 'anime-feature-tabs');
        tabs.setAttribute('aria-label', 'Featured anime');
        const caption = el('h2');
        const facts = el('p');
        const summary = el('p', null, 'anime-feature-summary');
        const detail = button('Series details', () => openTitle({ ...items[animeSpotlightIndex], officialOnly: true }, detail), 'primary');
        const render = index => {
          animeSpotlightIndex = index;
          const item = items[index];
          art.src = artwork(item.backdrop, 'w1280');
          caption.textContent = item.title;
          facts.textContent = [item.year, item.score > 0 ? item.score.toFixed(1) + ' TMDB' : '', 'Airing this week'].filter(Boolean).join(' · ');
          summary.textContent = item.overview;
          for (const [i, tab] of [...tabs.children].entries()) tab.setAttribute('aria-pressed', String(i === index));
        };
        items.forEach((item, index) => {
          const tab = button('', () => render(index));
          tab.setAttribute('aria-label', item.title);
          const thumb = artwork(item.backdrop, 'w300');
          tab.append(img(thumb));
          tabs.append(tab);
        });
        hero.prepend(art);
        copy.append(caption, facts, summary, detail);
        hero.append(tabs);
        render(animeSpotlightIndex % items.length);
        if (!matchMedia('(prefers-reduced-motion: reduce)').matches && items.length > 1) {
          const rotation = setInterval(() => {
            if (!hero.isConnected) { clearInterval(rotation); return; }
            if (!document.hidden && !hero.matches(':hover, :focus-within') && !document.querySelector('dialog[open]')) {
              render((animeSpotlightIndex + 1) % items.length);
            }
          }, 7500);
        }
      }).catch(() => {});
    }

    const modes = el('nav', null, 'actions anime-modes');
    modes.setAttribute('aria-label', 'Anime catalog');
    for (const [key, label] of Object.entries(animeModes)) {
      const tab = button(label, () => animeBrowse(key));
      tab.setAttribute('aria-pressed', String(animeMode === key && !animeGenre && !query));
      modes.append(tab);
    }
    host.append(modes);
    if (animeMode === 'az' && !query) animeAlphabet(host);
    if (!isHome) return;

    const resume = mine?.entries.filter(entry => entry.item.officialOnly && entry.state === 'watching').slice(0, 12) || [];
    if (resume.length) host.append(row('Continue Larping', resume.map(entry => entry.item), { resume: true }));
    if (holidayInfo) holidayCollection(host, true);
    const fresh = el('div');
    host.append(fresh);
    const onSite = el('div');
    host.append(onSite);
    Promise.allSettled(officialAnimePrograms().map(async series => {
      const [detail, season] = await Promise.all([
        titleDetails(series.type, series.id).catch(() => series),
        api('/api/media/season/' + series.id + '/1').catch(() => ({ episodes: [] }))
      ]);
      return series.episodes.map(([title], index) => ({ ...detail, officialOnly: true,
        episode: [1, index + 1], episodeInfo: { season: 1, number: index + 1, title,
          still: season.episodes.find(episode => episode.number === index + 1)?.still } }));

    })).then(results => {
      if (!onSite.isConnected) return;
      const items = results.flatMap(result => result.status === 'fulfilled' ? result.value : []);
      if (items.length) onSite.replaceWith(row('Play on Larpie', items, { landscape: true }));
    });
    animeRanks(host);
    animeShelf(host, 'New this season', 'new', '&sort=newest');
    animeShelf(host, 'Airing this week', 'airing');
    animeShelf(host, 'Top upcoming', 'upcoming');
    animeShelf(host, 'Latest completed', 'completed', '&sort=newest');
    animeShelf(host, 'Anime movies', 'films');
    animeCalendar(host).then(data => {
      if (!fresh.isConnected || !data) return;
      const today = new Date().toISOString().slice(0, 10);
      const items = data.items.filter(item => item.episodeInfo.date <= today).reverse().slice(0, 12);
      if (items.length) fresh.append(row('Latest episodes', items, { landscape: true }));
    });
    const genre = el('section', null, 'anime-genre');
    const genreGrid = el('div', null, 'anime-genres');
    for (const entry of genres.filter(entry => entry[1] && entry[1] !== 16)) {
      const control = button('', () => animeBrowse('popular', { genre: entry }));
      control.append(icon(entry[2].toLowerCase()), el('span', entry[2]));
      genreGrid.append(control);
    }
    genre.append(el('h2', 'Browse by genre'), genreGrid);
    host.append(genre);
    animeAlphabet(host);
    const sources = el('section', null, 'anime-official');
    const lineup = el('div', null, 'anime-episode-grid');
    for (const [name, description, url] of animeServices) {
      const provider = link(name, url, 'anime-episode');
      provider.append(el('span', description));
      lineup.append(provider);
    }
    sources.append(el('h2', 'Watch anime by provider'), lineup);
    host.append(sources);
  }

  const lookupLabels = new Map();
  function lookupControl(key, text, source) {
    const shell = el('div', null, 'filter-lookup');
    const label = el('label', text);
    const input = el('input');
    input.type = 'search';
    input.placeholder = 'Search ' + text.toLowerCase();
    input.maxLength = 80;
    const id = el('input');
    id.type = 'hidden';
    id.name = key;
    id.value = browseOptions[key] || '';
    input.value = lookupLabels.get(key + ':' + id.value) || '';
    const results = el('div', null, 'filter-lookup-results');
    results.hidden = true;
    let timer;
    label.append(input);
    shell.append(label, id, results);
    input.oninput = () => {
      id.value = '';
      clearTimeout(timer);
      results.replaceChildren();
      results.hidden = true;
      const term = input.value.trim();
      if (term.length < 2) return;
      timer = setTimeout(async () => {
        try {
          const data = await api('/api/media/lookup/' + source + '?' + new URLSearchParams({ q: term }));
          if (!shell.isConnected || input.value.trim() !== term || id.value) return;
          results.replaceChildren(...data.items.map(match => button(match.name, () => {
            id.value = match.id;
            input.value = match.name;
            lookupLabels.set(key + ':' + match.id, match.name);
            results.hidden = true;
            input.focus();
          })));
          if (!data.items.length) results.append(el('p', 'No matching names.', 'quiet'));
          results.hidden = false;
        } catch {
          if (input.value.trim() !== term) return;
          results.replaceChildren(el('p', 'Lookup is unavailable.', 'quiet'));
          results.hidden = false;
        }
      }, 350);
    };
    input.onkeydown = event => {
      if (event.key === 'Escape' && !results.hidden) { event.preventDefault(); results.hidden = true; }
      if (event.key === 'Enter' && input.value && !id.value) event.preventDefault();
    };
    return shell;
  }

  function catalogFilters(type) {
    const target = get('catalog-filters');
    target.replaceChildren();
    const form = el('form', null, 'catalog-filter-form');
    form.setAttribute('aria-label', 'Catalog filters');
    const controls = [
      ['genre', 'Genre', [['', 'All genres'], ...[...new Map(genres.filter(entry => entry[type === 'movie' ? 0 : 1] &&
        (page !== 'anime' || entry[2] !== 'Animation')).map(entry => [entry[type === 'movie' ? 0 : 1], entry[2]])).entries()]]],
      ['sort', 'Sort', [['', 'Popular'], ['newest', 'Newest'], ['oldest', 'Oldest'], ['rated', 'Top rated'], ['votes', 'Most rated'], ['alpha', 'Title A–Z']]],
      ['rating', 'Minimum rating', [['', 'Any rating'], ['6', '6+'], ['7', '7+'], ['8', '8+']]]
    ];
    if (page !== 'anime') controls.push(['language', 'Language',
      [['', 'Any language'], ['en', 'English'], ['ja', 'Japanese'], ['ko', 'Korean'], ['es', 'Spanish'], ['fr', 'French']]]);
    for (const [key, text, options] of controls) {
      const label = el('label', text);
      const select = el('select');
      select.name = key;
      for (const [value, caption] of options) select.add(new Option(caption, value));
      select.value = browseOptions[key] || '';
      label.append(select);
      form.append(label);
    }
    const yearLabel = el('label', 'Year');
    const year = el('input');
    year.name = 'year'; year.type = 'number'; year.min = '1900'; year.max = '2099';
    year.placeholder = 'Any'; year.value = browseOptions.year || '';
    yearLabel.append(year);
    form.append(yearLabel);
    const actions = el('div', null, 'actions filter-actions');
    actions.append(el('button', 'Apply filters'), button('Clear', () => {
      browseOptions = {};
      animeGenre = null;
      updatePage();
    }));
    form.append(actions);
    const extras = el('details', null, 'advanced-filters');
    extras.open = ['from', 'to', 'cast', 'crew', 'company', 'provider', 'status', 'kind', 'genre2'].some(key => browseOptions[key]);
    const fields = el('div', null, 'advanced-filter-grid');
    if (page !== 'anime') {
      const genreLabel = el('label', 'Second genre');
      const choice = el('select');
      choice.name = 'genre2';
      for (const [value, caption] of controls[0][2]) choice.add(new Option(caption, value));
      choice.value = browseOptions.genre2 || '';
      genreLabel.append(choice);
      const matchLabel = el('label', 'Genre match');
      const match = el('select');
      match.name = 'genreMatch';
      match.add(new Option('All selected genres', ''));
      match.add(new Option('Any selected genre', 'any'));
      match.value = browseOptions.genreMatch || '';
      matchLabel.append(match);
      fields.append(genreLabel, matchLabel);
    }
    extras.append(el('summary', 'Advanced filters'), fields);
    for (const [key, title] of [['from', 'Released from'], ['to', 'Released through']]) {
      const label = el('label', title);
      const input = el('input');
      input.type = 'date';
      input.name = key;
      input.value = browseOptions[key] || '';
      label.append(input);
      fields.append(label);
    }
    if (!query) {
      fields.append(lookupControl('company', 'Studio', 'company'));
      if (type === 'movie') fields.append(lookupControl('cast', 'Cast', 'person'), lookupControl('crew', 'Crew', 'person'));
      const provider = el('select');
      provider.name = 'provider';
      provider.add(new Option('Any provider', ''));
      const label = el('label', 'Streaming provider (US)');
      label.append(provider);
      fields.append(label);
      readAnime('/api/media/providers/' + type).then(data => {
        for (const match of data.items) provider.add(new Option(match.name, match.id));
        provider.value = browseOptions.provider || '';
      }).catch(() => {});
      if (type === 'tv') {
        for (const [key, caption, choices] of [
          ['status', 'Status', [['0','Returning'], ['1','Planned'], ['2','In production'], ['3','Ended'], ['4','Canceled']]],
          ['kind', 'Series type', [['0','Documentary'], ['1','News'], ['2','Miniseries'], ['3','Reality'], ['4','Scripted'], ['5','Talk show'], ['6','Video']]]
        ]) {
          const label = el('label', caption);
          const select = el('select');
          select.name = key;
          select.add(new Option('Any', ''));
          for (const [value, title] of choices) select.add(new Option(title, value));
          select.value = browseOptions[key] || '';
          label.append(select);
          fields.append(label);
        }
      }
    }
    form.append(extras);
    form.onsubmit = event => {
      event.preventDefault();
      browseOptions = Object.fromEntries([...new FormData(form)].filter(([, value]) => value));
      if (browseOptions.genre !== String(animeGenre?.[1])) animeGenre = null;
      updatePage();
    };
    target.append(form);
  }

  function route() {
    const args = new URLSearchParams({ page: String(next) });
    if (page === 'anime' && animeMode === 'popular' && !query && !Object.keys(browseOptions).length && !filtersOpen) return null;
    if (page === 'anime' || (['movies', 'shows'].includes(page) && (query || Object.keys(browseOptions).length || catalogView === 'popular'))) {
      args.set('type', page === 'movies' || (page === 'anime' && animeMode === 'films') ? 'movie' : 'tv');
      if (query) args.set('q', query);
      for (const [key, value] of Object.entries(browseOptions)) {
        if (!['genre', 'genre2', 'genreMatch'].includes(key)) args.set(key, value);
      }
      const genresSelected = [...new Set([browseOptions.genre, browseOptions.genre2].filter(Boolean))];
      if (genresSelected.length) args.set('genre', genresSelected.join(browseOptions.genreMatch === 'any' ? '|' : ','));
      if (page === 'anime') {
        args.set('section', 'anime');
        args.set('mode', animeMode);
        if (animeLetter && !query) args.set('letter', animeLetter);
        if (animeMode === 'new' && !browseOptions.sort) args.set('sort', 'newest');
        if (animeMode === 'rated' && !browseOptions.sort) args.set('sort', 'rated');
      }
      return '/api/media/browse?' + args;
    }
    if (query || ['home','movies','shows'].includes(page)) {
      args.set('feed', page === 'movies' ? 'movies' : feed);
      if (query) args.set('q', query);
      return '/api/titles?' + args;
    }
    if (page === 'upcoming' || page === 'top') return '/api/media/' + page + '?' + args;
    if (page === 'genre') {
      const [movieId, tvId] = filter;
      const type = (feed === 'shows' && tvId) || !movieId ? 'tv' : 'movie';
      args.set('type', type);
      args.set('id', type === 'tv' ? tvId : movieId);
      return '/api/media/genre?' + args;
    }
    return null;
  }

  async function load(reset = true) {
    const sequence = ++generation;
    const target = get('shelf');
    const status = get('status');
    const more = get('more');
    if (reset) { target.replaceChildren(); next = 1; }
    const path = route();
    if (!path) return;
    more.hidden = true;
    more.disabled = true;
    status.textContent = 'Loading titles…';
    const local = query && !['anime', 'shows'].includes(page) && !Object.keys(browseOptions).length
      ? matchingFilms(query) : [];
    const matches = new Set(local.map(item => item.catalogId));
    if (reset) target.append(...local.map(item => tile(item)));
    try {
      const data = await api(path);
      if (sequence !== generation) return;
      const nodes = data.items.filter(item => item.type !== 'movie' || !matches.has(item.tmdb) || entryFor(item))
        .map(item => tile(page === 'anime' ? { ...item, officialOnly: true } : item));
      target.append(...nodes);
      status.textContent = !target.childElementCount ? (data.more ? 'No matches on this page. Load more or change the filters.' : 'No titles found.')
        : data.source === 'tmdb' ? 'Recent releases from TMDB. Playback availability varies by title.' : '';
      more.textContent = 'Load more';
      more.hidden = !data.more;
      next++;
      if (!reset) nodes[0]?.focus();
    } catch (error) {
      if (sequence !== generation) return;
      status.textContent = target.childElementCount ? 'Some catalog results are temporarily unavailable.' : error.message;
      more.textContent = 'Retry';
      more.hidden = false;
    } finally { if (sequence === generation) more.disabled = false; }
  }

  function updatePage() {
    if (get('title-dialog').dataset.fullPage && !location.pathname.startsWith('/title/')) get('title-dialog').close();
    if (get('media-extra-dialog').dataset.fullPage && !location.pathname.startsWith('/person/')) get('media-extra-dialog').close();
    ++generation;
    profileName = page === 'profile' ? profileName : null;
    for (const control of document.querySelectorAll('[data-page]')) {
      if (control.dataset.page === page && !query) control.setAttribute('aria-current','page');
      else control.removeAttribute('aria-current');
    }
    const landing = ['home', 'movies', 'shows'].includes(page) && !query && !Object.keys(browseOptions).length && !filtersOpen && !catalogView;
    get('home-view').hidden = !landing;
    document.body.dataset.page = page;
    document.body.classList.toggle('has-spotlight', landing);
    if (landing && visibleFeatures().length) {
      const items = visibleFeatures();
      const selected = items.includes(selectedHero) ? selectedHero : items[0];
      const lineup = get('hero-select');
      if (selected !== selectedHero || lineup.children.length !== items.length) setHero(selected);
    } else if (landing && featured.length && !visibleFeatures().length) emptyFeature();
    get('feature-pause').hidden = visibleFeatures().length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches;
    
    get('browse-view').hidden = page === 'profile';
    get('browse-view').classList.toggle('home-browse', page === 'home' && !query);
    get('profile-view').hidden = page !== 'profile';
    const hasFilters = ['anime', 'movies', 'shows'].includes(page);
    get('catalog-filters').hidden = !hasFilters || !filtersOpen;
    get('toggle-filters').hidden = !hasFilters;
    get('toggle-filters').setAttribute('aria-expanded', String(filtersOpen && hasFilters));
    get('discover-layout').classList.toggle('with-filters', filtersOpen && hasFilters);
    if (hasFilters && filtersOpen) catalogFilters(page === 'movies' || (page === 'anime' && animeMode === 'films') ? 'movie' : 'tv');
    get('query').placeholder = page === 'anime' ? 'Search anime' : 'Search titles';
    if (page === 'profile') return;
    const dynamic = get('dynamic-sections');
    dynamic.replaceChildren();
    get('genre-shelf').hidden = !landing;
    get('home-collections').hidden = page !== 'home' || Boolean(query);
    const showHoliday = landing && page !== 'shows' && Boolean(holidayInfo);
    get('holiday-feature').hidden = !showHoliday;
    get('seasonal-jump').hidden = !showHoliday;
    if ((page === 'live' || page === 'sports') && !query) dynamic.append(liveSection(page === 'sports' ? 'Sports' : 'Live TV'));
    else if (page === 'anime') animeHub(dynamic);
    else if (page === 'following' && !query) renderFollowing();
    else if (landing) renderHome();
    const showFeed = !query && (page === 'home' || page === 'shows' || (page === 'genre' && filter[0] && filter[1]));
    get('feed-switch').hidden = !showFeed;
    for (const tab of document.querySelectorAll('[data-feed]')) {
      tab.hidden = page === 'genre' && tab.dataset.feed === 'episodes';
      tab.setAttribute('aria-pressed', String(feed === tab.dataset.feed));
    }
    const showResults = !landing && Boolean(route());
    get('discover-layout').hidden = !showResults;
    get('discover-section').hidden = !showResults;
    const headings = { movies: 'Recent movies', shows: 'Recent TV shows', episodes: 'Recent episodes', upcoming: 'Upcoming movies', top: 'Top-rated movies' };
    get('shelf-heading').textContent = query ? 'Search results' : page === 'anime' ? animeGenre?.[2] || (animeMode === 'az' ? 'Anime · ' + (animeLetter || 'All titles') : animeModes[animeMode]) :
      page === 'genre' ? filter[2] : catalogView === 'popular' ? (page === 'shows' ? 'Popular on TV' : 'Popular movies') :
        headings[page === 'home' || page === 'shows' ? feed : page] || 'Recent movies';
    if (page === 'genre') {
      const [movieId, tvId, label] = filter;
      const selected = movieId || tvId;
      const toggle = button(following('genre', selected) ? 'Following ' + label : 'Follow ' + label,
        () => requireAccount(async () => {
          try {
            await saveFollow('genre', selected, label);
            toggle.textContent = following('genre', selected) ? 'Following ' + label : 'Follow ' + label;
          } catch (error) { get('status').textContent = error.message; }
        }));
      dynamic.append(el('p',null,'quiet'));
      dynamic.lastChild.append(toggle);
    }
    if (showResults) load();
  }

  function navigate(destination, { filters = false, scroll = true, view = '' } = {}) {
    page = destination;
    animeMode = 'popular';
    animeLetter = '';
    animeGenre = null;
    browseOptions = {};
    filtersOpen = filters;
    catalogView = view;
    query = '';
    get('query').value = '';
    feed = page === 'shows' ? 'shows' : 'movies';
    get('site-menu').open = false;
    const destinationUrl = paths[page] + (catalogView ? '?view=' + catalogView : '');
    if (!inRoom() && paths[page] && location.pathname + location.search + location.hash !== destinationUrl) {
      history.pushState(null, '', destinationUrl);
    }
    onBrowse();
    updatePage();
    if (scroll) window.scrollTo(0, 0);
  }
  for (const nav of document.querySelectorAll('[data-page]')) nav.onclick = () => navigate(nav.dataset.page);
  function toggleFilters() {
    if (parseWatchPath(location.pathname) || !['movies', 'shows', 'anime'].includes(page)) {
      navigate(page === 'shows' || page === 'anime' ? page : 'movies', { filters: true, scroll: false });
    }
    else {
      filtersOpen = !filtersOpen;
      updatePage();
    }
    const target = filtersOpen ? get('discover-layout') : get('discover-section');
    if (!target.hidden) target.scrollIntoView({ block: 'start' });
  }
  get('toggle-filters').onclick = get('header-filters').onclick = toggleFilters;
  get('header-filters').addEventListener('click', () => {
    get('search-form').classList.remove('expanded');
    get('mobile-search').setAttribute('aria-expanded', 'false');
  });
  for (const tab of document.querySelectorAll('[data-feed]')) {
    tab.onclick = () => {
      if (tab.dataset.feed === 'movies' && page === 'shows') navigate('movies', { scroll: false });
      else { catalogView = 'all'; feed = tab.dataset.feed; updatePage(); }
      get('discover-section').scrollIntoView({ block: 'start' });
    };
  }
  const suggestions = get('search-suggestions');
  const searchInput = get('query');
  let suggestionTimer;
  function closeSuggestions() {
    clearTimeout(suggestionTimer);
    suggestions.hidden = true;
    suggestions.replaceChildren();
  }
  searchInput.oninput = () => {
    closeSuggestions();
    const term = searchInput.value.trim();
    if (term.length < 2) return;
    const mode = page;
    const params = new URLSearchParams({ q: term });
    let url = '/api/titles?' + params;
    if (mode === 'anime' || mode === 'shows' || mode === 'movies') {
      params.set('type', mode === 'movies' || (mode === 'anime' && animeMode === 'films') ? 'movie' : 'tv');
      if (mode === 'anime') params.set('section', 'anime');
      url = '/api/media/browse?' + params;
    }
    suggestionTimer = setTimeout(() => {
      const local = ['anime', 'shows'].includes(mode) ? [] : matchingFilms(term);
      const draw = items => {
        if (searchInput.value.trim() !== term || page !== mode || !get('search-form').contains(document.activeElement)) return;
        const ids = new Set(local.map(item => item.catalogId));
        const matches = [...local, ...items.filter(item => item.type !== 'movie' || !ids.has(item.tmdb))];
        suggestions.replaceChildren(...matches.slice(0, 6).map(item => {
          const result = button('', () => {
            closeSuggestions();
            get('search-form').classList.remove('expanded');
            get('mobile-search').setAttribute('aria-expanded', 'false');
            openTitle({ ...item, officialOnly: mode === 'anime' || isAnimeTitle(item) }, searchInput);
          });
          const poster = artwork(item.poster, 'w92');
          const copy = el('span', item.title);
          copy.append(el('small', [metadata(item), playbackStatus(item).label].filter(Boolean).join(' · ')));
          if (poster) result.append(img(poster));
          result.append(copy);
          return result;
        }));
        suggestions.hidden = !suggestions.childElementCount;
      };
      if (local.length) draw([]);
      api(url).then(data => draw(data.items)).catch(() => {});
    }, 320);
  };
  get('search-form').addEventListener('focusout', event => {
    if (!event.relatedTarget || !get('search-form').contains(event.relatedTarget)) closeSuggestions();
  });
  get('search-form').addEventListener('keydown', event => {
    if (event.key === 'Escape') closeSuggestions();
    if (event.key === 'ArrowDown' && !suggestions.hidden && event.target === searchInput) {
      event.preventDefault();
      suggestions.querySelector('button')?.focus();
    }
  });
  get('search-form').onsubmit = event => {
    event.preventDefault();
    closeSuggestions();
    query = get('query').value.trim();
    catalogView = '';
    browseOptions = Object.fromEntries(Object.entries(browseOptions)
      .filter(([key]) => ['genre', 'genre2', 'genreMatch', 'from', 'to', 'year', 'sort', 'rating', 'language'].includes(key)));
    if (page === 'anime') {
      animeMode = 'popular';
      animeLetter = '';
      animeGenre = null;
      browseOptions = {};
    }
    if (!['anime', 'movies', 'shows'].includes(page)) page = 'home';
    if (!inRoom()) {
      const path = paths[page] || '/';
      const url = path + (query ? '?' + new URLSearchParams({ q: query }) : '');
      if (url !== location.pathname + location.search) history.pushState(null, '', url);
    }
    onBrowse();
    updatePage();
    if (query) {
      get('search-form').classList.remove('expanded');
      get('mobile-search').setAttribute('aria-expanded', 'false');
    }
    if (query) get('discover-section').scrollIntoView({ block: 'start' });
  };
  function readAnimeLocation() {
    const params = new URLSearchParams(location.search);
    const mode = params.get('view');
    animeMode = mode && Object.hasOwn(animeModes, mode) ? mode : 'popular';
    animeLetter = /^[A-Z#]$/.test(params.get('letter') || '') ? params.get('letter') : '';
    animeGenre = null;
    query = (params.get('q') || '').slice(0, 120);
  }
  if (page === 'anime') readAnimeLocation();
  window.addEventListener('popstate', () => {
    if (inRoom() || parseWatchPath(location.pathname)) return;
    page = locationPage();
    browseOptions = {};
    filtersOpen = false;
    catalogView = locationCatalog();
    feed = page === 'shows' ? 'shows' : 'movies';
    if (page === 'anime') readAnimeLocation();
    else query = (new URLSearchParams(location.search).get('q') || '').slice(0, 120);
    get('query').value = query;
    updatePage();
  });
  get('more').onclick = () => load(false);
  document.querySelector('.brand').onclick = event => {
    if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      navigate('home');
    }
  };

  function save(action, data) {
    const owner = account;
    const job = mutations.catch(() => {}).then(async () => {
      if (!owner || account !== owner) return;
      const result = await api('/api/profile-actions/' + action, data);
      if (account === owner) {
        mine = result;
        updateIdentity();
        if (['home', 'movies', 'shows'].includes(page) && !get('home-view').hidden) renderHome();
        if (page === 'following') renderFollowing();
        if (page === 'anime' && animeMode === 'popular' && !query && action === 'entry' && Object.hasOwn(data, 'state')) updatePage();
        if (page === 'profile' && profileName === owner) renderProfile(result);
        loadRecommendations();
      }
    });
    mutations = job;
    return job;
  }
  const saveFollow = (kind, id, label, remove = following(kind, id)) => save('follow', { kind, id, label, remove });
  const saveEntry = (item, patch) => save('entry', { item, ...patch });

  function libraryMenu(item, opener) {
    const open = () => {
      const entry = entryFor(item);
      const options = el('div', null, 'library-actions');
      const status = el('p', '', 'quiet');
      status.setAttribute('role', 'status');
      for (const [label, state] of [
        ...(entry?.state !== 'watched' ? [['Mark as completed', 'watched']] : []),
        ...(entry?.state !== 'want' ? [['Add to Wants to Larp', 'want']] : []),
        ...(entry?.state ? [[entry.state === 'watching' ? 'Remove from Continue Larping' : 'Remove from this list', null]] : [])
      ]) {
        const choice = button(label, async () => {
          choice.disabled = true;
          try {
            flushPlayback();
            await saveEntry(item, { state });
            if (activeDetail && get('title-dialog').open && keyOf(activeDetail) === keyOf(item)) renderTitle(activeDetail);
            featureDialog.close();
            if (opener?.isConnected) opener.focus();
          } catch (error) { status.textContent = error.message; choice.disabled = false; }
        });
        choice.prepend(icon(state === 'watched' ? 'check' : state === null ? 'close' : 'tag'));
        options.append(choice);
      }
      showExtra(item.title, options, status);
    };
    if (get('title-dialog').open && !account) authenticateFromDetail(open);
    else requireAccount(open);
  }

  function seasonDetails(id, season) {
    const key = id + ':' + season;
    if (!seasonCache.has(key)) seasonCache.set(key, api('/api/media/season/' + id + '/' + season).catch(error => {
      seasonCache.delete(key);
      throw error;
    }));
    return seasonCache.get(key);
  }

  function titleDetails(type, id) {
    const key = type + ':' + id;
    if (!detailCache.has(key)) detailCache.set(key, api('/api/media/detail/' + type + '/' + id + '?details=3').catch(error => {
      detailCache.delete(key);
      throw error;
    }));
    return detailCache.get(key);
  }

  const featureDialog = get('media-extra-dialog');
  const featureContent = get('media-extra-content');
  featureDialog.addEventListener('close', () => {
    featureContent.replaceChildren();
    if (featureDialog.dataset.fullPage) {
      delete featureDialog.dataset.fullPage;
      document.body.classList.remove('detail-page');
      if (/^\/person\/\d+\/?$/.test(location.pathname)) history.replaceState(null, '', '/');
      document.title = 'Larpie';
    }
  });
  function showExtra(heading, ...nodes) {
    get('media-extra-title').textContent = heading;
    featureContent.replaceChildren(...nodes);
    if (!featureDialog.open) featureDialog.showModal();
  }

  async function showPerson(person, { fullPage = false } = {}) {
    const status = el('p', 'Loading credits…', 'quiet');
    if (fullPage) {
      featureDialog.dataset.fullPage = 'true';
      document.body.classList.add('detail-page');
      get('media-extra-title').textContent = 'Filmography';
      featureContent.replaceChildren(status);
      if (!featureDialog.open) featureDialog.show();
    } else showExtra(person.name, status);
    try {
      const data = await api('/api/media/person/' + person.id);
      if (!status.isConnected) return;
      if (fullPage) { get('media-extra-title').textContent = data.name; document.title = data.name + ' · Larpie'; }
      const layout = el('div', null, 'person-profile');
      const portrait = artwork(data.portrait, 'w342');
      if (portrait) layout.append(img(portrait, data.name));
      const content = el('div');
      const bio = [data.knownFor, data.birthday, data.birthplace].filter(Boolean).join(' · ');
      if (bio) content.append(el('p', bio, 'quiet'));
      if (data.biography) content.append(el('p', data.biography, 'person-bio'));
      if (!fullPage && !inRoom() && /^\d{1,12}$/.test(String(person.id))) {
        const full = el('a', 'Open full filmography', 'button'); full.href = '/person/' + person.id;
        content.append(full);
      }
      layout.append(content);
      const photographs = el('div', null, 'person-photos');
      photographs.append(...data.images.map(path => artwork(path, 'w185')).filter(Boolean).map(path => img(path, data.name)));
      const credits = (data.credits || [{ label: 'Filmography', items: data.items }])
        .filter(group => group.items.length).map(group => row(group.label, group.items));
      for (const section of credits) section.addEventListener('click', event => {
        if (event.target.closest('.media-tile')) featureDialog.close();
      }, { capture: true });
      if (fullPage) {
        const gallery = el('section');
        if (photographs.childElementCount) gallery.append(el('h3','Photos'),photographs);
        featureContent.replaceChildren(layout, ...credits, ...(gallery.childElementCount ? [gallery] : []));
      } else featureContent.replaceChildren(layout, photographs, ...credits);
    } catch { status.textContent = 'Credits are temporarily unavailable.'; }
  }

  async function openTitle(item, opener, { sources = false, fullPage = false } = {}) {
    const sequence = ++detailGeneration;
    const film = openFilm(item);
    const localFilm = film?.id === item.id ? film : null;
    if (localFilm) item = { ...item, ...localFilm };
    activeDetail = item;
    detailReturn = opener;
    const dialog = get('title-dialog');
    const focusSources = () => {
      const section = get('title-content').querySelector('.detail-sources');
      section?.focus({ preventScroll: true });
      section?.scrollIntoView({ block: 'start' });
    };
    renderTitle(item);
    dialog.scrollTop = 0;
    if (fullPage) {
      dialog.dataset.fullPage = 'true'; document.body.classList.add('detail-page');
      document.title = item.title + ' · Larpie';
      if (!dialog.open) dialog.show();
      window.scrollTo(0,0);
    } else if (!dialog.open) dialog.showModal();
    let id = localFilm?.catalogId || item.tmdb || (/^\d+$/.test(item.id) ? item.id : null);
    try {
      if (!id) id = (await api('/api/media/find/' + item.type + '/' + item.id)).id;
      if (id) {
        const detail = await titleDetails(item.type, id);
        if (detailGeneration !== sequence || !dialog.open) return;
        activeDetail = { ...item, ...detail, officialOnly: isAnimeTitle({ ...item, ...detail }), episode: item.episode || [] };
        if (localFilm) activeDetail = { ...activeDetail, ...localFilm, tmdb: null };
      }
    } catch {
      if (detailGeneration !== sequence || !dialog.open) return;
      renderTitle(activeDetail);
      get('title-content').append(el('p', 'Cast and details are temporarily unavailable.', 'quiet'));
      if (sources) focusSources();
      return;
    }
    if (detailGeneration !== sequence || !dialog.open) return;
    const sourceFocused = dialog.querySelector('.detail-sources') === document.activeElement;
    renderTitle(activeDetail);
    if (sources || sourceFocused) focusSources();
  }
  get('title-dialog').addEventListener('close', () => {
    detailGeneration++;
    if (get('title-dialog').dataset.fullPage) {
      delete get('title-dialog').dataset.fullPage;
      document.body.classList.remove('detail-page');
      if (/^\/title\/(?:movie|tv)\/\d+\/?$/.test(location.pathname)) history.replaceState(null, '', '/');
      if (!document.body.classList.contains('watch-view')) document.title = 'Larpie';
    }
    if (detailReturn?.isConnected) detailReturn.focus();
  });

  function authenticateFromDetail(action) {
    if (account) return action();
    const item = activeDetail;
    const opener = detailReturn;
    get('title-dialog').close();
    requireAccount(async () => {
      await openTitle(item, opener);
      await action();
    });
  }

  function peopleList(title, people, kind, parent, feedback, expanded = false) {
    if (!people?.length) return;
    parent.append(el('h3', title));
    const list = el('div', null, 'people');
    const previewCount = parent.classList.contains('detail-cast') ? 6 : 10;
    const visible = kind === 'actor' && !expanded ? people.slice(0, previewCount) : people;
    for (const person of visible) {
      const row = el('div', null, 'person');
      const portrait = artwork(person.portrait, 'w185');
      const name = button(person.name, () => showPerson(person), 'person-name');
      name.append(el('small', person.role));
      const toggle = button(following(kind, person.id) ? 'Following' : 'Follow', () => authenticateFromDetail(async () => {
        try { await saveFollow(kind, person.id, person.name); renderTitle(activeDetail); }
        catch (error) { feedback.textContent = error.message; }
      }));
      toggle.setAttribute('aria-label', (following(kind, person.id) ? 'Unfollow ' : 'Follow ') + person.name);
      row.append(portrait ? img(portrait) : el('span', null, 'blank'), name, toggle);
      list.append(row);
    }
    parent.append(list);
    if (kind === 'actor' && people.length > previewCount) {
      const more = button(expanded ? 'Show less' : 'Show all ' + people.length + ' cast credits', () => {
        renderTitle(activeDetail, !expanded);
        get('title-content').querySelector('.cast-toggle')?.focus();
      }, 'cast-toggle');
      more.setAttribute('aria-expanded', String(expanded));
      parent.append(more);
    }
  }

  function watchFromDetail(item, resume = false) {
    const opener = detailReturn;
    detailReturn = null;
    get('title-dialog').close();
    if (get('holiday-dialog').open) get('holiday-dialog').close();
    start(item, opener, resume);
  }

  function episodeBrowser(item, { watch = entry => watchFromDetail(entry), canChoose = true, inPlayer = false } = {}) {
    if (item.type !== 'tv' || !item.tmdb) return null;
    const officialRows = (officialSeries(item)?.episodes || []).map(([title], index) => ({ title, number: index + 1 }));
    const seasons = item.seasonList?.length ? item.seasonList : officialRows.length
      ? [{ number: 1, title: 'Season 1', count: officialRows.length }] : [];
    if (!seasons.length) return null;
    const section = el('section', null, 'episode-browser');
    const select = el('select');
    select.setAttribute('aria-label', 'Season');
    const search = el('input');
    search.type = 'search';
    search.placeholder = 'Find an episode';
    search.setAttribute('aria-label', 'Find an episode by title or number');
    const list = el('div', null, 'episode-list');
    const status = el('p', '', 'quiet');
    status.setAttribute('role', 'status');
    const toolbar = el('div', null, 'episode-toolbar');
    toolbar.append(select, search);
    const seasonStrip = el('div', null, 'season-strip');
    for (const season of seasons) {
      const label = season.title || 'Season ' + season.number;
      select.add(new Option(label, season.number));
      const card = button('', () => { select.value = String(season.number); read(); }, 'season-card');
      const photo = artwork(season.poster, 'w342');
      if (photo) card.append(img(photo));
      const caption = el('span', label);
      if (season.count) caption.append(el('small', season.count + ' episodes'));
      card.append(caption);
      card.dataset.season = season.number;
      seasonStrip.append(card);
    }
    const firstSeason = (seasons.find(season => season.number > 0) || seasons[0]).number;
    select.value = String(seasons.some(season => season.number === item.episode?.[0]) ? item.episode[0] : firstSeason);
    let request = 0;
    let rows = [];
    let offset = 0;
    const paging = el('div', null, 'episode-paging actions');
    function draw() {
      list.replaceChildren();
      paging.replaceChildren();
      const word = search.value.trim().toLowerCase();
      const filtered = rows.filter(ep => !word || String(ep.number) === word || (ep.title || '').toLowerCase().includes(word));
      const number = Number(select.value);
      for (const ep of filtered.slice(offset, offset + 12)) {
        const entry = { ...item, episode: [number, ep.number], episodeInfo: ep, start: undefined };
        const row = el('article', null, 'episode-row');
        const selected = item.episode?.[0] === number && item.episode?.[1] === ep.number;
        if (selected) {
          row.dataset.selected = 'true';
          row.setAttribute('aria-current', 'true');
        }
        const official = officialAnimeEpisode(entry);
        const upcoming = ep.date && ep.date > new Date().toISOString().slice(0, 10);
        if (upcoming) row.dataset.upcoming = 'true';
        const art = artwork(ep.still, 'w342');
        const copy = el('div');
        copy.append(el('strong', 'Episode ' + ep.number), el('strong', ep.title || official?.title || '', 'episode-title'));
        if (ep.date || ep.runtime) copy.append(el('small', [ep.date, ep.runtime && ep.runtime + ' min'].filter(Boolean).join(' · ')));
        if (ep.overview && !inPlayer) copy.append(el('p', ep.overview));
        row.append(art ? img(art) : el('span', 'EP ' + ep.number, 'episode-still'), copy);
        const episodeWatch = Boolean(official);
        const provider = !episodeWatch && isAnimeTitle(item) && animeViewingOptions(entry).length > 0;
        copy.append(el('small', selected && inPlayer ? 'Selected' : upcoming ? 'Upcoming' : official
          ? (official.audio === 'Dub' ? 'Dubbed' : 'Subtitled') : episodeWatch ? 'Authorized playback' : provider ? 'Provider listing' : 'No playback source', 'episode-availability'));
        if (canChoose && !upcoming && !(selected && inPlayer)) {
          if (episodeWatch) {
            const action = button(inPlayer ? 'Play' : 'Watch episode', () => watch(entry));
            action.setAttribute('aria-label', 'Watch episode ' + ep.number);
            row.append(action);
          } else if (provider && !inPlayer) {
            row.append(button('Viewing options', () => showExtra(item.title + ' · Viewing options', sourceGroups(entry))));
          }
        }
        list.append(row);
      }
      if (filtered.length > 12) {
        const turn = delta => { offset += delta; draw(); };
        const previous = button('Previous', () => turn(-12));
        previous.disabled = offset === 0;
        const next = button('Next', () => turn(12));
        next.disabled = offset + 12 >= filtered.length;
        paging.append(previous, el('span', (offset + 1) + '–' + Math.min(offset + 12, filtered.length) + ' of ' + filtered.length), next);
      }
      status.textContent = filtered.length ? '' : word ? 'No matching episodes.' : 'Episodes are not listed yet.';
    }
    async function read() {
      const order = ++request;
      const number = Number(select.value);
      rows = [];
      offset = 0;
      list.replaceChildren();
      paging.replaceChildren();
      for (const card of seasonStrip.children) card.setAttribute('aria-pressed', String(card.dataset.season === select.value));
      status.textContent = 'Loading episodes…';
      const fallback = number === 1 ? officialRows : [];
      const setRows = entries => {
        if (!section.isConnected || order !== request) return;
        rows = entries;
        if (inPlayer && !search.value && item.episode?.[0] === number) {
          const selected = rows.findIndex(ep => ep.number === item.episode[1]);
          offset = Math.max(0, Math.floor(selected / 12) * 12);
        }
        draw();
      };
      if (fallback.length) setRows(fallback);
      try {
        const data = await seasonDetails(item.tmdb, number);
        const merged = new Map(fallback.map(ep => [ep.number, ep]));
        for (const ep of data.episodes) merged.set(ep.number, { ...merged.get(ep.number), ...ep });
        setRows([...merged.values()].sort((a, b) => a.number - b.number));
      } catch {
        if (!fallback.length && order === request && section.isConnected) {
          status.replaceChildren('Episodes couldn’t load. ', button('Retry', read));
        }
      }
    }
    select.onchange = read;
    search.oninput = () => { offset = 0; draw(); };
    section.append(el('h3', 'Episodes'));
    if (seasonStrip.childElementCount > 1) section.append(seasonStrip);
    section.append(toolbar, status, list, paging);
    queueMicrotask(read);
    return section;
  }

  function renderPlayerEpisodes(item, watch, canChoose) {
    const target = get('player-episodes');
    target.replaceChildren();
    target.hidden = true;
    if (item.type !== 'tv' || !item.tmdb) return;
    const options = { watch, canChoose, inPlayer: true };
    const list = episodeBrowser(item, options);
    const anchor = document.createComment('episode guide');
    target.append(anchor);
    if (list) {
      target.append(list);
      target.hidden = false;
    }
    titleDetails(item.type, item.tmdb).then(detail => {
      if (!target.contains(anchor) || !detail.seasonList?.length) return;
      if (list && (list.contains(document.activeElement) || list.querySelector('input').value)) return;
      const enriched = episodeBrowser({ ...detail, ...item, seasonList: detail.seasonList }, options);
      if (!enriched) return;
      if (list) list.replaceWith(enriched);
      else target.append(enriched);
      target.hidden = false;
    }).catch(() => {});
  }

  function sourceGroups(item) {
    const sources = animeViewingOptions(item);
    const wrap = el('div', null, 'anime-source-groups');
    for (const [key, label] of [['Sub', 'Subtitled'], ['Dub', 'Dubbed'], ['', 'Streaming availability']]) {
      const entries = sources.filter(source => key ? source.audio.includes(key) : !source.audio.length);
      if (!entries.length) continue;
      const line = el('div', null, 'anime-source-group');
      line.append(el('strong', label));
      const actions = el('div', null, 'actions');
      for (const source of entries) {
        const option = link('', source.url, 'source-option');
        option.append(el('strong', source.label), el('small', source.embedded ? 'Open original upload ↗' : 'Opens provider site ↗'));
        actions.append(option);
      }
      line.append(actions);
      wrap.append(line);
    }
    if (!wrap.children.length) wrap.append(el('p', 'No official source is listed for this title.', 'quiet'));
    return wrap;
  }

  function renderAnimeSources(item) {
    const target = get('anime-sources');
    target.hidden = !isAnimeTitle(item) && !officialAnimeEpisode(item);
    if (target.hidden) { target.replaceChildren(); return; }
    const head = el('h3', 'Anime sources');
    target.replaceChildren(head, sourceGroups(item));
    if (item.tmdb && !item.watchLink) titleDetails(item.type, item.tmdb).then(detail => {
      if (head.isConnected) target.replaceChildren(head, sourceGroups({ ...detail, ...item, watchLink: detail.watchLink || item.watchLink }));
    }).catch(() => {});
  }

  function discussionPanel(item) {
    const section = el('section', null, 'title-discussion');
    const heading = el('div', null, 'section-head');
    const sort = el('select');
    sort.setAttribute('aria-label', 'Sort discussion');
    sort.add(new Option('Newest', 'new'));
    sort.add(new Option('Top', 'top'));
    heading.append(el('h3', 'Discussion'), sort);
    const status = el('p', '', 'quiet');
    status.setAttribute('role', 'status');
    const threads = el('div', null, 'discussion-threads');
    const path = '/api/discussion/' + item.type + ':' + item.tmdb;
    const more = button('Load more comments', () => read(page + 1));
    more.hidden = true;
    let page = 1;
    let sequence = 0;
    let viewer;
    const write = async (action, control) => {
      if (!viewer) {
        authenticateFromDetail(() => get('title-content').querySelector('.title-discussion textarea')?.focus());
        return;
      }
      control.disabled = true;
      try { await api(path, action); await read(1); }
      catch (error) { status.textContent = error.message; control.disabled = false; }
    };
    const compose = (parent = null) => {
      const form = el('form', null, 'comment-form');
      const input = el('textarea');
      input.placeholder = parent ? 'Write a reply' : 'Write a comment';
      input.setAttribute('aria-label', input.placeholder);
      input.maxLength = 800;
      input.rows = 2;
      input.required = true;
      const submit = el('button', parent ? 'Post reply' : 'Post comment');
      form.append(input, submit);
      form.onsubmit = event => {
        event.preventDefault();
        write({ action: 'post', body: input.value, parent }, submit);
      };
      return form;
    };
    const card = (comment, child = false) => {
      const post = el('article', null, child ? 'discussion-comment reply' : 'discussion-comment');
      const author = el('strong', '@' + comment.name);
      const date = new Date(comment.created).toLocaleDateString();
      const actions = el('div', null, 'actions');
      const like = button('Like · ' + comment.score, () => write({ action: 'vote', id: comment.id, active: !comment.voted }, like));
      like.setAttribute('aria-pressed', String(Boolean(comment.voted)));
      actions.append(like);
      if (!child) actions.append(button('Reply', () => {
        const open = post.querySelector('.comment-form');
        if (open) { open.remove(); return; }
        if (!viewer) return authenticateFromDetail(() => {});
        const form = compose(comment.id);
        post.insertBefore(form, actions.nextSibling);
        form.querySelector('textarea').focus();
      }));
      if (comment.name === viewer) {
        const remove = button('Delete', () => {
          if (confirm(child ? 'Delete this reply?' : 'Delete this comment and its replies?')) write({ action: 'delete', id: comment.id }, remove);
        });
        actions.append(remove);
      }
      post.append(author, el('small', date, 'quiet'), el('p', comment.body, 'comment-body'), actions);
      if (!child) post.append(...comment.replies.map(reply => card(reply, true)));
      return post;
    };
    const editor = el('div');
    async function read(target = 1) {
      const order = ++sequence;
      openedDiscussions.add(path);
      more.disabled = true;
      status.textContent = 'Loading discussion…';
      try {
        const data = await api(path + '?' + new URLSearchParams({ sort: sort.value, page: target }));
        if (!section.isConnected || sequence !== order) return;
        page = target;
        viewer = data.viewer;
        if (target === 1) {
          editor.replaceChildren(viewer ? compose() : button('Sign in to comment', () =>
            authenticateFromDetail(() => get('title-content').querySelector('.title-discussion textarea')?.focus())));
          threads.replaceChildren();
        }
        threads.append(...data.comments.map(comment => card(comment)));
        status.textContent = threads.childElementCount ? '' : 'No comments yet.';
        more.hidden = !data.more;
      } catch (error) { if (sequence === order) status.textContent = error.message; }
      finally { if (sequence === order) more.disabled = false; }
    }
    sort.onchange = () => read();
    const load = button('Open discussion', () => {
      load.remove();
      read();
    });
    section.append(heading);
    if (openedDiscussions.has(path)) queueMicrotask(() => read());
    else section.append(load);
    section.append(editor, status, threads, more);
    return section;
  }

  function renderTitle(item, expandedCast = false) {
    const host = get('title-content');
    const hero = el('div', null, 'detail-hero');
    const art = artwork(item.backdrop || item.poster, 'w1280');
    if (art) {
      const backdrop = img(art);
      backdrop.className = 'detail-backdrop';
      backdrop.loading = 'eager';
      hero.append(backdrop);
    }
    const poster = artwork(item.poster, 'w500');
    const keyArt = el('div', null, 'detail-poster');
    if (poster) keyArt.append(img(poster));
    else keyArt.classList.add('poster-missing');
    if (item.score > 0) keyArt.append(scoreRing(item.score, 'detail-score'));
    hero.append(keyArt);
    const copy = el('div', null, 'detail-copy');
    const facts = [metadata(item), item.contentRating, item.runtime ? item.runtime + ' min' : item.seasons ? item.seasons + ' seasons' : '',
      item.score > 0 ? '★ ' + item.score.toFixed(1) + ' TMDB' : ''].filter(Boolean).join(' · ');
    const label = el('h2', item.title);
    const logo = artwork(item.logo, 'w500');
    if (logo) label.replaceChildren(img(logo, item.title));
    copy.append(label, el('p', facts, 'hero-meta'));
    if (item.originalTitle && item.originalTitle !== item.title) copy.append(el('p', item.originalTitle, 'quiet'));
    if (item.overview) {
      const synopsis = el('p', item.overview, 'synopsis');
      copy.append(synopsis);
      if (item.overview.length > 230) {
        const more = button('Read more', () => {
          const open = synopsis.classList.toggle('expanded');
          more.textContent = open ? 'Show less' : 'Read more';
          more.setAttribute('aria-expanded', String(open));
        }, 'synopsis-more');
        more.setAttribute('aria-expanded', 'false');
        synopsis.classList.add('clamp');
        copy.append(more);
      }
    }
    const actions = el('div', null, 'actions');
    const extras = el('div', null, 'actions detail-more-actions');
    const saved = entryFor(item);
    const feedback = el('p', '', 'quiet');
    feedback.setAttribute('role', 'status');
    const playback = playbackStatus(item);
    const film = openFilm(item);
    const anime = isAnimeTitle(item);
    const sourceSection = el('section', null, 'detail-sources');
    sourceSection.tabIndex = -1;
    const seeSources = () => {
      sourceSection.focus({ preventScroll: true });
      sourceSection.scrollIntoView({ block: 'start' });
    };
    if (playback.kind === 'upcoming') copy.append(el('p', 'Upcoming · ' + playback.date, 'playback-location'));
    if (playback.kind === 'embed') copy.append(el('p', 'Playback availability has not been verified for this title.', 'playback-location'));
    if (canWatch(playback)) {
      const play = button(saved?.state === 'watching' ? 'Continue watching' : 'Watch',
        () => watchFromDetail(item, true), 'primary play-action');
      actions.append(play);
    } else if (playback.kind !== 'upcoming') {
      copy.append(el('p', 'Full playback unavailable on Larpie.', 'playback-location'));
      if (playback.kind === 'provider') extras.append(button('Where to watch', seeSources));
    }
    if (item.trailer) actions.append(button('Trailer', () => {
      const trailer = el('iframe');
      trailer.className = 'preview-video';
      trailer.src = 'https://www.youtube-nocookie.com/embed/' + item.trailer;
      trailer.title = item.title + ' trailer';
      trailer.allow = 'encrypted-media; fullscreen';
      trailer.referrerPolicy = 'strict-origin-when-cross-origin';
      showExtra(item.title + ' trailer', trailer, link('Open on YouTube ↗', 'https://www.youtube.com/watch?v=' + item.trailer));
    }, playback.kind === 'upcoming' ? 'primary' : ''));
    if (item.photos?.length) extras.append(button('Gallery', () => {
      const grid = el('div', null, 'title-gallery');
      for (const photo of item.photos) {
        const src = artwork(photo, 'w1280');
        if (!src) continue;
        const preview = link('', src, 'photo-link');
        preview.append(img(src, item.title));
        preview.setAttribute('aria-label', 'Open image in new tab');
        grid.append(preview);
      }
      showExtra(item.title + ' gallery', grid);
    }));
    const shareId = item.tmdb || film?.catalogId;
    if (shareId && /^\d{1,12}$/.test(String(shareId))) {
      if (!get('title-dialog').dataset.fullPage && !inRoom()) {
        const full = el('a', 'Open full title page', 'button');
        full.href = '/title/' + item.type + '/' + shareId;
        extras.append(full);
      }
      extras.append(button('Copy title link', async event => {
      const share = new URL('/title/' + item.type + '/' + shareId, location.origin);
      const control = event.currentTarget;
      try { await navigator.clipboard.writeText(share.href); control.textContent = 'Link copied'; }
      catch { control.replaceWith(link('Open title link ↗', share.href)); }
    }));
    }
    if (film) extras.append(button('Download', () => {
      const sources = el('div', null, 'download-options');
      openFilmSources(film).forEach((source, index) => {
        const download = el('a', source.label, 'button');
        download.href = '/api/download/' + film.id + '/' + index;
        download.download = '';
        download.prepend(icon('download'));
        sources.append(download);
      });
      showExtra('Download ' + item.title, sources);
    }));
    copy.append(actions);
    hero.append(copy);

    const body = el('div', null, 'detail-body');
    const cast = el('aside', null, 'detail-cast');
    peopleList(anime ? 'Characters & voice cast' : 'Cast & credits', item.cast, 'actor', cast, feedback, expandedCast);
    if (cast.childElementCount) hero.append(cast);
    else hero.classList.add('no-cast');
    const sections = el('nav', null, 'detail-sections');
    sections.setAttribute('aria-label', 'On this title page');
    function jump(label, destination) {
      const control = button(label, () => destination.scrollIntoView({ block: 'start' }));
      sections.append(control);
    }
    const controls = el('div', null, 'detail-controls');
    if (!saved?.state || saved.state === 'want') {
      const added = saved?.state === 'want';
      const want = button(added ? '✓ In My List' : '+ Add to My List', () => authenticateFromDetail(async () => {
        want.disabled = true;
        try { await saveEntry(item, { state: added ? null : 'want', wantOnly: true }); renderTitle(activeDetail); }
        catch (error) { feedback.textContent = error.message; want.disabled = false; }
      }), 'want-button');
      want.setAttribute('aria-pressed', String(added));
      actions.append(want);
    }
    const manage = button('', () => libraryMenu(item, manage), 'library-manage');
    manage.append(icon('more'));
    manage.setAttribute('aria-label', 'Manage this title in my lists');
    actions.append(manage);
    if (extras.childElementCount) {
      const more = el('details', null, 'detail-more');
      more.append(el('summary', 'More'), extras);
      copy.append(more);
    }
    const reactions = el('div', null, 'reaction-buttons');
    reactions.setAttribute('role', 'group');
    reactions.setAttribute('aria-label', 'Rate this title');
    const marks = [
      [2, 'Dislike', thumbs],
      [8, 'Like', thumbs],
      [10, 'Love', 'M12 21.5 3.8 13A5.6 5.6 0 0 1 12 5.4 5.6 5.6 0 0 1 20.2 13ZM10 9v7l5-3.5Z']
    ];
    for (const [rating, label, shape] of marks) {
      const pressed = reaction(saved?.rating) === rating;
      const choice = button('', () => authenticateFromDetail(async () => {
        try {
          await saveEntry(item, { rating: pressed ? null : rating });
          if (activeDetail && keyOf(activeDetail) === keyOf(item)) {
            renderTitle(activeDetail);
            get('title-content').querySelector('[aria-label="' + label + '"]')?.focus();
          }
        } catch (error) { feedback.textContent = error.message; }
      }));
      choice.append(mark(shape));
      choice.dataset.reaction = label.toLowerCase();
      choice.title = label;
      choice.setAttribute('aria-label', label);
      choice.setAttribute('aria-pressed', String(pressed));
      reactions.append(choice);
    }
    controls.append(reactions);
    if (item.collection?.id) controls.append(button(following('collection', item.collection.id)
      ? 'Following collection' : 'Follow ' + item.collection.name, () => authenticateFromDetail(async () => {
      try { await saveFollow('collection', item.collection.id, item.collection.name); renderTitle(activeDetail); }
      catch (error) { feedback.textContent = error.message; }
    })));
    body.append(controls, feedback);
    const credit = openFilmCredit(film);
    if (credit) {
      const attribution = el('p', null, 'quiet');
      attribution.append(link(credit.name, credit.url, 'text-link'), ' · ', link(credit.license, credit.licenseUrl, 'text-link'));
      body.append(attribution);
    }
    if (item.genreLabels?.length) {
      const strip = el('div', null, 'genre-strip quiet');
      for (const { id, name } of item.genreLabels) {
        const entry = genres.find(([movieId, tvId]) => (item.type === 'tv' ? tvId : movieId) === id);
        const control = button(name, () => {
          get('title-dialog').close();
          if (get('holiday-dialog').open) get('holiday-dialog').close();
          if (anime && page === 'anime' && entry?.[1]) animeBrowse('popular', { genre: entry });
          else pickGenre(entry || (item.type === 'tv' ? [0,id,name,''] : [id,0,name,'']));
        }, 'genre');
        if (entry) control.prepend(icon(entry[2].toLowerCase()));
        strip.append(control);
      }
      body.append(strip);
    }
    if (item.studios?.length) body.append(el('p', 'Studios · ' + item.studios.join(', '), 'quiet'));
    if (item.nextEpisode) {
      const { season, number, date } = item.nextEpisode;
      body.append(el('p', 'Next listed episode · S' + season + ' E' + number + ' · ' + date, 'quiet'));
    }
    const episodes = episodeBrowser(item);
    if (episodes) { body.append(episodes); jump('Episodes', episodes); }
    if (item.spoken?.length) body.append(el('p', 'Original audio: ' + item.spoken.join(', ') + '. Dub tracks vary by server.', 'quiet'));
    if (!anime && (item.providers?.length || item.watchLink)) {
      sourceSection.append(el('h3', 'Streaming listings in the US'));
      const sources = el('div', null, 'watch-providers');
      for (const provider of item.providers || []) {
        const art = artwork(provider.logo, 'w92');
        const card = el('div', null, 'watch-provider');
        if (art) card.append(img(art));
        const text = el('div');
        text.append(el('strong', provider.name));
        if (provider.options?.length) text.append(el('small', provider.options.join(' · '), 'quiet'));
        card.append(text);
        sources.append(card);
      }
      if (sources.childElementCount) sourceSection.append(sources);
      if (item.watchLink && /^https:\/\/www\.themoviedb\.org\//.test(item.watchLink)) {
        sourceSection.append(link('See streaming listings ↗', item.watchLink, 'text-link'));
      }
    }
    if (anime) {
      sourceSection.append(el('h3', 'Where to watch'), sourceGroups(item));
    }
    if (sourceSection.childElementCount) {
      body.append(sourceSection);
      jump(anime ? 'Viewing options' : 'Streaming listings', sourceSection);
    }
    if (item.collection?.id) {
      const contents = el('div');
      body.append(contents);
      api('/api/media/follow/collection/' + item.collection.id).then(data => {
        if (contents.isConnected && data.items.length) contents.replaceChildren(row(item.collection.name, data.items));
      }).catch(() => {});
    }
    peopleList('Directors & creators', item.directors, 'director', body, feedback);
    if (cast.childElementCount) jump('Cast', cast);
    const related = (item.recommendations || []).filter(entry =>
      !item.officialOnly || (entry.language === 'ja' && entry.genres.includes(16))).slice(0, 12);
    if (related.length) {
      const shelf = row('More like this', related.map(entry => ({ ...entry, officialOnly: anime })));
      body.append(shelf);
      jump('More like this', shelf);
    }
    if (item.reviews?.length) {
      const reviews = el('section', null, 'title-reviews');
      reviews.append(el('h3', 'TMDB reviews'));
      for (const review of item.reviews) {
        const quote = el('article');
        const text = el('p', review.content);
        quote.append(el('strong', review.author), ...(review.rating ? [el('small', review.rating + ' / 10')] : []), text);
        if (/^https:\/\/www\.themoviedb\.org\//.test(review.url || '')) quote.append(link('Read on TMDB ↗', review.url, 'text-link'));
        reviews.append(quote);
      }
      body.append(reviews);
    }
    if (item.tmdb) {
      const discussion = discussionPanel(item);
      body.append(discussion);
      jump('Discussion', discussion);
    }
    host.replaceChildren(hero, ...(sections.childElementCount ? [sections] : []), body);
  }

  function updateIdentity() {
    const trigger = get('account-name');
    if (!account) return;
    if (mine?.profile.avatar) trigger.replaceChildren(img(mine.profile.avatar));
    else if (!trigger.querySelector('svg')) trigger.replaceChildren(get('account').querySelector('svg').cloneNode(true));
    trigger.title = mine?.profile.display || account;
    trigger.setAttribute('aria-label', 'Open your profile');
  }
  get('account-name').onclick = () => account && showProfile(account);

  async function showProfile(name, changeUrl = true) {
    const sequence = ++profileGeneration;
    page = 'profile';
    profileName = name;
    if (changeUrl && !inRoom() && parseWatchPath(location.pathname)) {
      history.pushState(null, '', name === account ? '/' : '/#profile=' + encodeURIComponent(name));
      onBrowse();
    }
    updatePage();
    if (changeUrl && !inRoom() && name !== account) history.replaceState(null, '', '#profile=' + encodeURIComponent(name));
    const host = get('profile-view');
    host.replaceChildren(el('p', 'Loading profile…', 'quiet'));
    window.scrollTo(0, 0);
    try {
      const data = name === account && mine ? mine : await api('/api/profile/' + encodeURIComponent(name));
      if (sequence === profileGeneration && page === 'profile') renderProfile(data);
    } catch (error) {
      if (sequence === profileGeneration && page === 'profile') host.replaceChildren(el('p', error.message, 'quiet'));
    }
  }

  let publicProfileSignature = '';
  let refreshingPublicProfile = false;
  async function refreshPublicProfile() {
    if (refreshingPublicProfile || document.hidden || page !== 'profile' || !profileName || profileName === account) return;
    const name = profileName, generation = profileGeneration;
    refreshingPublicProfile = true;
    try {
      const data = await api('/api/profile/' + encodeURIComponent(name));
      if (page === 'profile' && profileName === name && profileGeneration === generation && JSON.stringify(data) !== publicProfileSignature) renderProfile(data);
    } catch { /* Preserve the last successful profile while offline. */ }
    finally { refreshingPublicProfile = false; }
  }
  setInterval(refreshPublicProfile, 30000);
  window.addEventListener('focus', refreshPublicProfile);

  let profileShelf = 'watching';
  function renderProfile(data) {
    publicProfileSignature = JSON.stringify(data);
    const host = get('profile-view');
    const info = data.profile;
    const banner = info.banner ? img(info.banner) : el('div');
    banner.className = 'profile-banner';
    const heading = el('div', null, 'profile-heading');
    const avatar = info.avatar ? img(info.avatar) : el('div', info.display.slice(0, 1).toUpperCase());
    avatar.className = 'avatar';
    const identity = el('div');
    identity.append(el('h2', info.display), el('p', '@' + info.name, 'quiet'));
    if (info.bio) identity.append(el('p', info.bio, 'bio'));
    heading.append(avatar, identity);
    if (info.name === account) {
      const actions = el('div', null, 'actions');
      actions.append(button('Edit profile', () => editProfile(info)));
      if (info.public) {
        const share = button('Copy public profile', async () => {
          const url = location.origin + '/#profile=' + encodeURIComponent(info.name);
          try { await navigator.clipboard.writeText(url); share.textContent = 'Copied'; }
          catch { share.replaceWith(link('Open public profile ↗', url)); }
        });
        actions.append(share);
      }
      heading.append(actions);
    } else if (openFriends) {
      heading.append(button('Add friend', () => openFriends(info.name), 'profile-friend'));
    }
    const rated = data.entries.filter(entry => reaction(entry.rating)).sort((a, b) => b.rating - a.rating);
    const tabs = el('nav', null, 'profile-library-tabs');
    tabs.setAttribute('aria-label', 'Profile library');
    const library = el('div', null, 'profile-library');
    const sections = [...Object.entries(listNames), ['ratings', 'Ratings']];
    if (!sections.some(([key]) => key === profileShelf)) profileShelf = 'watching';
    function display(key) {
      profileShelf = key;
      for (const control of tabs.children) control.setAttribute('aria-pressed', String(control.dataset.shelf === key));
      const entries = key === 'ratings' ? rated : data.entries.filter(entry => entry.state === key);
      const caption = sections.find(([name]) => name === key)[1];
      if (entries.length) library.replaceChildren(row(caption, entries.map(entry => entry.item),
        { resume: info.name === account && key === 'watching', landscape: key === 'watching', manage: info.name === account && key !== 'ratings',
          viewingEntries: ['watching','watched'].includes(key) ? new Map(entries.map(entry => [entry.key, entry])) : undefined,
          ratings: key === 'ratings' ? new Map(entries.map(entry => [entry.key, reactionLabels[reaction(entry.rating)]])) : undefined }));
      else library.replaceChildren(el('p', key === 'watching' ? 'No titles in progress.' : 'Nothing saved here yet.', 'quiet'));
    }
    for (const [key, label] of sections) {
      const count = key === 'ratings' ? rated.length : data.entries.filter(entry => entry.state === key).length;
      const control = button(label + ' (' + count + ')', () => display(key));
      control.dataset.shelf = key;
      tabs.append(control);
    }
    host.replaceChildren(banner, heading, tabs, library);
    display(profileShelf);
  }

  function editProfile(profile) {
    get('display').value = profile.display || '';
    get('bio').value = profile.bio || '';
    get('subtitles').value = profile.subtitles || '';
    get('publish-legacy').hidden = profile.public;
    get('publish-profile').checked = false;
    for (const key of ['avatar','banner']) {
      get(key + '-upload').value = '';
      get(key + '-remove').checked = false;
      const reposition = get(key + '-reposition');
      reposition.hidden = !profile[key];
      reposition.dataset.picture = profile[key] || '';
    }
    get('profile-status').textContent = '';
    get('profile-dialog').showModal();
  }
  get('profile-form').onsubmit = async event => {
    event.preventDefault();
    const submit = get('profile-form').querySelector('.primary');
    submit.disabled = true;
    get('profile-status').textContent = 'Saving profile…';
    try {
      const data = { display: get('display').value, bio: get('bio').value,
        subtitles: get('subtitles').value, publish: get('publish-profile').checked, ...profileCrops() };
      await save('settings', data);
      get('profile-dialog').close();
    } catch (error) { get('profile-status').textContent = error.message; }
    finally { submit.disabled = false; }
  };

  const publicName = () => location.hash.match(/^#profile=([a-z0-9_]{3,24})$/)?.[1];
  async function onAccount(name) {
    account = name;
    mine = null;
    recommendations = null;
    recommendationKey = null;
    pendingRecommendation = null;
    lastSave.clear();
    if (name) {
      try {
        const result = await api('/api/profile/me');
        if (account !== name) return;
        mine = result;
        updateIdentity();
        loadRecommendations();
      } catch { if (account === name) get('home-status').textContent = 'Your library could not load.'; }
    }
    const sharedName = publicName();
    if (sharedName) showProfile(sharedName, false);
    else if (page === 'profile') {
      if (name) showProfile(name, false);
      else { page = 'home'; updatePage(); }
    } else if (['home', 'movies', 'shows'].includes(page) && !get('home-view').hidden) renderHome();
    else if (page === 'following') renderFollowing();
    else if (page === 'anime' && animeMode === 'popular' && !query) updatePage();
  }

  function prepareEpisode(item) {
    if (item.type !== 'tv' || !item.tmdb || !item.episode?.length) return;
    const [season, number] = item.episode;
    if (!officialAnimeEpisode(item)) {
      return readAnime('/api/media/episode/' + item.tmdb + '/' + season + '/' + number)
        .catch(() => ({ previous: null, next: null }));
    }
    const route = offset => [season, number + offset];
    const playable = offset => number + offset > 0 && Boolean(officialAnimeEpisode({ ...item, episode: route(offset) }));
    return Promise.resolve({
      previous: playable(-1) ? route(-1) : null,
      next: playable(1) ? route(1) : null
    });
  }

  function flushPlayback(exit = false) {
    if (!pendingPlayback || pendingPlayback.owner !== account) return;
    const { owner, key, ...payload } = pendingPlayback;
    pendingPlayback = null;
    if (exit) {
      fetch('/api/profile-actions/entry', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...payload, quiet: true }), keepalive: true
      }).catch(() => {});
      return;
    }
    save('entry', payload).catch(() => {
      lastSave.delete(key);
      if (!pendingPlayback && owner === account) pendingPlayback = { owner, key, ...payload };
    });
  }

  function opened(item) {
    if (!account || !item) return;
    const saved = entryFor(item);
    if (saved?.state === 'watched' || (saved?.state === 'watching' && (saved.item.episode || []).join('/') === (item.episode || []).join('/'))) return;
    saveEntry(item, { opened: true, stamp: Date.now() }).catch(() => {});
  }

  function progress(item, position, duration, status) {
    if (!account || !item || !Number.isFinite(position) || position < 0 ||
        (position < 1 && status !== 'snapshot' && status !== 'seeked')) return;
    const key = keyOf(item) + ':' + (item.episode || []).join(':');
    if (pendingPlayback && pendingPlayback.key !== key) flushPlayback(true);
    const complete = status === 'completed' || (duration > 60 && position >= duration * .98 &&
      (item.type !== 'tv' || status !== 'snapshot'));
    if (watchedInPlayer.has(key) && position > 15) return;
    if (position <= 15) watchedInPlayer.delete(key);
    const payload = { owner: account, key, item, position, duration, complete, playback: true, stamp: Date.now() };
    pendingPlayback = payload;
    if (status === 'snapshot' && !complete) return;
    if (complete) {
      watchedInPlayer.add(key);
      if (item.type === 'tv') {
        prepareEpisode(item)?.then(details => {
          if (account !== payload.owner) return;
          if (pendingPlayback === payload) { Object.assign(payload, details); flushPlayback(); }
        });
        if (item.tmdb) return;
      }
    }
    if (complete || status === 'paused' || Date.now() - (lastSave.get(key) || 0) > 12000) {
      lastSave.set(key, Date.now());
      flushPlayback();
    }
  }

  function decorateCollection(panel, items, seasonName) {
    const poster = item => artwork(item.poster, 'w342');
    const featuredItems = items.filter(poster).slice(0, 5);
    const openCollection = () => {
      const dialog = get('holiday-dialog');
      get('holiday-dialog-title').textContent = seasonName + ' Picks';
      get('holiday-dialog-count').textContent = items.length + ' films';
      get('holiday-dialog-grid').replaceChildren(...items.map(item => tile(item)));
      dialog.showModal();
    };
    const collection = button('', openCollection, 'holiday-collection-button');
    const mini = el('span', null, 'holiday-mini');
    for (const item of featuredItems.slice(0, 3).reverse()) mini.append(img(poster(item)));
    const label = el('span', null, 'holiday-collection-copy');
    label.append(el('strong', panel.classList.contains('anime-holiday') ? 'Cozy anime collection' : 'Holiday picks collection'), el('small', 'Browse all ' + items.length + ' films'));
    const arrow = el('span', '→', 'holiday-arrow');
    arrow.setAttribute('aria-hidden', 'true');
    collection.append(mini, label, arrow);
    panel.querySelector('.holiday-copy').append(collection);
    const previews = el('div', null, 'holiday-previews');
    for (const item of featuredItems) {
      const preview = button('', () => openTitle(item, preview), 'holiday-preview');
      preview.append(img(poster(item)));
      preview.setAttribute('aria-label', 'Open ' + item.title);
      previews.append(preview);
    }
    if (featuredItems.length) panel.append(previews);
  }

  function seasonalDecor(christmas, placement = 'scene') {
    const art = el('div', null, 'seasonal-' + placement);
    art.setAttribute('aria-hidden', 'true');
    const stream = el('div', null, christmas ? 'holiday-lights' : 'fall-leaves');
    const leaf = 'M12 23 11 17 6 19 7 15 2 13 6 10 4 5 10 7 12 1 15 7 20 5 18 10 22 13 17 15 18 19 13 17 13 23Z';
    for (let index = 0; index < (christmas ? 22 : 12); index++) {
      const part = el('span');
      if (!christmas) part.append(mark(leaf));
      stream.append(part);
    }
    if (placement === 'scene') {
      art.append(el('div', null, 'seasonal-moon'), el('div', null, 'seasonal-ridge'));
      if (christmas) {
        const trees = el('div', null, 'seasonal-trees');
        const tree = 'M12 1 6 9h3l-5 6h5l-6 6h7v3h4v-3h7l-6-6h5l-5-6h3Z';
        for (let i = 0; i < 4; i++) trees.append(mark(tree));
        art.append(trees);
      }
    }
    art.append(stream);
    return art;
  }

  function holidayCollection(host, anime = false) {
    const { season, christmas, until, seasonName } = holidayInfo;
    const panel = el('section', null, 'holiday seasonal-panel ' + season + (anime ? ' anime-holiday' : ''));
    panel.append(seasonalDecor(christmas));
    const copy = el('div', null, 'holiday-copy');
    const caption = until > 0 ? until + ' days to ' + seasonName : seasonName + ' picks';
    const title = anime ? (christmas ? 'Snow days & anime' : 'An anime Thanksgiving') :
      christmas ? 'Cozy up for the holidays' : 'Pull up a chair';
    copy.append(el('p', caption, 'holiday-count'), el('h2', title),
      el('p', anime ? 'Warm anime films to curl up with this season.' :
        christmas ? 'Snow-day favorites and holiday classics.' : 'Fall comfort films, family favorites, and a few dinners that go sideways.', 'holiday-description'));
    const status = el('p', 'Loading the collection…', 'quiet');
    status.setAttribute('role', 'status');
    copy.append(status);
    panel.append(copy);
    host.append(panel);
    readAnime('/api/media/' + (anime ? 'anime/' : '') + 'holiday?season=' + season + '&edition=3').then(data => {
      if (!panel.isConnected) return;
      if (!data.items.length) { status.textContent = 'No titles available in this collection.'; return; }
      status.remove();
      decorateCollection(panel, data.items, seasonName + (anime ? ' Anime' : ''));
    }).catch(() => { status.textContent = 'Holiday picks are unavailable right now.'; });
  }

  function initCollections() {
    const host = get('home-collections');
    const date = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
      timeZone: 'America/Chicago', year: 'numeric', month: 'numeric', day: 'numeric'
    }).formatToParts().map(part => [part.type, Number(part.value)]));
    const today = new Date(Date.UTC(date.year, date.month - 1, date.day, 12));
    const year = today.getUTCFullYear();
    const month = today.getUTCMonth();
    const first = new Date(Date.UTC(year, 10, 1, 12));
    const thanksgiving = new Date(Date.UTC(year, 10, 22 + (4 - first.getUTCDay() + 7) % 7, 12));
    const switchDate = new Date(+thanksgiving + 4 * 86400000);
    const season = month === 10 && today < switchDate ? 'thanksgiving' : month === 10 || month === 11 ? 'christmas' : '';
    if (season) {
      const christmas = season === 'christmas';
      const until = Math.round(((christmas ? new Date(Date.UTC(year, 11, 25, 12)) : thanksgiving) - today) / 86400000);
      const seasonName = christmas ? 'Christmas' : 'Thanksgiving';
      holidayInfo = { season, christmas, until, seasonName };
      document.body.dataset.season = season;
      get('seasonal-jump').textContent = seasonName + ' picks';
      get('seasonal-jump').onclick = event => {
        event.preventDefault();
        const feature = get('holiday-feature');
        feature.focus({ preventScroll: true });
        feature.scrollIntoView({ block: 'start' });
      };
      document.querySelector('.masthead').prepend(seasonalDecor(christmas, 'header'));
      if (!christmas) document.querySelector('.hero-shade').after(seasonalDecor(false, 'hero'));
      holidayCollection(get('holiday-feature'));
    }
    for (const [kind, title] of [['upcoming','Upcoming'],['top','Top rated']]) {
      const slot = el('div');
      host.append(slot);
      api('/api/media/' + kind + '?layout=3').then(data => {
        if (data.items.length) slot.append(row(title, data.items.slice(0, 20), { viewAll: () => {
          page = kind;
          query = '';
          updatePage();
          get('discover-section').scrollIntoView({ block: 'start' });
        } }));
      }).catch(() => {});
    }
  }

  initHero();
  initCollections();
  get('query').value = query;
  updatePage();
  const directTitle = location.pathname.match(/^\/title\/(movie|tv)\/(\d{1,12})\/?$/);
  const directPerson = location.pathname.match(/^\/person\/(\d{1,12})\/?$/);
  if (directTitle) {
    const [,type,id] = directTitle;
    get('home-status').textContent = 'Loading title details…';
    titleDetails(type,id).then(detail => {
      if (location.pathname.match(/^\/title\//)) openTitle({ ...detail, officialOnly:isAnimeTitle(detail) }, null, {fullPage:true});
      get('home-status').textContent = '';
    }).catch(() => { get('home-status').textContent = 'This title could not load. Browse or retry.'; });
  } else if (directPerson) showPerson({ id: directPerson[1], name: 'Filmography' }, { fullPage: true });
  const shared = new URLSearchParams(location.search).get('title')?.match(/^(movie|tv):(\d{1,12})$/);
  if (shared && !location.hash.startsWith('#room=')) {
    const [, type, id] = shared;
    titleDetails(type, id).then(detail => {
      if (!get('title-dialog').open) openTitle({ ...detail, officialOnly: page === 'anime' || isAnimeTitle(detail) });
    }).catch(() => { get('home-status').textContent = 'This title link couldn’t load.'; });
  }
  return { onAccount, progress, opened, prepareEpisode, flushPlayback, renderPlayerEpisodes, renderAnimeSources, resolveWatch, watchPosition, subtitles: () => mine?.profile.subtitles || '' };
}

