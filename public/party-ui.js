import { icon } from './icons.js';

const get = id => document.getElementById(id);
export function partyWorkspace() {
  const shell = get('party-workspace');
  const stage = get('watch');
  const mobile = matchMedia('(max-width: 760px)');
  const compact = matchMedia('(max-width: 1080px)');
  const chat = get('toggle-chat');
  const people = get('toggle-people');
  for (const [id, glyph, label] of [
    ['toggle-people','panel','Channels and participants'], ['toggle-chat','chat','Party chat'],
    ['copy-room','invite','Copy invite'], ['rotate-invite','reset','Reset invite'],
    ['room-fullscreen','fullscreen','Toggle fullscreen'], ['minimize-room','back','Browse titles'],
    ['stop-room-playback','stop','Stop playback for everyone'], ['audio-settings','settings','Voice settings'],
    ['people-grid','users','Toggle participant tiles']
  ]) {
    const button = get(id);
    button.replaceChildren(icon(glyph));
    button.title = label;
    button.setAttribute('aria-label', label);
  }
  get('room-voice-jump').firstElementChild.replaceChildren(icon('speaker'));
  function panels(left, right) {
    stage.classList.toggle('channels-hidden', !left);
    stage.classList.toggle('chat-hidden', !right);
    people.setAttribute('aria-expanded', String(left));
    chat.setAttribute('aria-expanded', String(right));
  }
  const defaults = () => panels(!compact.matches, !mobile.matches);
  const open = button => button.getAttribute('aria-expanded') === 'true';
  mobile.addEventListener('change',defaults);
  compact.addEventListener('change',defaults);
  const exitFocus = () => {
    stage.classList.remove('theater-mode');
    get('theater-mode').setAttribute('aria-pressed', 'false');
  };
  people.onclick = () => {
    const reveal = stage.classList.contains('theater-mode') || !open(people);
    exitFocus();
    panels(reveal, compact.matches ? false : open(chat));
  };
  chat.onclick = () => {
    const reveal = stage.classList.contains('theater-mode') || !open(chat);
    exitFocus();
    panels(compact.matches ? false : open(people), reveal);
  };
  get('room-chat-jump').onclick = () => {
    panels(!compact.matches, true);
    get('chat').focus();
  };
  get('room-voice-jump').onclick = () => {
    const mute = get('mute');
    (mute.hidden || mute.disabled ? get('voice-join') : mute).focus();
  };
  function visibility(active) {
    shell.hidden = !active;
    if (active) {
      for (const dialog of document.querySelectorAll('dialog[data-full-page]')) dialog.close();
    }
    document.body.classList.toggle('in-party',active);
    for (const el of document.querySelectorAll('.masthead,.skip-link,#browse-shell,#watch-page')) el.inert = active;
  }
  shell.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || document.fullscreenElement) return;
    const menu = shell.querySelector('details[open]');
    if (menu) { menu.open = false; menu.querySelector('summary').focus(); }
    else get('minimize-room').click();
  });
  shell.addEventListener('click', event => {
    for (const menu of shell.querySelectorAll('.member-menu[open]')) if (!menu.contains(event.target)) menu.open = false;
  });
  return {
    get open() { return !shell.hidden; },
    reset() { defaults(); get('party-participants').hidden = false; get('people-grid').setAttribute('aria-pressed','true'); },
    show() { visibility(true); },
    close() { visibility(false); },
    memberMenu(row, tile, menu) {
      const show = event => {
        if (event) { event.preventDefault(); event.stopPropagation(); }
        panels(true, !compact.matches && open(chat));
        stage.classList.remove('theater-mode');
        get('theater-mode').setAttribute('aria-pressed','false');
        for (const other of shell.querySelectorAll('.member-menu[open]')) other.open = false;
        menu.open = true;
        menu.querySelector('summary').focus();
        menu.scrollIntoView({block:'nearest'});
      };
      row.oncontextmenu = tile.oncontextmenu = show;
      tile.tabIndex = 0;
      tile.setAttribute('role','button');
      tile.onclick = show;
      tile.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') show(e); };
    }
  };
}
