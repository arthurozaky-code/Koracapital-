import assert from 'node:assert/strict';
import { test } from 'node:test';
import { apiUrl, publicAssetUrl } from '../src/utils/apiUrl';
import { normalizeAndroidCertificateFingerprint } from '../src/utils/androidAssetLinks';

test('apiUrl keeps same-origin API paths when no API host is configured', () => {
  assert.equal(apiUrl('/api/market/quotes', ''), '/api/market/quotes');
});

test('apiUrl targets the configured backend and removes a trailing slash', () => {
  assert.equal(
    apiUrl('/api/market/quotes', 'https://coracapitale.ai.studio/'),
    'https://coracapitale.ai.studio/api/market/quotes'
  );
});

test('apiUrl rejects paths outside the API namespace', () => {
  assert.throws(() => apiUrl('/admin', ''), TypeError);
});

test('publicAssetUrl keeps assets inside the configured Pages base path', () => {
  assert.equal(publicAssetUrl('/pwa-192x192.png', '/Koracapital-/'), '/Koracapital-/pwa-192x192.png');
});

test('normalizeAndroidCertificateFingerprint accepts raw and colon-separated SHA-256 values', () => {
  const raw = 'aa'.repeat(32);
  assert.equal(
    normalizeAndroidCertificateFingerprint(raw),
    'AA:AA:AA:AA:AA:AA:AA:AA:AA:AA:AA:AA:AA:AA:AA:AA:AA:AA:AA:AA:AA:AA:AA:AA:AA:AA:AA:AA:AA:AA:AA:AA'
  );
  assert.equal(normalizeAndroidCertificateFingerprint('A'.repeat(63)), null);
});
