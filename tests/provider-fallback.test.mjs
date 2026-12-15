import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createProviderRegistry, providerSources, parseProviderEvent, fallbackIndex
} from '../public/provider-sources.js';

const tv = { type: 'tv', id: '123', episode: [2, 3] };
const agreement = providerId => ({ providerId, authorization: 'Synthetic fixture only' });
const vidlink = () => {
  const registry = createProviderRegistry([], [agreement('vidlink')]);
  const [source] = registry.providerSources(tv);
  return { registry, source };
};
const event = data => ({ type: 'PLAYER_EVENT', data: { mtmdbId: 123, mediaType: 'tv', season: 2, episode: 3, ...data } });

test('fallbackIndex walks the chain and stops at the last source', () => {
  assert.equal(fallbackIndex(0, 3), 1);
  assert.equal(fallbackIndex(1, 3), 2);
  assert.equal(fallbackIndex(2, 3), null);
  assert.equal(fallbackIndex(0, 1), null);
  assert.equal(fallbackIndex(0, 0), null);
  assert.equal(fallbackIndex(-1, 3), null);
  assert.equal(fallbackIndex(1.5, 3), null);
});

test('ready and error parse without timing data', () => {
  const { registry, source } = vidlink();
  assert.deepEqual(registry.parseProviderEvent(source, event({ event: 'ready' })),
    { status: 'ready', position: null, duration: null });
  assert.deepEqual(registry.parseProviderEvent(source, event({ event: 'error' })),
    { status: 'error', position: null, duration: null });
});

test('timed events still require timing and identity', () => {
  const { registry, source } = vidlink();
  assert.deepEqual(registry.parseProviderEvent(source, event({ event: 'play', currentTime: 12, duration: 120 })),
    { status: 'playing', position: 12, duration: 120 });
  assert.equal(registry.parseProviderEvent(source, event({ event: 'play' })), null);
  assert.equal(registry.parseProviderEvent(source, event({ event: 'play', currentTime: 5, duration: 0 })), null);
  assert.equal(registry.parseProviderEvent(source, event({ event: 'play', currentTime: 5, duration: 10, episode: 4 })), null);
  assert.equal(registry.parseProviderEvent(source, event({ event: 'play', currentTime: 5, duration: 10, mediaType: 'movie' })), null);
});

test('tmdbId is accepted when mtmdbId is absent', () => {
  const { registry, source } = vidlink();
  const payload = { type: 'PLAYER_EVENT', data: { event: 'play', currentTime: 5, duration: 10, tmdbId: 123, mediaType: 'tv', season: 2, episode: 3 } };
  assert.equal(registry.parseProviderEvent(source, payload)?.position, 5);
});

test('parseProviderEvent stays scoped to vidlink and to issued sources', () => {
  const { registry, source } = vidlink();
  assert.equal(registry.parseProviderEvent({ ...source }, event({ event: 'ready' })), null);
  assert.equal(registry.parseProviderEvent(source, { type: 'other', data: {} }), null);
});

test('xpass advertises its event channel on the source object', () => {
  const [source] = providerSources(tv).filter(entry => entry.id === 'xpass');
  assert.equal(source.events, 'xpass');
  assert.equal(providerSources(tv).find(entry => entry.id === 'vidlink').events, undefined);
});

test('the eight new iframe adapters still take no autoplay parameter', () => {
  const registry = createProviderRegistry([], ['vidsrc','vidsrc2','vidsrc-ir','superembed',
    'embedwave','2embed','2embed-skin','vidspark'].map(agreement));
  for (const source of registry.providerSources(tv)) {
    const url = registry.providerUrl(source, { startPlaying: true });
    assert.deepEqual([...url.searchParams.keys()].filter(key => /auto/i.test(key)), [], source.id);
  }
});

test('vidspark and vidlink resume; a third party does not', () => {
  const registry = createProviderRegistry([], [agreement('vidspark'), agreement('vidsrc')]);
  const [spark] = registry.providerSources(tv).filter(entry => entry.id === 'vidspark');
  const [vidsrc] = registry.providerSources(tv).filter(entry => entry.id === 'vidsrc');
  assert.equal(registry.providerUrl(spark, { resume: 23.9 }).searchParams.get('startAt'), '23');
  assert.equal(registry.providerUrl(vidsrc, { resume: 23.9 }).searchParams.get('startAt'), null);
});

test('ready and error reject conflicting supplied title identity', () => {
  const { registry, source } = vidlink();
  assert.equal(registry.parseProviderEvent(source, event({ event: 'ready', episode: 4 })), null);
  assert.equal(registry.parseProviderEvent(source, event({ event: 'error', mtmdbId: 999 })), null);
  assert.deepEqual(registry.parseProviderEvent(source, { type: 'PLAYER_EVENT', data: { event: 'ready' } }),
    { status: 'ready', position: null, duration: null });
});
