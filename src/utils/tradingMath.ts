import { TRADING_PROFIT_SHARE_PLATFORM_RATE } from '../constants/koraData';
import type { MarketCandle, TradingOrder } from '../types/kora';

// ============================================================================
// PURE TECHNICAL INDICATORS (SIDE-EFFECT FREE FOR UI CHARTS & NODE TESTS)
// ============================================================================

export function computeSMA(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = [];
  for (let i = 0; i < values.length; i++) {
    if (i + 1 < period) {
      out.push(null);
      continue;
    }
    let sum = 0;
    for (let j = i + 1 - period; j <= i; j++) sum += values[j];
    out.push(sum / period);
  }
  return out;
}

export function computeEMA(values: number[], period: number): Array<number | null> {
  const out: Array<number | null> = [];
  if (values.length === 0) return out;
  const k = 2 / (period + 1);
  let ema = values[0];
  for (let i = 0; i < values.length; i++) {
    if (i === 0) {
      ema = values[i];
    } else {
      ema = values[i] * k + ema * (1 - k);
    }
    out.push(i + 1 < period ? null : ema);
  }
  return out;
}

export interface BollingerPoint {
  upper: number | null;
  middle: number | null;
  lower: number | null;
}

export function computeBollinger(
  values: number[],
  period = 20,
  stdDevMult = 2
): BollingerPoint[] {
  const sma = computeSMA(values, period);
  return values.map((_, i) => {
    const mid = sma[i];
    if (mid === null) return { upper: null, middle: null, lower: null };
    let variance = 0;
    for (let j = i + 1 - period; j <= i; j++) {
      const diff = values[j] - mid;
      variance += diff * diff;
    }
    const std = Math.sqrt(variance / period);
    return {
      upper: mid + stdDevMult * std,
      middle: mid,
      lower: mid - stdDevMult * std,
    };
  });
}

export function computeRSI(values: number[], period = 14): Array<number | null> {
  const out: Array<number | null> = values.map(() => null);
  if (values.length <= period) return out;

  let gainSum = 0;
  let lossSum = 0;
  for (let i = 1; i <= period; i++) {
    const diff = values[i] - values[i - 1];
    if (diff >= 0) gainSum += diff;
    else lossSum -= diff;
  }

  let avgGain = gainSum / period;
  let avgLoss = lossSum / period;
  out[period] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);

  for (let i = period + 1; i < values.length; i++) {
    const diff = values[i] - values[i - 1];
    const gain = diff > 0 ? diff : 0;
    const loss = diff < 0 ? -diff : 0;
    avgGain = (avgGain * (period - 1) + gain) / period;
    avgLoss = (avgLoss * (period - 1) + loss) / period;
    out[i] = avgLoss === 0 ? 100 : 100 - 100 / (1 + avgGain / avgLoss);
  }
  return out;
}

export interface MarketSentiment {
  bullishPct: number;
  bearishPct: number;
  label: string;
}

export function computeSentiment(candles: MarketCandle[]): MarketSentiment {
  const recent = candles.slice(-24);
  if (recent.length === 0) {
    return { bullishPct: 50, bearishPct: 50, label: 'Neutre' };
  }
  let bullVol = 0;
  let bearVol = 0;
  for (const c of recent) {
    const weight = c.volume > 0 ? c.volume : Math.max(Math.abs(c.close - c.open), 1);
    if (c.close >= c.open) bullVol += weight;
    else bearVol += weight;
  }
  const total = bullVol + bearVol;
  const bullishPct = total > 0 ? Math.round((bullVol / total) * 100) : 50;
  const bearishPct = 100 - bullishPct;
  const label =
    bullishPct >= 62
      ? 'Pression acheteuse'
      : bullishPct <= 38
      ? 'Pression vendeuse'
      : 'Marché équilibré';
  return { bullishPct, bearishPct, label };
}

// ============================================================================
// P&L CALCULATION HELPERS (70% TRADER / 30% PLATFORM ON GAINS ONLY)
// ============================================================================

export function calculateUnrealizedOrderPnl(
  order: Pick<TradingOrder, 'direction' | 'stakeFcfa' | 'entryPrice'>,
  currentPrice: number
): {
  grossPnlFcfa: number;
  platformShareFcfa: number;
  traderNetFcfa: number;
  returnPct: number;
} {
  if (!Number.isFinite(currentPrice) || currentPrice <= 0 || order.entryPrice <= 0) {
    return { grossPnlFcfa: 0, platformShareFcfa: 0, traderNetFcfa: 0, returnPct: 0 };
  }
  const rawPct =
    order.direction === 'BUY'
      ? (currentPrice - order.entryPrice) / order.entryPrice
      : (order.entryPrice - currentPrice) / order.entryPrice;

  // Strictly cap loss at -stakeFcfa (never negative wallet) and gain at +4x stakeFcfa
  const rawGross = Math.round(order.stakeFcfa * rawPct);
  const grossPnlFcfa = Math.max(-order.stakeFcfa, Math.min(order.stakeFcfa * 4, rawGross));
  const platformShareFcfa =
    grossPnlFcfa > 0
      ? Math.round(grossPnlFcfa * TRADING_PROFIT_SHARE_PLATFORM_RATE)
      : 0;
  const traderNetFcfa = grossPnlFcfa - platformShareFcfa;

  return {
    grossPnlFcfa,
    platformShareFcfa,
    traderNetFcfa,
    returnPct: rawPct * 100,
  };
}
