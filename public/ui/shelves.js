import { el, img, button } from './elements.js';
import { icon } from '../icons.js';
import { openFilm, playbackStatus, canWatch } from '../availability.js';

function scoreRing(value, className) {
  const score = Math.min(10, Math.max(0, value));
  const root = el('span', null, className + ' score-ring');
  root.dataset.score = score >= 7 ? 'high' : score >= 5 ? 'medium' : 'low';
  root.setAttribute('aria-label', score.toFixed(1) + ' out of 10');
  root.append(el('b', '★ ' + score.toFixed(1)));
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

export function mediaShelves({entryFor, start, openTitle, libraryMenu, artwork, metadata, keyOf}) {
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
    if (!resume && status.kind !== 'catalog' && !badge) {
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
        box.append(bar);
        const exact = clock(saved.position) + ' / ' + clock(saved.duration);
        const time = el('small', viewingEntry ? exact : Math.ceil((bar.max - bar.value) / 60) + ' min left', 'remaining');
        time.title = exact;
        caption.append(time);
      } else if (saved?.state === 'watching' && Object.hasOwn(saved, 'position')) {
        caption.append(el('small', 'Episode opened · timestamp unavailable', 'quiet'));
      }
    }
    if (viewingEntry?.changed > 0) {
      const updated = el('time', 'Updated ' + new Date(viewingEntry.changed).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }), 'quiet');
      updated.dateTime = new Date(viewingEntry.changed).toISOString();
      caption.append(updated);
    }
    if (plays && resume) box.append(icon('play'));

    if (resume && !plays) {
      const notice = el('small', status.kind === 'provider' ? 'External listing' : 'Check availability', 'resume-availability');
      caption.append(notice);
    }
    node.append(box, caption);
    node.setAttribute('aria-label', [resume ? 'Continue ' + item.title : item.title, subtitle, badge,
      status.label, item.score > 0 ? item.score.toFixed(1) + ' out of 10' : ''].filter(Boolean).join(' · '));
    return node;
  }

  function row(heading, items, { resume = false, description = '', viewAll, ranked = false, landscape = false, manage = resume, ratings, viewingEntries } = {}) {
    const section = el('section', null, 'media-section');
    const header = el('div', null, 'section-head rail-heading');
    const title = el('h2', heading);
    if (resume) section.classList.add('in-progress');
    if (heading === 'Recommended for You') section.classList.add('personal-picks');
    const rail = el('div', null, (resume || landscape ? 'resume-rail' : 'poster-rail') + (ranked ? ' ranked-rail' : ''));
    const actions = el('div', null, 'actions rail-actions');
    const controls = [-1, 1].map(direction => {
      const control = button(direction < 0 ? '‹' : '›', () => {
        rail.scrollBy({ left: Math.round(rail.clientWidth * .78) * direction, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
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
      // A rail can initially be inside a hidden detail view or change column count.
      if (typeof ResizeObserver === 'function') new ResizeObserver(state).observe(rail);
      else requestAnimationFrame(state);
    } else {
      actions.hidden = true;
      section.append(el('p', 'No titles yet.', 'quiet'));
    }
    return section;
  }

  return { tile, row };
}
