export function initIntro() {
  const stage = document.getElementById('theater-intro');
  const replay = document.getElementById('replay-intro');
  let finish;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  function dismiss(){
    clearTimeout(finish);
    stage.classList.remove('intro-running');
  }
  function animate() {
    dismiss();
    if(reduced.matches || document.hidden)return;
    stage.getBoundingClientRect();
    stage.classList.add('intro-running');
    finish = setTimeout(dismiss, 1450);
  }
  // The ident is cosmetic, silent on load, and never intercepts input.
  document.addEventListener('pointerdown',dismiss,{capture:true,passive:true});
  document.addEventListener('keydown',dismiss,{capture:true});
  reduced.addEventListener('change',dismiss);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)dismiss()});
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
  animate();
}

