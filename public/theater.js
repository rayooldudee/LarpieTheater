import { genres, liveSources, openMovies } from './program.js';

const get = id => document.getElementById(id);
const keyOf = item => item.type + ':' + (item.tmdb || item.id);
const artwork = (path, size = 'w342') => /^\/[a-zA-Z0-9_.-]+$/.test(path || '') ? 'https://image.tmdb.org/t/p/' + size + path : '';
const metadata = item => [item.type === 'tv' ? 'TV series' : 'Movie', item.year,
  item.episode?.length ? 'S' + item.episode[0] + ' E' + item.episode[1] : ''].filter(Boolean).join(' · ');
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
  let page = 'home';
  let feed = 'movies';
  let filter;
  let query = '';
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
      const data = await api('/api/media/spotlight?layout=2');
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
    const filter = el('select');
    filter.setAttribute('aria-label', kind === 'Sports' ? 'Filter by sport' : 'Filter channels');
    filter.add(new Option(kind === 'Sports' ? 'All sports' : 'All channels', ''));
    for (const category of new Set(sources.map(entry => entry[4]))) filter.add(new Option(category, category));
    const list = el('div', null, 'stream-grid');
    function draw() {
      list.replaceChildren(...sources.filter(entry => !filter.value || entry[4] === filter.value).map(([, name, desc, url, category]) => {
        const line = el('article', null, 'stream-card');
        line.append(el('small', category), el('h3', name), el('p', desc), link('Open broadcaster ↗', url));
        return line;
      }));
    }
    filter.onchange = draw;
    draw();
    section.append(filter, list);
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
    const watched = mine?.entries.filter(entry => entry.state === 'watched' && entry.item.tmdb)
      .sort((a, b) => (b.rating || 0) - (a.rating || 0)).slice(0, 3) || [];
    const interests = mine?.follows.filter(entry => entry.kind === 'genre') || [];
    const nextKey = JSON.stringify([owner, watched.map(entry => [entry.key, entry.rating]), interests.map(entry => entry.id)]);
    if (recommendationKey === nextKey || pendingRecommendation === nextKey) return;
    pendingRecommendation = nextKey;
    recommendations = null;
    const requests = watched.length
      ? watched.map(({ item }) => api('/api/media/detail/' + item.type + '/' + item.tmdb).then(data => data.recommendations))
      : interests.slice(0, 3).map(entry => api('/api/media/genre?id=' + entry.id + '&type=' +
        (genres.find(genre => genre[0] === Number(entry.id)) ? 'movie' : 'tv')).then(data => data.items));
    const results = await Promise.allSettled(requests);
    if (account !== owner || pendingRecommendation !== nextKey) return;
    pendingRecommendation = null;
    if (requests.length && results.every(result => result.status === 'rejected')) return;
    const seen = new Set(mine?.entries.map(entry => entry.key));
    const items = new Map();
    for (const result of results) {
      if (result.status === 'fulfilled') for (const item of result.value) {
        if (!seen.has(keyOf(item))) items.set(keyOf(item), item);
      }
    }
    recommendationKey = nextKey;
    recommendations = {
      label: watched.length === 1 ? 'Because you watched ' + watched[0].item.title : 'Picked for you',
      items: [...items.values()].slice(0, 24)
    };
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

  function route() {
    const args = new URLSearchParams({ page: String(next) });
    if (query || ['home','movies','shows'].includes(page)) {
      args.set('feed', page === 'shows' ? 'shows' : page === 'movies' ? 'movies' : feed);
      if (query) args.set('q', query);
      return '/api/titles?' + args;
    }
    if (page === 'anime') return '/api/media/anime?' + args;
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
      const nodes = data.items.map(item => tile(item));
      target.append(...nodes);
      status.textContent = !target.childElementCount ? 'No titles found.'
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
    if (page === 'profile') return;
    const dynamic = get('dynamic-sections');
    dynamic.replaceChildren();
    get('genre-shelf').hidden = page !== 'home' || Boolean(query);
    get('home-collections').hidden = page !== 'home' || Boolean(query);
    if ((page === 'live' || page === 'sports') && !query) dynamic.append(liveSection(page === 'sports' ? 'Sports' : 'Live TV'));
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
    get('shelf-heading').textContent = query ? 'Search results' : page === 'anime' ? 'Anime' :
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
      page = nav.dataset.page;
      query = '';
      get('query').value = '';
      feed = page === 'shows' ? 'shows' : 'movies';
      if (!inRoom()) history.replaceState(null, '', location.pathname);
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
    page = 'home';
    if (!inRoom()) history.replaceState(null, '', location.pathname);
    updatePage();
    if (query) {
      get('search-form').classList.remove('expanded');
      get('mobile-search').setAttribute('aria-expanded', 'false');
    }
    if (query) get('discover-section').scrollIntoView({ block: 'start' });
  };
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
      const detail = detailCache.get(key) || await api('/api/media/detail/' + item.type + '/' + id);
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
    actions.append(button(saved?.position > 0 && saved.state === 'watching' ? 'Continue Larping' : 'Watch', () => {
      const opener = detailReturn;
      detailReturn = null;
      get('title-dialog').close();
      start(item, opener, true);
    }, 'primary play-action'));
    const open = openMovies.find(movie => movie.id === item.id);
    if (open) actions.append(link('Download MP4 ↗', open.video));
    copy.append(actions);
    hero.append(copy);

    const body = el('div', null, 'detail-body');
    const controls = el('div', null, 'detail-controls');
    if (!saved?.state || saved.state === 'want') {
      const added = saved?.state === 'want';
      const want = button(added ? '✓ Wants to Larp' : '+ Wants to Larp', () => authenticateFromDetail(async () => {
        want.disabled = true;
        try { await saveEntry(item, { state: added ? null : 'want', wantOnly: true }); renderTitle(activeDetail); }
        catch (error) { feedback.textContent = error.message; want.disabled = false; }
      }), 'want-button');
      want.setAttribute('aria-pressed', String(added));
      actions.append(want);
    }
    const rating = el('select');
    rating.setAttribute('aria-label', 'My rating');
    rating.add(new Option('Unrated',''));
    for (let score = 1; score <= 10; score++) rating.add(new Option(score + '/10', score));
    rating.value = saved?.rating || '';
    rating.onchange = () => {
      const score = Number(rating.value) || null;
      authenticateFromDetail(async () => {
        try { await saveEntry(item, { rating: score }); renderTitle(activeDetail); }
        catch (error) { feedback.textContent = error.message; }
      });
    };
    for (const [label, select] of [['My rating',rating]]) {
      const field = el('label', label);
      field.append(select);
      controls.append(field);
    }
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
          pickGenre(entry || (item.type === 'tv' ? [0,id,name,''] : [id,0,name,'']));
        }, 'genre');
        if (entry) control.prepend(mark(entry[3]));
        strip.append(control);
      }
      body.append(strip);
    }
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
    peopleList('Directors & creators', item.directors, 'director', body, feedback);
    peopleList('Cast', item.cast, 'actor', body, feedback, expandedCast);
    if (item.recommendations?.length) body.append(row('More like this', item.recommendations.slice(0, 12)));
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
    const rated = data.entries.filter(entry => entry.rating).sort((a,b) => b.rating - a.rating);
    const ratings = el('section');
    if (rated.length) {
      ratings.append(el('h2','Ratings'));
      const grid = el('div', null, 'poster-rail quiet');
      grid.append(...rated.map(entry => {
        const card = tile(entry.item);
        card.append(el('small', 'Rated ' + entry.rating + '/10'));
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
      const title = el('h2', christmas ? 'Christmas at Larpie' : 'Thanksgiving at Larpie');
      const until = Math.round(((christmas ? new Date(Date.UTC(year, 11, 25, 12)) : thanksgiving) - today) / 86400000);
      holidayPanel.append(el('p', until > 0 ? until + ' days to ' + (christmas ? 'Christmas' : 'Thanksgiving') : christmas ? 'Holiday picks' : 'Thanksgiving picks', 'holiday-count'), title);
      host.append(holidayPanel);
      document.body.dataset.season = holiday;
      api('/api/media/holiday?season=' + holiday).then(data => {
        if (data.items.length) holidayPanel.append(row('Holiday picks', data.items));
      }).catch(() => {});
    }
    for (const [kind, title] of [['upcoming','Upcoming'],['top','Top rated']]) {
      const slot = el('div');
      host.append(slot);
      api('/api/media/' + kind + '?layout=2').then(data => {
        if (data.items.length) slot.append(row(title, data.items.slice(0, 15)));
      }).catch(() => {});
    }
  }

  initHero();
  initCollections();
  updatePage();
  return { onAccount, progress, prepareEpisode, flushPlayback, subtitles: () => mine?.profile.subtitles || '' };
}
