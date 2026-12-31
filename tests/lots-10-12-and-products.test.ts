import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import type { Auth } from 'firebase-admin/auth';
import { RateLimiter } from '../server/rateLimiter';
import {
  BOOTSTRAP_FOUNDER_EMAIL,
  grantAdminCustomClaim,
  hasAdminPrivilege,
  isAuthIamUnavailableError,
} from '../server/adminClaims';
import { INVESTMENT_PLANS } from '../src/constants/koraData';
import {
  mergeProductCatalog,
  validateManagedProductInput,
} from '../src/services/productCatalogService';

test('RateLimiter enforces sliding window limit, resets cleanly, and prunes stale buckets', () => {
  let now = 1_000_000;
  const limiter = new RateLimiter(2, 1000, 10, () => now);

  assert.equal(limiter.allow('ip1'), true);
  assert.equal(limiter.allow('ip1'), true);
  assert.equal(limiter.allow('ip1'), false);

  now += 1001;
  assert.equal(limiter.allow('ip1'), true);

  // Fill > maxBuckets then advance past window -> stale entries pruned
  for (let i = 0; i < 12; i += 1) {
    limiter.allow(`stale_${i}`);
  }
  now += 2000;
  assert.equal(limiter.allow('fresh_key'), true);
  assert.equal(limiter.size, 1);
});

test('adminClaims grants, revokes, and recognizes Custom Claims cleanly', async () => {
  assert.equal(hasAdminPrivilege({ isAdminClaim: true }), true);
  assert.equal(
    hasAdminPrivilege({ email: BOOTSTRAP_FOUNDER_EMAIL, emailVerified: true }),
    true
  );
  assert.equal(
    hasAdminPrivilege({ email: BOOTSTRAP_FOUNDER_EMAIL, emailVerified: false }),
    false
  );
  assert.equal(hasAdminPrivilege({ email: 'other@example.com', emailVerified: true }), false);

  const claimsStore = new Map<string, Record<string, unknown>>([['u1', { tier: 'vip' }]]);
  const fakeAuth = {
    async getUser(uid: string) {
      return { uid, customClaims: claimsStore.get(uid) || {} };
    },
    async setCustomUserClaims(uid: string, claims: Record<string, unknown>) {
      claimsStore.set(uid, { ...claims });
    },
  } as unknown as Pick<Auth, 'getUser' | 'setCustomUserClaims'>;

  await grantAdminCustomClaim(fakeAuth, 'u1', true);
  assert.deepEqual(claimsStore.get('u1'), { tier: 'vip', admin: true });

  await grantAdminCustomClaim(fakeAuth, 'u1', false);
  assert.deepEqual(claimsStore.get('u1'), { tier: 'vip' });

  assert.equal(isAuthIamUnavailableError({ code: 'auth/insufficient-permission' }), true);
  assert.equal(isAuthIamUnavailableError(new Error('ordinary error')), false);
});

test('productCatalogService validates solvency caps and merges builtin/custom products', () => {
  const valid = validateManagedProductInput({
    id: 'diamant_100k',
    name: 'Diamant 100K',
    sector: 'Énergie Solaire',
    tagline: 'Rendement durable',
    amount: 100000,
    dailyGain: 1500,
    durationDays: 100,
    imageUrl: '',
    riskLabel: 'Modéré',
    audience: 'Actifs',
    active: true,
  });
  assert.equal(valid.totalReturn, 150000);
  assert.equal(valid.dailyRatePercent, 1.5);

  // Rejects unsustainable > 4x return
  assert.throws(() =>
    validateManagedProductInput({
      id: 'bad_pack',
      name: 'Trop élevé',
      sector: 'Test',
      tagline: '',
      amount: 10000,
      dailyGain: 1000,
      durationDays: 100,
      imageUrl: '',
      riskLabel: 'Haut',
      audience: 'Test',
      active: true,
    })
  );

  // Rejects loss-making <= 1x return
  assert.throws(() =>
    validateManagedProductInput({
      id: 'loss_pack',
      name: 'Perte',
      sector: 'Test',
      tagline: '',
      amount: 10000,
      dailyGain: 50,
      durationDays: 100,
      imageUrl: '',
      riskLabel: 'Bas',
      audience: 'Test',
      active: true,
    })
  );

  const merged = mergeProductCatalog(INVESTMENT_PLANS, [
    { id: 'starter', active: false },
    {
      id: 'diamant_100k',
      name: 'Diamant 100K',
      sector: 'Énergie Solaire',
      amount: 100000,
      dailyGain: 1500,
      durationDays: 100,
      active: true,
    },
  ]);
  assert.equal(merged.length, INVESTMENT_PLANS.length + 1);
  assert.equal(merged.find((p) => p.id === 'starter')?.active, false);
  assert.equal(merged.find((p) => p.id === 'diamant_100k')?.isBuiltin, false);
});

test('firestore.rules enforces core P0/P1/P2 security invariants', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const rules = fs.readFileSync(rulesPath, 'utf-8');

  // Default deny safety net
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;/);
  // Custom Claim admin support
  assert.match(rules, /request\.auth\.token\.admin == true/);
  // Server-only SasPay collections remain strictly deny-all
  assert.match(rules, /match \/saspayWebhookEvents\/\{eventHash\}\s*\{\s*allow read, write: if false;/);
  assert.match(rules, /match \/saspayPaymentStatuses\/\{referenceId\}\s*\{\s*allow read, write: if false;/);
  assert.match(rules, /match \/saspayResourceOwners\/\{resourceId\}\s*\{\s*allow read, write: if false;/);
  // Anti-self-credit guards remain intact
  assert.match(rules, /incoming\(\)\.totalDeposited == existing\(\)\.totalDeposited/);
  assert.match(rules, /numOrZero\(incoming\(\), 'depositBalance'\) <= numOrZero\(existing\(\), 'depositBalance'\)/);
  // Trading 70/30 and loss cap guards
  assert.match(rules, /incoming\(\)\.grossPnlFcfa >= -existing\(\)\.stakeFcfa/);
  assert.match(rules, /incoming\(\)\.grossPnlFcfa <= existing\(\)\.stakeFcfa \* 4/);
  // Community proofs accept Firebase Storage HTTPS URLs
  assert.match(rules, /firebasestorage\\\\\.googleapis\\\\\.com/);
  // Dynamic products solvency cap & admin-only writes
  assert.match(rules, /match \/investmentProducts\/\{productId\}/);
  assert.match(rules, /incoming\(\)\.totalReturn <= incoming\(\)\.amount \* 4/);
});
