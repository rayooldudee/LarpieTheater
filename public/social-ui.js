import { paintCosmetics } from './holiday-cosmetics.js?v=holiday2';
const get = id => document.getElementById(id);

export function avatar(name, photo = '', cosmetics = null) {
  const node = document.createElement('span');
  node.className = 'person-avatar';
  node.dataset.user = name;
  node.setAttribute('aria-hidden', 'true');
  paintAvatar(node, photo, cosmetics);
  return node;
}

export function paintAvatar(node, photo, cosmetics = null) {
  paintCosmetics(node, cosmetics);
  if (typeof photo === 'string' && /^\/api\/profile\/[a-z0-9_]{3,24}\/avatar(?:\?v=\d+)?$/.test(photo)) {
    if (node.querySelector('img.avatar-photo')?.getAttribute('src') === photo) return;
    const image = document.createElement('img');
    image.alt = '';
    image.className = 'avatar-photo';
    image.draggable = false;
    image.onload = () => node.classList.add('has-picture');
    image.onerror = () => { image.remove(); node.classList.remove('has-picture'); };
    image.src = photo;
    node.replaceChildren(document.createTextNode(node.dataset.user.slice(0, 1).toUpperCase()), image);
  } else {
    node.classList.remove('has-picture');
    node.textContent = node.dataset.user.slice(0, 1).toUpperCase();
  }
}

export function friendsDialog(api, requireAccount, showProfile) {
  const dialog = get('friends-dialog');
  const field = get('friend-name');
  const list = get('friends-list');
  const status = get('friends-status');
  let version = 0;

  function control(label, action, primary = false) {
    const button = document.createElement('button');
    button.type = 'button';
    button.textContent = label;
    button.className = primary ? 'primary' : '';
    button.onclick = event => action(event.currentTarget);
    return button;
  }

  async function change(action, target, button) {
    button.disabled = true;
    const request = ++version;
    try {
      const data = await api('/api/friends', { action, target });
      if (request !== version || !dialog.open) return;
      if (action === 'request') field.value = '';
      status.textContent = action === 'request' ? 'Request sent.' : '';
      draw(data.people);
    } catch (error) { if (request === version) status.textContent = error.message; }
    finally { button.disabled = false; }
  }

  function draw(people) {
    list.replaceChildren();
    if (!people.length) {
      const empty = document.createElement('p');
      empty.className = 'quiet';
      empty.textContent = 'Friend requests and accepted friends will appear here.';
      list.append(empty);
      return;
    }
    for (const [state, label] of [['incoming','Requests'], ['friends','Friends'], ['sent','Sent']]) {
      const entries = people.filter(person => person.state === state);
      if (!entries.length) continue;
      const group = document.createElement('section');
      const heading = document.createElement('h3');
      heading.textContent = label;
      group.append(heading);
      for (const person of entries) {
        const row = document.createElement('div');
        row.className = 'friend-row';
        const profile = document.createElement('a');
        profile.href = '/#profile=' + person.name;
        profile.addEventListener('click', event => {
          if (event.metaKey || event.shiftKey || event.ctrlKey || event.altKey || event.button !== 0) return;
          event.preventDefault();
          dialog.close();
          showProfile(person.name);
        });
        profile.append(avatar(person.name, person.avatar, person));
        const text = document.createElement('span');
        text.textContent = person.display;
        const handle = document.createElement('small');
        handle.textContent = '@' + person.name;
        text.append(handle);
        profile.append(text);
        row.append(profile);
        const actions = document.createElement('div');
        actions.className = 'actions';
        if (state === 'incoming') actions.append(control('Accept', button => change('accept', person.name, button), true));
        actions.append(control(state === 'incoming' ? 'Decline' : state === 'sent' ? 'Cancel' : 'Remove',
          button => change('remove', person.name, button)));
        row.append(actions);
        group.append(row);
      }
      list.append(group);
    }
  }
  get('friend-form').onsubmit = event => {
    event.preventDefault();
    change('request', field.value, event.submitter || event.currentTarget.querySelector('button'));
  };
  dialog.addEventListener('close', () => { version++; });
  return (name = '') => requireAccount(async () => {
    get('site-menu').open = false;
    field.value = name;
    status.textContent = 'Loading friends…';
    list.replaceChildren();
    if (!dialog.open) dialog.showModal();
    const request = ++version;
    try {
      const data = await api('/api/friends');
      if (request !== version || !dialog.open) return;
      status.textContent = '';
      draw(data.people);
    } catch (error) { if (request === version) status.textContent = error.message; }
  });
}
