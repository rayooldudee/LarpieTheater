const get = id => document.getElementById(id);
const slots = [
  { key: 'avatar', width: 240, height: 240, limit: 100000, label: 'Profile picture' },
  { key: 'banner', width: 1200, height: 300, limit: 270000, label: 'Banner' }
];
const states = new Map();

function paint(state) {
  const { canvas, bitmap, fit, zoom, x, y } = state;
  if (!bitmap) return;
  const ctx = canvas.getContext('2d', { alpha: false });
  const scales = [canvas.width / bitmap.width, canvas.height / bitmap.height];
  const scale = (fit ? Math.min(...scales) : Math.max(...scales)) * zoom;
  const width = bitmap.width * scale;
  const height = bitmap.height * scale;
  ctx.fillStyle = '#141922';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, (canvas.width - width) / 2 + Math.abs(canvas.width - width) * x / 200,
    (canvas.height - height) / 2 + Math.abs(canvas.height - height) * y / 200, width, height);
}

function reset(state) {
  state.bitmap?.close();
  state.bitmap = null;
  state.loading = false;
  state.generation++;
  state.fit = false;
  state.zoom = 1;
  state.x = state.y = 0;
  state.preview.hidden = true;
  state.fitControl.textContent = 'Fit whole image';
  state.fitControl.setAttribute('aria-pressed', 'false');
  state.zoomControl.value = '100';
}

export function initProfileCrop() {
  for (const slot of slots) {
    const input = get(slot.key + '-upload');
    const preview = get(slot.key + '-crop');
    const canvas = preview.querySelector('canvas');
    const zoomControl = preview.querySelector('input');
    const fitControl = preview.querySelector('[data-fit]');
    const state = { ...slot, input, preview, canvas, zoomControl, fitControl, generation: 0 };
    states.set(slot.key, state);
    canvas.width = slot.width;
    canvas.height = slot.height;
    reset(state);
    const reposition = get(slot.key + '-reposition');
    const remove = get(slot.key + '-remove');
    async function loadPicture(read) {
      reset(state);
      remove.checked = false;
      get('profile-status').textContent = '';
      const generation = state.generation;
      state.loading = true;
      try {
        const file = await read();
        if (file.size > 10000000 || !['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
          throw new Error('Choose a JPEG, PNG, or WebP under 10 MB.');
        }
        const bitmap = await createImageBitmap(file);
        if (generation !== state.generation) { bitmap.close(); return; }
        state.bitmap = bitmap;
        preview.hidden = false;
        paint(state);
      } catch (error) {
        if (generation === state.generation) {
          input.value = '';
          get('profile-status').textContent = error.message || 'That image could not be opened.';
        }
      } finally { if (generation === state.generation) state.loading = false; }
    }
    input.onchange = () => {
      const file = input.files[0];
      if (file) loadPicture(() => file);
      else reset(state);
    };
    reposition.onclick = () => {
      const url = reposition.dataset.picture;
      if (!url || !url.startsWith('/api/profile/')) return;
      input.value = '';
      loadPicture(async () => {
        const response = await fetch(url);
        if (!response.ok) throw new Error('The current image is unavailable.');
        return response.blob();
      });
    };
    get(slot.key + '-remove').onchange = event => {
      if (event.target.checked) { input.value = ''; reset(state); }
    };
    fitControl.onclick = () => {
      state.fit = !state.fit;
      state.zoom = 1;
      state.x = state.y = 0;
      zoomControl.value = '100';
      fitControl.textContent = state.fit ? 'Fill frame' : 'Fit whole image';
      fitControl.setAttribute('aria-pressed', String(state.fit));
      paint(state);
    };
    zoomControl.oninput = () => { state.zoom = Number(zoomControl.value) / 100; paint(state); };
    const move = (dx, dy) => {
      state.x = Math.max(-100, Math.min(100, state.x + dx));
      state.y = Math.max(-100, Math.min(100, state.y + dy));
      paint(state);
    };
    let drag;
    canvas.onpointerdown = event => {
      drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
      canvas.setPointerCapture(event.pointerId);
    };
    canvas.onpointermove = event => {
      if (drag?.id !== event.pointerId) return;
      move((event.clientX - drag.x) * 260 / canvas.clientWidth, (event.clientY - drag.y) * 260 / canvas.clientHeight);
      drag.x = event.clientX;
      drag.y = event.clientY;
    };
    canvas.onpointerup = canvas.onpointercancel = () => { drag = null; };
    canvas.onkeydown = event => {
      const directions = { ArrowLeft: [-10,0], ArrowRight: [10,0], ArrowUp: [0,-10], ArrowDown: [0,10] };
      if (!Object.hasOwn(directions, event.key)) return;
      event.preventDefault();
      move(...directions[event.key]);
    };
  }
  get('profile-dialog').addEventListener('close', () => {
    for (const state of states.values()) {
      state.input.value = '';
      reset(state);
    }
  });
}

export function profileCrops() {
  const output = {};
  for (const { key, loading, bitmap, canvas, limit } of states.values()) {
    if (loading) throw new Error('Wait for the image preview to finish.');
    if (get(key + '-remove').checked) output[key] = null;
    else if (bitmap) {
      let quality = .9;
      let jpeg = canvas.toDataURL('image/jpeg', quality);
      while (jpeg.length > limit && quality > .3) {
        quality -= .1;
        jpeg = canvas.toDataURL('image/jpeg', quality);
      }
      if (jpeg.length > limit) throw new Error('This image is too large after cropping.');
      output[key] = jpeg;
    }
  }
  return output;
}
