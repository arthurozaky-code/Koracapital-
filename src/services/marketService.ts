import { MarketCandle, MarketQuote } from '../types/kora';
import { apiUrl } from '../utils/apiUrl';

export interface MarketQuotesResponse {
  quotes: MarketQuote[];
  fetchedAt: number;
  source: string;
}

export type MarketRangeKey = '15m' | '1d' | '5d' | '1mo' | '6mo' | '1y';

export interface MarketCandlesResponse {
  symbol: string;
  name: string;
  category: string;
  currency: string;
  range: string;
  interval: string;
  price: number;
  previousClose: number;
  change: number;
  changePercent: number;
  candles: MarketCandle[];
  fetchedAt: number;
  source: string;
  fallbackUsed?: boolean;
  fallbackReason?: string;
  sessionDate?: string;
  isStale?: boolean;
}

export async function fetchMarketQuotes(): Promise<MarketQuotesResponse> {
  const res = await fetch(apiUrl('/api/market/quotes'), {
    headers: { Accept: 'application/json' },
  });
  const data = (await res.json()) as MarketQuotesResponse & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Flux boursier momentanément indisponible.');
  }
  return data;
}

export async function fetchMarketCandles(
  symbol: string,
  range: MarketRangeKey
): Promise<MarketCandlesResponse> {
  const params = new URLSearchParams({ symbol, range });
  const res = await fetch(apiUrl(`/api/market/candles?${params.toString()}`), {
    headers: { Accept: 'application/json' },
  });
  const data = (await res.json()) as MarketCandlesResponse & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Historique boursier momentanément indisponible.');
  }
  return data;
}
