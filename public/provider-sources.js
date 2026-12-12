// Playback is opt-in: catalog IDs and episode mappings are not evidence of rights.
// Re-enable only individual, documented, authorized integrations and their CSP origins.
const tmdbId = /^[1-9]\d{0,11}$/;
export function providerTitleId(item) {
  const id = String(item?.tmdb || item?.id || '');
  return tmdbId.test(id) ? id : null;
}
export const embedOrigins = Object.freeze([]);
export function providerAudioModes() { return []; }
export function providerSources() { return []; }
export function providerUrl() { throw new Error('No authorized third-party embed is configured.'); }
export function parseProviderEvent() { return null; }
