import test from 'node:test';
import assert from 'node:assert/strict';
import {
  generateMemberId,
  generateReference,
  generateReferralCode,
  getCountryByCode,
  getDepositBalance,
  getWithdrawBalance,
  INVESTMENT_PLANS,
  MIN_DEPOSIT_FCFA,
  MIN_WITHDRAWAL_FCFA,
  WELCOME_BONUS_FCFA,
  WITHDRAWAL_FEE_RATE,
} from '../src/constants/koraData';
import {
  buildTransactionsCsv,
  reconcileWalletFromTransactions,
  sanitizeCsvCell,
} from '../src/services/ledgerReconciliation';
import { secureRandomInt, secureUuid } from '../src/utils/cryptoRandom';
import type { FinancialTransaction, InvestmentContract, UserProfile } from '../src/types/kora';

function makeBaseProfile(overrides: Partial<UserProfile> = {}): UserProfile {
  return {
    uid: 'user_test_01',
    displayName: 'Test Membre',
    email: 'test@example.com',
    countryCode: 'CM',
    phoneNumber: '670000000',
    preferredOperator: 'mtn',
    referralCode: 'KORA-TEST01',
    balance: 0,
    depositBalance: 0,
    withdrawBalance: 0,
    totalDeposited: 0,
    totalInvested: 0,
    totalEarned: 0,
    totalReferralEarned: 0,
    totalWithdrawn: 0,
    totalStaffEarned: 0,
    investedReferralsCount: 0,
    isAmbassador: false,
    hasActiveInvestment: false,
    createdAt: 0,
    updatedAt: 0,
    ...overrides,
  };
}

test('investment plans obey exact 90/100-day yield schedules', () => {
  assert.equal(INVESTMENT_PLANS.length, 6);

  const starter = INVESTMENT_PLANS.find((p) => p.id === 'starter');
  assert.ok(starter);
  assert.equal(starter.amount, 3500);
  assert.equal(starter.dailyGain, 50);
  assert.equal(starter.durationDays, 90);
  assert.equal(starter.totalReturn, 4500);

  for (const plan of INVESTMENT_PLANS) {
    assert.equal(
      plan.dailyGain * plan.durationDays,
      plan.totalReturn,
      `totalReturn mismatch for ${plan.id}`
    );
    if (plan.id !== 'starter') {
      assert.equal(plan.durationDays, 100, `expected 100 days for ${plan.id}`);
    }
    const computedRate = (plan.dailyGain / plan.amount) * 100;
    assert.ok(
      Math.abs(computedRate - plan.dailyRatePercent) <= 0.02,
      `dailyRatePercent drift for ${plan.id}: ${computedRate} vs ${plan.dailyRatePercent}`
    );
  }
});

test('financial constants keep strict fee, minimum, and welcome bonus invariants', () => {
  assert.equal(MIN_DEPOSIT_FCFA, 3500);
  assert.equal(WELCOME_BONUS_FCFA, 500);
  assert.equal(MIN_WITHDRAWAL_FCFA, 2000);
  assert.equal(WITHDRAWAL_FEE_RATE, 0.15);

  // Example withdrawal fee check: 2 000 FCFA gross -> 300 fee -> 1 700 net
  const gross = MIN_WITHDRAWAL_FCFA;
  const fee = Math.round(gross * WITHDRAWAL_FEE_RATE);
  assert.equal(fee, 300);
  assert.equal(gross - fee, 1700);
});

test('dual-wallet balance getters stay strictly separated and clamp invalid values', () => {
  assert.equal(getDepositBalance({ depositBalance: 8000 }), 8000);
  assert.equal(getDepositBalance({ depositBalance: -500 }), 0);
  assert.equal(getDepositBalance({ depositBalance: Number.NaN }), 0);

  assert.equal(getWithdrawBalance({ withdrawBalance: 4500, balance: 999 }), 4500);
  assert.equal(getWithdrawBalance({ balance: 1200 }), 1200);
  assert.equal(getWithdrawBalance({ withdrawBalance: -10, balance: 2000 }), 0);
});

test('ledger reconciliation reports zero drift on consistent dual-wallet transactions', () => {
  const profile = makeBaseProfile({
    depositBalance: 500, // welcome bonus kept in deposit wallet
    withdrawBalance: 1000, // 2000 gain - 1000 withdrawal gross
    balance: 1000,
    totalDeposited: 4000,
    totalInvested: 3500,
    totalEarned: 2000,
    totalWithdrawn: 1000,
  });

  const txs: FinancialTransaction[] = [
    {
      id: 'tx1',
      userId: profile.uid,
      type: 'deposit',
      amountGross: 4000,
      feeAmount: 0,
      amountNet: 4000,
      reference: 'DEP-1',
      status: 'completed',
      description: 'Dépôt initial + bonus verrouillé',
      createdAtMs: 1000,
    },
    {
      id: 'tx2',
      userId: profile.uid,
      type: 'investment',
      amountGross: 3500,
      feeAmount: 0,
      amountNet: 3500,
      reference: 'INV-1',
      status: 'completed',
      description: 'Starter Solaire',
      createdAtMs: 2000,
    },
    {
      id: 'tx3',
      userId: profile.uid,
      type: 'daily_gain',
      amountGross: 2000,
      feeAmount: 0,
      amountNet: 2000,
      reference: 'GAIN-1',
      status: 'completed',
      description: 'Gains cumulés',
      createdAtMs: 3000,
    },
    {
      id: 'tx4',
      userId: profile.uid,
      type: 'withdrawal',
      amountGross: 1000,
      feeAmount: 150,
      amountNet: 850,
      reference: 'WDR-1',
      status: 'completed',
      description: 'Retrait partiel',
      createdAtMs: 4000,
    },
  ];

  const contracts: InvestmentContract[] = [
    {
      id: 'c1',
      userId: profile.uid,
      planId: 'starter',
      planName: 'Starter Solaire',
      sector: 'Énergie Solaire',
      amount: 3500,
      dailyGain: 50,
      durationDays: 90,
      daysCredited: 40,
      totalReturnExpected: 4500,
      status: 'active',
      startedAtMs: 2000,
      lastCreditedAtMs: 3000,
      nextCreditAtMs: 5000,
    },
  ];

  const reconciled = reconcileWalletFromTransactions(profile, txs, contracts);
  assert.equal(reconciled.isLedgerConsistent, true);
  assert.equal(reconciled.ledgerDrift, 0);
  assert.equal(reconciled.confirmedDepositBalance, 500);
  assert.equal(reconciled.confirmedWithdrawBalance, 1000);
  assert.equal(reconciled.confirmedWithdrawalFees, 150);
});

test('CSV export neutralizes spreadsheet formula injection', () => {
  assert.equal(sanitizeCsvCell('=SUM(A1:A2)'), `"'=SUM(A1:A2)"`);
  assert.equal(sanitizeCsvCell('+cmd|calc'), `"'+cmd|calc"`);
  assert.equal(sanitizeCsvCell('plain "text"'), `"plain ""text"""`);

  const csv = buildTransactionsCsv([
    {
      id: 't1',
      userId: 'u1',
      type: 'deposit',
      amountGross: 3500,
      feeAmount: 0,
      amountNet: 3500,
      reference: '=EVIL',
      status: 'completed',
      description: 'test\nline',
      createdAtMs: Date.UTC(2026, 0, 1),
    },
  ]);
  assert.match(csv, /"'=EVIL"/);
  assert.doesNotMatch(csv, /test\nline/);
});

test('country lookup supports CEMAC and international fallback safely', () => {
  const cm = getCountryByCode('CM');
  assert.equal(cm.dialCode, '+237');
  assert.equal(cm.code, 'CM');

  const fr = getCountryByCode('FR');
  assert.equal(fr.dialCode, '+33');
  assert.equal(fr.code, 'FR');

  const unknown = getCountryByCode('ZZ');
  assert.equal(unknown.dialCode, '+');
});

test('cryptographic ID, referral code, and UUID generators produce valid unique formats', () => {
  const memberId = generateMemberId('abcdef123456');
  assert.match(memberId, /^KC-M-[A-Z0-9]{8}$/);

  const refCode = generateReferralCode('abcdef123456');
  assert.match(refCode, /^KORA-[A-Z0-9]{11}$/);

  const ref = generateReference('WDR');
  assert.match(ref, /^WDR-[A-Z0-9]+-[A-Z0-9]{6}$/);

  const uuids = new Set(Array.from({ length: 20 }, () => secureUuid()));
  assert.equal(uuids.size, 20);

  for (let i = 0; i < 30; i += 1) {
    const n = secureRandomInt(1000, 9999);
    assert.ok(n >= 1000 && n <= 9999);
  }
});
