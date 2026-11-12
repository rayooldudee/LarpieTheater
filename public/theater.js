import { genres, liveSources, openMovies, officialAnime, officialAnimeEpisode, animeServices } from './program.js?v=anime-discovery-1';

const get = id => document.getElementById(id);
const keyOf = item => item.type + ':' + (item.tmdb || item.id);
const artwork = (path, size = 'w342') => /^\/[a-zA-Z0-9_.-]+$/.test(path || '') ? 'https://image.tmdb.org/t/p/' + size + path : '';
const metadata = item => [item.type === 'tv' ? 'TV series' : 'Movie', item.year,
  item.episode?.length ? 'S' + item.episode[0] + ' E' + item.episode[1] : ''].filter(Boolean).join(' · ');
const reaction = rating => rating >= 9 ? 10 : rating >= 6 ? 8 : 0;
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

async function jpeg(file, width, height, limit) {
  if (file.size > 10000000 || !['image/png','image/jpeg','image/webp'].includes(file.type)) {
    throw new Error('Choose a JPEG, PNG, or WebP under 10 MB.');
  }
  const bitmap = await createImageBitmap(file);
  try {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: false });
    const scale = Math.max(width / bitmap.width, height / bitmap.height);
    const cropWidth = width / scale;
    const cropHeight = height / scale;
    ctx.drawImage(bitmap, (bitmap.width - cropWidth) / 2, (bitmap.height - cropHeight) / 2,
      cropWidth, cropHeight, 0, 0, width, height);
    let quality = .84;
    let data = canvas.toDataURL('image/jpeg', quality);
    while (data.length > limit && quality > .25) data = canvas.toDataURL('image/jpeg', quality -= .12);
    if (data.length > limit) throw new Error('This image is too large after resizing.');
    return data;
  } finally { bitmap.close(); }
}

export function theater({ api, play, requireAccount, inRoom }) {
  let page = /^\/anime\/?$/.test(location.pathname) ? 'anime' : 'home';
  let feed = 'movies';
  let filter;
  let query = page === 'anime' ? (new URLSearchParams(location.search).get('q') || '').slice(0, 120) : '';
  let animeMode = 'popular';
  let browseOptions = {};
  let animeSpotlight;
  const animeModes = { popular: 'Popular', airing: 'Airing this week', rated: 'Top rated', completed: 'Completed', upcoming: 'Upcoming', films: 'Anime films' };
  const seasonCache = new Map();
  let next = 1;
  let generation = 0;
  let profileGeneration = 0;
  let detailGeneration = 0;
  let account = null;
  let mine;
  let featured = [];
  let selectedHero;
  let rotationPaused = false;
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
  const episodeDetails = new Map();
  const watchedInPlayer = new Set();
  let mutations = Promise.resolve();
  const detailCache = new Map();
  const entryFor = item => mine?.entries.find(entry => entry.key === keyOf(item));
  const following = (kind, id) => mine?.follows.some(entry => entry.kind === kind && Number(entry.id) === Number(id));

  function start(item, opener, resume = false) {
    const previous = resume ? entryFor(item) : null;
    const saved = previous?.state === 'watching' ? previous : null;
    const target = saved ? { ...item, ...saved.item, start: saved.position } : { ...item };
    target.episode = target.episode || [];
    play(target, opener);
  }

  function tile(item, resume = false) {
    const node = button('', () => resume ? start(item, node, true) : openTitle(item, node), 'media-tile');
    const art = artwork(resume ? item.backdrop || item.poster : item.poster, resume ? 'w780' : 'w342');
    const box = el('span', null, resume ? 'resume-image' : 'poster-box');
    box.append(art ? img(art) : el('span', (item.title || '?').split(/\s+/).slice(0, 2).map(word => word[0]).join('')));
    node.append(box, el('span', item.title, 'tile-title'), el('small', metadata(item)));
    const saved = resume ? entryFor(item) : null;
    if (saved?.duration > 0) {
      const bar = el('progress');
      bar.max = saved.duration;
      bar.value = Math.min(saved.position, saved.duration);
      bar.setAttribute('aria-label', 'Watch progress');
      node.append(bar);
    }
    return node;
  }

  function row(heading, items, { resume = false, description = '' } = {}) {
    const section = el('section');
    const header = el('div', null, 'section-head');
    const title = el('h2', heading);
    const rail = el('div', null, resume ? 'resume-rail' : 'poster-rail');
    const actions = el('div', null, 'actions');
    for (const [glyph, dir, label] of [['‹',-1,'Previous titles'],['›',1,'More titles']]) {
      const control = button(glyph, () => rail.scrollBy({ left: rail.clientWidth * dir * .75, behavior: 'auto' }));
      control.setAttribute('aria-label', label + ' in ' + heading);
      actions.append(control);
    }
    header.append(title, actions);
    section.append(header);
    if (description) section.append(el('p', description, 'quiet'));
    if (items.length) {
      rail.append(...items.map(item => tile(item, resume)));
      section.append(rail);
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
      hero.src = art;
      get('hero-mobile').srcset = artwork(item.poster || item.backdrop, 'w780');
      if (!matchMedia('(prefers-reduced-motion: reduce)').matches) hero.animate([{ opacity: .42 }, { opacity: 1 }], { duration: 360 });
    }
    get('hero-kicker').textContent = item.feature || 'NEW & RECENT';
    get('hero-title').textContent = item.title;
    get('hero-meta').textContent = [metadata(item), item.score > 0 ? '★ ' + item.score.toFixed(1) : ''].filter(Boolean).join('   ');
    get('hero-overview').textContent = item.overview || '';
    get('hero-actions').hidden = false;
    get('hero-select').replaceChildren(...featured.map(entry => {
      const control = button('', () => {
        setHero(entry);
        restartRotation();
        get('hero-select').querySelector('[aria-pressed="true"]')?.focus();
      });
      control.setAttribute('aria-label', 'Feature ' + entry.title);
      control.setAttribute('aria-pressed', String(entry === item));
      control.append(el('span', String(featured.indexOf(entry) + 1)));
      return control;
    }));
  }
  function restartRotation() {
    clearInterval(rotationTimer);
    if (rotationPaused || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    rotationTimer = setInterval(() => {
      const hero = get('home-view');
      if (document.hidden || hero.hidden || hero.matches(':hover, :focus-within') || document.querySelector('dialog[open]') || featured.length < 2) return;
      setHero(featured[(featured.indexOf(selectedHero) + 1) % featured.length]);
    }, 6500);
  }
  get('feature-pause').onclick = () => {
    rotationPaused = !rotationPaused;
    get('feature-pause').textContent = rotationPaused ? '▷' : 'Ⅱ';
    get('feature-pause').setAttribute('aria-label', rotationPaused ? 'Play featured rotation' : 'Pause featured rotation');
    restartRotation();
  };
  async function initHero() {
    try {
      const data = await api('/api/media/spotlight?layout=3');
      featured = data.items.filter(item => item.backdrop && item.title).slice(0, 10);
      if (featured.length) setHero(featured[0]);
      get('feature-pause').hidden = featured.length < 2 || matchMedia('(prefers-reduced-motion: reduce)').matches;
      restartRotation();
    } catch { get('hero-kicker').hidden = true; }
  }
  get('hero-play').onclick = () => { if (selectedHero) start(selectedHero, get('hero-play'), true); };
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
    section.append(el('h2', 'Genres'));
    const strip = el('div', null, 'genre-strip quiet');
    strip.append(...genres.map(entry => {
      const control = button('', () => pickGenre(entry), 'genre');
      control.append(mark(entry[3]), el('span', entry[2]));
      return control;
    }));
    section.append(strip);
    return section;
  }
  function liveSection(kind) {
    const wrapper = el('div');
    const section = el('section');
    section.append(el('h2', kind));
    const sources = liveSources.filter(entry => entry[0] === kind);
    const liveTv = kind === 'Live TV';
    const bucket = entry => liveTv ? entry[5] || 'United States' : entry[4];
    const filter = el('select');
    filter.setAttribute('aria-label', liveTv ? 'Filter by country' : 'Filter by sport');
    filter.add(new Option(liveTv ? 'All countries' : 'All sports', ''));
    for (const category of new Set(sources.map(bucket))) filter.add(new Option(category, category));
    const channels = el('select');
    channels.setAttribute('aria-label', liveTv ? 'Select a channel' : 'Select a sports source');
    const chooser = el('div', null, 'actions stream-chooser');
    chooser.append(filter, channels);
    const screen = el('div', null, 'live-screen');
    const fallback = el('div', null, 'stream-fallback');
    const list = el('div', null, 'stream-grid');
    function show(entry) {
      screen.replaceChildren();
      fallback.replaceChildren();
      if (!entry) {
        screen.append(el('p', liveTv ? 'Select a channel to start watching.' : 'Select a source to start watching.'));
        return;
      }
      const [, name, desc, url, , , video] = entry;
      if (video) {
        const player = el('iframe');
        player.src = 'https://www.youtube-nocookie.com/embed/' + video;
        player.title = name + ' player';
        player.allow = 'encrypted-media; fullscreen; picture-in-picture';
        player.referrerPolicy = 'strict-origin-when-cross-origin';
        screen.append(player);
        fallback.append(link('Open original broadcast ↗', url, 'text-link'));
      } else {
        const provider = el('div', null, 'provider-panel');
        provider.append(el('h3', name), el('p', desc, 'quiet'), link('Watch on broadcaster ↗', url));
        screen.append(provider);
      }
    }
    function draw() {
      const matches = sources.filter(entry => !filter.value || bucket(entry) === filter.value);
      channels.replaceChildren(new Option(liveTv ? 'Select a channel' : 'Select a source', ''),
        ...matches.map(entry => new Option(entry[1], entry[1])));
      show();
      list.replaceChildren(...matches.map(entry => {
        const [, name, desc, , category, , video] = entry;
        const line = el('article', null, 'stream-card');
        line.append(el('small', category), el('h3', name), el('p', desc),
          button(video ? 'Watch here' : 'View source', () => {
            channels.value = name;
            show(entry);
            screen.scrollIntoView({ block: 'nearest' });
          }));
        return line;
      }));
    }
    filter.onchange = draw;
    channels.onchange = () => show(sources.find(entry => entry[1] === channels.value));
    draw();
    section.append(chooser, screen, fallback, list);
    wrapper.append(section);
    if (kind === 'Live TV') wrapper.append(row('Downloadable films', openMovies, { description: 'Open films from Blender Studio.' }));
    return wrapper;
  }

  function renderHome() {
    const host = get('dynamic-sections');
    host.replaceChildren();
    const resume = mine?.entries.filter(entry => entry.state === 'watching' && (entry.position > 0 || entry.item.episode?.length)).slice(0, 15) || [];
    if (resume.length) host.append(row('Continue Larping', resume.map(entry => entry.item), { resume: true }));
    if (recommendations?.items.length) host.append(row(recommendations.label, recommendations.items));
    if (!get('genre-shelf').hasChildNodes()) get('genre-shelf').append(genreSection());
  }

  async function loadRecommendations() {
    const owner = account;
    if (!owner || !mine) return;
    const seeds = mine.entries.filter(entry => entry.item.tmdb &&
      (reaction(entry.rating) || (entry.state === 'watched' && !entry.rating)))
      .sort((a, b) => reaction(b.rating) - reaction(a.rating) || b.changed - a.changed).slice(0, 4);
    const interests = mine.follows.slice(0, 4);
    const excluded = mine.entries.filter(entry => entry.state || entry.rating);
    const nextKey = JSON.stringify([owner, seeds.map(entry => [entry.key, entry.rating]),
      interests.map(entry => [entry.kind, entry.id]), excluded.map(entry => entry.key).sort()]);
    if (recommendationKey === nextKey || pendingRecommendation === nextKey) return;
    pendingRecommendation = nextKey;
    const requests = seeds.map(({ item, rating }) => ({
      path: '/api/media/detail/' + item.type + '/' + item.tmdb + '?recs=2',
      field: 'recommendations', weight: reaction(rating) === 10 ? 5 : reaction(rating) === 8 ? 3 : 2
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
    const seen = new Set(excluded.map(entry => entry.key));
    const scores = new Map();
    for (const result of results) {
      if (result.status !== 'fulfilled') continue;
      const { items, weight } = result.value;
      items.slice(0, 18).forEach((item, index) => {
        const key = keyOf(item);
        if (seen.has(key) || !item.poster || (item.releaseDate && item.releaseDate > new Date().toISOString().slice(0, 10))) return;
        const previous = scores.get(key)?.score || 0;
        scores.set(key, { item, score: previous + weight / (1 + index / 8) });
      });
    }
    recommendationKey = nextKey;
    recommendations = { label: 'Picked for you',
      items: [...scores.values()].sort((a, b) => b.score - a.score).slice(0, 24).map(entry => entry.item) };
    if (page === 'home' && !query) renderHome();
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

  function animeHub(host) {
    const hero = el('section', null, 'anime-hero');
    const copy = el('div', null, 'anime-hero-copy');
    const title = el('h1', 'Larpie Anime');
    copy.append(title, el('p', 'Browse seasonal series, anime films, and official episodes.'));
    hero.append(copy);
    host.append(hero);
    animeSpotlight ||= api('/api/media/browse?section=anime&type=tv').then(data =>
      data.items.find(item => artwork(item.backdrop))).catch(() => { animeSpotlight = null; });
    animeSpotlight.then(item => {
      if (!item || !hero.isConnected) return;
      const art = img(artwork(item.backdrop, 'w1280'));
      art.loading = 'eager';
      hero.prepend(art);
      const spotlight = button('Featured · ' + item.title, () => openTitle({ ...item, officialOnly: true }, spotlight));
      copy.append(spotlight);
    });

    const modes = el('nav', null, 'actions anime-modes');
    modes.setAttribute('aria-label', 'Anime catalog');
    for (const [key, label] of Object.entries(animeModes)) {
      const tab = button(label, () => {
        animeMode = key;
        browseOptions = {};
        query = '';
        get('query').value = '';
        updatePage();
        get('catalog-filters').scrollIntoView({ block: 'start' });
      });
      tab.setAttribute('aria-pressed', String(animeMode === key));
      modes.append(tab);
    }
    host.append(modes);

    if (animeMode !== 'popular' || query) return;
    const episodes = el('section', null, 'anime-official');
    episodes.append(el('h2', 'Official episodes'));
    const lineup = el('div', null, 'anime-episode-grid');
    for (const series of officialAnime) series.episodes.forEach(([name], index) => {
      const item = { id: series.id, tmdb: series.tmdb, type: series.type, title: series.title, genres: series.genres, episode: [1, index + 1], officialOnly: true };
      const card = button('', () => openTitle(item, card), 'anime-episode');
      card.append(el('small', 'Pokémon TV · Episode ' + (index + 1)), el('strong', name), el('span', 'English dub'));
      lineup.append(card);
    });
    episodes.append(lineup);
    host.append(episodes);
  }

  function catalogFilters(type) {
    const target = get('catalog-filters');
    target.replaceChildren();
    const form = el('form', null, 'catalog-filter-form');
    form.setAttribute('aria-label', 'Catalog filters');
    const controls = [
      ['genre', 'Genre', [['', 'All genres'], ...[...new Map(genres.filter(entry => entry[type === 'movie' ? 0 : 1] &&
        (page !== 'anime' || entry[2] !== 'Animation')).map(entry => [entry[type === 'movie' ? 0 : 1], entry[2]])).entries()]]],
      ['sort', 'Sort', [['', 'Popular'], ['newest', 'Newest'], ['rated', 'Top rated']]],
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
    form.append(yearLabel, el('button', 'Apply filters'), button('Clear', () => { browseOptions = {}; updatePage(); }));
    form.onsubmit = event => {
      event.preventDefault();
      browseOptions = Object.fromEntries([...new FormData(form)].filter(([, value]) => value));
      load();
    };
    target.append(form);
  }

  function route() {
    const args = new URLSearchParams({ page: String(next) });
    if (page === 'anime' || (['movies', 'shows'].includes(page) && (query || Object.keys(browseOptions).length))) {
      args.set('type', page === 'movies' || (page === 'anime' && animeMode === 'films') ? 'movie' : 'tv');
      if (query) args.set('q', query);
      for (const [key, value] of Object.entries(browseOptions)) args.set(key, value);
      if (page === 'anime') {
        args.set('section', 'anime');
        args.set('mode', animeMode);
        if (animeMode === 'rated' && !browseOptions.sort) args.set('sort', 'rated');
      }
      return '/api/media/browse?' + args;
    }
    if (query || ['home','movies','shows'].includes(page)) {
      args.set('feed', page === 'shows' ? 'shows' : page === 'movies' ? 'movies' : feed);
      if (query) args.set('q', query);
      return '/api/titles?' + args;
    }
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
    try {
      const data = await api(path);
      if (sequence !== generation) return;
      const nodes = data.items.map(item => tile(page === 'anime' ? { ...item, officialOnly: true } : item));
      target.append(...nodes);
      status.textContent = !target.childElementCount ? (data.more ? 'No matches on this page. Load more or change the filters.' : 'No titles found.')
        : data.source === 'tmdb' ? 'Recent releases from TMDB. Playback availability varies by title.' : '';
      more.textContent = 'Load more';
      more.hidden = !data.more;
      next++;
      if (!reset) nodes[0]?.focus();
    } catch (error) {
      if (sequence !== generation) return;
      status.textContent = error.message;
      more.textContent = 'Retry';
      more.hidden = false;
    } finally { if (sequence === generation) more.disabled = false; }
  }

  function updatePage() {
    ++generation;
    profileName = page === 'profile' ? profileName : null;
    for (const control of document.querySelectorAll('[data-page]')) {
      if (control.dataset.page === page && !query) control.setAttribute('aria-current','page');
      else control.removeAttribute('aria-current');
    }
    get('home-view').hidden = page !== 'home' || Boolean(query);
    get('browse-view').hidden = page === 'profile';
    get('browse-view').classList.toggle('home-browse', page === 'home' && !query);
    get('profile-view').hidden = page !== 'profile';
    const hasFilters = ['anime', 'movies', 'shows'].includes(page);
    get('catalog-filters').hidden = !hasFilters;
    if (hasFilters) catalogFilters(page === 'movies' || (page === 'anime' && animeMode === 'films') ? 'movie' : 'tv');
    get('query').placeholder = page === 'anime' ? 'Search anime' : 'Search titles';
    if (page === 'profile') return;
    const dynamic = get('dynamic-sections');
    dynamic.replaceChildren();
    get('genre-shelf').hidden = page !== 'home' || Boolean(query);
    get('home-collections').hidden = page !== 'home' || Boolean(query);
    if ((page === 'live' || page === 'sports') && !query) dynamic.append(liveSection(page === 'sports' ? 'Sports' : 'Live TV'));
    else if (page === 'anime') animeHub(dynamic);
    else if (page === 'following' && !query) renderFollowing();
    else if (page === 'home' && !query) renderHome();
    const showFeed = !query && (page === 'home' || page === 'shows' || (page === 'genre' && filter[0] && filter[1]));
    get('feed-switch').hidden = !showFeed;
    for (const tab of document.querySelectorAll('[data-feed]')) {
      tab.hidden = page === 'genre' && tab.dataset.feed === 'episodes';
      tab.setAttribute('aria-pressed', String(feed === tab.dataset.feed));
    }
    get('discover-section').hidden = !route();
    const headings = { movies: 'Recent movies', shows: 'Recent TV shows', episodes: 'Recent episodes' };
    get('shelf-heading').textContent = query ? 'Search results' : page === 'anime' ? animeModes[animeMode] + ' anime' :
      page === 'genre' ? filter[2] : headings[feed] || 'Recent movies';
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
    if (route()) load();
  }

  for (const nav of document.querySelectorAll('[data-page]')) {
    nav.onclick = () => {
      const wasAnime = page === 'anime';
      page = nav.dataset.page;
      animeMode = 'popular';
      browseOptions = {};
      query = '';
      get('query').value = '';
      feed = page === 'shows' ? 'shows' : 'movies';
      if (!inRoom() && wasAnime !== (page === 'anime')) history.pushState(null, '', page === 'anime' ? '/anime' : '/');
      else if (!inRoom()) history.replaceState(null, '', page === 'anime' ? '/anime' : '/');
      updatePage();
      window.scrollTo(0, 0);
    };
  }
  for (const tab of document.querySelectorAll('[data-feed]')) {
    tab.onclick = () => {
      feed = tab.dataset.feed;
      if (page === 'shows' && feed !== 'shows') page = feed === 'movies' ? 'movies' : 'home';
      updatePage();
    };
  }
  get('search-form').onsubmit = event => {
    event.preventDefault();
    query = get('query').value.trim();
    if (!['anime', 'movies', 'shows'].includes(page)) page = 'home';
    if (!inRoom()) {
      const path = page === 'anime' ? '/anime' : '/';
      history.replaceState(null, '', path + (page === 'anime' && query ? '?' + new URLSearchParams({ q: query }) : ''));
    }
    updatePage();
    if (query) {
      get('search-form').classList.remove('expanded');
      get('mobile-search').setAttribute('aria-expanded', 'false');
    }
    if (query) get('discover-section').scrollIntoView({ block: 'start' });
  };
  window.addEventListener('popstate', () => {
    if (inRoom()) return;
    const requested = /^\/anime\/?$/.test(location.pathname) ? 'anime' : 'home';
    if (requested === page) return;
    page = requested;
    animeMode = 'popular';
    browseOptions = {};
    query = page === 'anime' ? new URLSearchParams(location.search).get('q') || '' : '';
    get('query').value = query;
    updatePage();
  });
  get('more').onclick = () => load(false);
  document.querySelector('.brand').onclick = event => {
    if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) {
      event.preventDefault();
      document.querySelector('[data-page="home"]').click();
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
        if (page === 'home' && !query) renderHome();
        if (page === 'following') renderFollowing();
        if (page === 'profile' && profileName === owner) renderProfile(result);
        loadRecommendations();
      }
    });
    mutations = job;
    return job;
  }
  const saveFollow = (kind, id, label, remove = following(kind, id)) => save('follow', { kind, id, label, remove });
  const saveEntry = (item, patch) => save('entry', { item, ...patch });

  async function openTitle(item, opener) {
    const sequence = ++detailGeneration;
    activeDetail = item;
    detailReturn = opener;
    renderTitle(item);
    if (!get('title-dialog').open) get('title-dialog').showModal();
    if (openMovies.some(movie => movie.id === item.id)) return;
    let id = item.tmdb || (/^\d+$/.test(item.id) ? item.id : null);
    try {
      if (!id) id = (await api('/api/media/find/' + item.type + '/' + item.id)).id;
      if (!id) return;
      const key = item.type + ':' + id;
      const detail = detailCache.get(key) || await api('/api/media/detail/' + item.type + '/' + id + '?details=2');
      detailCache.set(key, detail);
      if (detailGeneration !== sequence || !get('title-dialog').open) return;
      activeDetail = { ...item, ...detail, episode: item.episode || [] };
      renderTitle(activeDetail);
    } catch {
      if (detailGeneration === sequence && get('title-dialog').open) {
        get('title-content').append(el('p', 'Cast and details are temporarily unavailable.', 'quiet'));
      }
    }
  }
  get('title-dialog').addEventListener('close', () => {
    detailGeneration++;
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
    const visible = title === 'Cast' && !expanded ? people.slice(0, 10) : people;
    for (const person of visible) {
      const row = el('div', null, 'person');
      const portrait = artwork(person.portrait, 'w185');
      const name = el('span', person.name);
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
    if (title === 'Cast' && people.length > 10) {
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

  function episodeBrowser(item) {
    if (!item.seasonList?.length || !item.tmdb) return null;
    const section = el('section', null, 'episode-browser');
    const select = el('select');
    select.setAttribute('aria-label', 'Season');
    const list = el('div', null, 'episode-list');
    const status = el('p', '', 'quiet');
    status.setAttribute('role', 'status');
    for (const season of item.seasonList) select.add(new Option(season.title || 'Season ' + season.number, season.number));
    select.value = String(item.episode?.[0] ?? (item.seasonList.find(season => season.number > 0) || item.seasonList[0]).number);
    let request = 0;
    const read = async () => {
      const order = ++request;
      const number = Number(select.value);
      const key = item.tmdb + ':' + number;
      list.replaceChildren();
      status.textContent = 'Loading episodes…';
      try {
        if (!seasonCache.has(key)) seasonCache.set(key, api('/api/media/season/' + item.tmdb + '/' + number).catch(error => {
          seasonCache.delete(key);
          throw error;
        }));
        const data = await seasonCache.get(key);
        if (!section.isConnected || !get('title-dialog').open || order !== request) return;
        for (const ep of data.episodes) {
          const entry = { ...item, episode: [number, ep.number] };
          const row = el('article', null, 'episode-row');
          const art = artwork(ep.still, 'w342');
          const copy = el('div');
          copy.append(el('strong', ep.number + '. ' + (ep.title || 'Episode ' + ep.number)),
            el('small', [ep.date || 'Air date to be announced', ep.runtime && ep.runtime + ' min'].filter(Boolean).join(' · ')));
          if (ep.overview) copy.append(el('p', ep.overview));
          row.append(art ? img(art) : el('span', 'EP ' + ep.number, 'episode-still'), copy);
          const official = officialAnimeEpisode(entry);
          if (official || (ep.aired && !item.officialOnly)) row.append(button(official ? 'Watch official episode' : 'Watch', () => watchFromDetail(entry)));
          list.append(row);
        }
        status.textContent = data.episodes.length ? '' : 'Episodes are not listed yet.';
      } catch { if (order === request) status.textContent = 'Episodes couldn’t load. Try changing the season.'; }
    };
    select.onchange = read;
    section.append(el('h3', 'Episodes'), select, status, list);
    queueMicrotask(read);
    return section;
  }

  function renderTitle(item, expandedCast = false) {
    const host = get('title-content');
    const hero = el('div', null, 'detail-hero');
    const art = artwork(item.backdrop || item.poster, 'w1280');
    if (art) hero.append(img(art));
    const copy = el('div');
    const facts = [metadata(item), item.runtime ? item.runtime + ' min' : item.seasons ? item.seasons + ' seasons' : '',
      item.score > 0 ? '★ ' + item.score.toFixed(1) + ' TMDB' : ''].filter(Boolean).join(' · ');
    copy.append(el('h2', item.title), el('p', facts, 'hero-meta'));
    if (item.overview) copy.append(el('p', item.overview));
    const actions = el('div', null, 'actions');
    const saved = entryFor(item);
    const feedback = el('p', '', 'quiet');
    feedback.setAttribute('role', 'status');
    const official = officialAnimeEpisode(item);
    if (!item.officialOnly || official) actions.append(button(
      official ? 'Watch official episode' : saved?.position > 0 && saved.state === 'watching' ? 'Continue Larping' : 'Watch',
      () => watchFromDetail(item, !official), 'primary play-action'));
    if (item.trailer) actions.append(link('Official trailer ↗', 'https://www.youtube.com/watch?v=' + item.trailer));
    if (item.tmdb) actions.append(button('Copy title link', async event => {
      const share = new URL(item.officialOnly ? '/anime' : '/', location.origin);
      share.searchParams.set('title', item.type + ':' + item.tmdb);
      const control = event.currentTarget;
      try { await navigator.clipboard.writeText(share.href); control.textContent = 'Link copied'; }
      catch { control.replaceWith(link('Open title link ↗', share.href)); }
    }));
    const open = openMovies.find(movie => movie.id === item.id);
    if (open) actions.append(link('Download MP4 ↗', open.video));
    copy.append(actions);
    hero.append(copy);

    const body = el('div', null, 'detail-body');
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
    const reactions = el('div', null, 'reaction-buttons');
    reactions.setAttribute('role', 'group');
    reactions.setAttribute('aria-label', 'Rate this title');
    const marks = [
      [8, 'Like', 'M3 10h3v11H3a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1ZM8 10l4-7a2 2 0 0 1 3 1.7L14 9h5.8a2 2 0 0 1 2 2.4l-1.6 7.9a2 2 0 0 1-2 1.7H8V10Z'],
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
    if (open) {
      const credit = el('p', 'Open film from Blender Studio · ', 'quiet');
      credit.append(link('CC BY 3.0', 'https://creativecommons.org/licenses/by/3.0/', 'text-link'));
      body.append(credit);
    }
    if (item.genreLabels?.length) {
      const strip = el('div', null, 'genre-strip quiet');
      for (const { id, name } of item.genreLabels) {
        const entry = genres.find(([movieId, tvId]) => (item.type === 'tv' ? tvId : movieId) === id);
        const control = button(name, () => {
          get('title-dialog').close();
          if (get('holiday-dialog').open) get('holiday-dialog').close();
          pickGenre(entry || (item.type === 'tv' ? [0,id,name,''] : [id,0,name,'']));
        }, 'genre');
        if (entry) control.prepend(mark(entry[3]));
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
    if (episodes) body.append(episodes);
    if (item.spoken?.length) body.append(el('p', 'Original audio: ' + item.spoken.join(', ') + '. Dub tracks vary by server.', 'quiet'));
    if (item.providers?.length) {
      body.append(el('h3','Where to watch'));
      const sources = el('div', null, 'watch-providers');
      for (const provider of item.providers) {
        const art = artwork(provider.logo, 'w92');
        if (art) sources.append(img(art, provider.name));
        else sources.append(el('span', provider.name));
      }
      if (item.watchLink && /^https:\/\/www\.themoviedb\.org\//.test(item.watchLink)) sources.append(link('Options ↗', item.watchLink));
      body.append(sources);
    }
    if (item.officialOnly) {
      const officialServices = el('div', null, 'actions');
      for (const [name, description, url] of animeServices) {
        const provider = link(name + ' ↗', url);
        provider.title = description;
        officialServices.append(provider);
      }
      body.append(el('h3', 'Browse official anime services'), officialServices);
    }
    peopleList('Directors & creators', item.directors, 'director', body, feedback);
    peopleList('Cast', item.cast, 'actor', body, feedback, expandedCast);
    const related = (item.recommendations || []).filter(entry =>
      !item.officialOnly || (entry.language === 'ja' && entry.genres.includes(16))).slice(0, 12);
    if (related.length) body.append(row('More like this', related.map(entry => ({ ...entry, officialOnly: item.officialOnly }))));
    host.replaceChildren(hero, body);
  }

  function updateIdentity() {
    const trigger = get('account-name');
    if (!account) return;
    trigger.replaceChildren();
    if (mine?.profile.avatar) trigger.append(img(mine.profile.avatar));
    trigger.append(document.createTextNode(mine?.profile.display || account));
  }
  get('account-name').onclick = () => account && showProfile(account);

  async function showProfile(name, changeUrl = true) {
    const sequence = ++profileGeneration;
    page = 'profile';
    profileName = name;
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

  function renderProfile(data) {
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
    }
    const lists = Object.entries(listNames).map(([state,label]) => row(label,
      data.entries.filter(entry => entry.state === state).map(entry => entry.item), { resume: info.name === account && state === 'watching' }));
    const rated = data.entries.filter(entry => reaction(entry.rating)).sort((a,b) => b.rating - a.rating);
    const ratings = el('section');
    if (rated.length) {
      ratings.append(el('h2','Ratings'));
      const grid = el('div', null, 'poster-rail quiet');
      grid.append(...rated.map(entry => {
        const card = tile(entry.item);
        card.append(el('small', reaction(entry.rating) === 10 ? 'Loved' : 'Liked'));
        return card;
      }));
      ratings.append(grid);
    }
    host.replaceChildren(banner, heading, ...lists);
    if (rated.length) host.append(ratings);
  }

  function editProfile(profile) {
    get('display').value = profile.display || '';
    get('bio').value = profile.bio || '';
    get('subtitles').value = profile.subtitles || '';
    get('public-profile').checked = profile.public;
    for (const key of ['avatar','banner']) {
      get(key + '-upload').value = '';
      get(key + '-remove').checked = false;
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
        subtitles: get('subtitles').value, public: get('public-profile').checked };
      for (const [key,w,h,max] of [['avatar',240,240,100000],['banner',1000,375,270000]]) {
        const file = get(key + '-upload').files[0];
        if (file) data[key] = await jpeg(file, w, h, max);
        else if (get(key + '-remove').checked) data[key] = null;
      }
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
    } else if (page === 'home' && !query) renderHome();
    else if (page === 'following') renderFollowing();
  }

  function prepareEpisode(item) {
    if (item.type !== 'tv' || !item.tmdb || !item.episode?.length) return;
    const path = '/api/media/episode/' + item.tmdb + '/' + item.episode.join('/');
    const key = keyOf(item) + ':' + item.episode.join(':');
    if (!episodeDetails.has(key)) {
      const promise = api(path).catch(() => { episodeDetails.delete(key); return {}; });
      episodeDetails.set(key, promise);
    }
    return episodeDetails.get(key);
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

  function progress(item, position, duration, status) {
    if (!account || !item || !Number.isFinite(position) || position < 1) return;
    const key = keyOf(item) + ':' + (item.episode || []).join(':');
    if (pendingPlayback && pendingPlayback.key !== key) flushPlayback(true);
    const complete = status === 'completed' || (duration > 60 && position >= duration * .98);
    if (watchedInPlayer.has(key) && position > 15) return;
    if (position <= 15) watchedInPlayer.delete(key);
    const payload = { owner: account, key, item, position, duration, complete, playback: true, stamp: Date.now() };
    pendingPlayback = payload;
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
    const featuredItems = items.filter(poster).slice(0, 4);
    const openCollection = () => {
      const dialog = get('holiday-dialog');
      get('holiday-dialog-title').textContent = seasonName + ' Picks';
      get('holiday-dialog-count').textContent = items.length + ' films';
      get('holiday-dialog-grid').replaceChildren(...items.map(item => {
        const card = tile(item);
        if (Number.isFinite(item.score) && item.score > 0) {
          const score = el('span', item.score.toFixed(1), 'holiday-score');
          score.setAttribute('aria-label', 'TMDB rating ' + item.score.toFixed(1) + ' out of 10');
          card.querySelector('.poster-box').append(score);
        }
        return card;
      }));
      dialog.showModal();
    };
    const collection = button('', openCollection, 'holiday-collection-button');
    const mini = el('span', null, 'holiday-mini');
    for (const item of featuredItems.slice(0, 3).reverse()) mini.append(img(poster(item)));
    const label = el('span', null, 'holiday-collection-copy');
    label.append(el('strong', 'Holiday Picks Collection'), el('small', 'Browse all ' + items.length + ' films'));
    const arrow = el('span', '→', 'holiday-arrow');
    arrow.setAttribute('aria-hidden', 'true');
    collection.append(mini, label, arrow);
    panel.append(collection);
    const previews = el('div', null, 'holiday-previews');
    for (const item of featuredItems) {
      const preview = button('', () => openTitle(item, preview), 'holiday-preview');
      preview.append(img(poster(item)));
      preview.setAttribute('aria-label', 'Open ' + item.title);
      previews.append(preview);
    }
    if (featuredItems.length) panel.append(previews);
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
    const holiday = month === 10 && today < switchDate ? 'thanksgiving' : month === 10 || month === 11 ? 'christmas' : '';
    if (holiday) {
      const christmas = holiday === 'christmas';
      const holidayPanel = el('section', null, 'holiday ' + holiday);
      const seasonName = christmas ? 'Christmas' : 'Thanksgiving';
      const title = el('h2', seasonName + ' at Larpie');
      const ornaments = el('div', null, 'holiday-ornaments');
      ornaments.setAttribute('aria-hidden', 'true');
      const motif = christmas ? 'M12 1 13 9 20 5 15 11 23 12 15 13 20 19 13 15 12 23 11 15 4 19 9 13 1 12 9 11 4 5 11 9Z'
        : 'M12 1 15 8 20 5 19 11 23 12 14 19 13 23 11 23 12 17 4 16 1 11 6 12 5 6 10 9Z';
      ornaments.append(...Array.from({ length: 5 }, () => mark(motif)));
      holidayPanel.append(ornaments);
      const until = Math.round(((christmas ? new Date(Date.UTC(year, 11, 25, 12)) : thanksgiving) - today) / 86400000);
      holidayPanel.append(el('p', until > 0 ? until + ' days to ' + (christmas ? 'Christmas' : 'Thanksgiving') : christmas ? 'Holiday picks' : 'Thanksgiving picks', 'holiday-count'), title);
      holidayPanel.append(el('p', christmas ? 'Snow-day favorites, family classics, and a few late-night picks.'
        : 'Family favorites, fall comfort movies, and a few dinners that go sideways.', 'holiday-description'));
      const status = el('p', 'Loading the collection…', 'quiet');
      status.setAttribute('role', 'status');
      holidayPanel.append(status);
      host.append(holidayPanel);
      document.body.dataset.season = holiday;
      api('/api/media/holiday?edition=2&season=' + holiday).then(data => {
        if (!data.items.length) { status.textContent = 'No holiday films available right now.'; return; }
        status.remove();
        decorateCollection(holidayPanel, data.items, seasonName);
      }).catch(() => { status.textContent = 'Holiday picks are unavailable right now.'; });
    }
    for (const [kind, title] of [['upcoming','Upcoming'],['top','Top rated']]) {
      const slot = el('div');
      host.append(slot);
      api('/api/media/' + kind + '?layout=3').then(data => {
        if (data.items.length) slot.append(row(title, data.items.slice(0, 20)));
      }).catch(() => {});
    }
  }

  initHero();
  initCollections();
  get('query').value = query;
  updatePage();
  const shared = new URLSearchParams(location.search).get('title')?.match(/^(movie|tv):(\d{1,12})$/);
  if (shared && !location.hash.startsWith('#room=')) {
    const [, type, id] = shared;
    api('/api/media/detail/' + type + '/' + id + '?details=2').then(detail => {
      if (!get('title-dialog').open) openTitle({ ...detail, officialOnly: page === 'anime' });
    }).catch(() => { get('home-status').textContent = 'This title link couldn’t load.'; });
  }
  return { onAccount, progress, prepareEpisode, flushPlayback, subtitles: () => mine?.profile.subtitles || '' };
}
