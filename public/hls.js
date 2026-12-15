// HLS attach for the native path. Prefers a loaded hls.js, then falls back to native
// playback (Safari only). Returns a cleanup function, or null when the browser can do
// neither — callers must treat null as "source unsupported", not as a loaded source.
export function attachHls(video, url) {
  const Hls = globalThis.Hls;
  if (Hls?.isSupported?.()) {
    const hls = new Hls({ enableWorker: true });
    hls.loadSource(url);
    hls.attachMedia(video);
    return () => hls.destroy();
  }
  if (video.canPlayType('application/vnd.apple.mpegurl')) {
    video.src = url;
    return () => {
      video.removeAttribute('src');
      video.load();
    };
  }
  return null;
}
