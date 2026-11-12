export function initIntro() {
  const stage = document.getElementById('theater-intro');
  const replay = document.getElementById('replay-intro');
  let finish;
  function animate() {
    clearTimeout(finish);
    stage.classList.remove('intro-running');
    stage.getBoundingClientRect();
    stage.classList.add('intro-running');
    finish = setTimeout(() => stage.classList.remove('intro-running'), 2250);
  }
  async function cue() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    const context = new Audio();
    try {
      await context.resume();
      const start = context.currentTime;
      const mix = context.createGain();
      mix.gain.value = .48;
      mix.connect(context.destination);
      const notes = [
        [55, 0, .46, .24, 'sine'], [110, .05, .42, .08, 'triangle'],
        [220, .19, .57, .12, 'sine'], [329.63, .31, .59, .11, 'sine'],
        [440, .42, .77, .1, 'sine'], [659.25, .49, .68, .045, 'sine']
      ];
      for (const [pitch, offset, duration, amplitude, type] of notes) {
        const tone = context.createOscillator();
        const envelope = context.createGain();
        const at = start + offset;
        tone.type = type;
        tone.frequency.value = pitch;
        envelope.gain.setValueAtTime(.001, at);
        envelope.gain.exponentialRampToValueAtTime(amplitude, at + .05);
        envelope.gain.exponentialRampToValueAtTime(.001, at + duration);
        tone.connect(envelope).connect(mix);
        tone.start(at);
        tone.stop(at + duration);
      }
      setTimeout(() => context.close().catch(() => {}), 1400);
    } catch { context.close().catch(() => {}); }
  }
  replay.onclick = () => {
    document.getElementById('site-menu').open = false;
    animate();
    cue();
  };
  let seen = false;
  try {
    seen = sessionStorage.getItem('larpie-intro-seen') === '1';
    sessionStorage.setItem('larpie-intro-seen', '1');
  } catch {}
  if (!seen && !matchMedia('(prefers-reduced-motion: reduce)').matches) animate();
}

export function initSearchTyping() {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const input = document.getElementById('query');
  const layer = document.getElementById('search-type');
  let interval;
  let delay;
  function stop() {
    clearInterval(interval);
    clearTimeout(delay);
    input.classList.remove('type-ready');
    layer.textContent = '';
  }
  input.addEventListener('focus', stop);
  input.addEventListener('input', stop);
  delay = setTimeout(() => {
    if (document.activeElement === input || input.value || input.getClientRects().length === 0) return;
    const value = input.placeholder;
    let index = 0;
    input.classList.add('type-ready');
    interval = setInterval(() => {
      layer.textContent = value.slice(0, ++index);
      if (index === value.length) {
        clearInterval(interval);
        delay = setTimeout(stop, 450);
      }
    }, 55);
  }, 2250);
}
