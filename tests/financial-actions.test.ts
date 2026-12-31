import test from 'node:test';
import assert from 'node:assert/strict';
import type { Firestore } from 'firebase-admin/firestore';
import {
  executeSubscribeToPlan,
  executeSyncDailyGains,
  executeWithdrawalRequest,
  FinancialActionError,
  getPublicProductCatalog,
  isFirestoreIamUnavailableError,
} from '../server/financialActions';
import { watToUtcMs } from '../src/utils/cemacSchedule';

const DAY_MS = 24 * 60 * 60 * 1000;

function createTransactionalFakeDb(seed: Record<string, Record<string, Record<string, unknown>>> = {}) {
  const tables = new Map<string, Map<string, Record<string, unknown>>>();
  let autoId = 0;

  for (const [col, docs] of Object.entries(seed)) {
    const map = new Map<string, Record<string, unknown>>();
    for (const [id, data] of Object.entries(docs)) {
      map.set(id, { ...data });
    }
    tables.set(col, map);
  }

  const getTable = (name: string) => {
    let t = tables.get(name);
    if (!t) {
      t = new Map();
      tables.set(name, t);
    }
    return t;
  };

  const makeDocRef = (col: string, id: string) => ({
    col,
    id,
    path: `${col}/${id}`,
  });

  const makeQuery = (col: string, filters: Array<[string, string, unknown]> = [], max = Infinity) => ({
    col,
    filters,
    max,
    where(field: string, op: string, value: unknown) {
      return makeQuery(col, [...filters, [field, op, value]], max);
    },
    limit(n: number) {
      return makeQuery(col, filters, n);
    },
    async get() {
      const table = getTable(col);
      const matched = Array.from(table.entries())
        .filter(([, data]) =>
          filters.every(([f, op, val]) => (op === '==' ? data[f] === val : false))
        )
        .slice(0, max)
        .map(([id, data]) => ({
          id,
          ref: makeDocRef(col, id),
          data: () => ({ ...data }),
        }));
      return { docs: matched };
    },
  });

  const firestore = {
    collection(col: string) {
      return {
        doc(id?: string) {
          const finalId = id || `auto_${++autoId}`;
          return makeDocRef(col, finalId);
        },
        where(field: string, op: string, value: unknown) {
          return makeQuery(col, [[field, op, value]]);
        },
        limit(n: number) {
          return makeQuery(col, [], n);
        },
      };
    },
    async runTransaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
      const writes: Array<() => void> = [];
      const tx = {
        async get(target: { col: string; id?: string; filters?: Array<[string, string, unknown]>; max?: number }) {
          if (target.id !== undefined) {
            const row = getTable(target.col).get(target.id);
            return {
              exists: Boolean(row),
              id: target.id,
              ref: makeDocRef(target.col, target.id),
              data: () => (row ? { ...row } : undefined),
            };
          }
          return makeQuery(target.col, target.filters || [], target.max ?? Infinity).get();
        },
        update(ref: { col: string; id: string }, data: Record<string, unknown>) {
          writes.push(() => {
            const t = getTable(ref.col);
            t.set(ref.id, { ...(t.get(ref.id) || {}), ...data });
          });
        },
        set(ref: { col: string; id: string }, data: Record<string, unknown>) {
          writes.push(() => {
            getTable(ref.col).set(ref.id, { ...data });
          });
        },
      };
      const result = await fn(tx);
      for (const apply of writes) apply();
      return result;
    },
  } as unknown as Firestore;

  return { firestore, getTable };
}

test('getPublicProductCatalog returns all 6 official investment tiers with consistent math', () => {
  const catalog = getPublicProductCatalog();
  assert.equal(catalog.length, 6);
  const starter = catalog.find((p) => p.id === 'starter');
  assert.ok(starter);
  assert.equal(starter.amount, 3500);
  assert.equal(starter.dailyGain * starter.durationDays, starter.totalReturn);
});

test('executeSubscribeToPlan atomically creates contract, debits depositBalance only, prevents duplicate tiers, and logs referral bonus', async () => {
  const { firestore, getTable } = createTransactionalFakeDb({
    users: {
      alice: {
        uid: 'alice',
        displayName: 'Alice',
        depositBalance: 4000, // 3500 deposit + 500 welcome bonus
        withdrawBalance: 1200,
        balance: 1200,
        totalInvested: 0,
        referredByUid: 'sponsor_1',
      },
    },
  });

  const nowMs = 1_750_000_000_000;
  const res = await executeSubscribeToPlan(firestore, { uid: 'alice', planId: 'starter' }, nowMs);
  assert.equal(res.investmentId, 'alice_starter');
  assert.equal(res.amount, 3500);

  const alice = getTable('users').get('alice')!;
  assert.equal(alice.depositBalance, 500); // welcome bonus preserved
  assert.equal(alice.withdrawBalance, 1200); // withdraw wallet untouched
  assert.equal(alice.totalInvested, 3500);
  assert.equal(alice.hasActiveInvestment, true);

  assert.ok(getTable('investments').has('alice_starter'));
  assert.equal(getTable('referrals').get('sponsor_1_alice')?.bonusAmount, 50);
  assert.equal(getTable('transactions').size, 1);

  // Duplicate tier blocked with 409
  await assert.rejects(
    () => executeSubscribeToPlan(firestore, { uid: 'alice', planId: 'starter' }, nowMs),
    (err: unknown) => err instanceof FinancialActionError && err.status === 409
  );

  // Insufficient depositBalance blocked with 400 (cannot reinvest withdrawBalance)
  await assert.rejects(
    () => executeSubscribeToPlan(firestore, { uid: 'alice', planId: 'essor' }, nowMs),
    (err: unknown) => err instanceof FinancialActionError && err.status === 400 && err.code === 'insufficient_deposit'
  );
});

test('executeSyncDailyGains uses server clock, credits daily gains + referral bonuses, and unlocks tier-5 milestone once', async () => {
  const startMs = 1_750_000_000_000;
  const { firestore, getTable } = createTransactionalFakeDb({
    users: {
      bob: {
        uid: 'bob',
        displayName: 'Bob',
        withdrawBalance: 0,
        balance: 0,
        totalEarned: 0,
        totalReferralEarned: 0,
        investedReferralsCount: 4,
      },
    },
    investments: {
      bob_starter: {
        userId: 'bob',
        planId: 'starter',
        planName: 'Starter Solaire',
        amount: 3500,
        dailyGain: 50,
        durationDays: 90,
        daysCredited: 88,
        status: 'active',
        startedAt: startMs,
        lastCreditedAt: startMs,
      },
    },
    referrals: {
      bob_f1: {
        sponsorUid: 'bob',
        referredUid: 'f1',
        referredName: 'Filleul 1',
        bonusAmount: 50,
        claimed: false,
      },
    },
  });

  // 3 days elapsed -> only 2 remaining days credited (contract completes at 90/90)
  // 1 referral bonus (50) -> investedReferralsCount becomes 5 -> tier 5 milestone (+250? read dynamically) unlocked
  const res = await executeSyncDailyGains(firestore, { uid: 'bob' }, startMs + 3 * DAY_MS);
  assert.equal(res.creditedDays, 2);
  assert.equal(res.creditedGains, 100);
  assert.deepEqual(res.unlockedMilestones, [5]);
  assert.ok(res.claimedBonuses > 50);

  const bob = getTable('users').get('bob')!;
  assert.equal(bob.investedReferralsCount, 5);
  assert.equal(bob.withdrawBalance, 100 + res.claimedBonuses);
  assert.equal(getTable('investments').get('bob_starter')?.status, 'completed');
  assert.ok(getTable('referralMilestones').has('bob_tier_5'));

  // Re-running immediately credits nothing (idempotent)
  const second = await executeSyncDailyGains(firestore, { uid: 'bob' }, startMs + 3 * DAY_MS);
  assert.equal(second.creditedDays, 0);
  assert.equal(second.claimedBonuses, 0);
  assert.deepEqual(second.unlockedMilestones, []);
});

test('executeWithdrawalRequest enforces 15% fee, official holidays, and weekend queuing server-side', async () => {
  const { firestore, getTable } = createTransactionalFakeDb({
    users: {
      carol: {
        uid: 'carol',
        countryCode: 'CM',
        withdrawBalance: 5000,
        balance: 5000,
        totalWithdrawn: 0,
      },
    },
  });

  // Official Cameroon holiday (2026-05-20 Wednesday) -> rejected 400
  await assert.rejects(
    () =>
      executeWithdrawalRequest(
        firestore,
        { uid: 'carol', amount: 2000, operator: 'mtn', phoneNumber: '670000000' },
        watToUtcMs(2026, 5, 20, 10, 0)
      ),
    (err: unknown) => err instanceof FinancialActionError && err.code === 'closed_holiday'
  );

  // Saturday -> accepted & queued as pending for Monday 08h WAT
  const sat = await executeWithdrawalRequest(
    firestore,
    { uid: 'carol', amount: 2000, operator: 'mtn', phoneNumber: '670000000' },
    watToUtcMs(2026, 3, 7, 12, 0)
  );
  assert.equal(sat.feeAmount, 300);
  assert.equal(sat.amountNet, 1700);
  assert.equal(sat.payoutWindow, 'queued_monday_08h');
  assert.equal(getTable('users').get('carol')?.withdrawBalance, 3000);
  assert.equal(getTable('users').get('carol')?.totalWithdrawn, 1700);

  // Insufficient balance -> 400
  await assert.rejects(
    () =>
      executeWithdrawalRequest(
        firestore,
        { uid: 'carol', amount: 4000, operator: 'mtn', phoneNumber: '670000000' },
        watToUtcMs(2026, 3, 4, 10, 0)
      ),
    (err: unknown) => err instanceof FinancialActionError && err.code === 'insufficient_withdraw_balance'
  );
});

test('isFirestoreIamUnavailableError distinguishes IAM outages from validation errors', () => {
  assert.equal(isFirestoreIamUnavailableError({ code: 7, message: 'PERMISSION_DENIED' }), true);
  assert.equal(isFirestoreIamUnavailableError(new Error('Could not load the default credentials')), true);
  assert.equal(
    isFirestoreIamUnavailableError(new FinancialActionError(400, 'invalid_amount', 'Bad amount')),
    false
  );
});
