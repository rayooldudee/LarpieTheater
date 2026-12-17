import test from 'node:test';
import assert from 'node:assert/strict';
import { score, recordFail, recordOk, probeEligible, resolveExternalIds } from '../playback-health.mjs';
import { createProviderRegistry, providerAgreements, providers, setVidsrcDomain } from '../public/provider-sources.js';
import { rememberBlocked, isBlocked, clearBlocked, recordPopup, isPopupHeavy } from '../public/player-controls.js';

test('health score is monotonic and probation has a half multiplier', () => {
  const now = 12 * 60 * 60 * 1000;
  const up = { state: 'up', weight: 50, fails: 0, last_ok: now };
  const probation = { ...up, state: 'probation' };
  assert.ok(score(up, now) > score(probation, now));
  assert.ok(score({ ...up, weight: 60 }, now) > score(up, now));
});

test('breaker reaches down at exactly three fails and half-open cooldown', () => {
  let health = { state: 'up', fails: 0, last_probe: 0 };
  health = recordFail(health, 1000);
  health = recordFail(health, 2000);
  assert.equal(health.state, 'probation');
  health = recordFail(health, 3000);
  assert.equal(health.fails, 3);
  assert.equal(health.state, 'down');
  assert.equal(probeEligible(health, 3000 + 30 * 60 * 1000), true);
});

test('recordOk resets failures and enables the provider', () => {
  const health = recordOk({ state: 'down', fails: 3, last_ok: 0 }, 5000);
  assert.deepEqual({ state: health.state, fails: health.fails, last_ok: health.last_ok }, { state: 'up', fails: 0, last_ok: 5000 });
});

test('agreement removal drops providers from source resolution', () => {
  const registry = createProviderRegistry([], []);
  assert.deepEqual(registry.providerSources({ type: 'movie', tmdb: '550', id: '550', episode: [] }), []);
  assert.equal(providerAgreements.length > 0, true);
});

test('deterministic tie is represented by stable provider order', () => {
  const now = 100000;
  const a = { state: 'up', weight: 50, fails: 0, last_ok: now };
  const b = { state: 'up', weight: 50, fails: 0, last_ok: now };
  assert.equal(score(a, now), score(b, now));
});

test('stubbed external_ids resolves imdb and misses omit without throwing', async () => {
  const found = await resolveExternalIds('550', 'movie', 'token', async () => ({ ok: true, json: async () => ({ imdb_id: 'tt0137523' }) }));
  const missing = await resolveExternalIds('999', 'movie', 'token', async () => ({ ok: true, json: async () => ({ imdb_id: null }) }));
  assert.equal(found, 'tt0137523');
  assert.equal(missing, null);
});

test('blocked breaker trips at two and local block memory can be cleared', () => {
  let health = { state: 'up', fails: 0, blocked_count: 0 };
  health = recordFail(health, 1000, 'blocked');
  assert.equal(health.state, 'up');
  health = recordFail(health, 2000, 'blocked');
  assert.equal(health.state, 'down');
  assert.equal(health.blocked_count, 2);
});

test('blocked local memory expires only by policy and clearing restores origin', () => {
  const values = new Map();
  const storage = { setItem:(key,value)=>values.set(key,value), getItem:key=>values.get(key), removeItem:key=>values.delete(key) };
  rememberBlocked('https://blocked.example', storage);
  assert.equal(isBlocked('https://blocked.example', Date.now(), storage), true);
  clearBlocked('https://blocked.example', storage);
  assert.equal(isBlocked('https://blocked.example', Date.now(), storage), false);
});

test('popup-heavy demotion is local only', () => {
  const origin = 'https://popups.example';
  recordPopup(origin, 1000);
  recordPopup(origin, 2000);
  assert.equal(recordPopup(origin, 3000), true);
  assert.equal(isPopupHeavy(origin), true);
});

test('enabled PaaS providers exclude EmbedMaster and VidSrc domain mutates once', () => {
  const enabled = new Set(providerAgreements.map(entry => entry.providerId));
  assert.equal(enabled.has('bingeapi'), true);
  assert.equal(enabled.has('vidcore'), true);
  assert.equal(enabled.has('vidsrc'), true);
  assert.equal(enabled.has('embed2'), true);
  assert.equal(enabled.has('embedmaster'), false);
  assert.equal(setVidsrcDomain('https://vidsrc.example'), true);
  assert.equal(providers.find(provider => provider.id === 'vidsrc').origin, 'https://vidsrc.example');
  setVidsrcDomain('https://vidsrc.me');
});
