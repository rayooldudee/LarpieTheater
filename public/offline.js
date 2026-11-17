const picker = document.getElementById('offline-video');
const video = document.getElementById('offline-screen');
const status = document.getElementById('offline-status');
const clear = document.getElementById('offline-clear');
const actions = document.getElementById('offline-actions');
const captions = document.getElementById('offline-captions');
const offset = document.getElementById('offline-offset');
const captionStatus = document.getElementById('offline-caption-status');
let objectUrl;
let captionUrl;
let captionTrack;
let originalTimes = [];
let captionRequest = 0;

function removeCaptions() {
  captionRequest++;
  captionTrack?.remove();
  if (captionUrl) URL.revokeObjectURL(captionUrl);
  captionTrack = captionUrl = undefined;
  originalTimes = [];
  offset.disabled = true;
  offset.value = '0';
  captionStatus.textContent = '';
}

function releaseVideo() {
  removeCaptions();
  captions.value = '';
  if (!objectUrl) return;
  video.pause();
  video.removeAttribute('src');
  video.load();
  URL.revokeObjectURL(objectUrl);
  objectUrl = undefined;
}

picker.addEventListener('change', () => {
  const file = picker.files[0];
  if (!file) return;
  releaseVideo();
  objectUrl = URL.createObjectURL(file);
  video.src = objectUrl;
  video.hidden = actions.hidden = false;
  status.textContent = file.name;
});

video.addEventListener('error', () => {
  if (objectUrl && video.error) status.textContent = 'This browser could not play that file. Try a supported MP4 or WebM.';
});

clear.addEventListener('click', () => {
  releaseVideo();
  video.hidden = actions.hidden = true;
  status.textContent = '';
  picker.value = '';
  picker.focus();
});

captions.addEventListener('change', async () => {
  const file = captions.files[0];
  if (!file || !objectUrl) return;
  captions.value = '';
  removeCaptions();
  if (file.size > 2 * 1024 * 1024 || !/\.(vtt|srt)$/i.test(file.name)) {
    captionStatus.textContent = 'Choose a VTT or SRT subtitle file under 2 MB.';
    return;
  }
  const request = captionRequest;
  try {
    const contents = (await file.text()).replace(/^\uFEFF/, '');
    if (request !== captionRequest) return;
    const vtt = /\.srt$/i.test(file.name) ? 'WEBVTT\n\n' + contents.replace(
      /^[ \t]*(\d+:\d{2}:\d{2})[,.](\d{3})[ \t]+-->[ \t]+(\d+:\d{2}:\d{2})[,.](\d{3})[^\r\n]*/gm,
      (_, start, startMillis, end, endMillis) => start.padStart(8, '0') + '.' + startMillis + ' --> ' + end.padStart(8, '0') + '.' + endMillis
    ) : contents;
    if (!/^WEBVTT(?:[\s\r\n]|$)/.test(vtt)) throw new Error('Invalid subtitle file');
    const track = document.createElement('track');
    track.kind = 'subtitles';
    track.label = file.name;
    track.default = true;
    captionUrl = URL.createObjectURL(new Blob([vtt], { type: 'text/vtt' }));
    captionTrack = track;
    track.src = captionUrl;
    track.addEventListener('load', () => {
      if (captionTrack !== track) return;
      originalTimes = Array.from(track.track.cues || [], cue => ({ cue, start: cue.startTime, end: cue.endTime }));
      offset.disabled = !originalTimes.length;
      captionStatus.textContent = originalTimes.length ? 'Subtitles loaded.' : 'No subtitle cues were found.';
    });
    track.addEventListener('error', () => {
      if (captionTrack === track) captionStatus.textContent = 'This subtitle file could not be loaded.';
    });
    video.append(track);
    track.track.mode = 'showing';
  } catch {
    if (request === captionRequest) captionStatus.textContent = 'This subtitle file could not be loaded.';
  }
});

offset.addEventListener('input', () => {
  if (!offset.validity.valid || !Number.isFinite(offset.valueAsNumber)) return;
  const seconds = offset.valueAsNumber;
  for (const { cue, start, end } of originalTimes) {
    cue.startTime = Math.max(0, start + seconds);
    cue.endTime = Math.max(0, end + seconds);
  }
});
