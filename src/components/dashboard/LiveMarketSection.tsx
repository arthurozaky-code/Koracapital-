import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  BarChart3,
  RefreshCw,
} from 'lucide-react';
import { MARKET_BANNER_IMAGE_URL } from '../../constants/koraData';
import {
  fetchMarketCandles,
  fetchMarketQuotes,
  MarketCandlesResponse,
} from '../../services/marketService';
import { MarketCandle, MarketQuote } from '../../types/kora';

type MarketRange = '1d' | '5d' | '1mo' | '6mo' | '1y';

const RANGE_OPTIONS: Array<{ id: MarketRange; label: string }> = [
  { id: '1d', label: '1J' },
  { id: '5d', label: '5J' },
  { id: '1mo', label: '1M' },
  { id: '6mo', label: '6M' },
  { id: '1y', label: '1A' },
];

const CATEGORY_LABELS: Record<MarketQuote['category'], string> = {
  commodity: 'Matières premières',
  forex: 'Devises',
  index: 'Indices',
  crypto: 'Crypto',
  equity: 'Actions',
};

function formatPrice(val: number, currency: string): string {
  if (!Number.isFinite(val)) return '—';
  const decimals = val < 5 ? 4 : val < 100 ? 2 : val >= 10000 ? 0 : 2;
  const formatted = val.toLocaleString('fr-FR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return currency === 'USD' ? `$${formatted}` : `${formatted} ${currency}`;
}

function formatVolume(vol: number): string {
  if (!Number.isFinite(vol) || vol <= 0) return '—';
  if (vol >= 1_000_000_000) return `${(vol / 1_000_000_000).toFixed(2)} Md`;
  if (vol >= 1_000_000) return `${(vol / 1_000_000).toFixed(2)} M`;
  if (vol >= 1_000) return `${(vol / 1_000).toFixed(1)} k`;
  return String(Math.round(vol));
}

function computeSMA(candles: MarketCandle[], period: number): Array<number | null> {
  const result: Array<number | null> = [];
  let sum = 0;
  for (let i = 0; i < candles.length; i += 1) {
    sum += candles[i].close;
    if (i >= period) {
      sum -= candles[i - period].close;
    }
    if (i >= period - 1) {
      result.push(sum / period);
    } else {
      result.push(null);
    }
  }
  return result;
}

export const LiveMarketSection: React.FC = () => {
  const [quotes, setQuotes] = useState<MarketQuote[]>([]);
  const [quotesSource, setQuotesSource] = useState('');
  const [quotesLoading, setQuotesLoading] = useState(true);
  const [quotesError, setQuotesError] = useState<string | null>(null);

  const [selectedSymbol, setSelectedSymbol] = useState<string>('GC=F');
  const [selectedRange, setSelectedRange] = useState<MarketRange>('1d');
  const [candlesData, setCandlesData] = useState<MarketCandlesResponse | null>(null);
  const [candlesLoading, setCandlesLoading] = useState(true);
  const [candlesError, setCandlesError] = useState<string | null>(null);

  const [showSma, setShowSma] = useState(true);
  const [showVolume, setShowVolume] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);
  const [bannerFailed, setBannerFailed] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [canvasSize, setCanvasSize] = useState({ width: 960, height: 420 });

  const loadQuotes = useCallback(async (isManual = false) => {
    if (isManual) setRefreshing(true);
    try {
      const res = await fetchMarketQuotes();
      setQuotes(res.quotes);
      setQuotesSource(res.source);
      setQuotesError(null);
    } catch (err) {
      setQuotesError(err instanceof Error ? err.message : 'Flux boursier indisponible.');
    } finally {
      setQuotesLoading(false);
      if (isManual) setRefreshing(false);
    }
  }, []);

  const loadCandles = useCallback(async (symbol: string, range: MarketRange) => {
    setCandlesLoading(true);
    setHoverIndex(null);
    try {
      const res = await fetchMarketCandles(symbol, range);
      setCandlesData(res);
      setCandlesError(null);
    } catch (err) {
      setCandlesData(null);
      setCandlesError(err instanceof Error ? err.message : 'Impossible de charger les bougies.');
    } finally {
      setCandlesLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadQuotes(false);
    const id = window.setInterval(() => {
      void loadQuotes(false);
    }, 30_000);
    return () => window.clearInterval(id);
  }, [loadQuotes]);

  useEffect(() => {
    void loadCandles(selectedSymbol, selectedRange);
    if (selectedRange === '1d' || selectedRange === '5d') {
      const id = window.setInterval(() => {
        void loadCandles(selectedSymbol, selectedRange);
      }, 30_000);
      return () => window.clearInterval(id);
    }
    return undefined;
  }, [selectedSymbol, selectedRange, loadCandles]);

  // Responsive HiDPI canvas tracking
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect;
      if (rect && rect.width > 0) {
        setCanvasSize({
          width: Math.floor(rect.width),
          height: rect.width < 640 ? 320 : 440,
        });
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const candles = candlesData?.candles ?? [];
  const sma20 = useMemo(() => computeSMA(candles, 20), [candles]);

  const activeCandle = useMemo(() => {
    if (candles.length === 0) return null;
    if (hoverIndex !== null && hoverIndex >= 0 && hoverIndex < candles.length) {
      return candles[hoverIndex];
    }
    return candles[candles.length - 1];
  }, [candles, hoverIndex]);

  const layout = useMemo(() => {
    const padLeft = 16;
    const padRight = 78;
    const padTop = 20;
    const padBottom = 34;
    const plotW = Math.max(100, canvasSize.width - padLeft - padRight);
    const totalPlotH = Math.max(120, canvasSize.height - padTop - padBottom);
    const volH = showVolume ? Math.floor(totalPlotH * 0.22) : 0;
    const priceH = totalPlotH - volH - (showVolume ? 14 : 0);
    return { padLeft, padRight, padTop, padBottom, plotW, priceH, volH };
  }, [canvasSize, showVolume]);

  // Draw crisp Retina/4K HD candlestick chart on canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || candles.length === 0) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    canvas.width = Math.floor(canvasSize.width * dpr);
    canvas.height = Math.floor(canvasSize.height * dpr);
    canvas.style.width = `${canvasSize.width}px`;
    canvas.style.height = `${canvasSize.height}px`;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const { width, height } = canvasSize;
    const { padLeft, padTop, plotW, priceH, volH } = layout;

    // Deep midnight institutional chart backdrop
    const bgGrad = ctx.createLinearGradient(0, 0, 0, height);
    bgGrad.addColorStop(0, '#071124');
    bgGrad.addColorStop(1, '#040914');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    let minPrice = Infinity;
    let maxPrice = -Infinity;
    let maxVol = 0;
    for (let i = 0; i < candles.length; i += 1) {
      const c = candles[i];
      if (c.low < minPrice) minPrice = c.low;
      if (c.high > maxPrice) maxPrice = c.high;
      if (showSma && sma20[i] !== null) {
        const s = sma20[i] as number;
        if (s < minPrice) minPrice = s;
        if (s > maxPrice) maxPrice = s;
      }
      if (c.volume > maxVol) maxVol = c.volume;
    }

    const priceSpan = Math.max(maxPrice - minPrice, maxPrice * 0.002 || 1);
    minPrice -= priceSpan * 0.06;
    maxPrice += priceSpan * 0.06;
    const paddedSpan = maxPrice - minPrice;

    const yForPrice = (p: number) => padTop + ((maxPrice - p) / paddedSpan) * priceH;
    const step = plotW / candles.length;
    const bodyW = Math.max(2, Math.min(12, step * 0.66));

    // Horizontal hairline grid & price axis
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.12)';
    ctx.lineWidth = 1;
    ctx.font = '500 11px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';

    const gridLines = 5;
    for (let i = 0; i <= gridLines; i += 1) {
      const ratio = i / gridLines;
      const p = maxPrice - ratio * paddedSpan;
      const y = Math.round(padTop + ratio * priceH) + 0.5;
      ctx.beginPath();
      ctx.moveTo(padLeft, y);
      ctx.lineTo(padLeft + plotW, y);
      ctx.stroke();

      ctx.fillStyle = '#94A3B8';
      const decimals = p < 5 ? 4 : p >= 10000 ? 0 : 2;
      ctx.fillText(
        p.toLocaleString('fr-FR', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }),
        padLeft + plotW + 8,
        y
      );
    }

    // Vertical time ticks
    const tickCount = Math.min(6, Math.max(3, Math.floor(plotW / 140)));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    for (let t = 0; t < tickCount; t += 1) {
      const idx = Math.min(
        candles.length - 1,
        Math.floor((t / Math.max(1, tickCount - 1)) * (candles.length - 1))
      );
      const x = Math.round(padLeft + idx * step + step / 2) + 0.5;
      ctx.beginPath();
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
      ctx.moveTo(x, padTop);
      ctx.lineTo(x, padTop + priceH + (showVolume ? volH + 14 : 0));
      ctx.stroke();

      const dt = new Date(candles[idx].time);
      const label =
        selectedRange === '1d'
          ? dt.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
          : dt.toLocaleDateString('fr-FR', { day: '2-digit', month: 'short' });
      ctx.fillStyle = '#64748B';
      ctx.fillText(label, x, height - 22);
    }

    // Volume histogram
    if (showVolume && maxVol > 0) {
      const volBaseY = padTop + priceH + 14 + volH;
      for (let i = 0; i < candles.length; i += 1) {
        const c = candles[i];
        const bull = c.close >= c.open;
        const barH = Math.max(1, (c.volume / maxVol) * volH);
        const cx = padLeft + i * step + step / 2;
        ctx.fillStyle = bull ? 'rgba(16, 185, 129, 0.30)' : 'rgba(244, 63, 94, 0.30)';
        ctx.fillRect(cx - bodyW / 2, volBaseY - barH, bodyW, barH);
      }
    }

    // Candlesticks (wicks + bodies)
    for (let i = 0; i < candles.length; i += 1) {
      const c = candles[i];
      const bull = c.close >= c.open;
      const color = bull ? '#10B981' : '#F43F5E';
      const cx = Math.round(padLeft + i * step + step / 2) + 0.5;
      const yHigh = yForPrice(c.high);
      const yLow = yForPrice(c.low);
      const yOpen = yForPrice(c.open);
      const yClose = yForPrice(c.close);

      ctx.strokeStyle = color;
      ctx.lineWidth = 1.25;
      ctx.beginPath();
      ctx.moveTo(cx, yHigh);
      ctx.lineTo(cx, yLow);
      ctx.stroke();

      const top = Math.min(yOpen, yClose);
      const barH = Math.max(1.5, Math.abs(yClose - yOpen));
      ctx.fillStyle = color;
      ctx.fillRect(cx - bodyW / 2, top, bodyW, barH);
    }

    // SMA 20 Golden Moving Average
    if (showSma) {
      ctx.beginPath();
      ctx.strokeStyle = '#E6B949';
      ctx.lineWidth = 1.8;
      let started = false;
      for (let i = 0; i < sma20.length; i += 1) {
        const val = sma20[i];
        if (val === null) continue;
        const x = padLeft + i * step + step / 2;
        const y = yForPrice(val);
        if (!started) {
          ctx.moveTo(x, y);
          started = true;
        } else {
          ctx.lineTo(x, y);
        }
      }
      ctx.stroke();
    }

    // Last price dashed line + label pill
    const lastPrice = candles[candles.length - 1].close;
    const lastY = Math.round(yForPrice(lastPrice)) + 0.5;
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(230, 185, 73, 0.55)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(padLeft, lastY);
    ctx.lineTo(padLeft + plotW, lastY);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#E6B949';
    ctx.fillRect(padLeft + plotW + 2, lastY - 9, 72, 18);
    ctx.fillStyle = '#081124';
    ctx.font = '700 10px "JetBrains Mono", monospace';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const lastDecimals = lastPrice < 5 ? 4 : lastPrice >= 10000 ? 0 : 2;
    ctx.fillText(
      lastPrice.toLocaleString('fr-FR', {
        minimumFractionDigits: lastDecimals,
        maximumFractionDigits: lastDecimals,
      }),
      padLeft + plotW + 6,
      lastY
    );

    // Interactive Crosshair on Hover
    if (hoverIndex !== null && hoverIndex >= 0 && hoverIndex < candles.length) {
      const c = candles[hoverIndex];
      const cx = Math.round(padLeft + hoverIndex * step + step / 2) + 0.5;
      const cy = Math.round(yForPrice(c.close)) + 0.5;

      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = 'rgba(226, 232, 240, 0.45)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(cx, padTop);
      ctx.lineTo(cx, padTop + priceH + (showVolume ? volH + 14 : 0));
      ctx.moveTo(padLeft, cy);
      ctx.lineTo(padLeft + plotW, cy);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(cx, cy, 3.5, 0, Math.PI * 2);
      ctx.fillStyle = '#E6B949';
      ctx.fill();
    }
  }, [candles, sma20, canvasSize, layout, showSma, showVolume, hoverIndex, selectedRange]);

  const handleMouseMove = (e: React.MouseEvent<HTMLCanvasElement>) => {
    if (candles.length === 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const { padLeft, plotW } = layout;
    if (x < padLeft || x > padLeft + plotW) {
      setHoverIndex(null);
      return;
    }
    const idx = Math.min(
      candles.length - 1,
      Math.max(0, Math.floor(((x - padLeft) / plotW) * candles.length))
    );
    setHoverIndex(idx);
  };

  const selectedQuote = quotes.find((q) => q.symbol === selectedSymbol) ?? null;

  return (
    <div className="space-y-6">
      {/* Bespoke HD Trading Room Banner */}
      <div className="relative rounded-2xl overflow-hidden border border-white/10 min-h-[150px] flex items-end bg-[#071124]">
        {!bannerFailed && (
          <img
            src={MARKET_BANNER_IMAGE_URL}
            alt="Salle de marché internationale"
            referrerPolicy="no-referrer"
            onError={() => setBannerFailed(true)}
            className="absolute inset-0 w-full h-full object-cover object-center opacity-55"
          />
        )}
        <div className="absolute inset-0 bg-gradient-to-r from-[#050B18]/95 via-[#050B18]/80 to-[#050B18]/35" />
        <div className="relative z-10 p-6 w-full flex flex-wrap items-end justify-between gap-4">
          <div className="space-y-1.5 max-w-2xl">
            <p className="text-xs font-semibold text-[#E6B949]">
              Marchés internationaux · Chandeliers HD
            </p>
            <h2 className="text-xl sm:text-2xl font-extrabold text-white tracking-tight font-display">
              Terminal boursier en direct
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
              Cours réels relayés via notre passerelle serveur (Or, EUR/USD, S&amp;P 500, Nasdaq 100, crypto et actions majeures). Actualisation automatique toutes les 30 secondes.
            </p>
          </div>

          <button
            type="button"
            disabled={refreshing}
            onClick={() => {
              void loadQuotes(true);
              void loadCandles(selectedSymbol, selectedRange);
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#0D1A34]/90 border border-[#E6B949]/35 text-[#E6B949] text-xs font-semibold hover:bg-[#14274E] transition-colors cursor-pointer whitespace-nowrap disabled:opacity-60"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${refreshing ? 'animate-spin' : ''}`} />
            <span>Actualiser les cours</span>
          </button>
        </div>
      </div>

      {/* Live Watchlist Strip */}
      {quotesError && quotes.length === 0 ? (
        <div className="rounded-2xl border border-amber-500/35 bg-amber-950/30 p-5 flex items-start gap-3 text-xs text-amber-100">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Flux boursier temporairement inaccessible</p>
            <p className="text-amber-200/80 mt-0.5">{quotesError}</p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 xl:grid-cols-9 gap-2.5">
          {quotesLoading && quotes.length === 0
            ? Array.from({ length: 9 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-[82px] rounded-xl bg-[#0B152A] border border-white/10 animate-pulse"
                />
              ))
            : quotes.map((q) => {
                const isUp = q.change >= 0;
                const active = q.symbol === selectedSymbol;
                return (
                  <button
                    key={q.symbol}
                    type="button"
                    onClick={() => setSelectedSymbol(q.symbol)}
                    className={`text-left rounded-xl p-3 border transition-colors cursor-pointer min-w-0 ${
                      active
                        ? 'bg-[#12264A] border-[#E6B949]/70'
                        : 'bg-[#0B152A] border-white/10 hover:border-white/25'
                    }`}
                  >
                    <p className="text-[11px] font-semibold text-slate-300 truncate">{q.name}</p>
                    <p className="text-xs font-extrabold text-white font-mono tabular-nums mt-1 truncate">
                      {formatPrice(q.price, q.currency)}
                    </p>
                    <p
                      className={`text-[11px] font-mono tabular-nums font-semibold flex items-center gap-0.5 mt-0.5 ${
                        isUp ? 'text-emerald-400' : 'text-rose-400'
                      }`}
                    >
                      {isUp ? (
                        <ArrowUpRight className="w-3 h-3 shrink-0" />
                      ) : (
                        <ArrowDownRight className="w-3 h-3 shrink-0" />
                      )}
                      <span>
                        {isUp ? '+' : ''}
                        {q.changePercent.toFixed(2)} %
                      </span>
                    </p>
                  </button>
                );
              })}
        </div>
      )}

      {/* Main HD Candlestick Terminal */}
      <div className="bg-[#0B152A] border border-white/10 rounded-2xl p-5 lg:p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
              <span>{candlesData?.symbol || selectedSymbol}</span>
              <span aria-hidden="true">·</span>
              <span>
                {selectedQuote ? CATEGORY_LABELS[selectedQuote.category] : 'Instrument'}
              </span>
              {candlesData?.interval && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Unité {candlesData.interval}</span>
                </>
              )}
            </div>
            <div className="flex flex-wrap items-baseline gap-3">
              <h3 className="text-lg sm:text-xl font-extrabold text-white font-display">
                {candlesData?.name || selectedQuote?.name || selectedSymbol}
              </h3>
              {candlesData && (
                <>
                  <span className="text-xl sm:text-2xl font-extrabold text-white font-mono tabular-nums">
                    {formatPrice(candlesData.price, candlesData.currency)}
                  </span>
                  <span
                    className={`text-sm font-bold font-mono tabular-nums ${
                      candlesData.change >= 0 ? 'text-emerald-400' : 'text-rose-400'
                    }`}
                  >
                    {candlesData.change >= 0 ? '+' : ''}
                    {candlesData.changePercent.toFixed(2)} %
                  </span>
                </>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1 p-1 bg-[#070E1F] border border-white/10 rounded-xl">
              {RANGE_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setSelectedRange(opt.id)}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    selectedRange === opt.id
                      ? 'bg-[#E6B949] text-[#081124]'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setShowSma((p) => !p)}
              className={`px-3 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                showSma
                  ? 'border-[#E6B949]/60 bg-[#E6B949]/15 text-[#E6B949]'
                  : 'border-white/10 bg-[#070E1F] text-slate-400'
              }`}
            >
              MM20
            </button>
            <button
              type="button"
              onClick={() => setShowVolume((p) => !p)}
              className={`px-3 py-2 rounded-xl border text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                showVolume
                  ? 'border-sky-400/50 bg-sky-500/15 text-sky-300'
                  : 'border-white/10 bg-[#070E1F] text-slate-400'
              }`}
            >
              Volume
            </button>
          </div>
        </div>

        {/* Live OHLC Readout */}
        {activeCandle && candlesData && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] font-mono tabular-nums text-slate-300 pt-1 border-t border-white/10">
            <span className="text-slate-400">
              {new Date(activeCandle.time).toLocaleString('fr-FR', {
                day: '2-digit',
                month: 'short',
                hour: '2-digit',
                minute: '2-digit',
              })}
            </span>
            <span>
              Ouv. <strong className="text-white">{formatPrice(activeCandle.open, candlesData.currency)}</strong>
            </span>
            <span>
              Haut <strong className="text-emerald-400">{formatPrice(activeCandle.high, candlesData.currency)}</strong>
            </span>
            <span>
              Bas <strong className="text-rose-400">{formatPrice(activeCandle.low, candlesData.currency)}</strong>
            </span>
            <span>
              Clôt. <strong className="text-white">{formatPrice(activeCandle.close, candlesData.currency)}</strong>
            </span>
            <span>
              Vol. <strong className="text-sky-300">{formatVolume(activeCandle.volume)}</strong>
            </span>
          </div>
        )}

        {/* HD Canvas Viewport */}
        <div
          ref={containerRef}
          className="relative w-full rounded-xl overflow-hidden border border-white/10 bg-[#040914]"
        >
          {candlesLoading && candles.length === 0 ? (
            <div className="h-[380px] flex flex-col items-center justify-center gap-3 text-slate-400">
              <BarChart3 className="w-7 h-7 text-[#E6B949]" />
              <p className="text-xs">Chargement des cotations réelles en haute résolution...</p>
            </div>
          ) : candlesError ? (
            <div className="h-[340px] flex flex-col items-center justify-center gap-3 px-6 text-center">
              <AlertTriangle className="w-7 h-7 text-amber-400" />
              <p className="text-sm font-semibold text-white">Cotations indisponibles</p>
              <p className="text-xs text-slate-400 max-w-md">{candlesError}</p>
              <button
                type="button"
                onClick={() => void loadCandles(selectedSymbol, selectedRange)}
                className="px-4 py-2 rounded-xl bg-[#E6B949] text-[#081124] text-xs font-bold cursor-pointer"
              >
                Réessayer
              </button>
            </div>
          ) : (
            <canvas
              ref={canvasRef}
              onMouseMove={handleMouseMove}
              onMouseLeave={() => setHoverIndex(null)}
              className="block w-full cursor-crosshair"
            />
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400">
          <span>{quotesSource || candlesData?.source || 'Source boursière en direct'}</span>
          <span>
            Données fournies à titre purement informatif (aucun conseil en investissement).
          </span>
        </div>
      </div>
    </div>
  );
};
