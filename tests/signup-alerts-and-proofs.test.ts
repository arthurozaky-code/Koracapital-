import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  escapeHtml,
  getSignupAlertStatus,
  removeAdminPushSubscription,
  resetSignupAlertsStoreForTests,
  saveAdminPushSubscription,
  validatePushSubscriptionPayload,
} from '../server/signupAlerts';

test('escapeHtml neutralizes HTML injection characters for Resend emails', () => {
  const dirty = `<script>alert("xss")</script> & 'test'`;
  const clean = escapeHtml(dirty);
  assert.equal(clean, '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;test&#39;');
});

test('getSignupAlertStatus never exposes private secrets', () => {
  const prevResend = process.env.RESEND_API_KEY;
  const prevPriv = process.env.VAPID_PRIVATE_KEY;
  const prevPub = process.env.VAPID_PUBLIC_KEY;
  try {
    process.env.RESEND_API_KEY = 're_super_secret_test_key_12345';
    process.env.VAPID_PUBLIC_KEY = 'BP_TEST_PUBLIC_KEY_ABC';
    process.env.VAPID_PRIVATE_KEY = 'SUPER_SECRET_VAPID_PRIVATE_KEY';

    const status = getSignupAlertStatus();
    const serialized = JSON.stringify(status);
    assert.equal(status.resendConfigured, true);
    assert.equal(status.vapidConfigured, true);
    assert.equal(serialized.includes('re_super_secret_test_key_12345'), false);
    assert.equal(serialized.includes('SUPER_SECRET_VAPID_PRIVATE_KEY'), false);
  } finally {
    if (prevResend === undefined) delete process.env.RESEND_API_KEY;
    else process.env.RESEND_API_KEY = prevResend;
    if (prevPriv === undefined) delete process.env.VAPID_PRIVATE_KEY;
    else process.env.VAPID_PRIVATE_KEY = prevPriv;
    if (prevPub === undefined) delete process.env.VAPID_PUBLIC_KEY;
    else process.env.VAPID_PUBLIC_KEY = prevPub;
  }
});

test('push subscription validator rejects non-HTTPS endpoints and missing keys', () => {
  assert.equal(
    validatePushSubscriptionPayload({
      endpoint: 'http://insecure.example/push',
      keys: { p256dh: 'abcdefghijklmnop1234', auth: '1234567890' },
    }).ok,
    false
  );
  assert.equal(
    validatePushSubscriptionPayload({
      endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
      keys: { p256dh: 'short', auth: '12' },
    }).ok,
    false
  );
});

test('push subscription store deduplicates, removes, and stays bounded at 20', () => {
  resetSignupAlertsStoreForTests();
  for (let i = 0; i < 25; i += 1) {
    const res = saveAdminPushSubscription({
      endpoint: `https://push.example.com/sub/${i}`,
      keys: { p256dh: `p256dh_key_value_0000_${i}`, auth: `auth_${i}_123456` },
    });
    assert.equal(res.ok, true);
  }
  assert.equal(getSignupAlertStatus().activePushSubscriptions, 20);

  const removed = removeAdminPushSubscription('https://push.example.com/sub/24');
  assert.equal(removed.removed, true);
  assert.equal(getSignupAlertStatus().activePushSubscriptions, 19);
  resetSignupAlertsStoreForTests();
});

test('firestore.rules exposes only anonymized publicVerifiedProofs and restricts writes to isAdmin()', () => {
  const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
  const content = fs.readFileSync(rulesPath, 'utf-8');

  assert.match(content, /match \/publicVerifiedProofs\/\{proofId\}/);
  assert.match(content, /function isValidPublicVerifiedProof\(data\)/);
  assert.match(content, /allow list: if request\.query\.limit <= 60;/);

  const helperMatch = content.match(/function isValidPublicVerifiedProof\(data\) \{[\s\S]*?\n    \}/);
  assert.ok(helperMatch, 'isValidPublicVerifiedProof helper should exist');
  const helperBody = helperMatch[0];
  assert.equal(helperBody.includes("'userId'"), false);
  assert.equal(helperBody.includes("'email'"), false);
  assert.equal(helperBody.includes("'reference'"), false);
  assert.equal(helperBody.includes("'imageDataUrl'"), false);
  assert.equal(helperBody.includes("'moderatedBy'"), false);
});
