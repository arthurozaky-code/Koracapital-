import test from 'node:test';
import assert from 'node:assert/strict';
import type { Firestore } from 'firebase-admin/firestore';
import { SasPayPersistenceStore, type StoredWebhookEvent } from '../server/saspayStore';

function createFakeFirestore() {
  const tables = new Map<string, Map<string, Record<string, unknown>>>();

  const getTable = (name: string) => {
    let table = tables.get(name);
    if (!table) {
      table = new Map();
      tables.set(name, table);
    }
    return table;
  };

  const firestore = {
    collection(name: string) {
      const table = getTable(name);
      return {
        doc(id: string) {
          return {
            async create(data: Record<string, unknown>) {
              if (table.has(id)) {
                const err = new Error('ALREADY_EXISTS: Document already exists');
                (err as { code?: number }).code = 6;
                throw err;
              }
              table.set(id, { ...data });
            },
            async set(data: Record<string, unknown>, opts?: { merge?: boolean }) {
              if (opts?.merge && table.has(id)) {
                table.set(id, { ...table.get(id), ...data });
              } else {
                table.set(id, { ...data });
              }
            },
            async get() {
              const row = table.get(id);
              return {
                exists: Boolean(row),
                id,
                data: () => (row ? { ...row } : undefined),
              };
            },
          };
        },
        orderBy(field: string, direction: 'asc' | 'desc' = 'asc') {
          return {
            limit(n: number) {
              return {
                async get() {
                  const docs = Array.from(table.entries())
                    .map(([id, data]) => ({ id, data: () => ({ ...data }) }))
                    .sort((a, b) => {
                      const av = Number(a.data()[field] ?? 0);
                      const bv = Number(b.data()[field] ?? 0);
                      return direction === 'desc' ? bv - av : av - bv;
                    })
                    .slice(0, n);
                  return { docs };
                },
              };
            },
          };
        },
      };
    },
  } as unknown as Firestore;

  return { firestore, tables };
}

function makeEvent(eventHash: string, receivedAtMs: number, referenceId = 'pay_12345'): StoredWebhookEvent {
  return {
    eventId: eventHash.slice(0, 24),
    event: 'transaction.success',
    receivedAt: new Date(receivedAtMs).toISOString(),
    receivedAtMs,
    timestamp: String(Math.floor(receivedAtMs / 1000)),
    referenceId,
    status: 'SUCCESS',
    currency: 'XAF',
    amount: '5000.00',
  };
}

test('SasPayPersistenceStore deduplicates webhooks across simulated server restarts', async () => {
  const { firestore } = createFakeFirestore();
  const hash = 'a'.repeat(64);
  const storeA = new SasPayPersistenceStore(firestore);

  const first = await storeA.recordWebhookEvent(hash, makeEvent(hash, 1_750_000_000_000));
  assert.deepEqual(first, { duplicate: false, persisted: true });

  // New instance simulates process restart or horizontal replica
  const storeB = new SasPayPersistenceStore(firestore);
  const replay = await storeB.recordWebhookEvent(hash, makeEvent(hash, 1_750_000_001_000));
  assert.deepEqual(replay, { duplicate: true, persisted: true });

  const recent = await storeB.listRecentWebhookEvents(10);
  assert.equal(recent.length, 1);
  assert.equal(recent[0].referenceId, 'pay_12345');
  assert.equal(storeB.getStatus().persistenceMode, 'firestore');
});

test('SasPayPersistenceStore persists verified payment status and prevents ownership overwrite', async () => {
  const { firestore } = createFakeFirestore();
  const storeA = new SasPayPersistenceStore(firestore);

  await storeA.setVerifiedPaymentStatus('pay_98765', {
    status: 'SUCCESS',
    amount: '10000.00',
    charged: '10200.00',
    netAmount: '10000.00',
    currency: 'XAF',
    feeChargeMode: 'ADD_ON',
    updatedAt: 1_750_000_000_000,
    lastEventHash: 'b'.repeat(64),
  });
  assert.equal(await storeA.bindResourceOwner('pay_98765', 'uid_alice', 'payment'), true);

  // Restarted instance enforces original owner and retains confirmed webhook status
  const storeB = new SasPayPersistenceStore(firestore);
  const status = await storeB.getVerifiedPaymentStatus('pay_98765');
  assert.equal(status?.status, 'SUCCESS');
  assert.equal(status?.amount, '10000.00');

  assert.equal(await storeB.getResourceOwner('pay_98765'), 'uid_alice');
  assert.equal(await storeB.bindResourceOwner('pay_98765', 'uid_mallory', 'payment'), false);
  assert.equal(await storeB.getResourceOwner('pay_98765'), 'uid_alice');
});

test('SasPayPersistenceStore degrades gracefully to memory_fallback on Firestore PERMISSION_DENIED', async () => {
  const deniedDb = {
    collection() {
      return {
        doc() {
          return {
            async create() {
              const err = new Error('7 PERMISSION_DENIED: Missing roles/datastore.user');
              (err as { code?: number }).code = 7;
              throw err;
            },
            async get() {
              const err = new Error('7 PERMISSION_DENIED: Missing roles/datastore.user');
              (err as { code?: number }).code = 7;
              throw err;
            },
            async set() {
              const err = new Error('7 PERMISSION_DENIED: Missing roles/datastore.user');
              (err as { code?: number }).code = 7;
              throw err;
            },
          };
        },
        orderBy() {
          return {
            limit() {
              return {
                async get() {
                  const err = new Error('7 PERMISSION_DENIED: Missing roles/datastore.user');
                  (err as { code?: number }).code = 7;
                  throw err;
                },
              };
            },
          };
        },
      };
    },
  } as unknown as Firestore;

  const store = new SasPayPersistenceStore(deniedDb);
  const hash = 'c'.repeat(64);
  const first = await store.recordWebhookEvent(hash, makeEvent(hash, 1_750_000_000_000));
  assert.deepEqual(first, { duplicate: false, persisted: false });
  assert.equal(store.getStatus().persistenceMode, 'memory_fallback');

  const replay = await store.recordWebhookEvent(hash, makeEvent(hash, 1_750_000_001_000));
  assert.deepEqual(replay, { duplicate: true, persisted: false });
  assert.equal((await store.listRecentWebhookEvents(5)).length, 1);
});
