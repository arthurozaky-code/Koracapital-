import test from 'node:test';
import assert from 'node:assert/strict';
import {
  TRADING_PROFIT_SHARE_PLATFORM_RATE,
  TRADING_PROFIT_SHARE_TRADER_RATE,
  TRADING_WITHDRAWAL_FEE_RATE,
} from '../src/constants/koraData';
import {
  calculateUnrealizedOrderPnl,
  computeBollinger,
  computeEMA,
  computeRSI,
  computeSentiment,
  computeSMA,
} from '../src/utils/tradingMath';
import {
  formatCountdownFr,
  getEmployeeShiftStatus,
  getHolidayForWatDate,
  getWatDateParts,
  getWithdrawalWindowStatus,
  maskEmail,
  maskPhoneNumber,
  watToUtcMs,
} from '../src/utils/cemacSchedule';

// ============================================================================
// TRADING 70/30 PROFIT SPLIT & RISK CAPS
// ============================================================================

test('trading profit split constants sum strictly to 100% (70/30)', () => {
  assert.equal(TRADING_PROFIT_SHARE_TRADER_RATE, 0.7);
  assert.equal(TRADING_PROFIT_SHARE_PLATFORM_RATE, 0.3);
  assert.ok(Math.abs(TRADING_PROFIT_SHARE_TRADER_RATE + TRADING_PROFIT_SHARE_PLATFORM_RATE - 1) < 1e-12);
  assert.equal(TRADING_WITHDRAWAL_FEE_RATE, 0.15);
});

test('calculateUnrealizedOrderPnl applies 70/30 split on positive BUY and SELL gains', () => {
  const buyGain = calculateUnrealizedOrderPnl(
    { direction: 'BUY', stakeFcfa: 10000, entryPrice: 100 },
    120
  );
  assert.equal(buyGain.grossPnlFcfa, 2000);
  assert.equal(buyGain.platformShareFcfa, 600);
  assert.equal(buyGain.traderNetFcfa, 1400);
  assert.ok(Math.abs(buyGain.returnPct - 20) < 1e-9);

  const sellGain = calculateUnrealizedOrderPnl(
    { direction: 'SELL', stakeFcfa: 10000, entryPrice: 200 },
    150
  );
  assert.equal(sellGain.grossPnlFcfa, 2500);
  assert.equal(sellGain.platformShareFcfa, 750);
  assert.equal(sellGain.traderNetFcfa, 1750);
  assert.ok(Math.abs(sellGain.returnPct - 25) < 1e-9);
});

test('calculateUnrealizedOrderPnl takes zero platform fee on losses and caps extremes safely', () => {
  // Moderate loss: platform share MUST be 0
  const loss = calculateUnrealizedOrderPnl(
    { direction: 'BUY', stakeFcfa: 10000, entryPrice: 100 },
    85
  );
  assert.equal(loss.grossPnlFcfa, -1500);
  assert.equal(loss.platformShareFcfa, 0);
  assert.equal(loss.traderNetFcfa, -1500);

  // Extreme SELL surge loss capped at -stakeFcfa (never negative wallet)
  const cappedLoss = calculateUnrealizedOrderPnl(
    { direction: 'SELL', stakeFcfa: 5000, entryPrice: 100 },
    1000
  );
  assert.equal(cappedLoss.grossPnlFcfa, -5000);
  assert.equal(cappedLoss.platformShareFcfa, 0);
  assert.equal(cappedLoss.traderNetFcfa, -5000);

  // Extreme gain capped at +4x stakeFcfa with 70/30 applied on capped gain
  const cappedGain = calculateUnrealizedOrderPnl(
    { direction: 'BUY', stakeFcfa: 5000, entryPrice: 100 },
    1000
  );
  assert.equal(cappedGain.grossPnlFcfa, 20000);
  assert.equal(cappedGain.platformShareFcfa, 6000);
  assert.equal(cappedGain.traderNetFcfa, 14000);

  // Invalid prices return zeroed outcome
  const invalid = calculateUnrealizedOrderPnl(
    { direction: 'BUY', stakeFcfa: 5000, entryPrice: 100 },
    Number.NaN
  );
  assert.deepEqual(invalid, {
    grossPnlFcfa: 0,
    platformShareFcfa: 0,
    traderNetFcfa: 0,
    returnPct: 0,
  });
});

test('pure trading indicators compute expected SMA, EMA, Bollinger, RSI and sentiment', () => {
  const sma = computeSMA([10, 20, 30, 40], 2);
  assert.deepEqual(sma, [null, 15, 25, 35]);

  const ema = computeEMA([10, 10, 10, 10], 3);
  assert.equal(ema[0], null);
  assert.equal(ema[1], null);
  assert.equal(ema[2], 10);
  assert.equal(ema[3], 10);

  const bands = computeBollinger([50, 50, 50], 3, 2);
  assert.deepEqual(bands[2], { upper: 50, middle: 50, lower: 50 });

  const risingRsi = computeRSI([1, 2, 3, 4, 5, 6], 3);
  assert.equal(risingRsi[3], 100);

  const bullSentiment = computeSentiment([
    { time: 1, open: 100, high: 110, low: 99, close: 108, volume: 100 },
    { time: 2, open: 108, high: 115, low: 107, close: 112, volume: 100 },
  ]);
  assert.equal(bullSentiment.bullishPct, 100);
  assert.equal(bullSentiment.bearishPct, 0);
  assert.equal(bullSentiment.label, 'Pression acheteuse');
});

// ============================================================================
// WAT (UTC+1) WITHDRAWAL WINDOWS, HOLIDAYS & EMPLOYEE SHIFT HOURS
// ============================================================================

test('WAT conversion accurately round-trips UTC+1 calendar times', () => {
  // 2026-03-04 is a Wednesday
  const ms = watToUtcMs(2026, 3, 4, 8, 30);
  const parts = getWatDateParts(ms);
  assert.equal(parts.dateKey, '2026-03-04');
  assert.equal(parts.hour, 8);
  assert.equal(parts.minute, 30);
  assert.equal(parts.weekday, 3); // Wednesday
  assert.equal(parts.timeFormatted, '08:30');
});

test('withdrawal window opens strictly Mon-Fri 08:00-18:59 WAT and queues outside hours/weekends', () => {
  // Wednesday 2026-03-04 08:00 WAT -> OPEN
  const openStart = getWithdrawalWindowStatus(watToUtcMs(2026, 3, 4, 8, 0), 'CM');
  assert.equal(openStart.mode, 'open');
  assert.equal(openStart.canSubmitRequest, true);
  assert.equal(openStart.canProcessImmediately, true);

  // Wednesday 2026-03-04 07:59 WAT -> queued_after_hours
  const beforeOpen = getWithdrawalWindowStatus(watToUtcMs(2026, 3, 4, 7, 59), 'CM');
  assert.equal(beforeOpen.mode, 'queued_after_hours');
  assert.equal(beforeOpen.canSubmitRequest, true);
  assert.equal(beforeOpen.canProcessImmediately, false);
  assert.equal(beforeOpen.nextOpeningUtcMs, watToUtcMs(2026, 3, 4, 8, 0));

  // Wednesday 2026-03-04 19:00 WAT -> queued_after_hours, next opening Thursday 08:00 WAT
  const afterClose = getWithdrawalWindowStatus(watToUtcMs(2026, 3, 4, 19, 0), 'CM');
  assert.equal(afterClose.mode, 'queued_after_hours');
  assert.equal(afterClose.nextOpeningUtcMs, watToUtcMs(2026, 3, 5, 8, 0));

  // Saturday 2026-03-07 12:00 WAT -> queued_weekend, next opening Monday 2026-03-09 08:00 WAT
  const saturday = getWithdrawalWindowStatus(watToUtcMs(2026, 3, 7, 12, 0), 'CM');
  assert.equal(saturday.mode, 'queued_weekend');
  assert.equal(saturday.canSubmitRequest, true);
  assert.equal(saturday.canProcessImmediately, false);
  assert.equal(saturday.nextOpeningUtcMs, watToUtcMs(2026, 3, 9, 8, 0));
});

test('official, country-specific, movable Easter and custom holidays close withdrawals strictly', () => {
  // May 20 is Cameroon National Day (CM closed, GA open on weekday 2026-05-20 = Wednesday)
  const cmNational = getWithdrawalWindowStatus(watToUtcMs(2026, 5, 20, 10, 0), 'CM');
  const gaNormal = getWithdrawalWindowStatus(watToUtcMs(2026, 5, 20, 10, 0), 'GA');
  assert.equal(cmNational.mode, 'closed_holiday');
  assert.equal(cmNational.canSubmitRequest, false);
  assert.equal(cmNational.nextOpeningUtcMs, watToUtcMs(2026, 5, 21, 8, 0));
  assert.equal(gaNormal.mode, 'open');

  // Movable Easter 2026: Easter Sunday = 2026-04-05 -> Easter Monday = 2026-04-06
  assert.equal(getHolidayForWatDate(2026, 4, 6, 'CM')?.name, 'Lundi de Pâques');
  assert.equal(getHolidayForWatDate(2026, 4, 3, 'CM')?.name, 'Vendredi Saint');
  assert.equal(getHolidayForWatDate(2026, 4, 3, 'GA'), null);

  // Admin custom holiday overrides normal business day
  const custom = getWithdrawalWindowStatus(watToUtcMs(2026, 3, 4, 11, 0), 'CM', [
    {
      id: 'h1',
      dateKey: '2026-03-04',
      name: 'Fermeture exceptionnelle',
      countryCode: 'ALL',
      recurring: false,
      createdBy: 'admin_test',
      createdAtMs: 0,
    },
  ]);
  assert.equal(custom.mode, 'closed_holiday');
  assert.equal(custom.canSubmitRequest, false);
  assert.equal(custom.holiday?.name, 'Fermeture exceptionnelle');
});

test('employee shift window (07:00-19:00 WAT) and privacy masking helpers behave accurately', () => {
  assert.equal(getEmployeeShiftStatus(watToUtcMs(2026, 3, 4, 7, 0), 'CM').mode, 'on_duty');
  assert.equal(getEmployeeShiftStatus(watToUtcMs(2026, 3, 4, 6, 59), 'CM').mode, 'off_hours');
  assert.equal(getEmployeeShiftStatus(watToUtcMs(2026, 3, 7, 10, 0), 'CM').mode, 'weekend_rest');
  assert.equal(getEmployeeShiftStatus(watToUtcMs(2026, 5, 1, 10, 0), 'CM').mode, 'holiday_rest');

  const base = watToUtcMs(2026, 3, 4, 8, 0);
  assert.equal(formatCountdownFr(base + (26 * 3600 + 5 * 60) * 1000, base), '1j 2h 05min');
  assert.equal(formatCountdownFr(base + (3 * 3600 + 7 * 60) * 1000, base), '3h 07min');

  assert.equal(maskEmail('client@example.com'), 'cl****@example.com');
  assert.equal(maskEmail('a@b.cm'), '***');
  assert.equal(maskPhoneNumber('+237670000099'), '+237 •••• 99');
  assert.equal(maskPhoneNumber('123'), '***');
});
