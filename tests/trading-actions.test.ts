import test from 'node:test';
import assert from 'node:assert/strict';
import type { Firestore } from 'firebase-admin/firestore';
import {
  executeCloseTradingOrder,
  executeOpenTradingOrder,
  type ServerLiveQuote,
} from '../server/tradingActions';
import { FinancialActionError } from '../server/financialActions';

function createFakeTradingDb(seed: Record<string, Record<string, Record<string, unknown>>> = {}) {
  const tables = new Map<string, Map<string, Record<string, unknown>>>();

  for (const [col, docs] of Object.entries(seed)) {
    const map = new Map<string, Record<string, unknown>>();
    for (const [id, data] of Object.entries(docs)) {
      map.set(id, { ...data });
    }
    tables.set(col, map);
  }

  const getTable = (col: string) => {
    let t = tables.get(col);
    if (!t) {
      t = new Map();
      tables.set(col, t);
    }
    return t;
  };

  const makeDocRef = (col: string, id: string) => ({
    col,
    id,
    async get() {
      const row = getTable(col).get(id);
      return {
        exists: Boolean(row),
        id,
        data: () => (row ? { ...row } : undefined),
      };
    },
  });

  const firestore = {
    collection(col: string) {
      return {
        doc(id: string) {
          return makeDocRef(col, id);
        },
      };
    },
    async runTransaction<T>(fn: (tx: unknown) => Promise<T>): Promise<T> {
      const writes: Array<() => void> = [];
      const tx = {
        async get(ref: { get: () => Promise<unknown> }) {
          return ref.get();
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

function makeQuote(symbol: string, price: number): ServerLiveQuote {
  return {
    symbol,
    name: symbol === 'BTC-USD' ? 'Bitcoin' : symbol,
    category: 'crypto',
    price,
  };
}

test('executeOpenTradingOrder locks stake using server quote and enforces 3500 FCFA investment eligibility', async () => {
  const { firestore, getTable } = createFakeTradingDb({
    users: {
      alice: { totalInvested: 3500, displayName: 'Alice' },
      bob: { totalInvested: 0, displayName: 'Bob' },
    },
    tradingWallets: {
      alice: { availableBalance: 10000, lockedBalance: 0, totalProfitSharePaid: 0, totalRealizedPnl: 0 },
      bob: { availableBalance: 10000, lockedBalance: 0, totalProfitSharePaid: 0, totalRealizedPnl: 0 },
    },
  });

  // Ineligible user (no investment >= 3500) blocked with 403
  await assert.rejects(
    () =>
      executeOpenTradingOrder(
        firestore,
        { uid: 'bob', symbol: 'BTC-USD', direction: 'BUY', stakeFcfa: 2000 },
        async () => makeQuote('BTC-USD', 100_000)
      ),
    (err: unknown) => err instanceof FinancialActionError && err.status === 403
  );

  // Eligible user opens order with authoritative server price
  const opened = await executeOpenTradingOrder(
    firestore,
    { uid: 'alice', symbol: 'BTC-USD', direction: 'BUY', stakeFcfa: 5000, origin: 'manual' },
    async () => makeQuote('BTC-USD', 100_000)
  );
  assert.equal(opened.entryPrice, 100_000);
  assert.equal(opened.stakeFcfa, 5000);

  const wallet = getTable('tradingWallets').get('alice')!;
  assert.equal(wallet.availableBalance, 5000);
  assert.equal(wallet.lockedBalance, 5000);
  assert.equal(getTable('tradingOrders').get(opened.orderId)?.entryPrice, 100_000);
});

test('executeCloseTradingOrder settles exact 70/30 split from server exit price, writes fee ledger, and blocks double/cross-user closes', async () => {
  const { firestore, getTable } = createFakeTradingDb({
    users: {
      alice: { totalInvested: 3500, displayName: 'Alice' },
    },
    tradingWallets: {
      alice: { availableBalance: 10000, lockedBalance: 0, totalProfitSharePaid: 0, totalRealizedPnl: 0 },
    },
  });

  const opened = await executeOpenTradingOrder(
    firestore,
    { uid: 'alice', symbol: 'BTC-USD', direction: 'BUY', stakeFcfa: 10000 },
    async () => makeQuote('BTC-USD', 100)
  );

  // Cross-user close blocked with 403
  await assert.rejects(
    () =>
      executeCloseTradingOrder(
        firestore,
        { uid: 'mallory', orderId: opened.orderId },
        async () => makeQuote('BTC-USD', 120)
      ),
    (err: unknown) => err instanceof FinancialActionError && err.status === 403
  );

  // Price moves 100 -> 120 (+20% -> gross +2000, platform 600, trader net +1400)
  const closed = await executeCloseTradingOrder(
    firestore,
    { uid: 'alice', orderId: opened.orderId },
    async () => makeQuote('BTC-USD', 120)
  );
  assert.equal(closed.exitPrice, 120);
  assert.equal(closed.grossPnlFcfa, 2000);
  assert.equal(closed.platformShareFcfa, 600);
  assert.equal(closed.traderNetFcfa, 1400);

  const wallet = getTable('tradingWallets').get('alice')!;
  assert.equal(wallet.availableBalance, 11400); // 10000 stake + 1400 net profit
  assert.equal(wallet.lockedBalance, 0);
  assert.equal(wallet.totalProfitSharePaid, 600);
  assert.equal(wallet.totalRealizedPnl, 1400);
  assert.equal(getTable('tradingFeeLedger').size, 1);

  // Double close blocked with 409
  await assert.rejects(
    () =>
      executeCloseTradingOrder(
        firestore,
        { uid: 'alice', orderId: opened.orderId },
        async () => makeQuote('BTC-USD', 150)
      ),
    (err: unknown) => err instanceof FinancialActionError && err.status === 409
  );
});

test('executeCloseTradingOrder takes zero platform share on loss and caps loss at stakeFcfa', async () => {
  const { firestore, getTable } = createFakeTradingDb({
    users: {
      alice: { totalInvested: 3500, displayName: 'Alice' },
    },
    tradingWallets: {
      alice: { availableBalance: 5000, lockedBalance: 0, totalProfitSharePaid: 0, totalRealizedPnl: 0 },
    },
  });

  const opened = await executeOpenTradingOrder(
    firestore,
    { uid: 'alice', symbol: 'ETH-USD', direction: 'SELL', stakeFcfa: 5000 },
    async () => makeQuote('ETH-USD', 100)
  );

  // Extreme surge against SELL position: loss capped at -5000, wallet never negative
  const closed = await executeCloseTradingOrder(
    firestore,
    { uid: 'alice', orderId: opened.orderId },
    async () => makeQuote('ETH-USD', 900)
  );
  assert.equal(closed.grossPnlFcfa, -5000);
  assert.equal(closed.platformShareFcfa, 0);
  assert.equal(closed.traderNetFcfa, -5000);

  const wallet = getTable('tradingWallets').get('alice')!;
  assert.equal(wallet.availableBalance, 0);
  assert.equal(wallet.lockedBalance, 0);
  assert.equal(getTable('tradingFeeLedger').size, 0);
});
