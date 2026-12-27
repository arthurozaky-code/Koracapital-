import { MarketCandle, MarketQuote } from '../types/kora';

export interface MarketQuotesResponse {
  quotes: MarketQuote[];
  fetchedAt: number;
  source: string;
}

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
}

export async function fetchMarketQuotes(): Promise<MarketQuotesResponse> {
  const res = await fetch('/api/market/quotes', {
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
  range: '1d' | '5d' | '1mo' | '6mo' | '1y'
): Promise<MarketCandlesResponse> {
  const params = new URLSearchParams({ symbol, range });
  const res = await fetch(`/api/market/candles?${params.toString()}`, {
    headers: { Accept: 'application/json' },
  });
  const data = (await res.json()) as MarketCandlesResponse & { error?: string };
  if (!res.ok) {
    throw new Error(data.error || 'Historique boursier momentanément indisponible.');
  }
  return data;
}
